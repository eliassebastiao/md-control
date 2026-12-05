/* MD Control — lógica da interface */
"use strict";

const T = window.__TAURI__;
const invoke = (cmd, args) => T.core.invoke(cmd, args);
const $ = (id) => document.getElementById(id);

const ui = {
  app: $("app"), name: $("docName"), path: $("docPath"), ink: $("ink"),
  src: $("src"), doc: $("doc"), preview: $("previewPane"),
  gutter: $("gutter"), nums: $("gutterNums"), gcur: $("gutterCur"), cur: $("curLine"),
  save: $("btnSave"), more: $("btnMore"), menu: $("menu"),
  stPos: $("stPos"), stWords: $("stWords"), stEol: $("stEol"), stEnc: $("stEnc"),
  recentBox: $("recentBox"), recentList: $("recentList"),
  notice: $("notice"), noticeText: $("noticeText"), noticeGo: $("noticeGo"),
  drop: $("drop"), toast: $("toast"), dlg: $("dlg"), about: $("about"),
};

const LINE = 20;   // altura de linha do editor
const PAD = 16;    // padding superior do editor

/* ---------- Estado ---------- */

const state = {
  doc: null,          // { path, name, dir, crlf, bom } ou null
  saved: "",          // texto tal como está no disco
  dirty: false,
  mode: "read",
  rendered: null,     // texto que está na pré-visualização
  lineCount: 0,
  renderTimer: 0,
};

const win = T?.window?.getCurrentWindow();
const webview = T?.webview?.getCurrentWebview();
const webviewWindow = T?.webviewWindow?.getCurrentWebviewWindow();

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } },
};

/* ---------- Tema ---------- */

function applyTheme(t) {
  const theme = t || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.dataset.theme = theme;
  $("themeLabel").textContent = theme === "dark" ? "Tema claro" : "Tema escuro";
  // Barra de título do Windows no mesmo tema; null segue o sistema
  win?.setTheme(t || null).catch(() => {});
}
applyTheme(store.get("theme", null));
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if (!store.get("theme", null)) applyTheme(null);
});
function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  store.set("theme", next);
  applyTheme(next);
}

/* ---------- Avisos ---------- */

let toastTimer = 0;
function toast(msg) {
  ui.toast.textContent = msg;
  ui.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (ui.toast.hidden = true), 4200);
}

/* ---------- Modos ---------- */

function setMode(mode) {
  state.mode = mode;
  ui.app.dataset.mode = mode;
  for (const b of document.querySelectorAll(".mode")) {
    b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
  }
  store.set("mode", mode);
  if (mode !== "code") renderNow();
  if (mode !== "read") requestAnimationFrame(() => { syncGutter(); ui.src.focus({ preventScroll: true }); });
  else ui.preview.focus({ preventScroll: true });
}

/* ---------- Documento ---------- */

function showDoc(d, text) {
  state.doc = d;
  state.saved = text;
  ui.src.value = text;
  ui.src.setSelectionRange(0, 0);
  ui.src.scrollTop = 0;
  ui.preview.scrollTop = 0;
  state.rendered = null;
  ui.app.dataset.empty = "false";
  ui.stEol.textContent = d.crlf ? "CRLF" : "LF";
  ui.stEnc.textContent = d.bom ? "UTF-8 BOM" : "UTF-8";
  updateGutter(true);
  setDirty(false);
  updateStatus();
  setMode(state.mode);
  if (d.path) addRecent(d.path, d.name, d.dir);
  invoke("set_window_doc", { path: d.path || "untitled" }).catch(() => {});
}

function loadDoc(d) {
  showDoc({ path: d.path, name: d.name, dir: d.dir, crlf: d.crlf, bom: d.bom }, d.content);
}

function newDoc() {
  showDoc({ path: null, name: "Sem título.md", dir: state.doc?.dir || "", crlf: true, bom: false }, "");
  setMode(state.mode === "read" ? "code" : state.mode);
}

function setDirty(v) {
  state.dirty = v;
  ui.ink.hidden = !v;
  const d = state.doc;
  ui.save.disabled = !d || (!v && !!d.path);
  ui.name.textContent = d ? d.name : "MD Control";
  ui.path.textContent = d?.dir || "";
  ui.path.title = d?.path || "";
  const title = d ? `${v ? "• " : ""}${d.name} — MD Control` : "MD Control";
  document.title = title;
  win?.setTitle(title).catch(() => {});
}

/* ---------- Abrir e guardar ---------- */

async function confirmLeave() {
  if (!state.dirty) return true;
  const r = await ask(state.doc?.name || "este arquivo");
  if (r === "cancel") return false;
  if (r === "save") return await save();
  return true;
}

async function openDialog() {
  if (!(await confirmLeave())) return;
  try {
    const d = await invoke("pick_open", { dir: state.doc?.dir || null });
    if (d) loadDoc(d);
  } catch (e) { toast(String(e)); }
}

async function openPath(path) {
  if (!(await confirmLeave())) return;
  try {
    loadDoc(await invoke("open_path", { path }));
  } catch (e) {
    toast(String(e));
    removeRecent(path);
  }
}

async function save(forceAs = false) {
  const d = state.doc;
  if (!d) return false;
  let path = d.path;
  if (!path || forceAs) {
    try {
      path = await invoke("pick_save", { name: d.name, dir: d.dir || null });
    } catch (e) { toast(String(e)); return false; }
    if (!path) return false;
  }
  try {
    const text = ui.src.value;
    const saved = await invoke("save_file", { path, content: text, crlf: d.crlf, bom: d.bom });
    state.doc = { path: saved.path, name: saved.name, dir: saved.dir, crlf: saved.crlf || d.crlf, bom: d.bom };
    state.saved = text;
    setDirty(false);
    addRecent(saved.path, saved.name, saved.dir);
    invoke("set_window_doc", { path: saved.path }).catch(() => {});
    return true;
  } catch (e) {
    toast(String(e));
    return false;
  }
}

/* ---------- Diálogo de alterações ---------- */

function ask(name) {
  $("dlgTitle").textContent = `Guardar alterações em ${name}?`;
  ui.dlg.hidden = false;
  ui.dlg.querySelector('[data-r="save"]').focus();
  return new Promise((resolve) => {
    const done = (r) => {
      ui.dlg.hidden = true;
      ui.dlg.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey, true);
      resolve(r);
    };
    const onClick = (e) => {
      const b = e.target.closest("[data-r]");
      if (b) done(b.dataset.r);
      else if (e.target === ui.dlg) done("cancel");
    };
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done("cancel"); }
    };
    ui.dlg.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey, true);
  });
}

/* ---------- Pré-visualização ---------- */

function scheduleRender() {
  if (state.mode === "code") return;
  clearTimeout(state.renderTimer);
  state.renderTimer = setTimeout(renderNow, 120);
}

async function renderNow() {
  clearTimeout(state.renderTimer);
  const text = ui.src.value;
  if (!state.doc || text === state.rendered) return;
  state.rendered = text;
  let html;
  try {
    html = await invoke("render_markdown", { src: text });
  } catch (e) { toast(String(e)); return; }
  if (state.rendered !== text) return; // chegou uma versão mais nova
  if (!text.trim()) {
    ui.doc.innerHTML = '<p class="doc-empty">Documento vazio. Muda para Código para escrever</p>';
    return;
  }
  ui.doc.innerHTML = html;
  fixDoc();
}

function slug(s) {
  return s.toLowerCase().trim()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^\w\s-]/g, "").replace(/\s+/g, "-");
}

function isExternal(u) { return /^[a-z][a-z0-9+.-]*:/i.test(u) && !/^[a-z]:[\\/]/i.test(u); }

function resolveLocal(rel) {
  let p = decodeURI(rel.split("#")[0].split("?")[0]).replace(/\//g, "\\");
  if (/^[a-z]:\\/i.test(p) || p.startsWith("\\\\")) return p;
  const parts = (state.doc?.dir || "").split("\\").filter(Boolean);
  for (const seg of p.split("\\")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  const root = (state.doc?.dir || "").startsWith("\\\\") ? "\\\\" : "";
  return root + parts.join("\\");
}

function fixDoc() {
  // Âncoras nos títulos
  const used = new Map();
  for (const h of ui.doc.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
    if (h.id) continue;
    let id = slug(h.textContent) || "sec";
    const n = used.get(id) || 0;
    used.set(id, n + 1);
    h.id = n ? `${id}-${n}` : id;
  }
  // Imagens locais
  for (const img of ui.doc.querySelectorAll("img")) {
    const s = img.getAttribute("src") || "";
    if (s && !isExternal(s) && state.doc?.dir && T?.core?.convertFileSrc) {
      img.src = T.core.convertFileSrc(resolveLocal(s));
    }
    img.loading = "lazy";
  }
  // Caixas de tarefa: só leitura, mas com a cor da tinta
  for (const c of ui.doc.querySelectorAll('input[type="checkbox"]')) { c.disabled = false; c.tabIndex = -1; }
}

ui.doc.addEventListener("click", (e) => {
  const a = e.target.closest("a[href]");
  if (!a) return;
  e.preventDefault();
  const href = a.getAttribute("href");
  if (href.startsWith("#")) {
    const id = decodeURIComponent(href.slice(1));
    const el = document.getElementById(id) || document.getElementById(slug(id));
    el?.scrollIntoView({ block: "start" });
    return;
  }
  if (isExternal(href)) {
    if (/^(https?|mailto):/i.test(href)) T?.opener?.openUrl(href).catch((err) => toast(String(err)));
    return;
  }
  if (/\.(md|markdown|mdown|mkd|txt)(#.*)?$/i.test(href)) openPath(resolveLocal(href));
});

/* ---------- Editor ---------- */

function updateGutter(force = false) {
  const text = ui.src.value;
  let n = 1;
  for (let i = text.indexOf("\n"); i !== -1; i = text.indexOf("\n", i + 1)) n++;
  if (n === state.lineCount && !force) return;
  state.lineCount = n;
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = i + 1;
  ui.nums.textContent = out.join("\n");
  ui.gutter.style.minWidth = `${Math.max(3, String(n).length) * 8 + 32}px`;
}

function caretLine() {
  const v = ui.src.value, pos = ui.src.selectionStart;
  let line = 1, last = -1;
  for (let i = v.indexOf("\n"); i !== -1 && i < pos; i = v.indexOf("\n", i + 1)) { line++; last = i; }
  return { line, col: pos - last };
}

function syncGutter() {
  const top = ui.src.scrollTop;
  ui.nums.style.transform = `translateY(${-top}px)`;
  const { line } = caretLine();
  const y = (line - 1) * LINE - top;
  ui.gcur.textContent = line;
  ui.gcur.style.transform = `translateY(${y}px)`;
  ui.cur.style.transform = `translateY(${y}px)`;
  ui.cur.style.visibility = ui.gcur.style.visibility = ui.src.selectionStart !== ui.src.selectionEnd ? "hidden" : "visible";
}

function updateStatus() {
  const { line, col } = caretLine();
  ui.stPos.textContent = `Ln ${line}, Col ${col}`;
  const words = (ui.src.value.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) || []).length;
  ui.stWords.textContent = `${words.toLocaleString("pt-PT")} ${words === 1 ? "palavra" : "palavras"}`;
}

ui.src.addEventListener("input", () => {
  setDirty(ui.src.value !== state.saved);
  updateGutter();
  syncGutter();
  updateStatus();
  scheduleRender();
});
ui.src.addEventListener("scroll", () => { syncGutter(); syncPreviewScroll(); }, { passive: true });
for (const ev of ["keyup", "click", "select", "focus"]) {
  ui.src.addEventListener(ev, () => { syncGutter(); updateStatus(); });
}
document.addEventListener("selectionchange", () => {
  if (document.activeElement === ui.src) { syncGutter(); updateStatus(); }
});

// Tab indenta; Shift Tab tira indentação; Enter mantém a indentação e as listas
ui.src.addEventListener("keydown", (e) => {
  const ta = ui.src;
  if (e.key === "Tab" && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    const { selectionStart: s, selectionEnd: end, value: v } = ta;
    const ls = v.lastIndexOf("\n", s - 1) + 1;
    if (s === end && !e.shiftKey) { document.execCommand("insertText", false, "  "); return; }
    const le = end > s && v[end - 1] === "\n" ? end - 1 : end;
    const block = v.slice(ls, le);
    const changed = e.shiftKey
      ? block.replace(/^( {1,2}|\t)/gm, "")
      : block.replace(/^/gm, "  ");
    ta.setSelectionRange(ls, le);
    document.execCommand("insertText", false, changed);
    ta.setSelectionRange(ls, ls + changed.length);
    return;
  }
  if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.altKey) {
    const { selectionStart: s, selectionEnd: end, value: v } = ta;
    if (s !== end) return;
    const ls = v.lastIndexOf("\n", s - 1) + 1;
    const line = v.slice(ls, s);
    const m = line.match(/^(\s*)((?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)?/);
    if (!m || (!m[1] && !m[2])) return;
    e.preventDefault();
    const rest = line.slice(m[0].length);
    if (m[2] && !rest.trim()) {           // item vazio: termina a lista
      ta.setSelectionRange(ls, s);
      document.execCommand("delete");
      return;
    }
    let marker = m[2] || "";
    marker = marker.replace(/^(\d+)([.)])/, (_, d, p) => `${Number(d) + 1}${p}`).replace(/\[[xX]\]/, "[ ]");
    document.execCommand("insertText", false, "\n" + m[1] + marker);
  }
});

// Rolagem proporcional no modo lado a lado
let syncing = false;
function syncPreviewScroll() {
  if (state.mode !== "split" || syncing) return;
  const a = ui.src, b = ui.preview;
  const r = a.scrollTop / Math.max(1, a.scrollHeight - a.clientHeight);
  syncing = true;
  b.scrollTop = r * (b.scrollHeight - b.clientHeight);
  requestAnimationFrame(() => (syncing = false));
}
ui.preview.addEventListener("scroll", () => {
  if (state.mode !== "split" || syncing) return;
  const a = ui.preview, b = ui.src;
  const r = a.scrollTop / Math.max(1, a.scrollHeight - a.clientHeight);
  syncing = true;
  b.scrollTop = r * (b.scrollHeight - b.clientHeight);
  requestAnimationFrame(() => (syncing = false));
}, { passive: true });

/* ---------- Recentes ---------- */

function getRecent() { return store.get("recent", []); }
function addRecent(path, name, dir) {
  const list = getRecent().filter((r) => r.path.toLowerCase() !== path.toLowerCase());
  list.unshift({ path, name, dir });
  store.set("recent", list.slice(0, 8));
  drawRecent();
}
function removeRecent(path) {
  store.set("recent", getRecent().filter((r) => r.path !== path));
  drawRecent();
}
function drawRecent() {
  const list = getRecent();
  ui.recentBox.hidden = list.length === 0;
  ui.recentList.replaceChildren(...list.map((r) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.title = r.path;
    b.innerHTML = '<svg class="ic"><use href="#i-file"/></svg><span class="r-name"></span><span class="r-dir"></span>';
    b.querySelector(".r-name").textContent = r.name;
    b.querySelector(".r-dir").textContent = r.dir;
    b.addEventListener("click", () => openPath(r.path));
    li.append(b);
    return li;
  }));
}

/* ---------- Menu ---------- */

function toggleMenu(open = ui.menu.hidden) {
  ui.menu.hidden = !open;
  ui.more.setAttribute("aria-expanded", String(open));
  if (open) ui.menu.querySelector("button").focus();
}
ui.more.addEventListener("click", (e) => { e.stopPropagation(); toggleMenu(); });
document.addEventListener("click", (e) => { if (!ui.menu.hidden && !ui.menu.contains(e.target)) toggleMenu(false); });

async function act(name) {
  toggleMenu(false);
  if (name === "open") return openDialog();
  if (name === "new") { if (await confirmLeave()) newDoc(); return; }
  if (name === "save") return save();
  if (name === "saveas") return save(true);
  if (name === "theme") return toggleTheme();
  if (name === "window") return invoke("new_window").catch((e) => toast(String(e)));
  if (name === "reveal") {
    if (state.doc?.path) invoke("reveal_in_explorer", { path: state.doc.path }).catch((e) => toast(String(e)));
    else toast("Guarda o arquivo primeiro");
    return;
  }
  if (name === "default") return makeDefault();
  if (name === "about") { ui.about.hidden = false; ui.about.querySelector("[data-close]").focus(); }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (b) act(b.dataset.act);
});
ui.about.addEventListener("click", (e) => {
  const a = e.target.closest("a[href]");
  if (a) { e.preventDefault(); T?.opener?.openUrl(a.href).catch(() => {}); return; }
  if (e.target === ui.about || e.target.closest("[data-close]")) ui.about.hidden = true;
});

$("btnOpen").addEventListener("click", openDialog);
ui.save.addEventListener("click", () => save());
for (const b of document.querySelectorAll(".mode")) b.addEventListener("click", () => setMode(b.dataset.mode));

/* ---------- Atalhos ---------- */

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!ui.menu.hidden) { toggleMenu(false); ui.more.focus(); }
    if (!ui.about.hidden) ui.about.hidden = true;
    return;
  }
  if (!e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  const map = {
    o: () => openDialog(),
    s: () => (e.shiftKey ? save(true) : state.doc && save()),
    n: () => act(e.shiftKey ? "window" : "new"),
    1: () => state.doc && setMode("read"),
    2: () => state.doc && setMode("code"),
    3: () => state.doc && setMode("split"),
  };
  if (map[k]) { e.preventDefault(); map[k](); }
});

/* ---------- Arrastar e largar ---------- */

webview?.onDragDropEvent((e) => {
  const p = e.payload;
  if (p.type === "enter" || p.type === "over") ui.drop.hidden = false;
  else if (p.type === "leave") ui.drop.hidden = true;
  else if (p.type === "drop") {
    ui.drop.hidden = true;
    const files = p.paths || [];
    if (files[0]) openPath(files[0]);
    // Mais de um arquivo: os restantes abrem em janelas novas
    for (const f of files.slice(1)) invoke("new_window_with", { path: f }).catch(() => {});
  }
});

// O Windows pediu para abrir um arquivo nesta janela (instância única)
webviewWindow?.listen("open-file", (e) => { if (e.payload) openPath(e.payload); });

/* ---------- Fechar com alterações ---------- */

if (win) {
  win.onCloseRequested(async (e) => {
    if (!state.dirty) return;
    e.preventDefault();
    if (await confirmLeave()) await win.destroy();
  });
}

/* ---------- Aplicação predefinida ---------- */

let shell = null;

async function checkShell() {
  try { shell = await invoke("shell_status"); } catch { shell = null; }
  const show = !!shell?.supported && !shell.is_default;
  $("miDefault").hidden = !show;
  ui.notice.hidden = !show || store.get("noticeDismissed", false);
  ui.noticeText.textContent = shell?.registered
    ? "Os arquivos .md ainda abrem noutro programa"
    : "O MD Control ainda não está registado no Windows para os arquivos .md";
  ui.noticeGo.textContent = shell?.registered ? "Abrir sempre com o MD Control" : "Registar e escolher";
}

async function makeDefault() {
  try {
    if (!shell?.registered) shell = await invoke("shell_register", { enable: true });
    await invoke("open_default_apps");
    toast("Nas Definições, escolhe MD Control para os arquivos .md");
  } catch (e) { toast(String(e)); }
}

ui.noticeGo.addEventListener("click", makeDefault);
$("noticeClose").addEventListener("click", () => {
  store.set("noticeDismissed", true);
  ui.notice.hidden = true;
});
// Ao voltar das Definições do Windows, confirma outra vez
win?.onFocusChanged(({ payload: focused }) => { if (focused) checkShell(); });

/* ---------- Arranque ---------- */

(async function start() {
  state.mode = store.get("mode", "read");
  ui.app.dataset.mode = state.mode;
  for (const b of document.querySelectorAll(".mode")) b.setAttribute("aria-pressed", String(b.dataset.mode === state.mode));
  drawRecent();
  setDirty(false);
  checkShell();
  try {
    const d = await invoke("initial_file");
    if (d) loadDoc(d);
  } catch (e) { toast(String(e)); }
})();
