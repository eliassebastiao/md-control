/* MD Control — lógica da interface */
"use strict";

const T = window.__TAURI__;
const invoke = (cmd, args) => T.core.invoke(cmd, args);
const $ = (id) => document.getElementById(id);

const ui = {
  app: $("app"), name: $("docName"), path: $("docPath"), ink: $("ink"),
  src: $("src"), doc: $("doc"), preview: $("previewPane"), stage: $("stage"),
  codeWrap: $("codeWrap"), hl: $("hl"), fl: $("fl"),
  gutter: $("gutter"), nums: $("gutterNums"), cur: $("curLine"),
  save: $("btnSave"), more: $("btnMore"), menu: $("menu"),
  tabs: $("tabList"),
  stPos: $("stPos"), stWords: $("stWords"), stEol: $("stEol"), stEnc: $("stEnc"), stDisk: $("stDisk"),
  recentBox: $("recentBox"), recentList: $("recentList"), draftBox: $("draftBox"), draftList: $("draftList"),
  notice: $("notice"), noticeText: $("noticeText"), noticeGo: $("noticeGo"),
  drop: $("drop"), dropText: $("dropText"), toast: $("toast"),
  dlg: $("dlg"), about: $("about"), keys: $("keys"), settings: $("settings"),
  find: $("find"), findInput: $("findInput"), replaceInput: $("replaceInput"), findCount: $("findCount"),
};

let LINE = 20;             // altura de linha do editor (muda com o tamanho da letra)
const PAD = 16;            // padding superior do editor
const MAX_HL_CHARS = 600_000;
const MAX_HL_LINES = 12_000;

const win = T?.window?.getCurrentWindow();
const webview = T?.webview?.getCurrentWebview();
const webviewWindow = T?.webviewWindow?.getCurrentWebviewWindow();

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* sem armazenamento */ } },
  keys(prefix) { try { return Object.keys(localStorage).filter((k) => k.startsWith(prefix)); } catch { return []; } },
};

/* ---------- Estado ---------- */

const state = {
  tabs: [],            // separadores abertos
  active: null,        // separador visível
  // Modo inicial: o último usado, ou o escolhido nas Definições
  mode: store.get("startMode", "last") === "last" ? store.get("mode", "read") : store.get("startMode", "read"),
  wrap: store.get("wrap", false),
  spell: store.get("spell", false),
  renderTimer: 0,
  lineCount: 0,
  untitled: 0,
};

let nextId = 1;

/**
 * Ganchos para os outros scripts da interface (leitura.js).
 * on("rendered" | "text" | "activate" | "mode" | "theme" | "tabs" | "start-empty", fn)
 */
const hooks = {};
function on(name, fn) { (hooks[name] ||= []).push(fn); }
function emit(name, ...args) {
  for (const fn of hooks[name] || []) {
    try { fn(...args); } catch (e) { console.error(e); }
  }
}

/** Um separador: um documento aberto. */
function makeTab(doc, text, stamp = 0) {
  return {
    id: nextId++,
    doc,                 // { path, name, dir, crlf, bom }
    text,                // texto actual
    saved: text,         // texto tal como está no disco
    stamp,               // data de modificação no disco
    sel: [0, 0],
    scrollSrc: 0,
    scrollPrev: 0,
    rendered: null,      // texto da última pré-visualização
    html: "",
    diskGone: false,
    draftKey: doc.path ? `draft:${doc.path.toLowerCase()}` : `draft:untitled:${Date.now()}-${nextId}`,
  };
}

const cur = () => state.active;
const isDirty = (t) => !!t && t.text !== t.saved;

/* ---------- Tema ---------- */

function applyTheme(t) {
  const theme = t || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.dataset.theme = theme;
  $("themeLabel").textContent = theme === "dark" ? "Tema claro" : "Tema escuro";
  win?.setTheme(t || null).catch(() => {});
  emit("theme", theme);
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

/* ---------- Avisos e diálogos ---------- */

let toastTimer = 0;
function toast(msg) {
  ui.toast.textContent = msg;
  ui.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (ui.toast.hidden = true), 4200);
}

/**
 * Diálogo com botões. Devolve o id do botão escolhido, ou "cancel".
 * buttons: [{ id, label, primary?, left? }]
 */
function dialog(title, text, buttons) {
  $("dlgTitle").textContent = title;
  $("dlgText").textContent = text || "";
  $("dlgText").hidden = !text;
  const box = $("dlgActions");
  box.replaceChildren();
  const left = buttons.filter((b) => b.left);
  const right = buttons.filter((b) => !b.left);
  for (const b of left) box.append(btn(b));
  const push = document.createElement("span");
  push.className = "push";
  box.append(push);
  for (const b of right) box.append(btn(b));
  ui.dlg.hidden = false;
  (box.querySelector(".primary") || box.querySelector("button"))?.focus();

  function btn(b) {
    const el = document.createElement("button");
    el.className = "btn" + (b.primary ? " primary" : "");
    el.dataset.r = b.id;
    el.textContent = b.label;
    return el;
  }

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

function askSave(tab) {
  return dialog(`Guardar alterações em ${tab.doc.name}?`, "Se não guardares, as alterações perdem-se", [
    { id: "discard", label: "Não guardar", left: true },
    { id: "cancel", label: "Cancelar" },
    { id: "save", label: "Guardar", primary: true },
  ]);
}

/* ---------- Separadores ---------- */

function samePath(a, b) { return !!a && !!b && a.toLowerCase() === b.toLowerCase(); }

/** Guarda no separador activo o que está no editor. */
function stash() {
  const t = cur();
  if (!t) return;
  t.text = ui.src.value;
  t.sel = [ui.src.selectionStart, ui.src.selectionEnd];
  t.scrollSrc = ui.src.scrollTop;
  t.scrollPrev = ui.preview.scrollTop;
}

function activate(t) {
  if (!t) return;
  if (state.active && state.active !== t) { stash(); writeDraft(state.active); }
  state.active = t;
  ui.app.dataset.empty = "false";
  ui.src.value = t.text;
  ui.src.setSelectionRange(t.sel[0], t.sel[1]);
  ui.doc.innerHTML = t.html;
  state.lineCount = -1;
  refreshEditor(true);
  ui.stEol.textContent = t.doc.crlf ? "CRLF" : "LF";
  ui.stEnc.textContent = t.doc.bom ? "UTF-8 BOM" : "UTF-8";
  updateHeader();
  updateStatus();
  renderTabs();
  setMode(state.mode, { keepFocus: true });
  requestAnimationFrame(() => {
    ui.src.scrollTop = t.scrollSrc;
    ui.preview.scrollTop = t.scrollPrev;
    syncScroll();
  });
  if (!ui.find.hidden) runFind(false);
  emit("activate", t);
}

/** Abre um documento num separador (ou mostra o que já o tem). */
function openTab(d, { activateIt = true } = {}) {
  const existing = d.path && state.tabs.find((t) => samePath(t.doc.path, d.path));
  if (existing) {
    if (activateIt) activate(existing);
    return existing;
  }
  const t = makeTab({ path: d.path, name: d.name, dir: d.dir, crlf: d.crlf, bom: d.bom }, d.content, d.stamp || 0);
  // Um separador novo e vazio que nunca foi tocado é substituído
  const a = cur();
  const replace = a && !a.doc.path && !a.text && !isDirty(a);
  if (replace) {
    const i = state.tabs.indexOf(a);
    state.tabs.splice(i, 1, t);
    store.del(a.draftKey);
    state.active = null;
  } else {
    const i = a ? state.tabs.indexOf(a) + 1 : state.tabs.length;
    state.tabs.splice(i, 0, t);
  }
  if (d.path) addRecent(d.path, d.name, d.dir);
  syncWindowDocs();
  if (activateIt || !cur()) activate(t);
  else renderTabs();
  if (d.path) offerDraft(t);
  return t;
}

function newDoc(text = "", draftKey = null) {
  state.untitled++;
  const name = state.untitled === 1 ? "Sem título.md" : `Sem título ${state.untitled}.md`;
  const crlf = store.get("eolNew", "crlf") !== "lf";
  const t = makeTab({ path: null, name, dir: cur()?.doc.dir || "", crlf, bom: false }, "");
  if (draftKey) t.draftKey = draftKey;
  t.text = text;
  const a = cur();
  const i = a ? state.tabs.indexOf(a) + 1 : state.tabs.length;
  state.tabs.splice(i, 0, t);
  activate(t);
  if (state.mode === "read") setMode("code");
  ui.src.focus({ preventScroll: true });
  syncWindowDocs();
  return t;
}

async function closeTab(t = cur()) {
  if (!t) return true;
  if (t === cur()) stash();
  if (isDirty(t)) {
    if (t !== cur()) activate(t);
    const r = await askSave(t);
    if (r === "cancel") return false;
    if (r === "save" && !(await save(t))) return false;
  }
  store.del(t.draftKey);
  const i = state.tabs.indexOf(t);
  state.tabs.splice(i, 1);
  if (state.active === t) {
    state.active = null;
    const next = state.tabs[i] || state.tabs[i - 1];
    if (next) activate(next);
    else showEmpty();
  } else {
    renderTabs();
  }
  syncWindowDocs();
  return true;
}

function showEmpty() {
  state.active = null;
  ui.app.dataset.empty = "true";
  ui.src.value = "";
  ui.doc.innerHTML = "";
  closeFind();
  updateHeader();
  drawRecent();
  drawDrafts();
  emit("activate", null);
}

function cycleTab(dir) {
  if (state.tabs.length < 2) return;
  const i = state.tabs.indexOf(cur());
  activate(state.tabs[(i + dir + state.tabs.length) % state.tabs.length]);
}

function renderTabs() {
  ui.tabs.replaceChildren(...state.tabs.map((t) => {
    const el = document.createElement("div");
    el.className = "tab";
    el.setAttribute("role", "tab");
    el.setAttribute("aria-selected", String(t === cur()));
    el.title = t.doc.path || t.doc.name;
    el.innerHTML = '<span class="t-name"></span><span class="t-ink" hidden></span><span class="t-close" title="Fechar (Ctrl W)"><svg class="ic"><use href="#i-x"/></svg></span>';
    el.querySelector(".t-name").textContent = t.doc.name;
    el.querySelector(".t-ink").hidden = !isDirty(t);
    el.addEventListener("mousedown", (e) => {
      if (e.button === 1) { e.preventDefault(); closeTab(t); }
    });
    el.addEventListener("click", (e) => {
      if (e.target.closest(".t-close")) closeTab(t);
      else if (t !== cur()) activate(t);
    });
    return el;
  }));
  ui.tabs.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function syncWindowDocs() {
  invoke("set_window_docs", { paths: state.tabs.map((t) => t.doc.path).filter(Boolean) }).catch(() => {});
  emit("tabs");
}

function updateHeader() {
  const t = cur();
  const dirty = isDirty(t);
  ui.ink.hidden = !dirty;
  ui.save.disabled = !t || (!dirty && !!t.doc.path);
  ui.name.textContent = t ? t.doc.name : "MD Control";
  ui.path.textContent = t?.doc.dir || "";
  ui.path.title = t?.doc.path || "";
  ui.stDisk.hidden = !t?.diskGone;
  ui.stDisk.textContent = "Apagado do disco";
  const title = t ? `${dirty ? "• " : ""}${t.doc.name} — MD Control` : "MD Control";
  document.title = title;
  win?.setTitle(title).catch(() => {});
}

/* ---------- Modos ---------- */

function setMode(mode, { keepFocus = false } = {}) {
  state.mode = mode;
  ui.app.dataset.mode = mode;
  for (const b of document.querySelectorAll(".mode")) {
    b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
  }
  store.set("mode", mode);
  if (mode !== "code") renderNow();
  if (mode !== "read") {
    requestAnimationFrame(() => {
      refreshEditor(true);
      if (!keepFocus || document.activeElement === document.body) ui.src.focus({ preventScroll: true });
    });
  } else if (!keepFocus) {
    ui.preview.focus({ preventScroll: true });
  }
  if (!ui.find.hidden) runFind(false);
  emit("mode", mode);
}

/* ---------- Abrir e guardar ---------- */

async function openDialog() {
  try {
    const docs = await invoke("pick_open_many", { dir: cur()?.doc.dir || null });
    for (const d of docs) openTab(d);
  } catch (e) { toast(String(e)); }
}

async function openPath(path) {
  const open = state.tabs.find((t) => samePath(t.doc.path, path));
  if (open) { activate(open); return; }
  try {
    openTab(await invoke("open_path", { path }));
  } catch (e) {
    toast(String(e));
    removeRecent(path);
  }
}

async function save(t = cur(), forceAs = false) {
  if (!t) return false;
  if (t === cur()) stash();
  let path = t.doc.path;
  if (!path || forceAs) {
    try {
      path = await invoke("pick_save", { name: t.doc.name, dir: t.doc.dir || null });
    } catch (e) { toast(String(e)); return false; }
    if (!path) return false;
  }
  try {
    const text = t.text;
    const saved = await invoke("save_file", { path, content: text, crlf: t.doc.crlf, bom: t.doc.bom });
    const oldKey = t.draftKey;
    t.doc = { path: saved.path, name: saved.name, dir: saved.dir, crlf: t.doc.crlf, bom: t.doc.bom };
    t.saved = text;
    t.stamp = saved.stamp;
    t.diskGone = false;
    t.draftKey = `draft:${saved.path.toLowerCase()}`;
    store.del(oldKey);
    store.del(t.draftKey);
    addRecent(saved.path, saved.name, saved.dir);
    syncWindowDocs();
    if (t === cur()) updateHeader();
    renderTabs();
    return true;
  } catch (e) {
    toast(String(e));
    return false;
  }
}

async function saveAll() {
  stash();
  for (const t of state.tabs.filter(isDirty)) {
    if (!t.doc.path) activate(t);
    if (!(await save(t))) return false;
  }
  return true;
}

/* ---------- Rascunhos (recuperação depois de uma falha) ---------- */

let draftTimer = 0;
function scheduleDraft() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(writeDraft, 1200);
}
function writeDraft(t = cur()) {
  if (!t) return;
  if (t === cur()) stash();
  if (!isDirty(t)) { store.del(t.draftKey); return; }
  store.set(t.draftKey, { text: t.text, path: t.doc.path, name: t.doc.name, dir: t.doc.dir, at: Date.now(), base: t.saved.length });
}

async function offerDraft(t) {
  const d = store.get(t.draftKey, null);
  if (!d || typeof d.text !== "string") return;
  if (d.text === t.saved) { store.del(t.draftKey); return; }
  const when = new Date(d.at).toLocaleString("pt-PT", { dateStyle: "short", timeStyle: "short" });
  const r = await dialog(`Recuperar alterações em ${t.doc.name}?`,
    `Há alterações que não foram guardadas, de ${when}. Podes recuperá-las ou abrir o arquivo como está no disco`, [
      { id: "discard", label: "Descartar", left: true },
      { id: "restore", label: "Recuperar", primary: true },
    ]);
  if (r === "restore") {
    if (cur() !== t) activate(t);
    replaceAllText(d.text);
  } else if (r === "discard") {
    store.del(t.draftKey);
  }
}

function drawDrafts() {
  const keys = store.keys("draft:untitled:");
  const drafts = keys.map((k) => ({ k, d: store.get(k, null) })).filter((x) => x.d && x.d.text);
  ui.draftBox.hidden = drafts.length === 0;
  ui.draftList.replaceChildren(...drafts.map(({ k, d }) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.innerHTML = '<svg class="ic"><use href="#i-file"/></svg><span class="r-name"></span><span class="r-dir r-date"></span>';
    b.querySelector(".r-name").textContent = d.text.split("\n").find((l) => l.trim())?.replace(/^#+\s*/, "").slice(0, 48) || d.name;
    b.querySelector(".r-dir").textContent = new Date(d.at).toLocaleString("pt-PT", { dateStyle: "short", timeStyle: "short" });
    b.addEventListener("click", () => newDoc(d.text, k));
    li.append(b);
    return li;
  }));
}

/* ---------- Mudanças feitas fora do programa ---------- */

let checking = false;
async function checkDisk() {
  if (checking) return;
  checking = true;
  try {
    for (const t of state.tabs.filter((x) => x.doc.path)) {
      let stamp = null;
      try { stamp = await invoke("file_stamp", { path: t.doc.path }); } catch { /* ignora */ }
      if (stamp === null || stamp === undefined) {
        if (!t.diskGone) {
          t.diskGone = true;
          toast(`${t.doc.name} já não existe no disco. Guarda-o para o recriar`);
        }
        continue;
      }
      t.diskGone = false;
      if (stamp === t.stamp) continue;
      if (t === cur()) stash();
      if (!isDirty(t)) {
        await reloadTab(t);
        toast(`${t.doc.name} foi alterado fora do programa e foi recarregado`);
      } else {
        if (t !== cur()) activate(t);
        const r = await dialog(`${t.doc.name} mudou no disco`,
          "Outro programa alterou este arquivo e tu também tens alterações por guardar", [
            { id: "keep", label: "Manter as minhas" },
            { id: "reload", label: "Recarregar do disco", primary: true },
          ]);
        if (r === "reload") await reloadTab(t, true);
        else t.stamp = stamp; // não pergunta outra vez por esta versão
      }
    }
  } finally {
    checking = false;
    updateHeader();
  }
}

async function reloadTab(t, discard = false) {
  try {
    const d = await invoke("open_path", { path: t.doc.path });
    t.saved = d.content;
    t.stamp = d.stamp;
    t.doc.crlf = d.crlf;
    t.doc.bom = d.bom;
    if (discard || !isDirty(t)) t.text = d.content;
    t.rendered = null;
    if (discard) store.del(t.draftKey);
    if (t === cur()) {
      const sel = [ui.src.selectionStart, ui.src.selectionEnd];
      const top = ui.src.scrollTop;
      ui.src.value = t.text;
      ui.src.setSelectionRange(Math.min(sel[0], t.text.length), Math.min(sel[1], t.text.length));
      ui.src.scrollTop = top;
      refreshEditor(true);
      updateStatus();
      renderNow();
    }
    renderTabs();
  } catch (e) { toast(String(e)); }
}

/* ---------- Pré-visualização ---------- */

function scheduleRender() {
  if (state.mode === "code") return;
  clearTimeout(state.renderTimer);
  state.renderTimer = setTimeout(renderNow, 120);
}

async function renderNow() {
  clearTimeout(state.renderTimer);
  const t = cur();
  if (!t) return;
  const text = ui.src.value;
  if (text === t.rendered) return;
  t.rendered = text;
  let html;
  try {
    html = await invoke("render_markdown", { src: text });
  } catch (e) { toast(String(e)); return; }
  if (t.rendered !== text || cur() !== t) return; // chegou uma versão mais nova
  if (!text.trim()) html = '<p class="doc-empty">Documento vazio. Muda para Código para escrever</p>';
  ui.doc.innerHTML = html;
  fixDoc();
  emit("rendered", t);
  t.html = ui.doc.innerHTML;
  if (!ui.find.hidden && state.mode === "read") runFind(false);
}

function slug(s) {
  return s.toLowerCase().trim()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^\w\s-]/g, "").replace(/\s+/g, "-");
}

function isExternal(u) { return /^[a-z][a-z0-9+.-]*:/i.test(u) && !/^[a-z]:[\\/]/i.test(u); }

function resolveLocal(rel) {
  const dir = cur()?.doc.dir || "";
  let p = decodeURI(rel.split("#")[0].split("?")[0]).replace(/\//g, "\\");
  if (/^[a-z]:\\/i.test(p) || p.startsWith("\\\\")) return p;
  const parts = dir.split("\\").filter(Boolean);
  for (const seg of p.split("\\")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  const root = dir.startsWith("\\\\") ? "\\\\" : "";
  return root + parts.join("\\");
}

function fixDoc() {
  const used = new Map();
  for (const h of ui.doc.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
    if (h.id) continue;
    const id = slug(h.textContent) || "sec";
    const n = used.get(id) || 0;
    used.set(id, n + 1);
    h.id = n ? `${id}-${n}` : id;
  }
  for (const img of ui.doc.querySelectorAll("img")) {
    const s = img.getAttribute("src") || "";
    if (s && !isExternal(s) && cur()?.doc.dir && T?.core?.convertFileSrc) {
      img.dataset.src = s; // o original, para exportar
      img.src = T.core.convertFileSrc(resolveLocal(s));
    }
    img.loading = "lazy";
  }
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

/* ---------- Cores da sintaxe ---------- */

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const span = (cls, html) => `<span class="${cls}">${html}</span>`;

/** Realce dentro de uma linha (texto já sem marcadores de bloco). */
function inline(text) {
  // Separa o código `entre acentos` para não mexer no que está lá dentro
  const parts = text.split(/(`+[^`]*`+)/);
  return parts.map((p, i) => {
    if (i % 2) return span("t-code", esc(p));
    let h = esc(p);
    h = h.replace(/(!?\[)([^\]]*)(\]\()([^)\s]*)((?:\s+"[^"]*")?\))/g,
      (_, a, txt, b, url, c) => span("t-mark", a) + span("t-link", txt) + span("t-mark", b) + span("t-url", url) + span("t-mark", c));
    h = h.replace(/&lt;(https?:\/\/[^\s&]+)&gt;/g, (_, u) => span("t-mark", "&lt;") + span("t-link", u) + span("t-mark", "&gt;"));
    h = h.replace(/&lt;\/?[a-zA-Z][^&]*?&gt;/g, (m) => span("t-html", m));
    h = h.replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, (_, m, x) => span("t-mark", m) + span("t-strong", x) + span("t-mark", m));
    h = h.replace(/(^|[^*\w])(\*|_)(?=[^\s*_])(.+?)(?<=[^\s*_])\2(?![*\w])/g,
      (_, pre, m, x) => pre + span("t-mark", m) + span("t-em", x) + span("t-mark", m));
    h = h.replace(/(~~)(?=\S)(.+?)(?<=\S)~~/g, (_, m, x) => span("t-mark", m) + span("t-strike", x) + span("t-mark", m));
    return h;
  }).join("");
}

/** Converte todas as linhas em HTML com cores. */
function highlight(lines) {
  const out = new Array(lines.length);
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const f = line.match(/^(\s{0,3})(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (f && f[2][0] === fence[0] && f[2].length >= fence.length && !f[3].trim()) {
        fence = null;
        out[i] = span("t-mark", esc(line));
      } else {
        out[i] = span("t-block", esc(line));
      }
      continue;
    }
    if (f) {
      fence = f[2];
      out[i] = span("t-mark", esc(f[1] + f[2])) + span("t-url", esc(f[3]));
      continue;
    }
    let m;
    if ((m = line.match(/^(\s{0,3}#{1,6})(\s.*|$)/))) {
      out[i] = span("t-mark", esc(m[1])) + span("t-h", inline(m[2]));
    } else if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out[i] = span("t-mark", esc(line));
    } else if ((m = line.match(/^(\s*(?:&gt;|>)[\s>]*)(.*)$/)) && line.trimStart().startsWith(">")) {
      out[i] = span("t-mark", esc(m[1])) + span("t-quote", inline(m[2]));
    } else if ((m = line.match(/^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\]\s+)?(.*)$/))) {
      out[i] = esc(m[1]) + span("t-mark", esc(m[2])) + m[3] + (m[4] ? span("t-task", esc(m[4])) : "") + inline(m[5]);
    } else if (/^\s*\|/.test(line)) {
      out[i] = line.split(/(\|)/).map((p) => (p === "|" ? span("t-mark", "|") : /^\s*:?-{2,}:?\s*$/.test(p) ? span("t-mark", esc(p)) : inline(p))).join("");
    } else if (/^\s{0,3}(=+|-+)\s*$/.test(line) && i > 0 && lines[i - 1].trim()) {
      out[i] = span("t-mark", esc(line));
    } else {
      out[i] = inline(line);
    }
  }
  return out;
}

/* ---------- Editor ---------- */

let hlFrame = 0;
let lastHlText = null;

function refreshEditor(force = false) {
  if (force) lastHlText = null;
  cancelAnimationFrame(hlFrame);
  hlFrame = requestAnimationFrame(paintEditor);
}

function paintEditor() {
  const text = ui.src.value;
  const lines = text.split("\n");
  const plain = text.length > MAX_HL_CHARS || lines.length > MAX_HL_LINES;
  ui.codeWrap.classList.toggle("plain", plain);
  ui.app.dataset.wrap = String(state.wrap && !plain);

  if (state.wrap && !plain) ui.hl.style.width = ui.fl.style.width = `${ui.src.clientWidth}px`;
  else ui.hl.style.width = ui.fl.style.width = "";

  if (!plain && text !== lastHlText) {
    lastHlText = text;
    const html = highlight(lines);
    ui.hl.innerHTML = html.map((l) => `<div>${l}</div>`).join("");
    if (!ui.find.hidden) paintFindLayer();
  }
  updateGutter(lines.length, plain);
  syncScroll();
}

/** Números de linha. Com quebra de linha, cada número fica da altura da sua linha. */
function updateGutter(n, plain) {
  const wrap = state.wrap && !plain;
  if (n !== state.lineCount || wrap) {
    state.lineCount = n;
    let html = "";
    if (wrap) {
      const rows = ui.hl.children;
      for (let i = 0; i < n; i++) html += `<div style="height:${rows[i]?.offsetHeight || LINE}px">${i + 1}</div>`;
    } else {
      for (let i = 1; i <= n; i++) html += `<div>${i}</div>`;
    }
    ui.nums.innerHTML = html;
    ui.gutter.style.minWidth = `${Math.max(3, String(n).length) * 8 + 32}px`;
    lastOn = null;
  }
  markCaretLine();
}

function caretLine() {
  const v = ui.src.value, pos = ui.src.selectionStart;
  let line = 1, last = -1;
  for (let i = v.indexOf("\n"); i !== -1 && i < pos; i = v.indexOf("\n", i + 1)) { line++; last = i; }
  return { line, col: pos - last };
}

let lastOn = null;
function markCaretLine() {
  const { line } = caretLine();
  const el = ui.nums.children[line - 1];
  if (lastOn && lastOn !== el) lastOn.classList.remove("on");
  if (el) el.classList.add("on");
  lastOn = el;
  const row = ui.hl.children[line - 1];
  const wrapOn = ui.app.dataset.wrap === "true";
  const top = wrapOn && row ? row.offsetTop : PAD + (line - 1) * LINE;
  const h = wrapOn && row ? row.offsetHeight : LINE;
  ui.cur.style.height = `${h}px`;
  ui.cur.style.transform = `translateY(${top - ui.src.scrollTop}px)`;
  ui.cur.style.visibility = ui.src.selectionStart !== ui.src.selectionEnd ? "hidden" : "visible";
}

function syncScroll() {
  const x = ui.src.scrollLeft, y = ui.src.scrollTop;
  const tr = `translate(${-x}px, ${-y}px)`;
  ui.hl.style.transform = tr;
  ui.fl.style.transform = tr;
  ui.nums.style.transform = `translateY(${-y}px)`;
  markCaretLine();
}

function updateStatus() {
  const { line, col } = caretLine();
  ui.stPos.textContent = `Ln ${line}, Col ${col}`;
  const words = (ui.src.value.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) || []).length;
  ui.stWords.textContent = `${words.toLocaleString("pt-PT")} ${words === 1 ? "palavra" : "palavras"}`;
}

function onTextChanged() {
  const t = cur();
  if (!t) return;
  const wasDirty = isDirty(t);
  t.text = ui.src.value;
  refreshEditor();
  updateStatus();
  scheduleRender();
  scheduleDraft();
  if (wasDirty !== isDirty(t)) { updateHeader(); renderTabs(); }
  if (!ui.find.hidden) runFind(false, true);
  emit("text", t);
}

ui.src.addEventListener("input", onTextChanged);
ui.src.addEventListener("scroll", () => { syncScroll(); syncPreviewScroll(); }, { passive: true });
for (const ev of ["keyup", "click", "focus"]) {
  ui.src.addEventListener(ev, () => { markCaretLine(); updateStatus(); });
}
document.addEventListener("selectionchange", () => {
  if (document.activeElement === ui.src) { markCaretLine(); updateStatus(); }
});
new ResizeObserver(() => refreshEditor(state.wrap)).observe(ui.codeWrap);

/** Substitui todo o texto mantendo o desfazer (Ctrl Z). */
function replaceAllText(text) {
  ui.src.focus({ preventScroll: true });
  ui.src.select();
  document.execCommand("insertText", false, text);
  if (ui.src.value !== text) { ui.src.value = text; onTextChanged(); }
}

/** Substitui um intervalo e selecciona [selStart, selEnd] relativo ao início. */
function replaceRange(start, end, text, selStart = text.length, selEnd = selStart) {
  ui.src.focus({ preventScroll: true });
  ui.src.setSelectionRange(start, end);
  if (!document.execCommand("insertText", false, text)) {
    ui.src.setRangeText(text, start, end, "end");
    onTextChanged();
  }
  ui.src.setSelectionRange(start + selStart, start + selEnd);
}

// Tab indenta; Shift Tab tira indentação; Enter continua listas
ui.src.addEventListener("keydown", (e) => {
  const ta = ui.src;
  if (e.key === "Tab" && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    const { selectionStart: s, selectionEnd: end, value: v } = ta;
    const ls = v.lastIndexOf("\n", s - 1) + 1;
    if (s === end && !e.shiftKey) { document.execCommand("insertText", false, "  "); return; }
    const le = end > s && v[end - 1] === "\n" ? end - 1 : end;
    const block = v.slice(ls, le);
    const changed = e.shiftKey ? block.replace(/^( {1,2}|\t)/gm, "") : block.replace(/^/gm, "  ");
    replaceRange(ls, le, changed, 0, changed.length);
    return;
  }
  if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.altKey) {
    const { selectionStart: s, selectionEnd: end, value: v } = ta;
    if (s !== end) return;
    const ls = v.lastIndexOf("\n", s - 1) + 1;
    const line = v.slice(ls, s);
    const m = line.match(/^(\s*)((?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?|>\s?)?/);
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

/* ---------- Rolagem sincronizada por linha (Lado a lado) ---------- */

// O Rust marca cada bloco de topo com data-line="N" (linha onde começa no texto).
// Cada lado converte a sua posição numa linha (fraccionária) e o outro vai lá.

/** Posição vertical (px) da linha N (1 = primeira, pode ser fraccionária) no editor. */
function editorYOfLine(line) {
  const i = Math.max(0, Math.floor(line) - 1), frac = line - 1 - i;
  if (ui.app.dataset.wrap === "true") {
    const row = ui.hl.children[i];
    if (row) return row.offsetTop + frac * row.offsetHeight;
  }
  return PAD + (line - 1) * LINE;
}

/** Linha (fraccionária) que está na posição vertical y do editor. */
function editorLineAtY(y) {
  if (ui.app.dataset.wrap === "true") {
    const rows = ui.hl.children;
    let lo = 0, hi = rows.length - 1;
    if (hi < 0) return 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (rows[mid].offsetTop <= y) lo = mid; else hi = mid - 1;
    }
    const r = rows[lo];
    return lo + 1 + Math.min(1, Math.max(0, (y - r.offsetTop) / Math.max(1, r.offsetHeight)));
  }
  return Math.max(1, (y - PAD) / LINE + 1);
}

/** Blocos marcados da pré-visualização: [{ line, y }] por ordem. */
function previewAnchors() {
  const base = ui.preview.getBoundingClientRect().top - ui.preview.scrollTop;
  const out = [];
  for (const el of ui.doc.querySelectorAll("[data-line]")) {
    const line = Number(el.dataset.line);
    const y = el.getBoundingClientRect().top - base;
    if (out.length && (line <= out[out.length - 1].line || y < out[out.length - 1].y)) continue;
    out.push({ line, y });
  }
  return out;
}

/** Interpola entre os blocos: de linha para y (toY = true) ou de y para linha. */
function mapAnchors(anchors, value, toY) {
  const from = toY ? "line" : "y", to = toY ? "y" : "line";
  let lo = 0, hi = anchors.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (anchors[mid][from] <= value) lo = mid; else hi = mid - 1;
  }
  const a = anchors[lo], b = anchors[lo + 1];
  if (value < a[from]) return a[to] * (value / Math.max(1, a[from]));
  if (!b) {
    // Depois do último bloco: proporcional até ao fim
    const endFrom = toY ? state.lineCount + 1 : ui.preview.scrollHeight;
    const endTo = toY ? ui.preview.scrollHeight : state.lineCount + 1;
    const r = (value - a[from]) / Math.max(1, endFrom - a[from]);
    return a[to] + r * (endTo - a[to]);
  }
  const r = (value - a[from]) / Math.max(1, b[from] - a[from]);
  return a[to] + r * (b[to] - a[to]);
}

let syncing = 0;
function proportional(a, b) {
  const r = a.scrollTop / Math.max(1, a.scrollHeight - a.clientHeight);
  b.scrollTop = r * (b.scrollHeight - b.clientHeight);
}
function lockSync() {
  cancelAnimationFrame(syncing);
  syncing = requestAnimationFrame(() => requestAnimationFrame(() => (syncing = 0)));
}

function syncPreviewScroll() {
  if (state.mode !== "split" || syncing) return;
  lockSync();
  const anchors = previewAnchors();
  if (!anchors.length) return proportional(ui.src, ui.preview);
  if (ui.src.scrollTop >= ui.src.scrollHeight - ui.src.clientHeight - 2) {
    ui.preview.scrollTop = ui.preview.scrollHeight;
    return;
  }
  const line = editorLineAtY(ui.src.scrollTop + PAD);
  ui.preview.scrollTop = mapAnchors(anchors, line, true) - 16;
}

ui.preview.addEventListener("scroll", () => {
  if (state.mode !== "split" || syncing) return;
  lockSync();
  const anchors = previewAnchors();
  if (!anchors.length) return proportional(ui.preview, ui.src);
  const line = mapAnchors(anchors, ui.preview.scrollTop + 16, false);
  ui.src.scrollTop = editorYOfLine(line) - PAD;
}, { passive: true });

/* ---------- Formatação ---------- */

function selection() {
  const { selectionStart: s, selectionEnd: e, value: v } = ui.src;
  return { s, e, v, text: v.slice(s, e) };
}

/** Envolve a selecção com marcadores; se já estiver envolvida, tira-os. */
function wrapWith(before, after = before, placeholder = "texto") {
  const { s, e, v, text } = selection();
  if (v.slice(s - before.length, s) === before && v.slice(e, e + after.length) === after) {
    replaceRange(s - before.length, e + after.length, text, 0, text.length);
    return;
  }
  if (text.startsWith(before) && text.endsWith(after) && text.length >= before.length + after.length) {
    const inner = text.slice(before.length, text.length - after.length);
    replaceRange(s, e, inner, 0, inner.length);
    return;
  }
  const inner = text || placeholder;
  replaceRange(s, e, before + inner + after, before.length, before.length + inner.length);
}

/** Linhas inteiras abrangidas pela selecção. */
function selectedLines() {
  const { s, e, v } = selection();
  const ls = v.lastIndexOf("\n", s - 1) + 1;
  let le = v.indexOf("\n", e > s && v[e - 1] === "\n" ? e - 1 : e);
  if (le === -1) le = v.length;
  return { ls, le, lines: v.slice(ls, le).split("\n") };
}

/** Põe ou tira um prefixo em cada linha (listas, citações). */
function togglePrefix(re, make) {
  const { ls, le, lines } = selectedLines();
  const all = lines.filter((l) => l.trim()).every((l) => re.test(l));
  let n = 0;
  const out = lines.map((l) => {
    if (!l.trim() && lines.length > 1) return l;
    const bare = l.replace(/^(\s*)(?:[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s?)/, "$1");
    if (all) return bare;
    const ind = bare.match(/^\s*/)[0];
    return ind + make(++n) + bare.slice(ind.length);
  });
  const text = out.join("\n");
  replaceRange(ls, le, text, text.length);
}

function cycleHeading() {
  const { ls, le, lines } = selectedLines();
  const out = lines.map((l) => {
    const m = l.match(/^(\s{0,3})(#{1,6})\s+/);
    if (!m) return "## " + l.trimStart();
    if (m[2].length >= 3) return l.slice(m[0].length);
    return "#".repeat(m[2].length + 1) + " " + l.slice(m[0].length);
  });
  const text = out.join("\n");
  replaceRange(ls, le, text, text.length);
}

function insertLink() {
  const { s, e, text } = selection();
  if (/^(https?:\/\/|www\.)\S+$/.test(text)) {
    const t = `[](${text})`;
    replaceRange(s, e, t, 1, 1);
  } else {
    const label = text || "texto";
    const t = `[${label}](https://)`;
    replaceRange(s, e, t, label.length + 3, label.length + 11);
  }
}

function insertCode() {
  const { s, e, text } = selection();
  if (text.includes("\n")) {
    const v = ui.src.value;
    const pre = s > 0 && v[s - 1] !== "\n" ? "\n" : "";
    const block = `${pre}\`\`\`\n${text.replace(/\n$/, "")}\n\`\`\`\n`;
    replaceRange(s, e, block, pre.length + 3, pre.length + 3);
  } else {
    wrapWith("`", "`", "código");
  }
}

function insertBlock(md, selFrom, selTo) {
  const { s, e, v } = selection();
  const pre = s > 0 && v[s - 1] !== "\n" ? "\n\n" : s > 1 && v[s - 2] !== "\n" ? "\n" : "";
  replaceRange(s, e, pre + md, pre.length + selFrom, pre.length + selTo);
}

function insertTable() {
  insertBlock("| Coluna 1 | Coluna 2 | Coluna 3 |\n| -------- | -------- | -------- |\n| Texto    | Texto    | Texto    |\n", 2, 10);
}

/** Alinha as colunas da tabela onde está o cursor. */
function tidyTable() {
  const v = ui.src.value, pos = ui.src.selectionStart;
  const lines = v.split("\n");
  let idx = 0, acc = 0;
  while (idx < lines.length - 1 && acc + lines[idx].length < pos) { acc += lines[idx].length + 1; idx++; }
  const isRow = (l) => /^\s*\|/.test(l || "");
  if (!isRow(lines[idx])) { toast("Põe o cursor dentro de uma tabela"); return; }
  let a = idx, b = idx;
  while (a > 0 && isRow(lines[a - 1])) a--;
  while (b < lines.length - 1 && isRow(lines[b + 1])) b++;

  const rows = lines.slice(a, b + 1).map((l) => {
    let s = l.trim();
    if (s.startsWith("|")) s = s.slice(1);
    if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
    return s.split(/(?<!\\)\|/).map((c) => c.trim());
  });
  const sepIdx = rows.findIndex((r) => r.length && r.every((c) => /^:?-{1,}:?$/.test(c)));
  const cols = Math.max(...rows.map((r) => r.length));
  const align = Array.from({ length: cols }, (_, i) => {
    const c = sepIdx >= 0 ? rows[sepIdx][i] || "" : "";
    return c.startsWith(":") && c.endsWith(":") ? "c" : c.endsWith(":") ? "r" : c.startsWith(":") ? "l" : "";
  });
  const width = Array.from({ length: cols }, (_, i) =>
    Math.max(3, ...rows.map((r, k) => (k === sepIdx ? 0 : [...(r[i] || "")].length))));
  const pad = (txt, w, al) => {
    const gap = w - [...txt].length;
    if (al === "r") return " ".repeat(gap) + txt;
    if (al === "c") return " ".repeat(Math.floor(gap / 2)) + txt + " ".repeat(Math.ceil(gap / 2));
    return txt + " ".repeat(gap);
  };
  const out = rows.map((r, k) => {
    const cells = Array.from({ length: cols }, (_, i) => {
      if (k === sepIdx) {
        const al = align[i], w = width[i];
        return al === "c" ? ":" + "-".repeat(w - 2) + ":" : al === "r" ? "-".repeat(w - 1) + ":" : al === "l" ? ":" + "-".repeat(w - 1) : "-".repeat(w);
      }
      return pad(r[i] || "", width[i], align[i]);
    });
    return "| " + cells.join(" | ") + " |";
  });
  const start = lines.slice(0, a).reduce((n, l) => n + l.length + 1, 0);
  const end = start + lines.slice(a, b + 1).join("\n").length;
  const text = out.join("\n");
  replaceRange(start, end, text, 0, 0);
}

async function insertImageFromDisk() {
  const t = cur();
  if (!t?.doc.dir || !t.doc.path) { toast("Guarda o arquivo primeiro, para as imagens ficarem ao lado dele"); return; }
  try {
    const p = await invoke("pick_image", { dir: t.doc.dir });
    if (p) await insertImageFile(p);
  } catch (e) { toast(String(e)); }
}

async function insertImageFile(path) {
  const t = cur();
  const rel = await invoke("import_image", { dir: t.doc.dir, src: path });
  insertImageLink(rel);
}

function insertImageLink(rel) {
  const { s, e, text } = selection();
  const alt = text || "";
  const url = rel.includes(" ") ? `<${rel}>` : rel;
  replaceRange(s, e, `![${alt}](${url})`, 2, 2 + alt.length);
}

function format(kind) {
  if (!cur()) return;
  if (state.mode === "read") setMode("split");
  switch (kind) {
    case "bold": return wrapWith("**", "**", "negrito");
    case "italic": return wrapWith("*", "*", "itálico");
    case "strike": return wrapWith("~~", "~~", "riscado");
    case "code": return insertCode();
    case "link": return insertLink();
    case "heading": return cycleHeading();
    case "quote": return togglePrefix(/^\s*>/, () => "> ");
    case "ul": return togglePrefix(/^\s*[-*+]\s+(?!\[[ xX]\])/, () => "- ");
    case "ol": return togglePrefix(/^\s*\d+[.)]\s+/, (n) => `${n}. `);
    case "task": return togglePrefix(/^\s*[-*+]\s+\[[ xX]\]/, () => "- [ ] ");
    case "table": return insertTable();
    case "tidy": return tidyTable();
    case "image": return insertImageFromDisk();
  }
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-fmt]");
  if (b) format(b.dataset.fmt);
});

// Colar imagens: ficam na pasta "imagens" ao lado do arquivo
ui.src.addEventListener("paste", async (e) => {
  const item = [...(e.clipboardData?.items || [])].find((i) => i.kind === "file" && i.type.startsWith("image/"));
  if (!item) return;
  e.preventDefault();
  const t = cur();
  if (!t?.doc.path) { toast("Guarda o arquivo primeiro, para as imagens ficarem ao lado dele"); return; }
  const file = item.getAsFile();
  const ext = ({ "image/jpeg": "jpg", "image/svg+xml": "svg" })[file.type] || file.type.split("/")[1] || "png";
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    const rel = await invoke("save_image", { dir: t.doc.dir, ext, data: btoa(bin) });
    insertImageLink(rel);
    toast(`Imagem guardada em ${rel}`);
  } catch (err) { toast(String(err)); }
});

/* ---------- Quebra de linha e ortografia ---------- */

function applyEditorPrefs() {
  ui.app.dataset.wrap = String(state.wrap);
  ui.src.wrap = state.wrap ? "soft" : "off";
  ui.src.spellcheck = state.spell;
  $("tbWrap").setAttribute("aria-pressed", String(state.wrap));
  $("tbSpell").setAttribute("aria-pressed", String(state.spell));
  $("miWrap").setAttribute("aria-checked", String(state.wrap));
  $("miSpell").setAttribute("aria-checked", String(state.spell));
  state.lineCount = -1;
  refreshEditor(true);
}
function toggleWrap() { state.wrap = !state.wrap; store.set("wrap", state.wrap); applyEditorPrefs(); }
function toggleSpell() {
  state.spell = !state.spell;
  store.set("spell", state.spell);
  applyEditorPrefs();
  // O Chromium só volta a verificar quando o texto recebe foco outra vez
  ui.src.blur(); ui.src.focus({ preventScroll: true });
}

/* ---------- Procurar e substituir ---------- */

const find = { matches: [], index: -1, inPreview: false };

function openFind(replace = false) {
  if (!cur()) return;
  if (replace && state.mode === "read") setMode("split");
  ui.find.hidden = false;
  $("replaceRow").hidden = !replace;
  $("findToggle").setAttribute("aria-expanded", String(replace));
  const { text } = selection();
  if (text && !text.includes("\n") && state.mode !== "read") ui.findInput.value = text;
  else {
    const sel = window.getSelection()?.toString();
    if (sel && !sel.includes("\n") && state.mode === "read") ui.findInput.value = sel;
  }
  ui.findInput.focus();
  ui.findInput.select();
  runFind(true);
}

function closeFind() {
  ui.find.hidden = true;
  find.matches = [];
  ui.fl.innerHTML = "";
  if (window.CSS?.highlights) { CSS.highlights.delete("find"); CSS.highlights.delete("find-cur"); }
}

function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

function findRegex() {
  const q = ui.findInput.value;
  if (!q) return null;
  const cs = $("findCase").getAttribute("aria-pressed") === "true";
  return new RegExp(escRe(q), cs ? "g" : "gi");
}

/** Recalcula os resultados. jump: ir para o resultado mais próximo do cursor. */
function runFind(jump, quiet = false) {
  const re = findRegex();
  find.inPreview = state.mode === "read";
  find.matches = [];
  if (re) {
    if (find.inPreview) {
      const walker = document.createTreeWalker(ui.doc, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        for (const m of n.nodeValue.matchAll(re)) find.matches.push({ node: n, start: m.index, end: m.index + m[0].length });
      }
    } else {
      for (const m of ui.src.value.matchAll(re)) find.matches.push({ start: m.index, end: m.index + m[0].length });
    }
  }
  if (find.matches.length === 0) find.index = -1;
  else if (jump || find.index < 0 || find.index >= find.matches.length) {
    const from = find.inPreview ? 0 : ui.src.selectionStart;
    const i = find.matches.findIndex((m) => m.start >= from);
    find.index = i < 0 ? 0 : i;
  }
  paintFind(jump && !quiet);
}

function paintFind(scroll) {
  const n = find.matches.length;
  ui.findCount.textContent = ui.findInput.value ? (n ? `${find.index + 1} de ${n}` : "Sem resultados") : "";
  ui.findCount.classList.toggle("none", !!ui.findInput.value && !n);
  if (find.inPreview) {
    ui.fl.innerHTML = "";
    if (!window.CSS?.highlights) return;
    const all = new Highlight(), one = new Highlight();
    find.matches.forEach((m, i) => {
      const r = new Range();
      r.setStart(m.node, m.start);
      r.setEnd(m.node, m.end);
      (i === find.index ? one : all).add(r);
      if (i === find.index && scroll) m.node.parentElement?.scrollIntoView({ block: "center" });
    });
    CSS.highlights.set("find", all);
    CSS.highlights.set("find-cur", one);
  } else {
    if (window.CSS?.highlights) { CSS.highlights.delete("find"); CSS.highlights.delete("find-cur"); }
    paintFindLayer();
    if (scroll && find.index >= 0) revealMatch(find.matches[find.index]);
  }
}

/** Camada com as marcas amarelas por baixo do texto do editor. */
function paintFindLayer() {
  if (find.inPreview || !find.matches.length) { ui.fl.innerHTML = ""; return; }
  const v = ui.src.value;
  let html = "", last = 0;
  find.matches.forEach((m, i) => {
    html += esc(v.slice(last, m.start)) + `<mark${i === find.index ? ' class="cur"' : ""}>${esc(v.slice(m.start, m.end))}</mark>`;
    last = m.end;
  });
  html += esc(v.slice(last));
  ui.fl.innerHTML = html.split("\n").map((l) => `<div>${l}</div>`).join("");
}

function revealMatch(m) {
  // Selecciona sem tirar o foco da caixa de procura
  ui.src.setSelectionRange(m.start, m.end);
  const line = ui.src.value.slice(0, m.start).split("\n").length;
  const row = ui.hl.children[line - 1];
  const top = row && ui.app.dataset.wrap === "true" ? row.offsetTop : PAD + (line - 1) * LINE;
  const view = ui.src.clientHeight;
  if (top < ui.src.scrollTop + 40 || top > ui.src.scrollTop + view - 60) ui.src.scrollTop = Math.max(0, top - view / 3);
  markCaretLine();
  updateStatus();
}

function stepFind(dir) {
  if (ui.find.hidden) { openFind(); return; }
  if (!find.matches.length) { runFind(true); return; }
  find.index = (find.index + dir + find.matches.length) % find.matches.length;
  paintFind(true);
}

function replaceOne() {
  if (find.inPreview || find.index < 0) return;
  const m = find.matches[find.index];
  const rep = ui.replaceInput.value;
  replaceRange(m.start, m.end, rep, rep.length);
  ui.replaceInput.focus();
  runFind(false);
  if (find.matches.length) {
    const i = find.matches.findIndex((x) => x.start >= m.start + rep.length);
    find.index = i < 0 ? 0 : i;
    paintFind(true);
  }
}

function replaceAllMatches() {
  const re = findRegex();
  if (!re || find.inPreview) return;
  const n = find.matches.length;
  if (!n) return;
  const rep = ui.replaceInput.value;
  replaceAllText(ui.src.value.replace(re, () => rep));
  runFind(false);
  toast(`${n} ${n === 1 ? "substituição" : "substituições"}`);
}

ui.findInput.addEventListener("input", () => runFind(true));
ui.findInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); stepFind(e.shiftKey ? -1 : 1); }
});
ui.replaceInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); if (e.ctrlKey) replaceAllMatches(); else replaceOne(); }
});
$("findNext").addEventListener("click", () => stepFind(1));
$("findPrev").addEventListener("click", () => stepFind(-1));
$("findClose").addEventListener("click", () => { closeFind(); if (state.mode !== "read") ui.src.focus(); });
$("findCase").addEventListener("click", (e) => {
  const b = e.currentTarget;
  b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
  runFind(true);
});
$("findToggle").addEventListener("click", () => {
  const open = $("replaceRow").hidden;
  if (open && state.mode === "read") setMode("split");
  $("replaceRow").hidden = !open;
  $("findToggle").setAttribute("aria-expanded", String(open));
  (open ? ui.replaceInput : ui.findInput).focus();
});
$("replaceOne").addEventListener("click", replaceOne);
$("replaceAll").addEventListener("click", replaceAllMatches);
$("btnFind").addEventListener("click", () => (ui.find.hidden ? openFind() : closeFind()));

/* ---------- Recentes ---------- */

function getRecent() { return store.get("recent", []); }
function addRecent(path, name, dir) {
  const list = getRecent().filter((r) => r.path.toLowerCase() !== path.toLowerCase());
  list.unshift({ path, name, dir });
  store.set("recent", list.slice(0, 8));
  if (!cur()) drawRecent();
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
  if (open) ui.menu.querySelector("button:not([hidden])").focus();
}
ui.more.addEventListener("click", (e) => { e.stopPropagation(); toggleMenu(); });
document.addEventListener("click", (e) => { if (!ui.menu.hidden && !ui.menu.contains(e.target) && e.target !== ui.more) toggleMenu(false); });

async function act(name) {
  toggleMenu(false);
  switch (name) {
    case "open": return openDialog();
    case "new": return newDoc();
    case "save": return save();
    case "saveas": return save(cur(), true);
    case "saveall": return saveAll();
    case "close": return closeTab();
    case "theme": return toggleTheme();
    case "wrap": return toggleWrap();
    case "spell": return toggleSpell();
    case "window": return invoke("new_window").catch((e) => toast(String(e)));
    case "reveal":
      if (cur()?.doc.path) invoke("reveal_in_explorer", { path: cur().doc.path }).catch((e) => toast(String(e)));
      else toast("Guarda o arquivo primeiro");
      return;
    case "toc": return toggleToc();
    case "side": return toggleSide();
    case "chat": return toggleChat();
    case "provider": return openProvider();
    case "searchdir": return openSearchDir();
    case "settings": return openSettings();
    case "update": return checkUpdate(true);
    case "print": return printDoc();
    case "export": return exportHtml();
    case "default": return makeDefault();
    case "keys": ui.keys.hidden = false; ui.keys.querySelector("[data-close]").focus(); return;
    case "about": ui.about.hidden = false; ui.about.querySelector("[data-close]").focus(); return;
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (b) act(b.dataset.act);
});
for (const box of [ui.about, ui.keys, ui.settings]) {
  box.addEventListener("click", (e) => {
    const a = e.target.closest("a[href]");
    if (a) { e.preventDefault(); T?.opener?.openUrl(a.href).catch(() => {}); return; }
    if (e.target === box || e.target.closest("[data-close]")) box.hidden = true;
  });
}

$("btnOpen").addEventListener("click", openDialog);
ui.save.addEventListener("click", () => save());
for (const b of document.querySelectorAll(".mode")) b.addEventListener("click", () => setMode(b.dataset.mode));

/* ---------- Atalhos ---------- */

document.addEventListener("keydown", (e) => {
  if (!ui.dlg.hidden) return;
  if (e.key === "Escape") {
    if (!ui.menu.hidden) { toggleMenu(false); ui.more.focus(); return; }
    if (!ui.about.hidden) { ui.about.hidden = true; return; }
    if (!ui.keys.hidden) { ui.keys.hidden = true; return; }
    if (!ui.settings.hidden) { ui.settings.hidden = true; return; }
    if (!$("iaProv").hidden) { $("iaProv").hidden = true; return; }
    if (!ui.find.hidden) { closeFind(); if (state.mode !== "read") ui.src.focus(); return; }
    return;
  }
  if (e.key === "F3") { e.preventDefault(); stepFind(e.shiftKey ? -1 : 1); return; }
  if (e.altKey && !e.ctrlKey) {
    const k = e.key.toLowerCase();
    if (k === "z") { e.preventDefault(); toggleWrap(); }
    else if (k === "f" && e.shiftKey) { e.preventDefault(); format("tidy"); }
    return;
  }
  if (!e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  const code = e.code;
  const inEditor = document.activeElement === ui.src;
  const map = {
    o: () => (e.shiftKey ? act("toc") : openDialog()),
    p: () => !e.shiftKey && act("print"),
    s: () => (e.shiftKey ? save(cur(), true) : cur() && save()),
    n: () => act(e.shiftKey ? "window" : "new"),
    w: () => closeTab(),
    f: () => (e.shiftKey ? act("searchdir") : openFind(false)),
    ",": () => act("settings"),
    h: () => (e.shiftKey ? format("heading") : openFind(true)),
    tab: () => cycleTab(e.shiftKey ? -1 : 1),
    pagedown: () => cycleTab(1),
    pageup: () => cycleTab(-1),
  };
  if (!e.shiftKey) {
    map["1"] = () => cur() && setMode("read");
    map["2"] = () => cur() && setMode("code");
    map["3"] = () => cur() && setMode("split");
  }
  if (inEditor) {
    if (!e.shiftKey) {
      map.b = () => format("bold");
      map.i = () => format("italic");
      map.k = () => format("link");
      map.e = () => format("code");
    } else {
      map.x = () => format("strike");
      map.q = () => format("quote");
      if (code === "Digit8") map[k] = () => format("ul");
      if (code === "Digit7") map[k] = () => format("ol");
      if (code === "Digit9") map[k] = () => format("task");
    }
  }
  if (e.shiftKey && (k === "e" || code === "KeyE")) map[k] = () => act("side");
  if (e.shiftKey && (k === "a" || code === "KeyA")) map[k] = () => act("chat");
  if (map[k]) { e.preventDefault(); map[k](); }
});

/* ---------- Arrastar e largar ---------- */

const IMG_RE = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;

webview?.onDragDropEvent(async (e) => {
  const p = e.payload;
  if (p.type === "enter") {
    const imgs = (p.paths || []).length && (p.paths || []).every((f) => IMG_RE.test(f));
    ui.drop.dataset.text = imgs && cur()?.doc.path ? "Larga para inserir a imagem" : "Larga para abrir";
    ui.dropText.textContent = ui.drop.dataset.text;
    ui.drop.hidden = false;
  } else if (p.type === "over") {
    ui.drop.hidden = false;
    ui.dropText.textContent = overChat(p.position) ? "Larga para juntar à conversa" : ui.drop.dataset.text || "Larga para abrir";
  } else if (p.type === "leave") {
    ui.drop.hidden = true;
  } else if (p.type === "drop") {
    ui.drop.hidden = true;
    const files = p.paths || [];
    // Imagens largadas em cima do assistente vão para a conversa
    if (overChat(p.position) && files.some((f) => IMG_RE.test(f))) { emit("chat-drop", files.filter((f) => IMG_RE.test(f))); return; }
    const images = files.filter((f) => IMG_RE.test(f));
    const docs = files.filter((f) => !IMG_RE.test(f));
    for (const f of docs) await openPath(f);
    if (images.length) {
      if (!cur()?.doc.path) { toast("Guarda o arquivo primeiro, para as imagens ficarem ao lado dele"); return; }
      if (state.mode === "read") setMode("split");
      for (const f of images) {
        try { await insertImageFile(f); } catch (err) { toast(String(err)); }
        if (images.length > 1) replaceRange(ui.src.selectionEnd, ui.src.selectionEnd, "\n");
      }
    }
  }
});

// O Windows pediu para abrir um arquivo nesta janela (instância única)
webviewWindow?.listen("open-file", (e) => { if (e.payload) openPath(e.payload); });

/* ---------- Fechar a janela ---------- */

if (win) {
  win.onCloseRequested(async (e) => {
    stash();
    const dirty = state.tabs.filter(isDirty);
    if (!dirty.length) return;
    e.preventDefault();
    let ok = false;
    if (dirty.length === 1) {
      activate(dirty[0]);
      const r = await askSave(dirty[0]);
      ok = r === "discard" || (r === "save" && (await save(dirty[0])));
    } else {
      const r = await dialog(`${dirty.length} arquivos têm alterações por guardar`,
        dirty.map((t) => t.doc.name).join(", "), [
          { id: "discard", label: "Não guardar", left: true },
          { id: "cancel", label: "Cancelar" },
          { id: "save", label: "Guardar todos", primary: true },
        ]);
      ok = r === "discard" || (r === "save" && (await saveAll()));
    }
    if (!ok) return;
    for (const t of state.tabs) store.del(t.draftKey);
    await win.destroy();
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

// Ao voltar à janela: confirma o predefinido e procura mudanças no disco
win?.onFocusChanged(({ payload: focused }) => {
  if (!focused) return;
  checkShell();
  checkDisk();
});
window.addEventListener("beforeunload", () => writeDraft());

/* ---------- Arranque ---------- */

// Arranca depois de todos os scripts (leitura.js regista os seus ganchos)
document.addEventListener("DOMContentLoaded", async function start() {
  ui.app.dataset.mode = state.mode;
  for (const b of document.querySelectorAll(".mode")) b.setAttribute("aria-pressed", String(b.dataset.mode === state.mode));
  applyEditorPrefs();
  drawRecent();
  drawDrafts();
  updateHeader();
  checkShell();
  try {
    const d = await invoke("initial_file");
    if (d) openTab(d);
    else emit("start-empty");
  } catch (e) { toast(String(e)); }
});
