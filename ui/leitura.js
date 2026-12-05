/* MD Control — leitura rica (Fase 3)
   Sumário, letra e largura de leitura, imprimir, exportar HTML,
   botão copiar nos blocos de código, fórmulas (KaTeX) e diagramas (Mermaid).
   Usa o estado e as funções de app.js (carregado antes). */
"use strict";

/* ---------- Sumário ---------- */

const toc = {
  el: $("toc"),
  list: $("tocList"),
  btn: $("btnToc"),
  on: store.get("toc", true),
  items: [],          // [{ level, text, line }]
  active: -1,
  timer: 0,
};

const plainHeading = (s) => s
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
  .replace(/<[^>]+>/g, "")
  .replace(/[`*_~]/g, "")
  .trim();

/** Títulos H1–H3 do texto, ignorando blocos de código e o front matter. */
function parseHeadings(text) {
  const lines = text.split("\n");
  const out = [];
  let fence = null;
  let i = 0;
  if (/^---\s*$/.test(lines[0] || "")) {
    for (i = 1; i < lines.length && !/^(---|\.\.\.)\s*$/.test(lines[i]); i++);
    i++;
  }
  for (; i < lines.length; i++) {
    const line = lines[i];
    const f = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) fence = null;
      continue;
    }
    if (f) { fence = f[1]; continue; }
    const m = line.match(/^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/);
    if (m) {
      if (m[1].length <= 3) out.push({ level: m[1].length, text: plainHeading(m[2]), line: i + 1 });
      continue;
    }
    // Títulos sublinhados (=== ou ---) debaixo de uma linha de texto
    const next = lines[i + 1];
    if (next !== undefined && line.trim() && !/^\s*([-*+>|]|\d+[.)])\s/.test(line) && !/^\s{4}/.test(line)) {
      const s = next.match(/^\s{0,3}(=+|-+)\s*$/);
      if (s && (i === 0 || !lines[i - 1].trim() || out.length)) {
        out.push({ level: s[1][0] === "=" ? 1 : 2, text: plainHeading(line), line: i + 1 });
        i++;
      }
    }
  }
  return out;
}

function drawToc() {
  const t = cur();
  toc.items = t ? parseHeadings(ui.src.value) : [];
  toc.active = -1;
  if (!toc.items.length) {
    const p = document.createElement("p");
    p.className = "toc-none";
    p.textContent = "Sem títulos";
    toc.list.replaceChildren(p);
    return;
  }
  toc.list.replaceChildren(...toc.items.map((h, i) => {
    const b = document.createElement("button");
    b.className = `toc-item lvl-${h.level}`;
    b.textContent = h.text || "Sem nome";
    b.title = h.text;
    b.dataset.i = i;
    return b;
  }));
  markToc();
}

function scheduleToc() {
  clearTimeout(toc.timer);
  toc.timer = setTimeout(drawToc, 250);
}

/** Elemento do título na pré-visualização (pela linha; senão pela ordem). */
function headingEl(i) {
  const h = toc.items[i];
  const byLine = ui.doc.querySelector(`[data-line="${h.line}"]`);
  if (byLine && /^H[1-6]$/.test(byLine.tagName)) return byLine;
  return ui.doc.querySelectorAll("h1, h2, h3")[i] || null;
}

/** Marca o título que está no topo da área visível. */
function markToc() {
  if (!toc.on || !toc.items.length) return;
  let idx = -1;
  const atEnd = (el) => el.scrollTop > 0 && el.scrollTop >= el.scrollHeight - el.clientHeight - 4;
  if (state.mode === "code") {
    const top = editorLineAtY(ui.src.scrollTop + PAD) + 1;
    for (let i = 0; i < toc.items.length && toc.items[i].line <= top; i++) idx = i;
  } else if (atEnd(ui.preview)) {
    // No fim do documento os últimos títulos nunca chegam ao topo
    idx = toc.items.length - 1;
  } else {
    const limit = ui.preview.getBoundingClientRect().top + 80;
    for (let i = 0; i < toc.items.length; i++) {
      const el = headingEl(i);
      if (!el) continue;
      if (el.getBoundingClientRect().top <= limit) idx = i; else break;
    }
  }
  if (idx === -1 && toc.items.length) idx = 0;
  if (idx === toc.active) return;
  toc.active = idx;
  for (const b of toc.list.children) b.classList.toggle("on", Number(b.dataset.i) === idx);
  toc.list.children[idx]?.scrollIntoView?.({ block: "nearest" });
}

let tocFrame = 0;
function scheduleMark() {
  cancelAnimationFrame(tocFrame);
  tocFrame = requestAnimationFrame(markToc);
}

toc.list.addEventListener("click", (e) => {
  const b = e.target.closest(".toc-item");
  if (!b) return;
  const i = Number(b.dataset.i), h = toc.items[i];
  if (state.mode === "code") {
    // Leva o cursor ao título
    const v = ui.src.value;
    let pos = 0;
    for (let n = 1; n < h.line; n++) pos = v.indexOf("\n", pos) + 1;
    ui.src.focus({ preventScroll: true });
    ui.src.setSelectionRange(pos, pos);
    ui.src.scrollTop = Math.max(0, editorYOfLine(h.line) - PAD - 8);
    markCaretLine();
    updateStatus();
  } else {
    headingEl(i)?.scrollIntoView({ block: "start" });
  }
  toc.active = -1;
  scheduleMark();
});

function applyToc() {
  ui.app.dataset.toc = String(toc.on);
  toc.btn.setAttribute("aria-pressed", String(toc.on));
  $("miToc").setAttribute("aria-checked", String(toc.on));
  if (toc.on) drawToc();
  refreshEditor(state.wrap);
}

function toggleToc() {
  toc.on = !toc.on;
  store.set("toc", toc.on);
  applyToc();
}

toc.btn.addEventListener("click", toggleToc);
ui.preview.addEventListener("scroll", scheduleMark, { passive: true });
ui.src.addEventListener("scroll", scheduleMark, { passive: true });

/* ---------- Letra e largura de leitura ---------- */

const read = {
  size: store.get("readSize", 16),
  width: store.get("readWidth", 720),
  menu: $("readMenu"),
  btn: $("stRead"),
};
const WIDTH_NAMES = { 600: "Estreita", 720: "Normal", 880: "Larga", 0: "Total" };

function applyRead() {
  read.size = Math.min(20, Math.max(14, read.size));
  if (!(read.width in WIDTH_NAMES)) read.width = 720;
  const root = document.documentElement.style;
  root.setProperty("--read-size", `${read.size}px`);
  root.setProperty("--read-width", read.width ? `${read.width}px` : "none");
  $("readSize").textContent = read.size;
  read.btn.textContent = `${read.size} px · ${WIDTH_NAMES[read.width]}`;
  for (const b of read.menu.querySelectorAll("[data-width]")) {
    b.setAttribute("aria-checked", String(Number(b.dataset.width) === read.width));
  }
  $("readSmaller").disabled = read.size <= 14;
  $("readBigger").disabled = read.size >= 20;
  store.set("readSize", read.size);
  store.set("readWidth", read.width);
}

function toggleReadMenu(open = read.menu.hidden) {
  read.menu.hidden = !open;
  read.btn.setAttribute("aria-expanded", String(open));
}

read.btn.addEventListener("click", (e) => { e.stopPropagation(); toggleReadMenu(); });
read.menu.addEventListener("click", (e) => {
  e.stopPropagation();
  const w = e.target.closest("[data-width]");
  if (w) { read.width = Number(w.dataset.width); applyRead(); toggleReadMenu(false); }
});
$("readSmaller").addEventListener("click", () => { read.size--; applyRead(); });
$("readBigger").addEventListener("click", () => { read.size++; applyRead(); });
document.addEventListener("click", () => { if (!read.menu.hidden) toggleReadMenu(false); });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !read.menu.hidden) { toggleReadMenu(false); read.btn.focus(); }
});

/* ---------- Imprimir e exportar ---------- */

async function printDoc() {
  const t = cur();
  if (!t) return;
  stash();
  await renderNow();
  await renderExtras();
  // Imprime sempre em claro, com o documento visível mesmo no modo Código
  const theme = document.documentElement.dataset.theme;
  document.documentElement.dataset.theme = "light";
  ui.app.dataset.printing = "true";
  const restore = () => {
    document.documentElement.dataset.theme = theme;
    delete ui.app.dataset.printing;
    window.removeEventListener("afterprint", restore);
  };
  window.addEventListener("afterprint", restore);
  window.print();
  setTimeout(restore, 1000); // o WebView2 nem sempre emite afterprint
}

/** Regras de styles.css que desenham o documento, para o HTML exportado. */
function docCss() {
  const keep = [];
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }
    if (sheet.href?.includes("katex")) {
      // Fórmulas: o CSS do KaTeX vai inteiro (as fontes ficam como links)
      for (const r of rules) if (r.type !== CSSRule.FONT_FACE_RULE) keep.push(r.cssText);
      continue;
    }
    for (const r of rules) {
      const sel = r.selectorText || "";
      if (r.type === CSSRule.STYLE_RULE) {
        if (sel === ":root") keep.push(r.cssText);
        else if (sel.includes(".doc") && !sel.includes(".app") && !sel.includes("[data-theme")) keep.push(r.cssText);
        else if (/^\.(hl-|alert|math)/.test(sel)) keep.push(r.cssText);
      }
    }
  }
  return keep.join("\n");
}

async function exportHtml() {
  const t = cur();
  if (!t) return;
  stash();
  await renderNow();
  await renderExtras();
  const clone = ui.doc.cloneNode(true);
  clone.querySelectorAll(".copy").forEach((b) => b.remove());
  let local = 0;
  for (const img of clone.querySelectorAll("img")) {
    if (img.dataset.src) { img.setAttribute("src", img.dataset.src); local++; }
    img.removeAttribute("data-src");
    img.removeAttribute("loading");
  }
  let embed = false;
  if (local) {
    const r = await dialog("Imagens no HTML exportado",
      "Incorporadas, o HTML funciona sozinho noutro PC. Com links, as imagens têm de ficar na mesma pasta", [
        { id: "cancel", label: "Cancelar", left: true },
        { id: "links", label: "Manter links" },
        { id: "embed", label: "Incorporar", primary: true },
      ]);
    if (r === "cancel") return;
    embed = r === "embed";
  }
  const base = t.doc.name.replace(/\.(md|markdown|mdown|mkd|txt)$/i, "");
  const title = parseHeadings(ui.src.value).find((h) => h.level === 1)?.text || base;
  try {
    const path = await invoke("pick_export", { name: `${base}.html`, dir: t.doc.dir || null });
    if (!path) return;
    const r = await invoke("export_html", {
      path, title, body: clone.innerHTML, css: docCss(), dir: t.doc.dir || "", embed,
    });
    toast(r.skipped ? `Exportado. ${r.skipped} ${r.skipped === 1 ? "imagem ficou" : "imagens ficaram"} como link (limite de 5 MB)` : "Exportado");
  } catch (e) { toast(String(e)); }
}

/* ---------- Copiar código ---------- */

function addCopyButtons() {
  for (const pre of ui.doc.querySelectorAll("pre")) {
    if (pre.querySelector(".copy") || pre.closest(".mermaid")) continue;
    const b = document.createElement("button");
    b.className = "copy";
    b.type = "button";
    b.title = "Copiar";
    b.innerHTML = '<svg class="ic"><use href="#i-copy"/></svg><span>Copiar</span>';
    pre.append(b);
  }
}

ui.doc.addEventListener("click", async (e) => {
  const b = e.target.closest(".copy");
  if (!b) return;
  e.stopPropagation();
  const code = b.parentElement.querySelector("code") || b.parentElement;
  const text = code.innerText.replace(/\n$/, "");
  try {
    await navigator.clipboard.writeText(text);
    b.classList.add("done");
    b.querySelector("span").textContent = "Copiado";
    setTimeout(() => { b.classList.remove("done"); b.querySelector("span").textContent = "Copiar"; }, 1500);
  } catch { toast("Não foi possível copiar"); }
});

/* ---------- Fórmulas e diagramas (bibliotecas locais, carregadas só quando são precisas) ---------- */

const loaded = {};
function loadScript(src) {
  return (loaded[src] ||= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error(src)); // fica lembrado: não volta a tentar
    document.head.append(s);
  }));
}
function loadCss(href) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const l = document.createElement("link");
  l.rel = "stylesheet";
  l.href = href;
  document.head.append(l);
}

async function renderMath() {
  const els = ui.doc.querySelectorAll(".math-inline:not([data-done]), .math-display:not([data-done])");
  if (!els.length) return;
  try {
    await loadScript("vendor/katex/katex.min.js");
    loadCss("vendor/katex/katex.min.css");
  } catch { return; } // sem KaTeX: as fórmulas ficam em texto TeX
  for (const el of els) {
    try {
      window.katex.render(el.textContent, el, {
        displayMode: el.classList.contains("math-display"),
        throwOnError: false,
        output: "html",
      });
      el.dataset.done = "";
    } catch { /* fica o texto */ }
  }
}

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

let mermaidId = 0;
const mermaidCache = new Map();
async function renderMermaid(force = false) {
  const blocks = [...ui.doc.querySelectorAll("pre > code.language-mermaid")];
  const done = force ? [...ui.doc.querySelectorAll(".mermaid[data-src]")] : [];
  if (!blocks.length && !done.length) return;
  try { await loadScript("vendor/mermaid/mermaid.min.js"); } catch { return; }
  const m = window.mermaid;
  const dark = document.documentElement.dataset.theme === "dark";
  m.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: "base",
    fontFamily: cssVar("--font"),
    themeVariables: {
      darkMode: dark,
      background: cssVar("--surface"),
      primaryColor: cssVar("--raised"),
      primaryTextColor: cssVar("--text"),
      primaryBorderColor: cssVar("--line-2"),
      secondaryColor: cssVar("--bg"),
      tertiaryColor: cssVar("--surface"),
      lineColor: cssVar("--muted"),
      textColor: cssVar("--text"),
      noteBkgColor: cssVar("--raised"),
      noteTextColor: cssVar("--text"),
      noteBorderColor: cssVar("--line-2"),
      fontSize: "14px",
    },
  });
  const jobs = [
    ...blocks.map((code) => {
      const box = document.createElement("div");
      box.className = "mermaid";
      box.dataset.src = code.textContent;
      const pre = code.parentElement;
      if (pre.dataset.line) box.dataset.line = pre.dataset.line;
      pre.replaceWith(box);
      return box;
    }),
    ...done,
  ];
  for (const box of jobs) {
    const key = `${dark}|${box.dataset.src}`;
    try {
      // Enquanto se escreve, o mesmo diagrama não é desenhado outra vez
      let svg = mermaidCache.get(key);
      if (!svg) {
        svg = (await m.render(`mmd-${++mermaidId}`, box.dataset.src)).svg;
        if (mermaidCache.size > 50) mermaidCache.clear();
        mermaidCache.set(key, svg);
      }
      box.innerHTML = svg;
      box.classList.remove("bad");
    } catch (err) {
      box.classList.add("bad");
      const pre = document.createElement("pre");
      pre.textContent = box.dataset.src;
      const p = document.createElement("p");
      p.className = "mermaid-error";
      p.textContent = "Este diagrama tem erros: " + String(err?.message || err).split("\n")[0];
      box.replaceChildren(p, pre);
      document.getElementById(`dmmd-${mermaidId}`)?.remove();
    }
  }
}

/** Partes do documento desenhadas no navegador. Guarda o resultado no separador. */
async function renderExtras(force = false) {
  const t = cur();
  if (!t) return;
  await Promise.all([renderMath(), renderMermaid(force)]);
  if (cur() === t) t.html = ui.doc.innerHTML;
}

/* ---------- Ligações aos ganchos de app.js ---------- */

on("rendered", () => {
  addCopyButtons();
  renderExtras();
  if (toc.on) markToc();
});
on("text", () => { if (toc.on) scheduleToc(); });
on("activate", () => { if (toc.on) drawToc(); });
on("mode", () => { toc.active = -1; scheduleMark(); });
on("theme", () => {
  if (ui.doc.querySelector(".mermaid[data-src]")) renderExtras(true);
  for (const t of state.tabs) if (t !== cur() && t.html.includes('class="mermaid')) t.rendered = null;
});

applyToc();
applyRead();
