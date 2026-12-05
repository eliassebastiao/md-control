//! Painel de arquivos e procura na pasta (Fase 4).
//!
//! Tudo o que mexe no disco a partir do painel: listar uma pasta, criar,
//! mudar o nome, mandar para a Reciclagem e procurar texto em todos os
//! arquivos Markdown de uma pasta.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

/// Extensões que o painel e a procura mostram.
pub const EXT: &[&str] = &["md", "markdown", "mdown", "mkd", "txt"];

/// Pastas que nunca aparecem no painel nem entram na procura.
const SKIP_DIRS: &[&str] = &["node_modules", ".git", "target"];

/// Arquivos maiores do que isto ficam de fora da procura.
const MAX_FILE: u64 = 2 * 1024 * 1024;

/// Resultados no máximo, para a procura não encher a memória.
const MAX_HITS: usize = 1000;

/// Caracteres de texto à volta de cada resultado.
const CONTEXT: usize = 80;

#[derive(Serialize, Debug)]
pub struct Entry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
}

#[derive(Serialize, Debug)]
pub struct Hit {
    pub path: String,
    /// Caminho relativo à pasta da procura, para agrupar e mostrar.
    pub rel: String,
    /// Linha, a contar de 1.
    pub line: u32,
    /// Coluna na linha, em caracteres, a contar de 0.
    pub col: u32,
    /// Onde o resultado começa dentro de `text`, em caracteres.
    pub at: u32,
    /// Comprimento do resultado em caracteres.
    pub len: u32,
    /// A linha (ou o pedaço dela à volta do resultado).
    pub text: String,
}

#[derive(Serialize, Debug, Default)]
pub struct Search {
    pub hits: Vec<Hit>,
    /// Arquivos com pelo menos um resultado.
    pub files: u32,
    /// Chegou ao limite de resultados.
    pub truncated: bool,
}

fn has_ext(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| EXT.iter().any(|x| x.eq_ignore_ascii_case(e)))
}

fn skip_dir(name: &str) -> bool {
    name.starts_with('.') || SKIP_DIRS.iter().any(|d| d.eq_ignore_ascii_case(name))
}

/// Pastas e arquivos Markdown de uma pasta: pastas primeiro, por ordem alfabética.
pub fn list_dir(dir: &Path) -> Result<Vec<Entry>, String> {
    let rd = fs::read_dir(dir).map_err(|e| format!("Não foi possível abrir a pasta: {e}"))?;
    let mut out: Vec<Entry> = rd
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            let path = e.path();
            let is_dir = e.file_type().ok()?.is_dir() || path.is_dir();
            let keep = if is_dir {
                !skip_dir(&name)
            } else {
                !name.starts_with('.') && has_ext(&path)
            };
            keep.then(|| Entry {
                name,
                path: path.to_string_lossy().into_owned(),
                is_dir,
            })
        })
        .collect();
    out.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(out)
}

/// Verifica um nome de arquivo ou pasta segundo as regras do Windows.
fn check_name(name: &str) -> Result<&str, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("O nome não pode ficar vazio".into());
    }
    if let Some(c) = name.chars().find(|c| {
        matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control()
    }) {
        return Err(format!("O nome não pode ter o carácter {c}"));
    }
    if name.ends_with('.') {
        return Err("O nome não pode acabar em ponto".into());
    }
    if name == "." || name == ".." {
        return Err("Esse nome não é válido".into());
    }
    let stem = name.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || ((stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.len() == 4
            && stem.as_bytes()[3].is_ascii_digit());
    if reserved {
        return Err(format!("O Windows reserva o nome {stem}"));
    }
    Ok(name)
}

/// Cria um arquivo vazio. Sem extensão, junta `.md`.
pub fn create_file(dir: &Path, name: &str) -> Result<PathBuf, String> {
    let name = check_name(name)?;
    let mut path = dir.join(name);
    if !has_ext(&path) {
        path = dir.join(format!("{name}.md"));
    }
    fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|e| match e.kind() {
            std::io::ErrorKind::AlreadyExists => "Já existe um arquivo com esse nome".to_string(),
            _ => format!("Não foi possível criar o arquivo: {e}"),
        })?;
    Ok(path)
}

pub fn create_dir(dir: &Path, name: &str) -> Result<PathBuf, String> {
    let name = check_name(name)?;
    let path = dir.join(name);
    fs::create_dir(&path).map_err(|e| match e.kind() {
        std::io::ErrorKind::AlreadyExists => "Já existe uma pasta com esse nome".to_string(),
        _ => format!("Não foi possível criar a pasta: {e}"),
    })?;
    Ok(path)
}

/// Muda o nome sem mudar de pasta. Devolve o caminho novo.
pub fn rename_path(path: &Path, new_name: &str) -> Result<PathBuf, String> {
    let new_name = check_name(new_name)?;
    let parent = path
        .parent()
        .ok_or_else(|| "Não é possível mudar o nome desta pasta".to_string())?;
    let target = parent.join(new_name);
    let old_name = path.file_name().map(|n| n.to_string_lossy().into_owned());
    // Mudar só maiúsculas e minúsculas é permitido: no Windows é o mesmo arquivo.
    let same = old_name.is_some_and(|o| o.eq_ignore_ascii_case(new_name));
    if target.exists() && !same {
        return Err("Já existe um arquivo ou pasta com esse nome".into());
    }
    fs::rename(path, &target).map_err(|e| format!("Não foi possível mudar o nome: {e}"))?;
    Ok(target)
}

/// Move um arquivo ou pasta para outra pasta, com o mesmo nome.
pub fn move_path(path: &Path, dir: &Path) -> Result<PathBuf, String> {
    let name = path
        .file_name()
        .ok_or_else(|| "Não é possível mover esta pasta".to_string())?;
    if !path.exists() {
        return Err("O arquivo já não existe".into());
    }
    if !dir.is_dir() {
        return Err("A pasta de destino não existe".into());
    }
    if dir.starts_with(path) {
        return Err("Não é possível mover uma pasta para dentro dela própria".into());
    }
    let target = dir.join(name);
    if target.exists() {
        return Err("Já existe um arquivo ou pasta com esse nome no destino".into());
    }
    fs::rename(path, &target).map_err(|e| format!("Não foi possível mover: {e}"))?;
    Ok(target)
}

/// Manda para a Reciclagem (não apaga de vez).
pub fn trash_path(path: &Path) -> Result<(), String> {
    if !path.exists() {
        return Err("O arquivo já não existe".into());
    }
    trash::delete(path).map_err(|e| format!("Não foi possível mandar para a Reciclagem: {e}"))
}

/// Compara caracteres sem ligar a maiúsculas, mantendo as posições.
fn fold(c: char, case: bool) -> char {
    if case {
        c
    } else {
        c.to_lowercase().next().unwrap_or(c)
    }
}

/// Posições (em caracteres) de cada ocorrência de `q` em `line`.
fn find_all(line: &[char], q: &[char], case: bool) -> Vec<usize> {
    let mut out = Vec::new();
    if q.is_empty() || q.len() > line.len() {
        return out;
    }
    let mut i = 0;
    while i + q.len() <= line.len() {
        if (0..q.len()).all(|k| fold(line[i + k], case) == q[k]) {
            out.push(i);
            i += q.len();
        } else {
            i += 1;
        }
    }
    out
}

/// O pedaço da linha à volta do resultado, sem espaços no início.
fn snippet(line: &[char], col: usize, len: usize) -> (String, usize) {
    let lead = line
        .iter()
        .take_while(|c| c.is_whitespace())
        .count()
        .min(col);
    let mut start = lead;
    if col > start + CONTEXT {
        start = col - CONTEXT / 2;
    }
    let end = (col + len + CONTEXT).min(line.len());
    let mut text: String = line[start..end].iter().collect();
    let mut at = col - start;
    if start > lead {
        text.insert(0, '…');
        at += 1;
    }
    if end < line.len() {
        text.push('…');
    }
    (text.trim_end().to_string(), at)
}

/// Procura `query` em todos os arquivos Markdown da pasta, respeitando o `.gitignore`.
pub fn search_dir(root: &Path, query: &str, case: bool) -> Result<Search, String> {
    let mut res = Search::default();
    if query.is_empty() {
        return Ok(res);
    }
    if !root.is_dir() {
        return Err("A pasta já não existe".into());
    }
    let q: Vec<char> = query.chars().map(|c| fold(c, case)).collect();
    let walker = ignore::WalkBuilder::new(root)
        .hidden(true)
        .git_ignore(true)
        .git_exclude(true)
        .require_git(false)
        .filter_entry(|e| {
            e.depth() == 0
                || !e.file_type().is_some_and(|t| t.is_dir())
                || !skip_dir(&e.file_name().to_string_lossy())
        })
        .sort_by_file_name(|a, b| a.to_ascii_lowercase().cmp(&b.to_ascii_lowercase()))
        .build();

    for entry in walker.filter_map(|e| e.ok()) {
        let path = entry.path();
        if !entry.file_type().is_some_and(|t| t.is_file()) || !has_ext(path) {
            continue;
        }
        if entry.metadata().map(|m| m.len() > MAX_FILE).unwrap_or(true) {
            continue;
        }
        let Ok(bytes) = fs::read(path) else { continue };
        if bytes.contains(&0) {
            continue;
        }
        let text = String::from_utf8_lossy(&bytes);
        let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
        let rel = path
            .strip_prefix(root)
            .unwrap_or(path)
            .to_string_lossy()
            .into_owned();
        let mut found = false;
        for (n, line) in text.lines().enumerate() {
            let chars: Vec<char> = line.chars().collect();
            for col in find_all(&chars, &q, case) {
                if res.hits.len() >= MAX_HITS {
                    res.truncated = true;
                    return Ok(res);
                }
                let (snip, at) = snippet(&chars, col, q.len());
                res.hits.push(Hit {
                    path: path.to_string_lossy().into_owned(),
                    rel: rel.clone(),
                    line: n as u32 + 1,
                    col: col as u32,
                    at: at as u32,
                    len: q.len() as u32,
                    text: snip,
                });
                found = true;
            }
        }
        if found {
            res.files += 1;
        }
    }
    Ok(res)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("mdc-pastas-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn lista_so_markdown_e_pastas() {
        let d = temp("lista");
        fs::create_dir(d.join("b-pasta")).unwrap();
        fs::create_dir(d.join("node_modules")).unwrap();
        fs::create_dir(d.join(".git")).unwrap();
        fs::write(d.join("Zeta.md"), "").unwrap();
        fs::write(d.join("alfa.txt"), "").unwrap();
        fs::write(d.join("foto.png"), "").unwrap();
        fs::write(d.join(".oculto.md"), "").unwrap();
        let names: Vec<String> = list_dir(&d).unwrap().into_iter().map(|e| e.name).collect();
        assert_eq!(names, ["b-pasta", "alfa.txt", "Zeta.md"]);
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn nomes_validos() {
        assert!(check_name("").is_err());
        assert!(check_name("a/b").is_err());
        assert!(check_name("a:b").is_err());
        assert!(check_name("nota.").is_err());
        assert!(check_name("CON").is_err());
        assert!(check_name("com1.md").is_err());
        assert!(check_name("..").is_err());
        assert_eq!(
            check_name("  Notas de Março.md ").unwrap(),
            "Notas de Março.md"
        );
        assert!(check_name("computador.md").is_ok());
    }

    #[test]
    fn criar_e_mudar_o_nome() {
        let d = temp("criar");
        let f = create_file(&d, "nota").unwrap();
        assert_eq!(f, d.join("nota.md"));
        assert!(create_file(&d, "nota.md").is_err());
        let p = create_dir(&d, "pasta").unwrap();
        assert!(p.is_dir());
        assert!(create_dir(&d, "pasta").is_err());
        let g = rename_path(&f, "outra.md").unwrap();
        assert!(g.exists() && !f.exists());
        // Só maiúsculas: permitido.
        let h = rename_path(&g, "Outra.md").unwrap();
        assert!(h.exists());
        fs::write(d.join("x.md"), "").unwrap();
        assert!(rename_path(&h, "x.md").is_err());
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn procura_na_pasta() {
        let d = temp("procura");
        fs::create_dir(d.join("sub")).unwrap();
        fs::create_dir(d.join("node_modules")).unwrap();
        fs::write(
            d.join("a.md"),
            "Olá Mundo\nnada\n  o mundo é grande, mundo\n",
        )
        .unwrap();
        fs::write(d.join("sub").join("b.markdown"), "\u{feff}MUNDO").unwrap();
        fs::write(d.join("node_modules").join("c.md"), "mundo").unwrap();
        fs::write(d.join("d.png"), "mundo").unwrap();
        fs::write(d.join("ignorado.md"), "mundo").unwrap();
        fs::write(d.join(".gitignore"), "ignorado.md\n").unwrap();

        let r = search_dir(&d, "mundo", false).unwrap();
        assert_eq!(r.files, 2);
        assert_eq!(r.hits.len(), 4);
        assert!(!r.truncated);
        let h = &r.hits[1];
        assert_eq!((h.line, h.col, h.at, h.len), (3, 4, 2, 5));
        assert_eq!(h.text, "o mundo é grande, mundo");
        assert_eq!(
            r.hits[3].rel,
            Path::new("sub").join("b.markdown").to_string_lossy()
        );
        assert_eq!((r.hits[2].col, r.hits[2].at), (20, 18));
        assert_eq!(r.hits[3].col, 0);

        let r = search_dir(&d, "Mundo", true).unwrap();
        assert_eq!(r.hits.len(), 1);
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn pedaco_de_linha_comprida() {
        let line: Vec<char> = format!("{}alvo{}", "x".repeat(300), "y".repeat(300))
            .chars()
            .collect();
        let (s, at) = snippet(&line, 300, 4);
        assert!(s.starts_with('…') && s.ends_with('…'));
        assert_eq!(s.chars().skip(at).take(4).collect::<String>(), "alvo");
    }

    #[test]
    fn limite_de_resultados() {
        let d = temp("limite");
        fs::write(d.join("a.md"), "a ".repeat(MAX_HITS + 50)).unwrap();
        let r = search_dir(&d, "a", false).unwrap();
        assert_eq!(r.hits.len(), MAX_HITS);
        assert!(r.truncated);
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn move_para_outra_pasta() {
        let dir = temp("mover");
        let a = dir.join("a.md");
        fs::write(&a, "x").unwrap();
        let sub = dir.join("sub");
        fs::create_dir(&sub).unwrap();
        let moved = move_path(&a, &sub).unwrap();
        assert_eq!(moved, sub.join("a.md"));
        assert!(!a.exists());
        assert!(move_path(&sub, &sub).is_err());
        fs::write(&a, "y").unwrap();
        assert!(move_path(&a, &sub).is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}
