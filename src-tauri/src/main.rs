// Sem janela de consola no Windows em modo release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod actualizar;
mod ia;
mod markdown;
mod pastas;
mod winshell;

use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

const MD_EXT: &[&str] = &["md", "markdown", "mdown", "mkd", "txt"];

/// Um documento aberto, como a interface o recebe.
#[derive(Serialize)]
struct Doc {
    path: String,
    name: String,
    dir: String,
    /// Texto sempre com quebras de linha `\n`.
    content: String,
    /// O arquivo original usava `\r\n` (Windows).
    crlf: bool,
    /// O arquivo original começava com BOM UTF-8.
    bom: bool,
    /// Data de modificação em milissegundos, para detectar mudanças externas.
    stamp: u64,
}

/// Que arquivo cada janela mostra, e arquivos à espera de janela nova.
#[derive(Default)]
struct Windows {
    /// Arquivos abertos (separadores) em cada janela.
    docs: Mutex<HashMap<String, Vec<String>>>,
    pending: Mutex<HashMap<String, String>>,
    last_focused: Mutex<Option<String>>,
    counter: AtomicU32,
}

fn load(path: &Path) -> Result<Doc, String> {
    let bytes = std::fs::read(path)
        .map_err(|e| format!("Não foi possível abrir {}: {}", path.display(), e))?;

    let (bom, body) = match bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]) {
        Some(rest) => (true, rest),
        None => (false, &bytes[..]),
    };
    let text = String::from_utf8_lossy(body);
    let crlf = text.contains("\r\n");
    let content = if crlf {
        text.replace("\r\n", "\n")
    } else {
        text.into_owned()
    };

    let full = std::fs::canonicalize(path)
        .map(strip_verbatim)
        .unwrap_or_else(|_| path.to_path_buf());
    winshell::add_recent(&full);

    Ok(Doc {
        path: full.to_string_lossy().into_owned(),
        name: full
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default(),
        dir: full
            .parent()
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default(),
        content,
        crlf,
        bom,
        stamp: stamp_of(&full).unwrap_or(0),
    })
}

fn stamp_of(path: &Path) -> Option<u64> {
    let meta = std::fs::metadata(path).ok()?;
    let ms = meta
        .modified()
        .ok()?
        .duration_since(std::time::UNIX_EPOCH)
        .ok()?
        .as_millis() as u64;
    // A data sozinha pode não mudar em escritas muito rápidas: juntamos o tamanho.
    // Fica abaixo de 2^53 para o JavaScript o ler sem perder precisão.
    Some(ms.saturating_mul(1000) + meta.len() % 1000)
}

const IMAGE_EXT: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"];

/// Escolhe um nome livre em `dir`: `nome.ext`, `nome-1.ext`, `nome-2.ext`...
fn free_name(dir: &Path, stem: &str, ext: &str) -> PathBuf {
    let mut p = dir.join(format!("{stem}.{ext}"));
    let mut n = 1;
    while p.exists() {
        p = dir.join(format!("{stem}-{n}.{ext}"));
        n += 1;
    }
    p
}

fn clean_stem(s: &str) -> String {
    let out: String = s
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();
    let out = out.trim_matches('-').to_lowercase();
    if out.is_empty() {
        "imagem".into()
    } else {
        out
    }
}

/// Descodifica base64 (padrão, com ou sem `=`).
fn base64_decode(s: &str) -> Result<Vec<u8>, String> {
    fn val(c: u8) -> Option<u32> {
        match c {
            b'A'..=b'Z' => Some((c - b'A') as u32),
            b'a'..=b'z' => Some((c - b'a' + 26) as u32),
            b'0'..=b'9' => Some((c - b'0' + 52) as u32),
            b'+' | b'-' => Some(62),
            b'/' | b'_' => Some(63),
            _ => None,
        }
    }
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let (mut buf, mut bits) = (0u32, 0u32);
    for &c in s.as_bytes() {
        if c == b'=' || c.is_ascii_whitespace() {
            continue;
        }
        let v = val(c).ok_or("imagem com dados inválidos")?;
        buf = (buf << 6) | v;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
            buf &= (1 << bits) - 1;
        }
    }
    Ok(out)
}

/// Caminho relativo com barras `/`, como o Markdown espera.
fn rel_link(doc_dir: &Path, file: &Path) -> String {
    file.strip_prefix(doc_dir)
        .unwrap_or(file)
        .to_string_lossy()
        .replace('\\', "/")
}

/// `canonicalize` no Windows devolve `\\?\C:\...`; tiramos o prefixo.
fn strip_verbatim(p: PathBuf) -> PathBuf {
    let s = p.to_string_lossy();
    if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        PathBuf::from(format!(r"\\{rest}"))
    } else if let Some(rest) = s.strip_prefix(r"\\?\") {
        PathBuf::from(rest)
    } else {
        p
    }
}

/// Caminhos de arquivo nos argumentos da linha de comandos.
fn file_args<I: IntoIterator<Item = String>>(args: I, cwd: &Path) -> Vec<PathBuf> {
    args.into_iter()
        .filter(|a| !a.starts_with('-') && !a.is_empty())
        .map(|a| {
            let p = PathBuf::from(a);
            if p.is_absolute() {
                p
            } else {
                cwd.join(p)
            }
        })
        .collect()
}

fn same_path(a: &str, b: &Path) -> bool {
    a.eq_ignore_ascii_case(&b.to_string_lossy())
}

fn focus(w: &WebviewWindow) {
    let _ = w.unminimize();
    let _ = w.show();
    let _ = w.set_focus();
}

fn create_window(app: &AppHandle, file: Option<PathBuf>) -> Result<WebviewWindow, String> {
    let state = app.state::<Windows>();
    let n = state.counter.fetch_add(1, Ordering::SeqCst) + 1;
    let label = format!("doc-{n}");
    if let Some(f) = file {
        state
            .pending
            .lock()
            .unwrap()
            .insert(label.clone(), f.to_string_lossy().into_owned());
    }
    let w = WebviewWindowBuilder::new(app, &label, WebviewUrl::App("index.html".into()))
        .title("MD Control")
        .inner_size(1180.0, 800.0)
        .min_inner_size(640.0, 420.0)
        .zoom_hotkeys_enabled(true)
        .build()
        .map_err(|e| e.to_string())?;
    state.docs.lock().unwrap().insert(label, Vec::new());
    Ok(w)
}

/// Chamado quando o Windows abre outro arquivo com o programa já aberto.
/// O arquivo abre num separador da janela usada por último.
fn open_from_shell(app: &AppHandle, files: Vec<PathBuf>) {
    let state = app.state::<Windows>();
    let target = || -> Option<WebviewWindow> {
        let last = state.last_focused.lock().unwrap().clone();
        last.and_then(|l| app.get_webview_window(&l))
            .or_else(|| app.webview_windows().into_values().next())
    };

    if files.is_empty() {
        if let Some(w) = target() {
            focus(&w);
        }
        return;
    }
    for file in files {
        let holder = {
            let docs = state.docs.lock().unwrap();
            docs.iter()
                .find(|(_, paths)| paths.iter().any(|p| same_path(p, &file)))
                .map(|(l, _)| l.clone())
        };
        let w = holder
            .and_then(|l| app.get_webview_window(&l))
            .or_else(target);
        match w {
            Some(w) => {
                let _ = app.emit_to(w.label(), "open-file", file.to_string_lossy().to_string());
                focus(&w);
            }
            None => {
                if let Ok(w) = create_window(app, Some(file)) {
                    focus(&w);
                }
            }
        }
    }
}

/* ---------- Comandos ---------- */

/// O arquivo que esta janela deve abrir ao arrancar.
#[tauri::command]
fn initial_file(window: WebviewWindow, state: State<Windows>) -> Result<Option<Doc>, String> {
    let label = window.label().to_string();
    if let Some(p) = state.pending.lock().unwrap().remove(&label) {
        return load(Path::new(&p)).map(Some);
    }
    if label == "main" {
        let cwd = std::env::current_dir().unwrap_or_default();
        let args = std::env::args_os()
            .skip(1)
            .map(|a| a.to_string_lossy().into_owned());
        if let Some(p) = file_args(args, &cwd).into_iter().next() {
            return load(&p).map(Some);
        }
    }
    Ok(None)
}

/// A interface avisa que arquivos a janela tem abertos.
#[tauri::command]
fn set_window_docs(window: WebviewWindow, state: State<Windows>, paths: Vec<String>) {
    state
        .docs
        .lock()
        .unwrap()
        .insert(window.label().to_string(), paths);
}

#[tauri::command]
fn file_stamp(path: String) -> Option<u64> {
    stamp_of(Path::new(&path))
}

/// Guarda uma imagem colada na pasta `imagens` ao lado do documento.
/// Devolve o link relativo para pôr no Markdown.
#[tauri::command]
fn save_image(
    dir: String,
    ext: String,
    data: String,
    name: Option<String>,
) -> Result<String, String> {
    let ext = ext.to_lowercase();
    if !IMAGE_EXT.contains(&ext.as_str()) {
        return Err(format!("Formato de imagem não suportado: {ext}"));
    }
    let bytes = base64_decode(&data)?;
    let doc_dir = PathBuf::from(&dir);
    let img_dir = doc_dir.join("imagens");
    std::fs::create_dir_all(&img_dir)
        .map_err(|e| format!("Não foi possível criar a pasta imagens: {e}"))?;
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let stem = name
        .map(|n| clean_stem(&n))
        .filter(|n| n != "imagem" && !n.is_empty())
        .unwrap_or_else(|| format!("imagem-{secs}"));
    let target = free_name(&img_dir, &stem, &ext);
    std::fs::write(&target, bytes)
        .map_err(|e| format!("Não foi possível guardar a imagem: {e}"))?;
    Ok(rel_link(&doc_dir, &target))
}

/// Copia uma imagem do disco para a pasta `imagens` ao lado do documento.
#[tauri::command]
fn import_image(dir: String, src: String) -> Result<String, String> {
    let src = PathBuf::from(src);
    let doc_dir = PathBuf::from(&dir);
    // Já está dentro da pasta do documento: usa o caminho como está.
    if src.starts_with(&doc_dir) {
        return Ok(rel_link(&doc_dir, &src));
    }
    let ext = src
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if !IMAGE_EXT.contains(&ext.as_str()) {
        return Err("Esse arquivo não é uma imagem".into());
    }
    let stem = clean_stem(
        &src.file_stem()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or_default(),
    );
    let img_dir = doc_dir.join("imagens");
    std::fs::create_dir_all(&img_dir)
        .map_err(|e| format!("Não foi possível criar a pasta imagens: {e}"))?;
    let target = free_name(&img_dir, &stem, &ext);
    std::fs::copy(&src, &target).map_err(|e| format!("Não foi possível copiar a imagem: {e}"))?;
    Ok(rel_link(&doc_dir, &target))
}

#[tauri::command]
async fn pick_image(app: AppHandle, dir: Option<String>) -> Result<Option<String>, String> {
    let mut dialog = app
        .dialog()
        .file()
        .set_title("Inserir imagem")
        .add_filter("Imagens", IMAGE_EXT);
    if let Some(d) = dir.filter(|d| !d.is_empty()) {
        dialog = dialog.set_directory(d);
    }
    match dialog.blocking_pick_file() {
        Some(fp) => Ok(Some(
            fp.into_path()
                .map_err(|e| e.to_string())?
                .to_string_lossy()
                .into_owned(),
        )),
        None => Ok(None),
    }
}

/// Vários arquivos de uma vez no diálogo Abrir.
#[tauri::command]
async fn pick_open_many(app: AppHandle, dir: Option<String>) -> Result<Vec<Doc>, String> {
    let mut dialog = app
        .dialog()
        .file()
        .set_title("Abrir arquivos Markdown")
        .add_filter("Markdown", MD_EXT)
        .add_filter("Todos os arquivos", &["*"]);
    if let Some(d) = dir.filter(|d| !d.is_empty()) {
        dialog = dialog.set_directory(d);
    }
    let mut docs = Vec::new();
    for fp in dialog.blocking_pick_files().unwrap_or_default() {
        let p = fp.into_path().map_err(|e| e.to_string())?;
        docs.push(load(&p)?);
    }
    Ok(docs)
}

#[tauri::command]
fn new_window(app: AppHandle) -> Result<(), String> {
    create_window(&app, None).map(|w| focus(&w))
}

/// Abre um arquivo numa janela nova (vários arquivos largados de uma vez).
#[tauri::command]
fn new_window_with(app: AppHandle, path: String) -> Result<(), String> {
    create_window(&app, Some(PathBuf::from(path))).map(|w| focus(&w))
}

#[tauri::command]
fn open_path(path: String) -> Result<Doc, String> {
    load(Path::new(&path))
}

#[tauri::command]
fn render_markdown(src: String) -> String {
    markdown::render(&src)
}

#[tauri::command]
fn save_file(path: String, content: String, crlf: bool, bom: bool) -> Result<Doc, String> {
    let body = if crlf {
        content.replace('\n', "\r\n")
    } else {
        content
    };
    let mut bytes = Vec::with_capacity(body.len() + 3);
    if bom {
        bytes.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
    }
    bytes.extend_from_slice(body.as_bytes());

    let p = Path::new(&path);
    // Escreve primeiro num arquivo temporário, para não estragar o original
    // se faltar a luz ou o disco encher a meio.
    let tmp = p.with_extension("mdcontrol-tmp");
    std::fs::write(&tmp, &bytes)
        .and_then(|_| std::fs::rename(&tmp, p))
        .or_else(|_| {
            let _ = std::fs::remove_file(&tmp);
            std::fs::write(p, &bytes)
        })
        .map_err(|e| format!("Não foi possível guardar {}: {}", p.display(), e))?;
    load(p)
}

#[tauri::command]
async fn pick_open(app: AppHandle, dir: Option<String>) -> Result<Option<Doc>, String> {
    let mut dialog = app
        .dialog()
        .file()
        .set_title("Abrir arquivo Markdown")
        .add_filter("Markdown", MD_EXT)
        .add_filter("Todos os arquivos", &["*"]);
    if let Some(d) = dir.filter(|d| !d.is_empty()) {
        dialog = dialog.set_directory(d);
    }
    match dialog.blocking_pick_file() {
        Some(fp) => {
            let p = fp.into_path().map_err(|e| e.to_string())?;
            load(&p).map(Some)
        }
        None => Ok(None),
    }
}

#[tauri::command]
async fn pick_save(
    app: AppHandle,
    name: Option<String>,
    dir: Option<String>,
) -> Result<Option<String>, String> {
    let mut dialog = app
        .dialog()
        .file()
        .set_title("Guardar como")
        .add_filter("Markdown", &["md"]);
    if let Some(n) = name.filter(|n| !n.is_empty()) {
        dialog = dialog.set_file_name(n);
    }
    if let Some(d) = dir.filter(|d| !d.is_empty()) {
        dialog = dialog.set_directory(d);
    }
    match dialog.blocking_save_file() {
        Some(fp) => {
            let p = fp.into_path().map_err(|e| e.to_string())?;
            Ok(Some(p.to_string_lossy().into_owned()))
        }
        None => Ok(None),
    }
}

/* ---------- Exportar HTML ---------- */

/// Limite das imagens incorporadas num HTML exportado.
const EMBED_LIMIT: usize = 5 * 1024 * 1024;

#[derive(Serialize)]
struct Exported {
    path: String,
    /// Imagens que ficaram como link por passarem do limite ou não existirem.
    skipped: u32,
}

#[tauri::command]
async fn pick_export(
    app: AppHandle,
    name: Option<String>,
    dir: Option<String>,
) -> Result<Option<String>, String> {
    let mut dialog = app
        .dialog()
        .file()
        .set_title("Exportar HTML")
        .add_filter("Página HTML", &["html", "htm"]);
    if let Some(n) = name.filter(|n| !n.is_empty()) {
        dialog = dialog.set_file_name(n);
    }
    if let Some(d) = dir.filter(|d| !d.is_empty()) {
        dialog = dialog.set_directory(d);
    }
    match dialog.blocking_save_file() {
        Some(fp) => {
            let p = fp.into_path().map_err(|e| e.to_string())?;
            Ok(Some(p.to_string_lossy().into_owned()))
        }
        None => Ok(None),
    }
}

/// Grava um HTML autónomo com o CSS do documento. Com `embed`, as imagens
/// locais passam a `data:` (até 5 MB no total); as outras ficam como estão.
#[tauri::command]
fn export_html(
    path: String,
    title: String,
    body: String,
    css: String,
    dir: String,
    embed: bool,
) -> Result<Exported, String> {
    let (body, skipped) = if embed {
        embed_images(&body, Path::new(&dir))
    } else {
        (body, 0)
    };
    let page = format!(
        "<!doctype html>\n<html lang=\"pt\">\n<head>\n<meta charset=\"utf-8\">\n\
         <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n\
         <meta name=\"generator\" content=\"MD Control\">\n<title>{}</title>\n<style>\n{}\n\
         body {{ margin: 0; background: var(--surface); color: var(--text); font-family: var(--font); \
         -webkit-font-smoothing: antialiased; }}\n</style>\n</head>\n<body>\n<article class=\"doc\">\n{}\n</article>\n</body>\n</html>\n",
        escape_html(&title),
        css.replace("</style", "<\\/style"),
        body
    );
    std::fs::write(&path, page)
        .map_err(|e| format!("Não foi possível exportar para {path}: {e}"))?;
    Ok(Exported { path, skipped })
}

fn escape_html(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

/// Descodifica `%20` e afins num caminho de imagem.
fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            let hex = |c: u8| (c as char).to_digit(16);
            if let (Some(h), Some(l)) = (hex(b[i + 1]), hex(b[i + 2])) {
                out.push((h * 16 + l) as u8);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn base64_encode(data: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for c in data.chunks(3) {
        let n = (c[0] as u32) << 16
            | (*c.get(1).unwrap_or(&0) as u32) << 8
            | *c.get(2).unwrap_or(&0) as u32;
        out.push(T[(n >> 18) as usize & 63] as char);
        out.push(T[(n >> 12) as usize & 63] as char);
        out.push(if c.len() > 1 {
            T[(n >> 6) as usize & 63] as char
        } else {
            '='
        });
        out.push(if c.len() > 2 {
            T[n as usize & 63] as char
        } else {
            '='
        });
    }
    out
}

fn mime_of(ext: &str) -> Option<&'static str> {
    Some(match ext {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "bmp" => "image/bmp",
        "avif" => "image/avif",
        _ => return None,
    })
}

/// Troca o `src` das imagens locais por `data:`. Devolve o HTML e quantas ficaram de fora.
fn embed_images(html: &str, dir: &Path) -> (String, u32) {
    let mut out = String::with_capacity(html.len());
    let (mut total, mut skipped) = (0usize, 0u32);
    let mut rest = html;
    while let Some(i) = rest.find("<img") {
        let Some(tag_len) = rest[i..].find('>') else {
            break;
        };
        let tag = &rest[i..i + tag_len];
        out.push_str(&rest[..i]);
        rest = &rest[i + tag_len..];
        let Some(s) = tag.find(" src=\"") else {
            out.push_str(tag);
            continue;
        };
        let v0 = s + 6;
        let Some(v_len) = tag[v0..].find('"') else {
            out.push_str(tag);
            continue;
        };
        let src = tag[v0..v0 + v_len].replace("&amp;", "&");
        let external = src.contains("://") || src.starts_with("data:") || src.starts_with("//");
        let data = if external {
            None
        } else {
            let rel = percent_decode(src.trim_start_matches('<').trim_end_matches('>'));
            let file = if Path::new(&rel).is_absolute() {
                PathBuf::from(&rel)
            } else {
                dir.join(&rel)
            };
            let ext = file
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            match (mime_of(&ext), std::fs::read(&file)) {
                (Some(mime), Ok(bytes)) if total + bytes.len() <= EMBED_LIMIT => {
                    total += bytes.len();
                    Some(format!("data:{mime};base64,{}", base64_encode(&bytes)))
                }
                _ => {
                    skipped += 1;
                    None
                }
            }
        };
        match data {
            Some(d) => {
                out.push_str(&tag[..v0]);
                out.push_str(&d);
                out.push_str(&tag[v0 + v_len..]);
            }
            None => out.push_str(tag),
        }
    }
    out.push_str(rest);
    (out, skipped)
}

// --- Painel de arquivos e procura na pasta ---------------------------------

#[tauri::command]
fn list_dir(path: String) -> Result<Vec<pastas::Entry>, String> {
    pastas::list_dir(Path::new(&path))
}

#[tauri::command]
fn create_file(dir: String, name: String) -> Result<String, String> {
    pastas::create_file(Path::new(&dir), &name).map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
fn create_dir(dir: String, name: String) -> Result<String, String> {
    pastas::create_dir(Path::new(&dir), &name).map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
fn rename_path(path: String, name: String) -> Result<String, String> {
    pastas::rename_path(Path::new(&path), &name).map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
fn move_path(path: String, dir: String) -> Result<String, String> {
    pastas::move_path(Path::new(&path), Path::new(&dir)).map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
fn trash_path(path: String) -> Result<(), String> {
    pastas::trash_path(Path::new(&path))
}

/// Procura numa thread à parte, para a janela não parar.
#[tauri::command]
async fn search_dir(path: String, query: String, case: bool) -> Result<pastas::Search, String> {
    tauri::async_runtime::spawn_blocking(move || pastas::search_dir(Path::new(&path), &query, case))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn reveal_in_explorer(path: String) -> Result<(), String> {
    tauri_plugin_opener::reveal_item_in_dir(path).map_err(|e| e.to_string())
}

#[tauri::command]
fn shell_status() -> winshell::ShellStatus {
    winshell::status()
}

#[tauri::command]
fn shell_register(enable: bool) -> Result<winshell::ShellStatus, String> {
    // A versão de desenvolvimento abre com consola e sem a interface
    // empacotada: se ficasse registada, os .md abririam nela
    if enable && cfg!(debug_assertions) {
        return Err(
            "A versão de desenvolvimento não se regista no Windows: usa a instalada".into(),
        );
    }
    let r = if enable {
        winshell::register_user()
    } else {
        winshell::unregister_user()
    };
    r.map_err(|e| format!("Não foi possível alterar o registo do Windows: {e}"))?;
    Ok(winshell::status())
}

/// Abre as definições do Windows na página da aplicação predefinida.
#[tauri::command]
fn open_default_apps(app: AppHandle) -> Result<(), String> {
    let st = winshell::status();
    let url = winshell::default_apps_url(st.machine);
    app.opener()
        .open_url(url, None::<&str>)
        .or_else(|_| {
            app.opener()
                .open_url("ms-settings:defaultapps", None::<&str>)
        })
        .map_err(|e| e.to_string())
}

fn main() {
    winshell::set_app_id();
    winshell::repair();
    // Criptografia das ligações HTTPS (assistente e actualizações). A ring é a
    // mesma do plugin das actualizações; a aws-lc pediria mais ferramentas para compilar
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();

    tauri::Builder::default()
        // Tem de ser o primeiro plugin: um segundo arranque entrega os
        // arquivos à instância que já está aberta e termina.
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            let files = file_args(argv.into_iter().skip(1), Path::new(&cwd));
            open_from_shell(app, files);
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Windows::default())
        .manage(actualizar::Pending::default())
        .manage(ia::Cancel::default())
        .setup(|app| {
            actualizar::init(app.handle())?;
            let state = app.state::<Windows>();
            state.docs.lock().unwrap().insert("main".into(), Vec::new());
            *state.last_focused.lock().unwrap() = Some("main".into());
            Ok(())
        })
        .on_window_event(|window, event| {
            let state = window.state::<Windows>();
            match event {
                tauri::WindowEvent::Destroyed => {
                    state.docs.lock().unwrap().remove(window.label());
                    let mut last = state.last_focused.lock().unwrap();
                    if last.as_deref() == Some(window.label()) {
                        *last = None;
                    }
                }
                tauri::WindowEvent::Focused(true) => {
                    *state.last_focused.lock().unwrap() = Some(window.label().to_string());
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            initial_file,
            set_window_docs,
            file_stamp,
            save_image,
            import_image,
            pick_image,
            pick_open_many,
            new_window,
            new_window_with,
            open_path,
            render_markdown,
            save_file,
            pick_open,
            pick_save,
            reveal_in_explorer,
            pick_export,
            export_html,
            shell_status,
            shell_register,
            open_default_apps,
            list_dir,
            create_file,
            create_dir,
            rename_path,
            move_path,
            trash_path,
            search_dir,
            ia::ia_key_set,
            ia::ia_key_has,
            ia::ia_models,
            ia::ia_chat,
            ia::ia_cancel,
            ia::ia_read,
            ia::ia_write,
            ia::ia_remove,
            ia::ia_image,
            actualizar::check_update,
            actualizar::install_update
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o MD Control");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn argumentos_relativos() {
        let cwd = Path::new("pasta");
        let v = file_args(vec!["--flag".into(), "a.md".into()], cwd);
        assert_eq!(v, vec![cwd.join("a.md")]);
    }

    #[test]
    fn base64() {
        assert_eq!(base64_decode("TUQgQ29udHJvbA==").unwrap(), b"MD Control");
        assert_eq!(base64_decode("YQ").unwrap(), b"a");
    }

    #[test]
    fn nomes_de_imagem() {
        assert_eq!(clean_stem("Captura de Ecrã (2)"), "captura-de-ecrã--2");
        assert_eq!(clean_stem("***"), "imagem");
    }

    #[test]
    fn link_relativo() {
        let d = Path::new("docs");
        assert_eq!(
            rel_link(d, &d.join("imagens").join("a.png")),
            "imagens/a.png"
        );
    }

    #[test]
    fn base64_ida_e_volta() {
        for s in ["", "a", "ab", "abc", "MD Control", "çãé"] {
            assert_eq!(
                base64_decode(&base64_encode(s.as_bytes())).unwrap(),
                s.as_bytes()
            );
        }
        assert_eq!(base64_encode(b"MD Control"), "TUQgQ29udHJvbA==");
    }

    #[test]
    fn caminhos_com_espacos() {
        assert_eq!(
            percent_decode("minhas%20imagens/a%C3%A7o.png"),
            "minhas imagens/aço.png"
        );
        assert_eq!(percent_decode("100%"), "100%");
    }

    #[test]
    fn incorpora_imagens() {
        let dir = std::env::temp_dir().join("mdcontrol-teste-export");
        std::fs::create_dir_all(dir.join("imagens")).unwrap();
        std::fs::write(dir.join("imagens").join("a b.png"), [137, 80, 78, 71]).unwrap();
        let html = r#"<p><img src="imagens/a%20b.png" alt="x"><img src="https://x.org/y.png"><img src="falta.png"></p>"#;
        let (out, skipped) = embed_images(html, &dir);
        assert!(
            out.contains(r#"<img src="data:image/png;base64,iVBORw==" alt="x">"#),
            "{out}"
        );
        assert!(out.contains(r#"src="https://x.org/y.png""#));
        assert_eq!(skipped, 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn sem_prefixo_verbatim() {
        assert_eq!(
            strip_verbatim(PathBuf::from(r"\\?\C:\docs\a.md")),
            PathBuf::from(r"C:\docs\a.md")
        );
    }
}
