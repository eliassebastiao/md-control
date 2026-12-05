#!/usr/bin/env python3
"""Servidor do preview: serve a pasta do projecto e converte Markdown com o
renderizador REAL do programa (src-tauri/src/markdown.rs), para o modo Ler no
navegador ser igual ao do MD Control.

Uso (na raiz do repositório):
    python tools/preview/server.py            # http://127.0.0.1:8765/tools/preview/preview.html

Na primeira vez compila o exemplo `render` (cargo build --example render).
POST /render com o texto Markdown no corpo devolve o HTML.
"""
import http.server
import pathlib
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
TAURI = ROOT / "src-tauri"
EXE = TAURI / "target" / "debug" / "examples" / ("render.exe" if sys.platform == "win32" else "render")
PORT = 8765


def build():
    print("A compilar o renderizador real (cargo build --example render)...", flush=True)
    subprocess.run(["cargo", "build", "--example", "render"], cwd=TAURI, check=True)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        # Sem cache: cada recarga vê os arquivos novos
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_POST(self):
        if self.path != "/render":
            self.send_error(404)
            return
        src = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        try:
            html = subprocess.run([str(EXE)], input=src, capture_output=True, check=True, timeout=20).stdout
        except Exception as e:  # noqa: BLE001
            self.send_error(500, str(e))
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(html)))
        self.end_headers()
        self.wfile.write(html)


if __name__ == "__main__":
    # Compila sempre: o cargo só refaz o que mudou em markdown.rs
    build()
    server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Preview em http://127.0.0.1:{PORT}/tools/preview/preview.html", flush=True)
    server.serve_forever()
