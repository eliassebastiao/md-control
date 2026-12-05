// Sem janela de consola no Windows em modo release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod markdown;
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
}

/// Que arquivo cada janela mostra, e arquivos à espera de janela nova.
#[derive(Default)]
struct Windows {
    docs: Mutex<HashMap<String, Option<String>>>,
    pending: Mutex<HashMap<String, String>>,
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
    })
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
    state.docs.lock().unwrap().insert(label, None);
    Ok(w)
}

/// Chamado quando o Windows abre outro arquivo com o programa já aberto.
fn open_from_shell(app: &AppHandle, files: Vec<PathBuf>) {
    if files.is_empty() {
        if let Some(w) = app.webview_windows().values().next() {
            focus(w);
        }
        return;
    }
    for file in files {
        let (already, empty) = {
            let docs = app.state::<Windows>().docs.lock().unwrap().clone();
            let already = docs
                .iter()
                .find(|(_, p)| p.as_deref().is_some_and(|p| same_path(p, &file)))
                .map(|(l, _)| l.clone());
            let empty = docs
                .iter()
                .find(|(_, p)| p.is_none())
                .map(|(l, _)| l.clone());
            (already, empty)
        };

        if let Some(w) = already.and_then(|l| app.get_webview_window(&l)) {
            focus(&w);
        } else if let Some(w) = empty.and_then(|l| app.get_webview_window(&l)) {
            let _ = app.emit_to(w.label(), "open-file", file.to_string_lossy().to_string());
            focus(&w);
        } else if let Ok(w) = create_window(app, Some(file)) {
            focus(&w);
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

/// A interface avisa que arquivo a janela está a mostrar.
#[tauri::command]
fn set_window_doc(window: WebviewWindow, state: State<Windows>, path: Option<String>) {
    state
        .docs
        .lock()
        .unwrap()
        .insert(window.label().to_string(), path);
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
        .setup(|app| {
            app.state::<Windows>()
                .docs
                .lock()
                .unwrap()
                .insert("main".into(), None);
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                window
                    .state::<Windows>()
                    .docs
                    .lock()
                    .unwrap()
                    .remove(window.label());
            }
        })
        .invoke_handler(tauri::generate_handler![
            initial_file,
            set_window_doc,
            new_window,
            new_window_with,
            open_path,
            render_markdown,
            save_file,
            pick_open,
            pick_save,
            reveal_in_explorer,
            shell_status,
            shell_register,
            open_default_apps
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
    fn sem_prefixo_verbatim() {
        assert_eq!(
            strip_verbatim(PathBuf::from(r"\\?\C:\docs\a.md")),
            PathBuf::from(r"C:\docs\a.md")
        );
    }
}
