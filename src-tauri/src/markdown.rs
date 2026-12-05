//! Conversão de Markdown para HTML seguro.

use pulldown_cmark::{html, Options, Parser};

/// Converte Markdown (com tabelas, tarefas, notas de rodapé e riscado)
/// em HTML e limpa qualquer HTML perigoso que venha no arquivo.
pub fn render(src: &str) -> String {
    let mut opts = Options::empty();
    opts.insert(Options::ENABLE_TABLES);
    opts.insert(Options::ENABLE_FOOTNOTES);
    opts.insert(Options::ENABLE_STRIKETHROUGH);
    opts.insert(Options::ENABLE_TASKLISTS);

    let parser = Parser::new_ext(src, opts);
    let mut out = String::with_capacity(src.len() * 3 / 2 + 64);
    html::push_html(&mut out, parser);
    sanitize(&out)
}

fn sanitize(raw: &str) -> String {
    ammonia::Builder::default()
        .add_tags(&["input"])
        .add_tag_attributes("input", &["type", "checked", "disabled"])
        .add_tag_attributes("th", &["style"])
        .add_tag_attributes("td", &["style"])
        .add_generic_attributes(&["id", "class"])
        .clean(raw)
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::render;

    #[test]
    fn titulos_e_tabelas() {
        let html = render("# Olá\n\n| a | b |\n|---|--:|\n| 1 | 2 |\n");
        assert!(html.contains("<h1>Olá</h1>"));
        assert!(html.contains("<table>"));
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
    }
}
