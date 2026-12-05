#!/usr/bin/env python3
"""Gera preview.html: a interface do MD Control num navegador, sem Tauri.

Uso (na raiz do repositório):
    python3 tools/preview/build.py            # cria tools/preview/preview.html
    python3 tools/preview/shots.py            # tira capturas (precisa de Playwright)

O mock em mock.js imita os comandos Rust (window.__TAURI__.core.invoke).
render_markdown usa o renderizador real do programa através de server.py
(python tools/preview/server.py). Sem o server.py, usa o HTML pré-gerado de
exemplo.md e, para outros textos, uma conversão mínima com um aviso: essa
conversão NÃO mostra como o programa lê o Markdown.
Isto serve para ver o design e testar a lógica da interface; não substitui
compilar e testar no Windows.
"""
import json
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
UI = ROOT / "ui"

sample = (HERE / "exemplo.md").read_text(encoding="utf-8")
rendered = HERE / "exemplo.html"
if rendered.exists() and rendered.stat().st_mtime >= (HERE / "exemplo.md").stat().st_mtime:
    # HTML do renderizador real: cd src-tauri && cargo test gera_exemplo_preview -- --ignored
    html = rendered.read_text(encoding="utf-8")
else:
    try:
        import markdown  # pip install markdown
        html = markdown.markdown(sample, extensions=["tables", "fenced_code", "footnotes"])
        html = html.replace("<li>[x] ", '<li><input type="checkbox" checked=""> ').replace(
            "<li>[ ] ", '<li><input type="checkbox"> ')
    except ImportError:
        html = ""

page = (UI / "index.html").read_text(encoding="utf-8")
page = page.replace('href="styles.css"', 'href="../../ui/styles.css"')
for img in ("logo-preto.png", "logo-branco.png"):
    page = page.replace(f'src="{img}"', f'src="../../ui/{img}"')
inject = (
    "<script>window.__MOCK_SRC=" + json.dumps(sample) + ";window.__MOCK_HTML=" + json.dumps(html) + ";</script>\n"
    '<script src="mock.js"></script>\n<script src="../../ui/app.js"></script>'
)
page = page.replace('<script src="app.js"></script>', inject)
# Os outros scripts da interface (leitura.js, ...) e as bibliotecas em ui/vendor
page = re.sub(r'<script src="(?!\.\./|mock)([^"]+)"></script>', r'<script src="../../ui/\1"></script>', page)
(HERE / "preview.html").write_text(page, encoding="utf-8")
print("Criado", HERE / "preview.html")
