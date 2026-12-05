/* MD Control — painel da pasta: árvore de arquivos e procura na pasta (Fase 4)
   Script clássico: partilha as funções e o estado de app.js. */
"use strict";

const side = {
  el: $("side"), tree: $("sideTree"), rootEl: $("sideRoot"), menu: $("sideMenu"),
  btn: $("btnSide"), q: $("sideQ"), sum: $("sideSum"), results: $("sideResults"),
  on: store.get("side", false),
  view: "files",
  root: store.get("sideRoot", null),       // pasta mostrada no painel
  open: new Set(store.get("sideOpen", [])), // pastas abertas, em minúsculas
  kids: new Map(),                          // pasta (minúsculas) -> entradas
  editing: false,
  searchSeq: 0,
  searchTimer: 0,
};

/* ---------- Caminhos ---------- */

const pkey = (p) => p.replace(/[\\/]+$/, "").toLowerCase();
const sepOf = (p) => (p.includes("\\") ? "\\" : "/");

function baseName(p) {
  const s = p.replace(/[\\/]+$/, "");
  return s.slice(Math.max(s.lastIndexOf("\\"), s.lastIndexOf("/")) + 1) || s;
}

/** Pasta de cima, ou null na raiz do disco. */
function parentOf(p) {
  const s = p.replace(/[\\/]+$/, "");
  const i = Math.max(s.lastIndexOf("\\"), s.lastIndexOf("/"));
  if (i < 0) return null;
  const up = s.slice(0, i);
  if (/^[a-z]:$/i.test(up)) return up + sepOf(p);
  return up || null;
}

/** p é a pasta dir ou está dentro dela. */
function isUnder(p, dir) {
  const a = pkey(p), d = pkey(dir);
  return a === d || a.startsWith(d + "\\") || a.startsWith(d + "/");
}

/* ---------- Mostrar e esconder ---------- */

function applySide() {
  const show = side.on && !!side.root;
  ui.app.dataset.side = String(show);
  side.btn.setAttribute("aria-pressed", String(side.on));
  $("miSide").setAttribute("aria-checked", String(side.on));
  if (show) refreshTree();
  refreshEditor(state.wrap);
}

function toggleSide() {
  side.on = !side.on;
  store.set("side", side.on);
  if (side.on && !side.root) {
    if (cur()?.doc.dir) setRoot(cur().doc.dir, false);
    else toast("Abre ou guarda um arquivo para ver a pasta dele");
  }
  applySide();
  if (side.on && side.root) setView("files");
}

function setView(v) {
  side.view = v;
  for (const b of side.el.querySelectorAll(".side-tab")) b.setAttribute("aria-selected", String(b.dataset.view === v));
  side.tree.hidden = v !== "files";
  $("sideSearch").hidden = v !== "search";
  $("sideNew").hidden = v !== "files";
  if (v === "search") side.q.focus();
}

for (const b of side.el.querySelectorAll(".side-tab")) b.addEventListener("click", () => setView(b.dataset.view));
side.btn.addEventListener("click", toggleSide);

/* ---------- Pasta de topo ---------- */

function setRoot(dir, draw = true) {
  if (side.root && pkey(side.root) === pkey(dir)) return;
  side.root = dir;
  store.set("sideRoot", dir);
  side.rootEl.textContent = baseName(dir);
  side.rootEl.title = dir;
  $("sideUp").disabled = !parentOf(dir);
  if (side.q.value) runSearch();
  if (draw) applySide();
}

/** Ao mudar de arquivo: a pasta mantém-se enquanto o arquivo estiver dentro dela. */
function followDoc(t) {
  const dir = t?.doc.dir;
  if (!dir) return;
  if (!side.root || !isUnder(dir, side.root)) setRoot(dir);
  else if (side.on) {
    // Abre as pastas até ao arquivo, para ele aparecer na árvore
    let changed = false;
    for (let p = dir; p && !isUnder(side.root, p); p = parentOf(p)) {
      if (!side.open.has(pkey(p))) { side.open.add(pkey(p)); changed = true; }
    }
    if (changed) { saveOpen(); refreshTree(); } else markActive();
  }
}

$("sideUp").addEventListener("click", () => {
  const up = side.root && parentOf(side.root);
  if (!up) return;
  side.open.add(pkey(side.root));
  saveOpen();
  setRoot(up);
});

function saveOpen() { store.set("sideOpen", [...side.open].slice(-200)); }

/* ---------- Árvore ---------- */

async function loadDir(dir) {
  try {
    side.kids.set(pkey(dir), await invoke("list_dir", { path: dir }));
  } catch (e) {
    side.kids.set(pkey(dir), null);
    if (pkey(dir) === pkey(side.root)) side.rootError = String(e);
  }
}

let refreshing = null;
/** Volta a ler a pasta de topo e as pastas abertas, e desenha. */
async function refreshTree() {
  if (!side.root || !side.on) return;
  if (refreshing) return refreshing;
  refreshing = (async () => {
    side.rootError = null;
    side.rootEl.textContent = baseName(side.root);
    side.rootEl.title = side.root;
    $("sideUp").disabled = !parentOf(side.root);
    side.kids.clear();
    // As pastas abertas lêem-se pelo caminho real, quando a pasta de cima as lista
    await loadDir(side.root);
    await loadOpenKids(side.root);
    drawTree();
  })();
  try { await refreshing; } finally { refreshing = null; }
}

async function loadOpenKids(dir) {
  const list = side.kids.get(pkey(dir)) || [];
  await Promise.all(list.filter((e) => e.is_dir && side.open.has(pkey(e.path))).map(async (e) => {
    await loadDir(e.path);
    await loadOpenKids(e.path);
  }));
}

function drawTree() {
  if (side.editing) return;
  const rows = [];
  const walk = (dir, depth) => {
    for (const e of side.kids.get(pkey(dir)) || []) {
      rows.push(nodeEl(e, depth));
      if (e.is_dir && side.open.has(pkey(e.path))) walk(e.path, depth + 1);
    }
  };
  walk(side.root, 0);
  if (!rows.length) {
    const p = document.createElement("p");
    p.className = "side-empty";
    p.textContent = side.rootError || "Sem arquivos Markdown nesta pasta";
    rows.push(p);
  }
  side.tree.replaceChildren(...rows);
  markActive();
}

function nodeEl(e, depth) {
  const n = document.createElement("div");
  n.className = "node";
  n.setAttribute("role", "treeitem");
  n.tabIndex = -1;
  n.dataset.path = e.path;
  n.style.setProperty("--d", depth);
  if (e.is_dir) {
    n.dataset.dir = "1";
    n.setAttribute("aria-expanded", String(side.open.has(pkey(e.path))));
    n.innerHTML = '<svg class="ic chev"><use href="#i-chev"/></svg><svg class="ic"><use href="#i-open"/></svg><span class="n-name"></span>';
  } else {
    n.innerHTML = '<span class="chev"></span><svg class="ic"><use href="#i-file"/></svg><span class="n-name"></span>';
  }
  n.querySelector(".n-name").textContent = e.name;
  n.title = e.path;
  return n;
}

function markActive() {
  const p = cur()?.doc.path;
  for (const n of side.tree.querySelectorAll(".node")) {
    const on = !!p && !n.dataset.dir && samePath(n.dataset.path, p);
    n.classList.toggle("on", on);
    if (on) n.setAttribute("aria-current", "true"); else n.removeAttribute("aria-current");
  }
  side.tree.querySelector(".node.on")?.scrollIntoView({ block: "nearest" });
}

async function toggleDir(path, open = !side.open.has(pkey(path))) {
  if (open) {
    side.open.add(pkey(path));
    await loadDir(path);
    await loadOpenKids(path);
  } else {
    side.open.delete(pkey(path));
  }
  saveOpen();
  drawTree();
  side.tree.querySelector(`.node[data-path="${CSS.escape(path)}"]`)?.focus({ preventScroll: true });
}

side.tree.addEventListener("click", (e) => {
  const n = e.target.closest(".node");
  if (!n || side.editing) return;
  if (n.dataset.dir) toggleDir(n.dataset.path);
  else openPath(n.dataset.path);
});

// Teclado: setas, Enter, F2 e Delete
side.tree.addEventListener("keydown", (e) => {
  if (side.editing) return;
  const nodes = [...side.tree.querySelectorAll(".node")];
  const n = document.activeElement?.closest?.(".node");
  const i = nodes.indexOf(n);
  const go = (j) => nodes[Math.max(0, Math.min(nodes.length - 1, j))]?.focus();
  const keys = {
    ArrowDown: () => go(i + 1),
    ArrowUp: () => go(i < 0 ? 0 : i - 1),
    Home: () => go(0),
    End: () => go(nodes.length - 1),
    ArrowRight: () => n?.dataset.dir && toggleDir(n.dataset.path, true),
    ArrowLeft: () => {
      if (n?.dataset.dir && side.open.has(pkey(n.dataset.path))) return toggleDir(n.dataset.path, false);
      const up = n && parentOf(n.dataset.path);
      if (up) side.tree.querySelector(`.node[data-path="${CSS.escape(up)}"]`)?.focus();
    },
    Enter: () => n && (n.dataset.dir ? toggleDir(n.dataset.path) : openPath(n.dataset.path)),
    F2: () => n && renameNode(n),
    Delete: () => n && trashNode(n),
  };
  if (keys[e.key]) { e.preventDefault(); keys[e.key](); }
});

/* ---------- Nome escrito no próprio painel ---------- */

/** Troca o nome de um nó por uma caixa de texto. Devolve o texto, ou null se cancelado. */
function askName(node, value, selectStem) {
  side.editing = true;
  const name = node.querySelector(".n-name");
  const input = document.createElement("input");
  input.type = "text";
  input.value = value;
  input.spellcheck = false;
  input.setAttribute("aria-label", "Nome");
  name.replaceWith(input);
  input.focus();
  const dot = value.lastIndexOf(".");
  input.setSelectionRange(0, selectStem && dot > 0 ? dot : value.length);
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      side.editing = false;
      resolve(v === null ? null : v.trim() || null);
    };
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); finish(input.value); }
      else if (e.key === "Escape") { e.preventDefault(); finish(null); }
    });
    input.addEventListener("blur", () => finish(input.value));
    input.addEventListener("click", (e) => e.stopPropagation());
  });
}

/** Linha provisória para um arquivo ou pasta novos, logo abaixo da pasta onde vão ficar. */
async function newEntry(dir, isDir) {
  if (pkey(dir) !== pkey(side.root) && !side.open.has(pkey(dir))) await toggleDir(dir, true);
  setView("files");
  const parent = side.tree.querySelector(`.node[data-path="${CSS.escape(dir)}"]`);
  const depth = parent ? Number(parent.style.getPropertyValue("--d")) + 1 : 0;
  const n = nodeEl({ name: "", path: "", is_dir: isDir }, depth);
  n.classList.add("draft");
  if (parent) parent.after(n); else { side.tree.querySelector(".side-empty")?.remove(); side.tree.prepend(n); }
  n.scrollIntoView({ block: "nearest" });
  const name = await askName(n, "", false);
  n.remove();
  if (!name) { drawTree(); return; }
  try {
    const path = await invoke(isDir ? "create_dir" : "create_file", { dir, name });
    if (isDir) { side.open.add(pkey(path)); saveOpen(); }
    await refreshTree();
    if (!isDir) {
      await openPath(path);
      if (state.mode === "read") setMode("code");
    }
  } catch (e) {
    toast(String(e));
    drawTree();
  }
}

async function renameNode(n) {
  const old = n.dataset.path;
  const name = await askName(n, baseName(old), !n.dataset.dir);
  if (!name || name === baseName(old)) { drawTree(); return; }
  try {
    const path = await invoke("rename_path", { path: old, name });
    movePaths(old, path);
    await refreshTree();
  } catch (e) {
    toast(String(e));
    drawTree();
  }
}

/** Depois de mudar o nome: separadores, rascunhos, recentes e pastas abertas passam para o caminho novo. */
function movePaths(old, path) {
  const swap = (p) => path + p.slice(old.replace(/[\\/]+$/, "").length);
  for (const t of state.tabs) {
    if (!t.doc.path || !isUnder(t.doc.path, old)) continue;
    const np = swap(t.doc.path);
    const draft = store.get(t.draftKey, null);
    store.del(t.draftKey);
    t.doc = { ...t.doc, path: np, name: baseName(np), dir: parentOf(np) || "" };
    t.draftKey = `draft:${np.toLowerCase()}`;
    if (draft) store.set(t.draftKey, { ...draft, path: np, name: t.doc.name, dir: t.doc.dir });
  }
  store.set("recent", getRecent().map((r) => {
    if (!isUnder(r.path, old)) return r;
    const np = swap(r.path);
    return { path: np, name: baseName(np), dir: parentOf(np) || "" };
  }));
  side.open = new Set([...side.open].map((k) => (isUnder(k, old) ? pkey(swap(k)) : k)));
  saveOpen();
  if (side.root && isUnder(side.root, old)) setRoot(swap(side.root), false);
  syncWindowDocs();
  renderTabs();
  updateHeader();
}

function trashNode(n) { return trashPath(n.dataset.path, !!n.dataset.dir).catch(() => false); }

/** Manda para a Reciclagem depois de confirmar. Devolve true se apagou (também usado pelo assistente). */
async function trashPath(path, isDir) {
  const name = baseName(path);
  const r = await dialog(`Apagar ${name}?`,
    isDir ? "A pasta e tudo o que tem vão para a Reciclagem" : "O arquivo vai para a Reciclagem, de onde o podes recuperar", [
      { id: "cancel", label: "Cancelar" },
      { id: "trash", label: "Apagar", primary: true },
    ]);
  if (r !== "trash") return false;
  try {
    await invoke("trash_path", { path });
  } catch (e) { toast(String(e)); throw e; }
  // Separadores desse arquivo: fecham se não tiverem alterações; os outros ficam marcados
  for (const t of [...state.tabs]) {
    if (!t.doc.path || !isUnder(t.doc.path, path)) continue;
    if (t === cur()) stash();
    if (isDirty(t)) t.diskGone = true;
    else await closeTab(t);
  }
  updateHeader();
  toast(`${name} foi para a Reciclagem`);
  await refreshTree();
  return true;
}

/* ---------- Menu do clique direito ---------- */

function closeCtx() { side.menu.hidden = true; }

side.tree.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  if (side.editing) return;
  const n = e.target.closest(".node");
  n?.focus({ preventScroll: true });
  const path = n?.dataset.path || side.root;
  const isDir = !n || !!n.dataset.dir;
  const dir = isDir ? path : parentOf(path);
  const items = [];
  if (n && !isDir) items.push(["Abrir", () => openPath(path)], "-");
  items.push(["Novo arquivo", () => newEntry(dir, false)], ["Nova pasta", () => newEntry(dir, true)], "-");
  if (n) items.push(["Mudar o nome", () => renameNode(n), "F2"]);
  items.push(["Mostrar no Explorador", () => invoke("reveal_in_explorer", { path }).catch((err) => toast(String(err)))]);
  if (n) items.push("-", ["Apagar", () => trashNode(n), "Del"]);
  else items.push(["Actualizar", () => refreshTree()]);

  side.menu.replaceChildren(...items.map((it) => {
    if (it === "-") { const s = document.createElement("div"); s.className = "sep"; return s; }
    const b = document.createElement("button");
    b.setAttribute("role", "menuitem");
    b.textContent = it[0];
    if (it[2]) { const k = document.createElement("span"); k.className = "keys"; k.innerHTML = `<kbd>${it[2]}</kbd>`; b.append(k); }
    b.addEventListener("click", () => { closeCtx(); it[1](); });
    return b;
  }));
  side.menu.hidden = false;
  const w = side.menu.offsetWidth, h = side.menu.offsetHeight;
  side.menu.style.left = `${Math.min(e.clientX, innerWidth - w - 8)}px`;
  side.menu.style.top = `${Math.min(e.clientY, innerHeight - h - 8)}px`;
  side.menu.querySelector("button")?.focus();
});

document.addEventListener("mousedown", (e) => { if (!side.menu.hidden && !side.menu.contains(e.target)) closeCtx(); });
document.addEventListener("keydown", (e) => {
  if (side.menu.hidden) return;
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeCtx(); return; }
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const bs = [...side.menu.querySelectorAll("button")];
    const i = bs.indexOf(document.activeElement);
    bs[(i + (e.key === "ArrowDown" ? 1 : -1) + bs.length) % bs.length]?.focus();
  }
}, true);
window.addEventListener("blur", closeCtx);
window.addEventListener("resize", closeCtx);

$("sideNew").addEventListener("click", () => side.root && newEntry(side.root, false));

/* ---------- Procurar na pasta ---------- */

function openSearchDir() {
  if (!side.root && cur()?.doc.dir) setRoot(cur().doc.dir, false);
  if (!side.root) { toast("Guarda o arquivo primeiro, para procurar na pasta dele"); return; }
  if (!side.on) { side.on = true; store.set("side", true); }
  applySide();
  // Leva o texto seleccionado, se for uma só linha
  const sel = state.mode === "read" ? window.getSelection()?.toString() : selection().text;
  if (sel && !sel.includes("\n") && sel.length < 200) side.q.value = sel;
  setView("search");
  side.q.select();
  if (side.q.value) runSearch();
}

function caseOn() { return $("sideCase").getAttribute("aria-pressed") === "true"; }

async function runSearch() {
  clearTimeout(side.searchTimer);
  const query = side.q.value;
  const seq = ++side.searchSeq;
  if (!query || !side.root) {
    side.sum.textContent = "";
    side.results.replaceChildren();
    return;
  }
  side.sum.textContent = "A procurar";
  let res;
  try {
    res = await invoke("search_dir", { path: side.root, query, case: caseOn() });
  } catch (e) {
    if (seq === side.searchSeq) side.sum.textContent = String(e);
    return;
  }
  if (seq !== side.searchSeq) return; // chegou uma procura mais nova
  drawResults(res, query);
}

function drawResults(res, query) {
  const n = res.hits.length;
  side.sum.textContent = !n ? "Sem resultados"
    : `${n} ${n === 1 ? "resultado" : "resultados"} em ${res.files} ${res.files === 1 ? "arquivo" : "arquivos"}`
      + (res.truncated ? " (só os primeiros)" : "");
  const out = [];
  let group = null, count = null, c = 0;
  for (const h of res.hits) {
    if (h.rel !== group) {
      if (count) count.textContent = c;
      group = h.rel; c = 0;
      const head = document.createElement("div");
      head.className = "r-file";
      head.title = h.path;
      head.innerHTML = '<svg class="ic"><use href="#i-file"/></svg><span class="r-name"></span><span class="r-rel"></span><span class="r-n"></span>';
      head.querySelector(".r-name").textContent = baseName(h.rel);
      head.querySelector(".r-rel").textContent = parentOf(h.rel) || "";
      count = head.querySelector(".r-n");
      out.push(head);
    }
    c++;
    const b = document.createElement("button");
    b.className = "r-hit";
    const chars = Array.from(h.text);
    const before = chars.slice(0, h.at).join(""), match = chars.slice(h.at, h.at + h.len).join(""), after = chars.slice(h.at + h.len).join("");
    b.innerHTML = `<span class="r-ln">${h.line}</span><span class="r-tx">${esc(before)}<mark>${esc(match)}</mark>${esc(after)}</span>`;
    b.addEventListener("click", () => goToHit(h, query));
    out.push(b);
  }
  if (count) count.textContent = c;
  side.results.replaceChildren(...out);
  side.results.scrollTop = 0;
}

side.q.addEventListener("input", () => {
  clearTimeout(side.searchTimer);
  side.searchTimer = setTimeout(runSearch, 300);
});
side.q.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); runSearch(); }
  else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); side.q.value = ""; runSearch(); }
});
$("sideCase").addEventListener("click", (e) => {
  const b = e.currentTarget;
  b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
  runSearch();
});

/** Abre o arquivo e leva a vista ao resultado. */
async function goToHit(h, query) {
  await openPath(h.path);
  const t = cur();
  if (!t || !samePath(t.doc.path, h.path)) return;
  // Posição no texto: as colunas do Rust contam caracteres, o JavaScript conta UTF-16
  const lines = ui.src.value.split("\n");
  if (h.line > lines.length) return;
  let pos = 0;
  for (let i = 0; i < h.line - 1; i++) pos += lines[i].length + 1;
  const chars = Array.from(lines[h.line - 1]);
  const start = pos + chars.slice(0, h.col).join("").length;
  const end = start + chars.slice(h.col, h.col + h.len).join("").length;
  t.sel = [start, end];
  ui.src.setSelectionRange(start, end);

  // Espera pelo activate (que repõe a rolagem do separador no frame seguinte)
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (state.mode !== "read") {
    ui.src.focus({ preventScroll: true });
    ui.src.setSelectionRange(start, end);
    ui.src.scrollTop = Math.max(0, editorYOfLine(h.line) - ui.src.clientHeight / 3);
    markCaretLine();
    updateStatus();
    if (state.mode === "code") return;
  }
  t.rendered = null;
  await renderNow();
  if (cur() !== t) return;
  const block = [...ui.doc.querySelectorAll("[data-line]")].filter((el) => Number(el.dataset.line) <= h.line).pop();
  const range = block && findInBlock(block, query);
  if (state.mode === "read" && range) {
    const r = range.getBoundingClientRect(), box = ui.preview.getBoundingClientRect();
    ui.preview.scrollTop += r.top - box.top - ui.preview.clientHeight / 3;
  } else if (state.mode === "read") {
    const anchors = previewAnchors();
    if (anchors.length) ui.preview.scrollTop = mapAnchors(anchors, h.line, true) - ui.preview.clientHeight / 3;
  }
  if (range && window.CSS?.highlights) {
    CSS.highlights.set("jump", new Highlight(range));
    clearTimeout(side.jumpTimer);
    side.jumpTimer = setTimeout(() => CSS.highlights.delete("jump"), 2400);
  }
}

/** Primeira ocorrência do texto dentro de um bloco da pré-visualização. */
function findInBlock(block, query) {
  const cs = caseOn();
  const q = cs ? query : query.toLowerCase();
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const v = cs ? n.nodeValue : n.nodeValue.toLowerCase();
    const i = v.indexOf(q);
    if (i >= 0) {
      const r = new Range();
      r.setStart(n, i);
      r.setEnd(n, i + query.length);
      return r;
    }
  }
  return null;
}

/* ---------- Ligações aos ganchos de app.js ---------- */

on("activate", (t) => { if (t) followDoc(t); else markActive(); });
let tabsTimer = 0;
on("tabs", () => {
  // Guardar como pode criar um arquivo na pasta: lê outra vez, sem pressa
  clearTimeout(tabsTimer);
  tabsTimer = setTimeout(() => { if (side.on) refreshTree(); }, 300);
});
// Ao voltar à janela, a pasta pode ter mudado noutro programa
window.addEventListener("focus", () => { if (side.on && !side.editing) refreshTree(); });

if (side.root) {
  side.rootEl.textContent = baseName(side.root);
  side.rootEl.title = side.root;
}
applySide();
