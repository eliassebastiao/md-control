//! Conversão de Markdown para HTML seguro.
//!
//! Além do CommonMark com as extensões do GitHub (tabelas, tarefas, notas,
//! riscado), acrescenta:
//! - `data-line="N"` em cada bloco de topo, para a rolagem sincronizada e o sumário
//! - alertas do GitHub (`> [!NOTE]`) com título em português
//! - fórmulas `$...$` e `$$...$$` (desenhadas no JS com o KaTeX)
//! - front matter YAML como uma tabela discreta
//! - cores nos blocos de código (syntect, com classes CSS `hl-*`)

use pulldown_cmark::{
    html, BlockQuoteKind, CodeBlockKind, Event, MetadataBlockKind, Options, Parser, Tag, TagEnd,
};
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use syntect::html::{ClassStyle, ClassedHTMLGenerator};
use syntect::parsing::{SyntaxReference, SyntaxSet};
use syntect::util::LinesWithEndings;

/// Marcadores internos que levam o número da linha até ao HTML final.
const MARK_START: char = '\u{E000}';
const MARK_END: char = '\u{E001}';

/// Converte Markdown em HTML e limpa qualquer HTML perigoso que venha no arquivo.
pub fn render(src: &str) -> String {
    let mut opts = Options::empty();
    opts.insert(Options::ENABLE_TABLES);
    opts.insert(Options::ENABLE_FOOTNOTES);
    opts.insert(Options::ENABLE_STRIKETHROUGH);
    opts.insert(Options::ENABLE_TASKLISTS);
    opts.insert(Options::ENABLE_GFM);
    opts.insert(Options::ENABLE_MATH);
    opts.insert(Options::ENABLE_YAML_STYLE_METADATA_BLOCKS);

    let starts = line_starts(src);
    let line_of = |offset: usize| starts.partition_point(|&s| s <= offset);

    let mut events: Vec<Event> = Vec::new();
    let mut depth = 0usize;
    // Bloco de código a ser juntado: (língua, texto)
    let mut code: Option<(String, String)> = None;
    // Front matter a ser juntado
    let mut meta: Option<String> = None;

    for (ev, range) in Parser::new_ext(src, opts).into_offset_iter() {
        if let Some((_, text)) = code.as_mut() {
            match ev {
                Event::Text(t) => text.push_str(&t),
                Event::End(TagEnd::CodeBlock) => {
                    let (lang, text) = code.take().unwrap();
                    events.push(Event::Html(code_block(&lang, &text).into()));
                    depth -= 1;
                }
                _ => {}
            }
            continue;
        }
        if let Some(text) = meta.as_mut() {
            match ev {
                Event::Text(t) => text.push_str(&t),
                Event::End(TagEnd::MetadataBlock(_)) => {
                    let text = meta.take().unwrap();
                    events.push(Event::Html(front_matter(&text).into()));
                    depth -= 1;
                }
                _ => {}
            }
            continue;
        }

        // Blocos de topo: marca a linha onde começam
        let top_level = depth == 0 && matches!(ev, Event::Start(_) | Event::Rule);
        if top_level {
            let n = line_of(range.start);
            events.push(Event::Html(format!("{MARK_START}{n}{MARK_END}").into()));
        }

        match ev {
            Event::Start(Tag::CodeBlock(kind)) => {
                depth += 1;
                let lang = match kind {
                    CodeBlockKind::Fenced(info) => info
                        .split(|c: char| c.is_whitespace() || c == ',' || c == '{')
                        .next()
                        .unwrap_or("")
                        .to_string(),
                    CodeBlockKind::Indented => String::new(),
                };
                code = Some((lang, String::new()));
            }
            Event::Start(Tag::MetadataBlock(MetadataBlockKind::YamlStyle)) => {
                depth += 1;
                meta = Some(String::new());
            }
            Event::Start(Tag::BlockQuote(Some(kind))) => {
                depth += 1;
                let (class, title) = alert(kind);
                events.push(Event::Html(
                    format!(
                        "<blockquote class=\"alert alert-{class}\">\n<p class=\"alert-title\">{title}</p>\n"
                    )
                    .into(),
                ));
            }
            Event::End(TagEnd::BlockQuote(Some(_))) => {
                depth -= 1;
                events.push(Event::Html("</blockquote>\n".into()));
            }
            Event::InlineMath(tex) => events.push(Event::InlineHtml(
                format!("<span class=\"math-inline\">{}</span>", escape(&tex)).into(),
            )),
            Event::DisplayMath(tex) => events.push(Event::InlineHtml(
                format!("<span class=\"math-display\">{}</span>", escape(&tex)).into(),
            )),
            Event::Start(t) => {
                depth += 1;
                events.push(Event::Start(t));
            }
            Event::End(t) => {
                depth = depth.saturating_sub(1);
                events.push(Event::End(t));
            }
            other => events.push(other),
        }
    }

    let mut out = String::with_capacity(src.len() * 3 / 2 + 64);
    html::push_html(&mut out, events.into_iter());
    let out = table_align_classes(&out);
    let out = inject_lines(&out);
    sanitize(&out)
}

fn sanitize(raw: &str) -> String {
    ammonia::Builder::default()
        .add_tags(&["input"])
        .add_tag_attributes("input", &["type", "checked", "disabled"])
        .add_generic_attributes(&["id", "class", "data-line"])
        .clean(raw)
        .to_string()
}

/// Início (em bytes) de cada linha do texto.
fn line_starts(src: &str) -> Vec<usize> {
    std::iter::once(0)
        .chain(src.match_indices('\n').map(|(i, _)| i + 1))
        .collect()
}

/// Troca cada marcador `\u{E000}N\u{E001}` por `data-line="N"` na tag seguinte.
fn inject_lines(html: &str) -> String {
    let mut out = String::with_capacity(html.len() + html.len() / 16);
    let mut rest = html;
    while let Some(i) = rest.find(MARK_START) {
        out.push_str(&rest[..i]);
        let after = &rest[i + MARK_START.len_utf8()..];
        let Some(j) = after.find(MARK_END) else {
            rest = after;
            continue;
        };
        let num = &after[..j];
        rest = &after[j + MARK_END.len_utf8()..];
        if num.is_empty() || !num.bytes().all(|b| b.is_ascii_digit()) {
            continue;
        }
        // Salta espaços e quebras de linha até à tag
        let ws = rest.len() - rest.trim_start().len();
        out.push_str(&rest[..ws]);
        rest = &rest[ws..];
        let bytes = rest.as_bytes();
        if bytes.len() > 1 && bytes[0] == b'<' && bytes[1].is_ascii_alphabetic() {
            let name_end = rest[1..]
                .find(|c: char| !c.is_ascii_alphanumeric())
                .map(|k| k + 1)
                .unwrap_or(rest.len());
            out.push_str(&rest[..name_end]);
            out.push_str(" data-line=\"");
            out.push_str(num);
            out.push('"');
            rest = &rest[name_end..];
        }
    }
    out.push_str(rest);
    out
}

/// O pulldown-cmark alinha as colunas com `style`; usamos classes, para não
/// ter de permitir `style` no HTML.
fn table_align_classes(html: &str) -> String {
    html.replace(" style=\"text-align: left\"", " class=\"align-left\"")
        .replace(" style=\"text-align: center\"", " class=\"align-center\"")
        .replace(" style=\"text-align: right\"", " class=\"align-right\"")
}

fn escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            _ => out.push(c),
        }
    }
    out
}

fn alert(kind: BlockQuoteKind) -> (&'static str, &'static str) {
    match kind {
        BlockQuoteKind::Note => ("note", "Nota"),
        BlockQuoteKind::Tip => ("tip", "Dica"),
        BlockQuoteKind::Important => ("important", "Importante"),
        BlockQuoteKind::Warning => ("warning", "Aviso"),
        BlockQuoteKind::Caution => ("caution", "Cuidado"),
    }
}

/* ---------- Front matter ---------- */

/// Lê pares `chave: valor` simples (com listas `- item` por baixo de uma chave)
/// e escreve uma tabela. Sem pares, não escreve nada.
fn front_matter(yaml: &str) -> String {
    let mut pairs: Vec<(String, String)> = Vec::new();
    for line in yaml.lines() {
        if line.trim().is_empty() || line.trim_start().starts_with('#') {
            continue;
        }
        let indented = line.starts_with(' ') || line.starts_with('\t');
        let t = line.trim();
        if indented || t.starts_with("- ") {
            // Continuação da chave anterior (lista ou texto em várias linhas)
            if let Some((_, v)) = pairs.last_mut() {
                let item = t.strip_prefix("- ").unwrap_or(t);
                if !v.is_empty() {
                    v.push_str(", ");
                }
                v.push_str(unquote(item));
            }
            continue;
        }
        if let Some((k, v)) = t.split_once(':') {
            let v = v.trim();
            let v = match v {
                "|" | ">" | "|-" | ">-" => "",
                _ => v,
            };
            let v = v
                .strip_prefix('[')
                .and_then(|x| x.strip_suffix(']'))
                .map(|x| {
                    x.split(',')
                        .map(|s| unquote(s.trim()))
                        .collect::<Vec<_>>()
                        .join(", ")
                })
                .unwrap_or_else(|| unquote(v).to_string());
            pairs.push((k.trim().to_string(), v));
        }
    }
    if pairs.is_empty() {
        return String::new();
    }
    let mut out = String::from("<table class=\"front-matter\"><tbody>\n");
    for (k, v) in pairs {
        out.push_str(&format!(
            "<tr><th>{}</th><td>{}</td></tr>\n",
            escape(&k),
            escape(&v)
        ));
    }
    out.push_str("</tbody></table>\n");
    out
}

fn unquote(s: &str) -> &str {
    let s = s.trim();
    for q in ['"', '\''] {
        if s.len() >= 2 && s.starts_with(q) && s.ends_with(q) {
            return &s[1..s.len() - 1];
        }
    }
    s
}

/* ---------- Cores nos blocos de código ---------- */

fn syntaxes() -> &'static SyntaxSet {
    static SET: OnceLock<SyntaxSet> = OnceLock::new();
    // As línguas do syntect mais as do two-face (TOML, TypeScript, PowerShell...)
    SET.get_or_init(two_face::syntax::extra_newlines)
}

/// Nomes que as pessoas usam nos blocos e que o syntect não reconhece sozinho.
fn alias(lang: &str) -> &str {
    match lang {
        "shell" | "console" | "terminal" | "zsh" => "bash",
        "pwsh" | "ps" => "powershell",
        "cmd" | "bat" => "batch file",
        "jsonc" | "json5" => "json",
        "jsx" | "mjs" | "cjs" => "js",
        "tsx" | "mts" => "ts",
        "yml" => "yaml",
        "c++" => "cpp",
        "c#" | "csharp" => "cs",
        "golang" => "go",
        "dockerfile" | "docker" => "Dockerfile",
        "html5" | "xhtml" => "html",
        "text" | "plain" | "txt" | "plaintext" => "",
        other => other,
    }
}

fn find_syntax(lang: &str) -> Option<&'static SyntaxReference> {
    let lang = lang.trim().to_ascii_lowercase();
    let lang = alias(&lang);
    if lang.is_empty() {
        return None;
    }
    let ss = syntaxes();
    ss.find_syntax_by_token(lang)
        .or_else(|| ss.find_syntax_by_name(lang))
        .filter(|s| s.name != "Plain Text")
}

fn code_block(lang: &str, text: &str) -> String {
    let class = if lang.is_empty() {
        String::new()
    } else {
        format!(" class=\"language-{}\"", escape(&lang.to_ascii_lowercase()))
    };
    // Mermaid e línguas desconhecidas ficam sem cores
    let body = if lang.eq_ignore_ascii_case("mermaid") {
        escape(text)
    } else {
        highlight_cached(lang, text).unwrap_or_else(|| escape(text))
    };
    format!("<pre><code{class}>{body}</code></pre>\n")
}

/// Guarda os blocos já coloridos: ao escrever, só o bloco alterado é refeito.
fn highlight_cached(lang: &str, text: &str) -> Option<String> {
    static CACHE: OnceLock<Mutex<HashMap<(String, String), String>>> = OnceLock::new();
    let syntax = find_syntax(lang)?;
    let cache = CACHE.get_or_init(Default::default);
    let key = (syntax.name.clone(), text.to_string());
    if let Some(h) = cache.lock().ok()?.get(&key) {
        return Some(h.clone());
    }
    let h = highlight(syntax, text)?;
    if let Ok(mut c) = cache.lock() {
        if c.len() > 400 {
            c.clear();
        }
        c.insert(key, h.clone());
    }
    Some(h)
}

fn highlight(syntax: &SyntaxReference, text: &str) -> Option<String> {
    // Blocos enormes ficam sem cores, para a pré-visualização não ficar lenta
    if text.len() > 200_000 {
        return None;
    }
    let mut gen = ClassedHTMLGenerator::new_with_class_style(
        syntax,
        syntaxes(),
        ClassStyle::SpacedPrefixed { prefix: "hl-" },
    );
    for line in LinesWithEndings::from(text) {
        gen.parse_html_for_line_which_includes_newline(line).ok()?;
    }
    Some(gen.finalize())
}

#[cfg(test)]
mod tests {
    use super::render;

    #[test]
    fn titulos_e_tabelas() {
        let html = render("# Olá\n\n| a | b |\n|---|--:|\n| 1 | 2 |\n");
        assert!(html.contains("<h1 data-line=\"1\">Olá</h1>"), "{html}");
        assert!(html.contains("<table data-line=\"3\">"), "{html}");
        assert!(html.contains("class=\"align-right\""), "{html}");
        assert!(!html.contains("style="), "{html}");
    }

    #[test]
    fn tarefas() {
        let html = render("- [x] feito\n- [ ] por fazer\n");
        assert!(html.contains("type=\"checkbox\""));
    }

    #[test]
    fn remove_scripts() {
        let html = render("<script>alert(1)</script>\n\ntexto");
        assert!(!html.contains("<script"));
        let html = render("<div onclick=\"x()\" style=\"color:red\">a</div>");
        assert!(
            !html.contains("onclick") && !html.contains("style"),
            "{html}"
        );
    }

    #[test]
    fn linhas_dos_blocos() {
        let html = render("Um\n\n\n## Dois\n\n- a\n- b\n\n---\n\n> c\n");
        assert!(html.contains("<p data-line=\"1\">"), "{html}");
        assert!(html.contains("<h2 data-line=\"4\">"), "{html}");
        assert!(html.contains("<ul data-line=\"6\">"), "{html}");
        assert!(html.contains("<hr data-line=\"9\""), "{html}");
        assert!(html.contains("<blockquote data-line=\"11\">"), "{html}");
        // Só os blocos de topo
        assert!(!html.contains("<li data-line"), "{html}");
    }

    #[test]
    fn alertas() {
        let html = render("> [!WARNING]\n> Cuidado com isto\n\n> normal\n");
        assert!(html.contains("class=\"alert alert-warning\""), "{html}");
        assert!(
            html.contains("<p class=\"alert-title\">Aviso</p>"),
            "{html}"
        );
        assert!(html.contains("<blockquote data-line=\"4\">"), "{html}");
    }

    #[test]
    fn formulas() {
        let html = render("Área $x^2 < y$\n\n$$\n\\sum_i a_i\n$$\n");
        assert!(
            html.contains("<span class=\"math-inline\">x^2 &lt; y</span>"),
            "{html}"
        );
        assert!(html.contains("<span class=\"math-display\">"), "{html}");
    }

    #[test]
    fn front_matter() {
        let html = render(
            "---\ntitle: \"Plano\"\ntags: [a, b]\nautores:\n  - Ana\n  - Rui\n---\n\n# Texto\n",
        );
        assert!(
            html.contains("<table data-line=\"1\" class=\"front-matter\">"),
            "{html}"
        );
        assert!(html.contains("<th>title</th><td>Plano</td>"), "{html}");
        assert!(html.contains("<td>a, b</td>"), "{html}");
        assert!(html.contains("<td>Ana, Rui</td>"), "{html}");
        assert!(html.contains("<h1 data-line=\"9\">"), "{html}");
    }

    #[test]
    fn cores_no_codigo() {
        for lang in [
            "rust",
            "js",
            "ts",
            "json",
            "bash",
            "powershell",
            "python",
            "html",
            "css",
            "sql",
            "yaml",
            "toml",
        ] {
            let html = render(&format!("```{lang}\nlet x = \"a\"; // c\n```\n"));
            assert!(html.contains("class=\"hl-"), "{lang}: {html}");
            assert!(
                html.contains(&format!(
                    "<pre data-line=\"1\"><code class=\"language-{lang}\">"
                )),
                "{lang}: {html}"
            );
        }
        let html = render("```\nsem língua\n```\n");
        assert!(!html.contains("hl-"), "{html}");
        let html = render("```mermaid\ngraph TD; A-->B\n```\n");
        assert!(
            html.contains("language-mermaid") && !html.contains("hl-"),
            "{html}"
        );
    }

    #[test]
    fn documento_grande_e_rapido() {
        // 1000+ linhas: títulos, texto, listas, tabelas e código
        let mut src = String::new();
        for i in 0..100 {
            src.push_str(&format!(
                "## Secção {i}\n\nTexto **forte** e `código` com [link](a.md).\n\n- um\n- dois\n\n| a | b |\n|---|---|\n| {i} | x |\n\n```rust\nfn f{i}() -> u32 {{ {i} }}\n```\n"
            ));
        }
        assert!(src.lines().count() >= 1000);
        let t = std::time::Instant::now();
        render(&src);
        let first = t.elapsed();
        // Ao escrever, só um bloco muda: os outros vêm da memória das cores
        let src = src.replacen("Secção 50", "Secção cinquenta", 1);
        let t = std::time::Instant::now();
        render(&src);
        let again = t.elapsed();
        eprintln!("1000 linhas: primeira {first:?}, a escrever {again:?}");
        // Em modo debug é mais lento; em release fica muito abaixo
        assert!(
            again.as_millis() < 1500,
            "primeira {first:?}, segunda {again:?}"
        );
    }

    /// Gera o HTML do exemplo para o preview no navegador (tools/preview).
    /// Corre com: cargo test gera_exemplo_preview -- --ignored
    #[test]
    #[ignore]
    fn gera_exemplo_preview() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../tools/preview");
        let src = std::fs::read_to_string(dir.join("exemplo.md")).unwrap();
        let src = src.replace("\r\n", "\n");
        std::fs::write(dir.join("exemplo.html"), render(&src)).unwrap();
    }
}
