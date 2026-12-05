#!/usr/bin/env python3
"""Capturas da interface (claro, escuro, modos). Precisa de: pip install playwright && playwright install chromium
Uso: python3 tools/preview/shots.py [pasta-de-saida]"""
import pathlib
import sys
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else HERE / "shots")
OUT.mkdir(parents=True, exist_ok=True)
URL = (HERE / "preview.html").as_uri()

CASES = [
    ("ler-claro", "", "light", "read"),
    ("codigo-escuro", "", "dark", "code"),
    ("lado-a-lado-claro", "", "light", "split"),
    ("vazio-escuro", "#empty", "dark", "read"),
]

errors = []
with sync_playwright() as p:
    browser = p.chromium.launch()
    for name, hash_, theme, mode in CASES:
        page = browser.new_page(viewport={"width": 1180, "height": 800})
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(URL + hash_)
        page.evaluate(f"localStorage.clear();localStorage.setItem('theme','\"{theme}\"');localStorage.setItem('mode','\"{mode}\"')")
        page.reload()
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUT / f"{name}.png"))
        page.close()
    browser.close()

print("Capturas em", OUT)
print("Erros:", errors or "nenhum")
