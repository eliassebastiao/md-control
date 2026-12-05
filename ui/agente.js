/* MD Control — agente de IA (chat flutuante)
   Script clássico: partilha as funções e o estado de app.js, leitura.js e pastas.js.

   O fornecedor é qualquer API compatível com a da OpenAI (Provedor de IA, no menu ⋯).
   Cada provedor tem nome, endereço e modelo; a chave fica no Cofre do Windows e os
   pedidos saem do Rust (ia.rs). Aqui corre o ciclo do agente: pede uma resposta,
   executa as ferramentas que o modelo pedir (ler, escrever, organizar a pasta,
   mexer na interface) e volta a pedir. Conversas e memória ficam na pasta de dados
   do programa (ia/*.json). */
"use strict";

const IA_DEFAULTS = [
  { id: "openai", name: "OpenAI", url: "https://api.openai.com/v1", model: "" },
  { id: "anthropic", name: "Anthropic", url: "https://api.anthropic.com/v1", model: "" },
  { id: "openrouter", name: "OpenRouter", url: "https://openrouter.ai/api/v1", model: "" },
  { id: "gemini", name: "Gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai", model: "" },
  { id: "ollama", name: "Ollama neste PC", url: "http://localhost:11434/v1", model: "" },
];
const IA_MAX_STEPS = 40;          // voltas do agente por pedido
const IA_MAX_READ = 120_000;      // caracteres devolvidos ao ler um arquivo
const IA_MAX_CONVS = 200;         // conversas guardadas
const IA_IMG_SIDE = 2000;         // lado maior das imagens juntadas

const ia = {
  el: $("chat"), head: $("chatHead"), log: $("chatLog"), past: $("chatPast"),
  form: $("chatForm"), input: $("chatInput"), att: $("chatAtt"), send: $("chatSend"),
  ctx: $("chatCtx"), model: $("chatModel"), btn: $("btnChat"), workBtn: $("chatWork"),
  provs: loadProviders(),         // [{ id, name, url, model }]
  active: store.get("iaActive", null),
  showWork: store.get("iaWork", false), // pensamento e tarefas abertos
  conv: null,                     // { id, title, created, updated, imgs, msgs }
  index: [],                      // [{ id, title, updated }]
  memory: [],                     // frases que a pessoa pediu para lembrar
  atts: [],                       // imagens à espera de envio: { url, name }
  busy: false,
  stop: false,
  req: null,                      // id do pedido em curso
  turn: null,                     // vista da resposta em curso
  live: null,                     // { id, text, think } resposta a chegar
  onStop: null,
  loaded: false,
};

/** Provedores guardados; na primeira vez, os conhecidos (que se podem editar e apagar). */
function loadProviders() {
  const saved = store.get("iaProviders", null);
  if (Array.isArray(saved)) return saved;
  const list = IA_DEFAULTS.map((p) => ({ ...p }));
  // Configuração da versão anterior (um só provedor, sem nome)
  const old = store.get("ia", null);
  if (old?.url) {
    const p = list.find((x) => x.url === old.url.replace(/\/+$/, ""));
    if (p) p.model = old.model || "";
    else list.push({ id: `p${Date.now().toString(36)}`, name: "O meu provedor", url: old.url, model: old.model || "" });
    store.set("iaActive", (p || list[list.length - 1]).id);
    store.del("ia");
  }
  store.set("iaProviders", list);
  return list;
}
function saveProviders() { store.set("iaProviders", ia.provs); }

/** O provedor em uso, só se tiver endereço e modelo. */
function iaCfg() {
  const p = ia.provs.find((x) => x.id === ia.active);
  return p?.url && p?.model ? p : null;
}

/* ---------- Armazenamento (pasta de dados, ia/*.json) ---------- */

async function iaLoad(name, fallback) {
  try {
    const s = await invoke("ia_read", { name });
    return s ? JSON.parse(s) : fallback;
  } catch { return fallback; }
}
function iaSave(name, value) {
  return invoke("ia_write", { name, content: JSON.stringify(value) }).catch((e) => toast(String(e)));
}

async function iaInit() {
  if (ia.loaded) return;
  ia.loaded = true;
  ia.index = await iaLoad("conversas.json", []);
  ia.memory = await iaLoad("memoria.json", []);
  const last = store.get("iaConv", null);
  if (last && ia.index.some((c) => c.id === last)) ia.conv = await iaLoad(`conversa-${last}.json`, null);
}

async function saveConv() {
  const c = ia.conv;
  if (!c || !c.msgs.length) return;
  c.updated = Date.now();
  await iaSave(`conversa-${c.id}.json`, c);
  ia.index = [{ id: c.id, title: c.title, updated: c.updated }, ...ia.index.filter((x) => x.id !== c.id)];
  for (const old of ia.index.splice(IA_MAX_CONVS)) invoke("ia_remove", { name: `conversa-${old.id}.json` }).catch(() => {});
  await iaSave("conversas.json", ia.index);
  store.set("iaConv", c.id);
}

/* ---------- Provedor de IA ---------- */

// Cada mudança no formulário fica guardada logo; a chave vai para o Cofre ao sair do campo
const prov = { el: $("iaProv"), sel: null, models: [], keyTimer: 0 };

const selProv = () => ia.provs.find((p) => p.id === prov.sel);

function provMsg(text, bad = false) {
  $("provMsg").textContent = text || "";
  $("provMsg").classList.toggle("bad", bad);
}

function drawProvs() {
  const box = $("provItems");
  box.replaceChildren();
  for (const p of ia.provs) {
    const b = el("button", "prov-item");
    b.type = "button";
    b.dataset.id = p.id;
    b.setAttribute("role", "option");
    b.setAttribute("aria-selected", String(p.id === prov.sel));
    b.append(el("span", "prov-name", p.name || "Sem nome"),
      el("span", "prov-sub", p.id === ia.active && iaCfg() ? `Em uso · ${p.model}` : p.model || "Sem modelo"));
    box.append(b);
  }
}

function pickProv(id) {
  commitKey();
  prov.sel = id;
  const p = selProv();
  $("provName").value = p?.name || "";
  $("provUrl").value = p?.url || "";
  $("provModel").value = p?.model || "";
  $("provKey").value = "";
  prov.models = [];
  $("provList").hidden = true;
  provMsg("");
  $("provDel").disabled = !p;
  drawProvs();
  refreshKey();
}

async function refreshKey() {
  const id = prov.sel;
  const has = id ? await invoke("ia_key_has", { provider: id }).catch(() => false) : false;
  if (id !== prov.sel) return;
  const local = /\/\/(localhost|127\.0\.0\.1)/.test($("provUrl").value);
  $("provKey").placeholder = has ? "Guardada no Cofre do Windows" : local ? "Não é precisa neste PC" : "Cola aqui a chave da API";
  $("provForget").hidden = !has;
}

/** Guarda a chave escrita (se houver) no Cofre, no provedor que está seleccionado agora. */
async function commitKey() {
  const key = $("provKey").value.trim();
  const id = prov.sel;
  if (!key || !id) return true;
  $("provKey").value = "";
  try {
    await invoke("ia_key_set", { provider: id, key });
    if (id === prov.sel) refreshKey();
    return true;
  } catch (e) {
    if (id === prov.sel) { $("provKey").value = key; provMsg(String(e), true); }
    return false;
  }
}

function openProvider() {
  toggleMenu(false);
  prov.el.hidden = false;
  pickProv(ia.provs.some((p) => p.id === ia.active) ? ia.active : ia.provs[0]?.id ?? null);
  (selProv() ? ($("provModel").value ? $("provKey") : $("provModel")) : $("provAdd")).focus();
}

function newProv() {
  const p = { id: `p${Date.now().toString(36)}`, name: "", url: "", model: "" };
  ia.provs.push(p);
  saveProviders();
  pickProv(p.id);
  $("provName").focus();
}

async function deleteProv() {
  const p = selProv();
  if (!p) return;
  const r = await dialog(`Apagar o provedor ${p.name || "sem nome"}?`, "A chave guardada no Cofre do Windows também é apagada", [
    { id: "cancel", label: "Cancelar" },
    { id: "del", label: "Apagar", primary: true },
  ]);
  if (r !== "del") return;
  await invoke("ia_key_set", { provider: p.id, key: "" }).catch(() => {});
  const i = ia.provs.indexOf(p);
  ia.provs.splice(i, 1);
  saveProviders();
  if (ia.active === p.id) { ia.active = null; store.del("iaActive"); drawHead(); if (!ia.el.hidden) drawChat(); }
  pickProv(ia.provs[Math.min(i, ia.provs.length - 1)]?.id ?? null);
}

/** Campos → provedor seleccionado (guardado logo). */
function editProv() {
  const p = selProv();
  if (!p) return;
  p.name = $("provName").value.trim();
  p.url = $("provUrl").value.trim().replace(/\/+$/, "");
  p.model = $("provModel").value.trim();
  saveProviders();
  drawProvs();
  if (p.id === ia.active) drawHead();
}

function drawModels() {
  const box = $("provList");
  const q = $("provModel").value.trim().toLowerCase();
  // Se o texto é exactamente um modelo da lista, mostra-os todos com esse marcado
  const exact = prov.models.some((m) => m.toLowerCase() === q);
  const list = exact || !q ? prov.models : prov.models.filter((m) => m.toLowerCase().includes(q));
  box.replaceChildren();
  for (const m of list.slice(0, 500)) {
    const b = el("button", "prov-opt", m);
    b.type = "button";
    b.setAttribute("role", "option");
    b.setAttribute("aria-selected", String(m.toLowerCase() === q));
    box.append(b);
  }
  if (!list.length) box.append(el("p", "prov-none", "Nenhum modelo com esse nome"));
  box.hidden = !prov.models.length;
}

async function findModels() {
  const p = selProv();
  if (!p) return;
  if (!/^https?:\/\/.+/i.test(p.url)) { provMsg("O endereço tem de começar por https:// ou http://", true); $("provUrl").focus(); return; }
  const btn = $("provFind");
  btn.disabled = true;
  provMsg(`A procurar modelos em ${p.url}`);
  try {
    const typed = $("provKey").value.trim();
    prov.models = await invoke("ia_models", { provider: p.id, url: p.url, key: typed || null });
    if (typed) await commitKey();
    provMsg(`${prov.models.length} ${prov.models.length === 1 ? "modelo" : "modelos"} em ${p.name || p.url}`);
    drawModels();
    $("provList").querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  } catch (e) {
    prov.models = [];
    $("provList").hidden = true;
    provMsg(String(e), true);
  } finally {
    btn.disabled = false;
  }
}

async function useProv() {
  const p = selProv();
  if (!p) return;
  editProv();
  if (!p.name) { provMsg("Dá um nome a este provedor", true); $("provName").focus(); return; }
  if (!/^https?:\/\/.+/i.test(p.url)) { provMsg("O endereço tem de começar por https:// ou http://", true); $("provUrl").focus(); return; }
  if (!p.model) { provMsg("Escolhe um modelo: escreve o nome ou procura-o na lista", true); $("provModel").focus(); return; }
  if (!(await commitKey())) return;
  ia.active = p.id;
  store.set("iaActive", p.id);
  prov.el.hidden = true;
  drawHead();
  if (!ia.el.hidden) drawChat();
  toast(`Agente com ${p.name} · ${p.model}`);
}

for (const id of ["provName", "provUrl", "provModel"]) $(id).addEventListener("input", editProv);
$("provUrl").addEventListener("input", () => { clearTimeout(prov.keyTimer); prov.keyTimer = setTimeout(refreshKey, 300); });
$("provModel").addEventListener("input", drawModels);
$("provModel").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); useProv(); } });
$("provKey").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); findModels(); } });
$("provKey").addEventListener("change", commitKey);
$("provItems").addEventListener("click", (e) => {
  const b = e.target.closest(".prov-item");
  if (b) pickProv(b.dataset.id);
});
$("provList").addEventListener("click", (e) => {
  const b = e.target.closest(".prov-opt");
  if (!b) return;
  $("provModel").value = b.textContent;
  editProv();
  drawModels();
  provMsg(`Modelo: ${b.textContent}`);
});
$("provAdd").addEventListener("click", newProv);
$("provDel").addEventListener("click", deleteProv);
$("provFind").addEventListener("click", findModels);
$("provSave").addEventListener("click", useProv);
$("provForget").addEventListener("click", async () => {
  try {
    await invoke("ia_key_set", { provider: prov.sel, key: "" });
    provMsg("Chave apagada do Cofre do Windows");
  } catch (e) { provMsg(String(e), true); }
  refreshKey();
});
prov.el.addEventListener("click", (e) => {
  if (e.target === prov.el || e.target.closest("[data-close]")) { commitKey(); prov.el.hidden = true; }
});

/* ---------- Chat: abrir, posição, cabeçalho ---------- */

function drawHead() {
  const p = iaCfg();
  ia.model.textContent = p ? p.model : "Sem provedor";
  ia.model.title = p ? `${p.name} · ${p.model} · ${p.url}` : "Provedor de IA";
  ia.workBtn.setAttribute("aria-pressed", String(ia.showWork));
}

function drawCtx() {
  const t = cur();
  ia.ctx.textContent = t ? t.doc.name : side.root ? baseName(side.root) : "";
  ia.ctx.title = t?.doc.path || side.root || "";
}

async function toggleChat(open = ia.el.hidden) {
  ia.el.hidden = !open;
  ia.btn.setAttribute("aria-pressed", String(open));
  $("miChat").setAttribute("aria-checked", String(open));
  store.set("chat", open);
  if (!open) return;
  placeChat();
  await iaInit();
  drawHead();
  drawCtx();
  drawChat();
  ia.input.focus();
}

/** Mantém o chat dentro da janela. */
function placeChat() {
  const pos = store.get("chatPos", null);
  if (!pos) { ia.el.style.left = ""; ia.el.style.top = ""; ia.el.style.right = ""; ia.el.style.bottom = ""; return; }
  const w = ia.el.offsetWidth, h = ia.el.offsetHeight;
  const x = Math.min(Math.max(8, pos.x), innerWidth - w - 8);
  const y = Math.min(Math.max(56, pos.y), innerHeight - h - 36);
  ia.el.style.left = `${x}px`;
  ia.el.style.top = `${y}px`;
  ia.el.style.right = "auto";
  ia.el.style.bottom = "auto";
}

// Arrastar pelo cabeçalho; duplo clique volta ao canto
ia.head.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || e.target.closest("button")) return;
  const r = ia.el.getBoundingClientRect();
  const dx = e.clientX - r.left, dy = e.clientY - r.top;
  ia.head.setPointerCapture(e.pointerId);
  ia.el.classList.add("moving");
  const move = (ev) => {
    store.set("chatPos", { x: ev.clientX - dx, y: ev.clientY - dy });
    placeChat();
  };
  const up = () => {
    ia.el.classList.remove("moving");
    ia.head.removeEventListener("pointermove", move);
    ia.head.removeEventListener("pointerup", up);
  };
  ia.head.addEventListener("pointermove", move);
  ia.head.addEventListener("pointerup", up);
});
ia.head.addEventListener("dblclick", (e) => {
  if (e.target.closest("button")) return;
  store.del("chatPos");
  placeChat();
});
window.addEventListener("resize", () => { if (!ia.el.hidden) placeChat(); });

/** Posição física (Tauri) dentro do chat. */
function overChat(pos) {
  if (ia.el.hidden || !pos) return false;
  const r = ia.el.getBoundingClientRect();
  const x = pos.x / devicePixelRatio, y = pos.y / devicePixelRatio;
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

/* ---------- Chat: desenhar a conversa ---------- */

const IA_SUGGEST = ["Resume este documento", "Resume a pasta", "Revê o português deste documento", "Faz um plano para organizar a pasta"];

function el(tag, cls, kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (typeof kids === "string") e.textContent = kids;
  else if (kids) e.append(...kids);
  return e;
}
function button(text, cls, fn) {
  const b = el("button", cls, text);
  b.type = "button";
  b.addEventListener("click", fn);
  return b;
}

/** O logo do MD Control; com busy, desenha-se a si próprio enquanto o agente trabalha. */
function iaMark(busy = false) {
  const m = el("span", busy ? "ia-mark busy" : "ia-mark");
  m.setAttribute("aria-hidden", "true");
  return m;
}

function scrollChat(force = false) {
  const l = ia.log;
  if (force || l.scrollHeight - l.scrollTop - l.clientHeight < 80) l.scrollTop = l.scrollHeight;
}

function drawChat() {
  ia.past.hidden = true;
  $("chatPastBtn").setAttribute("aria-pressed", "false");
  ia.log.hidden = false;
  ia.log.replaceChildren();
  ia.turn = null;
  if (!iaCfg()) {
    ia.log.append(el("div", "chat-empty", [
      el("p", "", "Escolhe o provedor e o modelo para começar"),
      button("Provedor de IA", "btn primary", openProvider),
    ]));
    return;
  }
  const msgs = ia.conv?.msgs || [];
  if (!msgs.length) {
    const sugs = el("div", "chat-sugs");
    for (const s of IA_SUGGEST) sugs.append(button(s, "chat-sug", () => sendChat(s)));
    ia.log.append(el("div", "chat-empty", [
      el("p", "", "Lê a pasta e o documento aberto, escreve, organiza e responde"),
      sugs,
    ]));
    return;
  }
  let tv = null;
  for (const m of msgs) {
    if (m.role === "user") { drawUser(m); tv = null; continue; }
    tv ||= newTurn(false);
    if (m.role === "assistant") addAssistant(tv, m);
    else if (m.role === "tool") addToolResult(tv, m);
  }
  scrollChat(true);
}

function drawUser(m) {
  const box = el("div", "msg user");
  const parts = Array.isArray(m.content) ? m.content : [{ type: "text", text: m.content }];
  const imgs = parts.filter((p) => p.type === "image_url");
  if (imgs.length) {
    const row = el("div", "msg-imgs");
    imgs.forEach((p, i) => {
      const img = el("img");
      img.src = p.image_url.url;
      img.alt = `Imagem ${m._imgs?.[i] ?? i + 1}`;
      img.title = img.alt;
      row.append(img);
    });
    box.append(row);
  }
  const text = m._text ?? parts.filter((p) => p.type === "text").map((p) => p.text).join("\n");
  if (text) box.append(el("p", "", text));
  ia.log.append(box);
}

/**
 * Uma resposta do agente: assinatura (logo + Agente + estado), o bloco
 * "pensamento e tarefas" (abre e fecha) e o texto final.
 */
function newTurn(busy) {
  const status = el("span", "turn-status");
  const mark = iaMark(busy);
  const sign = el("div", "turn-sign", [mark, el("span", "turn-name", "Agente"), status]);
  const list = el("div", "work-list");
  const sum = el("summary", "work-sum");
  const work = el("details", "work", [sum, list]);
  work.open = ia.showWork;
  work.hidden = true;
  const root = el("div", "turn", [sign, work]);
  ia.log.append(root);
  const tv = { root, mark, status, work, sum, list, steps: 0, thought: false, last: null };
  drawSum(tv);
  return tv;
}

function setStatus(tv, text) {
  tv.status.textContent = text || "";
}

function drawSum(tv) {
  const parts = [];
  if (tv.thought) parts.push("Pensou");
  if (tv.steps) parts.push(`${tv.steps} ${tv.steps === 1 ? "tarefa" : "tarefas"}`);
  tv.sum.textContent = parts.join(" · ") || "Pensamento e tarefas";
  tv.work.hidden = !parts.length;
}

/** Pensamento (texto do raciocínio do modelo), dentro do bloco de tarefas. */
function addThink(tv, text) {
  if (!text) return null;
  const t = el("div", "think", text);
  tv.list.append(t);
  tv.thought = true;
  drawSum(tv);
  return t;
}

function addAssistant(tv, m) {
  addThink(tv, m._think);
  if (m.content) {
    if (m.tool_calls?.length) {
      // Texto a meio do trabalho: fica junto das tarefas
      tv.list.append(el("div", "work-note", m.content));
    } else {
      const box = el("div", "msg bot doc");
      box.textContent = m.content;
      tv.root.append(box);
      renderBot(box, m.content);
    }
  }
  for (const c of m.tool_calls || []) {
    const s = el("div", "step", describeCall(c.function.name, parseArgs(c.function.arguments)));
    s.dataset.call = c.id;
    s.dataset.state = "run";
    tv.list.append(s);
    tv.steps++;
  }
  drawSum(tv);
}

function addToolResult(tv, m) {
  const s = tv.list.querySelector(`.step[data-call="${CSS.escape(m.tool_call_id)}"]`);
  if (!s) return;
  s.textContent = m._label || s.textContent;
  s.dataset.state = m._ok === false ? "bad" : "ok";
}

async function renderBot(box, md) {
  try {
    box.innerHTML = await invoke("render_markdown", { src: md });
    for (const a of box.querySelectorAll("a[href]")) a.title = a.getAttribute("href");
  } catch { /* fica o texto simples */ }
}

// Links das respostas abrem no navegador; caminhos locais abrem no MD Control
ia.log.addEventListener("click", (e) => {
  const a = e.target.closest("a[href]");
  if (!a) return;
  e.preventDefault();
  const href = a.getAttribute("href");
  if (isExternal(href)) T?.opener?.openUrl(href).catch(() => {});
  else {
    try { openPath(iaPath(decodeURI(href))); } catch (err) { toast(String(err)); }
  }
});

// Abrir ou fechar um bloco passa a ser a preferência para os seguintes
ia.log.addEventListener("toggle", (e) => {
  if (!e.target.matches?.(".work") || e.target.hidden) return;
  if (ia.showWork !== e.target.open) {
    ia.showWork = e.target.open;
    store.set("iaWork", ia.showWork);
    drawHead();
  }
}, true);

ia.workBtn.addEventListener("click", () => {
  ia.showWork = !ia.showWork;
  store.set("iaWork", ia.showWork);
  for (const d of ia.log.querySelectorAll(".work")) d.open = ia.showWork;
  drawHead();
});

function showError(text, retry) {
  const box = el("div", "msg err", [el("p", "", text)]);
  if (retry) box.append(button("Tentar outra vez", "btn sm", () => { box.remove(); runAgent(); }));
  (ia.turn?.root || ia.log).append(box);
  scrollChat(true);
}

/* ---------- Conversas anteriores ---------- */

function drawPast() {
  ia.log.hidden = true;
  ia.past.hidden = false;
  $("chatPastBtn").setAttribute("aria-pressed", "true");
  ia.past.replaceChildren();
  if (!ia.index.length) { ia.past.append(el("p", "chat-none", "Ainda não há conversas")); return; }
  const fmt = new Intl.DateTimeFormat("pt", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  for (const c of ia.index) {
    const row = el("div", "past-row");
    const open = button("", "past-open", () => openConv(c.id));
    open.append(el("span", "past-title", c.title || "Sem título"), el("span", "past-date", fmt.format(c.updated)));
    if (ia.conv?.id === c.id) open.setAttribute("aria-current", "true");
    const del = button("", "btn sm icon quiet", () => deleteConv(c.id));
    del.title = "Apagar conversa";
    del.setAttribute("aria-label", "Apagar conversa");
    del.innerHTML = '<svg class="ic"><use href="#i-x"/></svg>';
    row.append(open, del);
    ia.past.append(row);
  }
}

async function openConv(id) {
  if (ia.busy) { toast("Espera que o agente acabe ou pára-o"); return; }
  const c = await iaLoad(`conversa-${id}.json`, null);
  if (!c) { toast("Não foi possível abrir a conversa"); return; }
  ia.conv = c;
  store.set("iaConv", id);
  drawChat();
  ia.input.focus();
}

async function deleteConv(id) {
  await invoke("ia_remove", { name: `conversa-${id}.json` }).catch(() => {});
  ia.index = ia.index.filter((c) => c.id !== id);
  await iaSave("conversas.json", ia.index);
  if (ia.conv?.id === id && !ia.busy) { ia.conv = null; store.del("iaConv"); }
  drawPast();
}

function newConv() {
  if (ia.busy) { toast("Espera que o agente acabe ou pára-o"); return; }
  ia.conv = null;
  store.del("iaConv");
  drawChat();
  ia.input.focus();
}

$("chatPastBtn").addEventListener("click", () => (ia.past.hidden ? drawPast() : drawChat()));
$("chatNew").addEventListener("click", newConv);
$("chatClose").addEventListener("click", () => toggleChat(false));
ia.model.addEventListener("click", openProvider);
ia.btn.addEventListener("click", () => toggleChat());

/* ---------- Imagens juntadas ---------- */

function drawAtts() {
  ia.att.replaceChildren();
  ia.att.hidden = !ia.atts.length;
  ia.atts.forEach((a, i) => {
    const box = el("span", "att");
    const img = el("img");
    img.src = a.url;
    img.alt = a.name;
    img.title = a.name;
    const x = button("", "att-x", () => { ia.atts.splice(i, 1); drawAtts(); });
    x.setAttribute("aria-label", `Tirar ${a.name}`);
    x.innerHTML = '<svg class="ic"><use href="#i-x"/></svg>';
    box.append(img, x);
    ia.att.append(box);
  });
}

/** Reduz imagens grandes (lado maior até IA_IMG_SIDE), mantendo PNG ou passando a JPEG. */
function shrink(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, IA_IMG_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      if (k === 1 || /^data:image\/gif/.test(url)) { resolve(url); return; }
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k);
      c.height = Math.round(img.naturalHeight * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      resolve(/^data:image\/png/.test(url) ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.9));
    };
    img.onerror = () => resolve(url);
    img.src = url;
  });
}

async function addAtt(url, name) {
  if (ia.atts.length >= 10) { toast("No máximo 10 imagens de cada vez"); return; }
  ia.atts.push({ url: await shrink(url), name: name || "imagem" });
  drawAtts();
}

function readFile(f) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(f);
  });
}

$("chatImg").addEventListener("click", () => $("chatFile").click());
$("chatFile").addEventListener("change", async (e) => {
  for (const f of e.target.files) await addAtt(await readFile(f), f.name);
  e.target.value = "";
  ia.input.focus();
});
ia.input.addEventListener("paste", async (e) => {
  const files = [...(e.clipboardData?.items || [])].filter((i) => i.type.startsWith("image/")).map((i) => i.getAsFile());
  if (!files.length) return;
  e.preventDefault();
  for (const f of files) await addAtt(await readFile(f), f.name || "imagem colada");
});
on("chat-drop", async (paths) => {
  for (const p of paths) {
    try { await addAtt(await invoke("ia_image", { path: p }), baseName(p)); } catch (e) { toast(String(e)); }
  }
  ia.input.focus();
});

/* ---------- Escrever e enviar ---------- */

function fitInput() {
  ia.input.style.height = "auto";
  ia.input.style.height = `${Math.min(ia.input.scrollHeight, 160)}px`;
}
ia.input.addEventListener("input", fitInput);
ia.input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ia.form.requestSubmit(); }
});
ia.el.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  e.stopPropagation();
  if (ia.busy) stopAgent();
  else toggleChat(false);
});
ia.form.addEventListener("submit", (e) => {
  e.preventDefault();
  if (ia.busy) stopAgent();
  else sendChat(ia.input.value);
});

function setBusy(b) {
  ia.busy = b;
  ia.el.dataset.busy = String(b);
  ia.send.title = b ? "Parar (Esc)" : "Enviar (Enter)";
  ia.send.setAttribute("aria-label", b ? "Parar" : "Enviar");
  ia.send.querySelector("use").setAttribute("href", b ? "#i-stop" : "#i-send");
}

async function sendChat(text) {
  if (ia.busy) return;
  await iaInit();
  if (!iaCfg()) { openProvider(); return; }
  text = (text || "").trim();
  if (!text && !ia.atts.length) return;
  if (!ia.conv) ia.conv = { id: String(Date.now()), title: "", created: Date.now(), updated: Date.now(), imgs: 0, msgs: [] };
  const c = ia.conv;
  const m = { role: "user", content: text, _text: text };
  if (ia.atts.length) {
    const nums = ia.atts.map(() => ++c.imgs);
    const names = ia.atts.map((a, i) => `Imagem ${nums[i]} (${a.name})`).join(", ");
    m.content = [{ type: "text", text: `${text || "Imagens juntadas"}\n\n[Juntei: ${names}]` },
      ...ia.atts.map((a) => ({ type: "image_url", image_url: { url: a.url } }))];
    m._imgs = nums;
  }
  if (!c.title) c.title = (text || "Imagens").replace(/\s+/g, " ").slice(0, 70);
  if (!c.msgs.length || ia.log.hidden) { c.msgs.push(m); drawChat(); }
  else { c.msgs.push(m); drawUser(m); }
  ia.input.value = "";
  fitInput();
  ia.atts = [];
  drawAtts();
  scrollChat(true);
  await runAgent();
}

function stopAgent() {
  if (!ia.busy) return;
  ia.stop = true;
  if (ia.req) invoke("ia_cancel", { id: ia.req }).catch(() => {});
  ia.onStop?.();
}

/* ---------- O ciclo do agente ---------- */

async function runAgent() {
  if (ia.busy || !ia.conv) return;
  const cfg = iaCfg();
  if (!cfg) { openProvider(); return; }
  setBusy(true);
  ia.stop = false;
  const conv = ia.conv;
  const tv = ia.turn = newTurn(true);
  try {
    for (let step = 0; step < IA_MAX_STEPS && !ia.stop; step++) {
      const res = await callModel(cfg, tv);
      if (!res) break;
      const m = { role: "assistant", content: res.content || "" };
      if (res.reasoning) m._think = res.reasoning;
      if (res.tool_calls.length) {
        m.tool_calls = res.tool_calls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.arguments } }));
      }
      if (!m.content && !m.tool_calls && !ia.stop) m.content = "(sem resposta)";
      if (m.content || m.tool_calls || m._think) {
        conv.msgs.push(m);
        if (ia.conv === conv) addAssistant(tv, m);
      }
      scrollChat();
      if (!m.tool_calls) break;
      // Cada chamada tem de ter resposta, mesmo depois de parar
      for (const c of m.tool_calls) {
        let out;
        const args = parseArgs(c.function.arguments);
        if (ia.stop) out = { text: "Parado pela pessoa antes de executar", label: "Parado", ok: false };
        else {
          setStatus(tv, describeCall(c.function.name, args));
          out = await runTool(c.function.name, args);
        }
        const tm = { role: "tool", tool_call_id: c.id, content: out.text, _label: out.label, _ok: out.ok };
        conv.msgs.push(tm);
        if (ia.conv === conv) addToolResult(tv, tm);
        scrollChat();
      }
      await saveConv();
      if (step === IA_MAX_STEPS - 1) showError("O agente parou ao fim de muitos passos. Pede para continuar se faltar alguma coisa");
    }
    if (ia.stop) setStatus(tv, "Parado");
  } catch (e) {
    showError(String(e), true);
  } finally {
    tv.mark.classList.remove("busy");
    if (!ia.stop) setStatus(tv, "");
    ia.turn = null;
    setBusy(false);
    ia.stop = false;
    await saveConv();
    drawCtx();
  }
}

async function callModel(cfg, tv) {
  const id = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  ia.req = id;
  setStatus(tv, "A pensar");
  ia.live = { id, tv, text: "", think: "", textEl: null, thinkEl: null };
  const stopped = new Promise((r) => { ia.onStop = () => r("stop"); });
  const live = ia.live;
  try {
    const res = await Promise.race([
      invoke("ia_chat", { req: { id, provider: cfg.id, url: cfg.url, model: cfg.model, messages: apiMessages(), tools: IA_TOOLS } }),
      stopped,
    ]);
    if (res === "stop") return live.text ? { content: live.text, reasoning: live.think, tool_calls: [] } : null;
    return res;
  } catch (e) {
    if (ia.stop) return live.text ? { content: live.text, reasoning: live.think, tool_calls: [] } : null;
    throw e;
  } finally {
    // O texto a chegar dá lugar à versão final (Markdown formatado)
    live.textEl?.remove();
    live.thinkEl?.remove();
    if (!tv.list.children.length) { tv.thought = false; drawSum(tv); }
    ia.live = null;
    ia.req = null;
    ia.onStop = null;
  }
}

T?.event?.listen("ia-delta", (e) => {
  const d = e.payload;
  const live = ia.live;
  if (!live || d.id !== live.id) return;
  const tv = live.tv;
  if (d.think) {
    live.think += d.think;
    if (!live.thinkEl) {
      live.thinkEl = addThink(tv, " ");
    }
    live.thinkEl.textContent = live.think;
    if (!live.text) setStatus(tv, "A pensar");
  }
  if (d.text) {
    live.text += d.text;
    if (!live.textEl) {
      live.textEl = el("div", "msg bot live");
      tv.root.append(live.textEl);
    }
    live.textEl.textContent = live.text;
    setStatus(tv, "A escrever");
  }
  if (d.tool) setStatus(tv, `A preparar: ${TOOL_NAMES[d.tool] || d.tool}`);
  scrollChat();
});

/** Mensagens no formato da API: sem os campos internos (_*), com o histórico antigo encurtado. */
function apiMessages() {
  const msgs = ia.conv.msgs;
  const out = [{ role: "system", content: systemPrompt() }];
  const recent = msgs.length - 16;
  msgs.forEach((m, i) => {
    if (m.role === "assistant" && !m.content && !m.tool_calls) return; // só pensamento
    const o = { role: m.role, content: m.content };
    if (m.tool_calls) { o.tool_calls = m.tool_calls; if (!o.content) o.content = null; }
    if (m.tool_call_id) o.tool_call_id = m.tool_call_id;
    if (i < recent) {
      if (m.role === "tool" && o.content.length > 800) o.content = o.content.slice(0, 800) + "\n[resultado antigo encurtado]";
      if (Array.isArray(o.content)) {
        o.content = o.content.map((p) => (p.type === "image_url" ? { type: "text", text: "[imagem enviada antes]" } : p));
      }
    }
    out.push(o);
  });
  // Conversas muito longas: tira as voltas mais antigas (até à pergunta seguinte)
  let size = JSON.stringify(out).length;
  while (size > 600_000 && out.length > 3) {
    let j = 2;
    while (j < out.length && out[j].role !== "user") j++;
    if (j >= out.length - 1) break;
    out.splice(1, j - 1);
    size = JSON.stringify(out).length;
  }
  return out;
}

function systemPrompt() {
  stash();
  const t = cur();
  const modes = { read: "Ler", code: "Código", split: "Lado a lado" };
  const tabs = state.tabs.map((x) => `  - ${x.doc.name}${x === t ? " (activo)" : ""}${isDirty(x) ? " (por guardar)" : ""} — ${x.doc.path || "ainda não guardado"}`).join("\n");
  let sel = "";
  if (t && ui.src.selectionEnd > ui.src.selectionStart) sel = ui.src.value.slice(ui.src.selectionStart, ui.src.selectionEnd);
  const mem = ia.memory.length ? ia.memory.map((m) => `- ${m}`).join("\n") : "(vazia)";
  const fmt = new Intl.DateTimeFormat("pt", { dateStyle: "medium" });
  const past = ia.index.filter((c) => c.id !== ia.conv?.id).slice(0, 8).map((c) => `- ${fmt.format(c.updated)}: ${c.title} (id ${c.id})`).join("\n") || "(nenhuma)";
  return `És o Agente do MD Control, um leitor e editor de arquivos Markdown para Windows feito pela EZZO Digital. Trabalhas dentro do programa, ao lado da pessoa, e usas as ferramentas para ler, escrever e organizar os arquivos dela.

Como falar
- Em português, curto e directo. Diz "arquivo" (nunca "ficheiro") e "guardar" (nunca "salvar").
- Depois de agir, diz numa ou duas frases o que fizeste. Não repitas no chat o texto que escreveste no documento.

Como trabalhar
- Lê antes de mudar: ler_documento para o arquivo aberto, ler_arquivo para outros, listar_pasta para conhecer a pasta.
- Mudanças pontuais: editar_documento (troca trechos exactos). Texto novo ou reescrita completa: escrever_documento, e a pessoa vê o texto a aparecer.
- Para trabalhar noutro arquivo, abre-o com abrir_arquivo: as ferramentas de edição mexem sempre no separador activo.
- Escreve Markdown limpo (GFM): títulos com #, listas, tabelas alinhadas, blocos de código com a língua, listas de tarefas, notas > [!NOTE].
- As alterações no editor ficam por guardar. Chama guardar só quando a pessoa pedir.
- Apagar manda para a Reciclagem e o programa pede sempre confirmação à pessoa. Não apagues sem a pessoa pedir.
- Imagens que a pessoa juntou: guardar_imagem põe-nas na pasta imagens ao lado do documento e devolve o link para escreveres no Markdown.
- Quando aprenderes algo duradouro (preferências, nomes, regras do projecto), guarda com memoria. Para lembrar conversas antigas, usa conversas_anteriores.
- Tarefas grandes: primeiro um plano curto em lista, depois executa passo a passo, e no fim diz o que ficou feito.
- Os caminhos podem ser relativos à pasta de trabalho.

Estado agora (${new Date().toLocaleString("pt")})
- Pasta de trabalho: ${iaRoot() || "nenhuma (abre ou guarda um arquivo)"}
- Modo de visualização: ${t ? modes[state.mode] : "sem documento"}
- Painel da pasta: ${side.on ? "aberto" : "fechado"} · Sumário: ${toc.on ? "aberto" : "fechado"}
- Separadores abertos:
${tabs || "  (nenhum)"}${sel ? `\n- Texto seleccionado no editor:\n"""\n${sel.slice(0, 4000)}\n"""` : ""}

Memória (o que a pessoa pediu para lembrar)
${mem}

Conversas anteriores
${past}`;
}

/* ---------- Ferramentas ---------- */

const TOOL_NAMES = {
  ler_documento: "Ler o documento", escrever_documento: "Escrever no documento", editar_documento: "Editar o documento",
  abrir_arquivo: "Abrir um arquivo", ler_arquivo: "Ler um arquivo", listar_pasta: "Ver a pasta",
  procurar_na_pasta: "Procurar na pasta", criar_arquivo: "Criar um arquivo", criar_pasta: "Criar uma pasta",
  mudar_nome: "Mudar o nome", mover: "Mover", apagar: "Apagar", guardar: "Guardar",
  interface: "Mexer na interface", guardar_imagem: "Guardar uma imagem", memoria: "Memória",
  conversas_anteriores: "Conversas anteriores",
};

const fn = (name, description, properties = {}, required = []) => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required } },
});
const str = (description, extra = {}) => ({ type: "string", description, ...extra });

const IA_TOOLS = [
  fn("ler_documento", "Lê o texto completo do documento do separador activo (o que está no editor, mesmo por guardar)."),
  fn("escrever_documento", "Escreve no documento activo; a pessoa vê o texto a aparecer. Usa para textos novos ou reescritas completas.", {
    texto: str("Texto Markdown a escrever"),
    como: str("substituir_tudo (predefinido), acrescentar no fim, no_cursor (onde está o cursor ou a selecção) ou novo (num separador novo)", { enum: ["substituir_tudo", "acrescentar", "no_cursor", "novo"] }),
  }, ["texto"]),
  fn("editar_documento", "Troca trechos exactos do documento activo. Cada 'procurar' tem de aparecer uma só vez; junta contexto se for preciso.", {
    edicoes: { type: "array", items: { type: "object", properties: { procurar: str("Trecho exacto que existe no documento"), substituir: str("Texto novo") }, required: ["procurar", "substituir"] } },
  }, ["edicoes"]),
  fn("abrir_arquivo", "Abre um arquivo Markdown num separador e torna-o o activo.", { caminho: str("Caminho do arquivo") }, ["caminho"]),
  fn("ler_arquivo", "Lê um arquivo sem o abrir.", { caminho: str("Caminho do arquivo") }, ["caminho"]),
  fn("listar_pasta", "Mostra as pastas e os arquivos Markdown e de texto de uma pasta, em árvore.", {
    caminho: str("Pasta (por omissão a pasta de trabalho)"),
    profundidade: { type: "integer", description: "Níveis de subpastas, de 1 a 5 (por omissão 3)" },
  }),
  fn("procurar_na_pasta", "Procura um texto em todos os arquivos Markdown e de texto da pasta de trabalho.", {
    texto: str("Texto a procurar"),
    maiusculas: { type: "boolean", description: "Distinguir maiúsculas de minúsculas" },
  }, ["texto"]),
  fn("criar_arquivo", "Cria um arquivo novo (e as pastas que faltarem) já guardado no disco. Sem extensão fica .md.", {
    caminho: str("Caminho do arquivo novo"),
    conteudo: str("Texto inicial"),
    abrir: { type: "boolean", description: "Abrir num separador depois de criar (por omissão sim)" },
  }, ["caminho"]),
  fn("criar_pasta", "Cria uma pasta (e as de cima que faltarem).", { caminho: str("Caminho da pasta") }, ["caminho"]),
  fn("mudar_nome", "Muda o nome de um arquivo ou pasta.", { caminho: str("Caminho actual"), novo_nome: str("Nome novo, só o nome") }, ["caminho", "novo_nome"]),
  fn("mover", "Move um arquivo ou pasta para outra pasta (cria-a se faltar).", { caminho: str("O que mover"), pasta: str("Pasta de destino") }, ["caminho", "pasta"]),
  fn("apagar", "Manda um arquivo ou pasta para a Reciclagem. A pessoa tem de confirmar.", { caminho: str("O que apagar") }, ["caminho"]),
  fn("guardar", "Guarda o documento activo, ou todos os que têm alterações.", { todos: { type: "boolean", description: "Guardar todos os separadores" } }),
  fn("interface", "Mexe na interface do MD Control.", {
    accao: str("O que fazer", { enum: ["modo_ler", "modo_codigo", "lado_a_lado", "mostrar_pasta", "esconder_pasta", "mostrar_sumario", "esconder_sumario", "procurar", "procurar_na_pasta", "ir_para_linha", "mudar_separador", "fechar_separador", "tema_claro", "tema_escuro"] }),
    texto: str("Texto a procurar, número da linha, ou nome do separador"),
  }, ["accao"]),
  fn("guardar_imagem", "Guarda uma imagem que a pessoa juntou na pasta imagens ao lado do documento activo e devolve o link Markdown.", {
    imagem: { type: "integer", description: "Número da imagem (Imagem N)" },
    nome: str("Nome curto para o arquivo, sem extensão"),
    alt: str("Descrição curta da imagem"),
  }, ["imagem"]),
  fn("memoria", "Memória que fica entre conversas.", {
    accao: str("lembrar, esquecer ou ver", { enum: ["lembrar", "esquecer", "ver"] }),
    texto: str("O que lembrar, ou parte do que esquecer"),
  }, ["accao"]),
  fn("conversas_anteriores", "Lista ou procura conversas anteriores; com id devolve a conversa.", {
    procurar: str("Texto a procurar nas conversas"),
    id: str("Id de uma conversa para a ler"),
  }),
];

function parseArgs(s) {
  if (s && typeof s === "object") return s;
  try { return JSON.parse(s || "{}") || {}; } catch { return { _bad: s }; }
}

/** Descrição curta de uma chamada, enquanto corre. */
function describeCall(name, a) {
  const f = (p) => (p ? baseName(String(p)) : "");
  switch (name) {
    case "ler_documento": return `A ler ${cur()?.doc.name || "o documento"}`;
    case "escrever_documento": return "A escrever no documento";
    case "editar_documento": return "A editar o documento";
    case "abrir_arquivo": return `A abrir ${f(a.caminho)}`;
    case "ler_arquivo": return `A ler ${f(a.caminho)}`;
    case "listar_pasta": return `A ver ${f(a.caminho) || "a pasta"}`;
    case "procurar_na_pasta": return `A procurar "${a.texto || ""}"`;
    case "criar_arquivo": return `A criar ${f(a.caminho)}`;
    case "criar_pasta": return `A criar a pasta ${f(a.caminho)}`;
    case "mudar_nome": return `A mudar o nome de ${f(a.caminho)}`;
    case "mover": return `A mover ${f(a.caminho)}`;
    case "apagar": return `A pedir para apagar ${f(a.caminho)}`;
    case "guardar": return "A guardar";
    default: return TOOL_NAMES[name] || name;
  }
}

/** Pasta de trabalho: a do painel ou a do documento activo. */
function iaRoot() { return side.root || cur()?.doc.dir || null; }

/** Caminho absoluto a partir de um caminho dado pelo modelo. */
function iaPath(p) {
  if (!p || typeof p !== "string") throw "Falta o caminho";
  p = p.trim().replace(/\//g, "\\");
  if (/^[a-z]:\\/i.test(p) || p.startsWith("\\\\")) return p.replace(/\\+$/, "") || p;
  const root = iaRoot();
  if (!root) throw "Não há pasta de trabalho: abre ou guarda um arquivo primeiro";
  const rel = p.replace(/^\.?\\+/, "").replace(/\\+$/, "");
  return rel && rel !== "." ? `${root.replace(/\\+$/, "")}\\${rel}` : root;
}

function relPath(p) {
  const root = iaRoot();
  return root && isUnder(p, root) && pkey(p) !== pkey(root) ? p.slice(root.replace(/\\+$/, "").length + 1) : p;
}

async function isDir(p) {
  try { await invoke("list_dir", { path: p }); return true; } catch { return false; }
}

async function ensureDir(dir) {
  if (await isDir(dir)) return;
  const up = parentOf(dir);
  if (!up) throw `A pasta não existe: ${dir}`;
  await ensureDir(up);
  await invoke("create_dir", { dir: up, name: baseName(dir) });
}

const frame = () => new Promise((r) => requestAnimationFrame(r));
const clipText = (s, n) => (s.length > n ? `${s.slice(0, n)}\n\n[… cortado: o texto tem ${s.length} caracteres]` : s);
const lineCount = (s) => (s ? s.split("\n").length : 0);

/** Garante um documento activo à vista no editor (para a pessoa ver as mudanças). */
function showEditor() {
  if (!cur()) newDoc();
  if (state.mode === "read") setMode("split", { keepFocus: true });
}

/** Põe a linha do índice i do editor à vista. */
function revealIndex(i) {
  const line = ui.src.value.slice(0, i).split("\n").length;
  const y = editorYOfLine(line);
  const h = ui.src.clientHeight;
  if (y < ui.src.scrollTop + 40 || y > ui.src.scrollTop + h - 60) ui.src.scrollTop = Math.max(0, y - h * 0.4);
}

/** Escreve aos poucos (a pessoa vê o texto a aparecer) e no fim aplica tudo numa só alteração, para Ctrl Z desfazer de uma vez. */
async function typeInto(s, e, text) {
  const ta = ui.src;
  const before = ta.value;
  const total = text.length;
  const step = Math.max(3, Math.ceil(total / 100));
  ta.setRangeText("", s, e, "start");
  let i = 0;
  while (i < total && !ia.stop && cur()) {
    const n = Math.min(step, total - i);
    ta.setRangeText(text.slice(i, i + n), s + i, s + i, "end");
    i += n;
    onTextChanged();
    revealIndex(s + i);
    await frame();
  }
  const done = ia.stop ? text.slice(0, i) : text;
  ta.value = before;
  replaceRange(s, e, done, done.length);
  revealIndex(s + done.length);
  return done.length === total;
}

async function runTool(name, a) {
  try {
    if (a._bad !== undefined) throw "Os argumentos não são JSON válido";
    const r = await TOOLS[name]?.(a);
    if (!r) throw `Ferramenta desconhecida: ${name}`;
    return { ok: true, ...r };
  } catch (e) {
    const msg = typeof e === "string" ? e : String(e?.message || e);
    return { ok: false, text: `Erro: ${msg}`, label: `${describeCall(name, a).replace(/^A /, "Falhou: ")} · ${msg}` };
  }
}

const TOOLS = {
  async ler_documento() {
    const t = cur();
    if (!t) throw "Não há nenhum documento aberto";
    stash();
    return {
      text: `Arquivo: ${t.doc.name}\nCaminho: ${t.doc.path || "(ainda não guardado)"}\nLinhas: ${lineCount(t.text)}${isDirty(t) ? "\nTem alterações por guardar" : ""}\n\n${clipText(t.text, IA_MAX_READ)}`,
      label: `Leu ${t.doc.name}`,
    };
  },

  async escrever_documento({ texto, como = "substituir_tudo" }) {
    if (typeof texto !== "string") throw "Falta o texto";
    if (como === "novo") newDoc();
    showEditor();
    stash();
    const v = ui.src.value;
    let s, e, ins = texto;
    if (como === "acrescentar") {
      s = e = v.length;
      ins = (!v.trim() ? "" : v.endsWith("\n\n") ? "" : v.endsWith("\n") ? "\n" : "\n\n") + texto;
    } else if (como === "no_cursor") {
      s = ui.src.selectionStart; e = ui.src.selectionEnd;
    } else {
      s = 0; e = v.length;
    }
    const full = await typeInto(s, e, ins);
    const n = lineCount(texto);
    return {
      text: full ? `Escrito (${n} linhas). O documento tem alterações por guardar` : "Parado a meio da escrita",
      label: `${full ? "Escreveu" : "Parou ao escrever"} ${n} ${n === 1 ? "linha" : "linhas"} em ${cur().doc.name}`,
    };
  },

  async editar_documento({ edicoes }) {
    const t = cur();
    if (!t) throw "Não há nenhum documento aberto";
    if (!Array.isArray(edicoes) || !edicoes.length) throw "Faltam as edições";
    if (state.mode === "read") setMode("split", { keepFocus: true });
    const fails = [];
    let done = 0, last = -1;
    for (const ed of edicoes) {
      const v = ui.src.value;
      const q = String(ed.procurar ?? "");
      if (!q) { fails.push("procurar vazio"); continue; }
      const i = v.indexOf(q);
      if (i < 0) { fails.push(`não encontrei: "${q.slice(0, 60)}"`); continue; }
      if (v.indexOf(q, i + 1) >= 0) { fails.push(`aparece mais de uma vez: "${q.slice(0, 60)}"`); continue; }
      const rep = String(ed.substituir ?? "");
      replaceRange(i, i + q.length, rep, 0, rep.length);
      last = i;
      done++;
    }
    if (last >= 0) revealIndex(last);
    if (!done) throw fails.join("; ");
    return {
      text: `${done} ${done === 1 ? "edição feita" : "edições feitas"}${fails.length ? `. Falharam: ${fails.join("; ")}` : ""}. O documento tem alterações por guardar`,
      label: `Editou ${t.doc.name} (${done} ${done === 1 ? "mudança" : "mudanças"})${fails.length ? ` · ${fails.length} falharam` : ""}`,
    };
  },

  async abrir_arquivo({ caminho }) {
    const p = iaPath(caminho);
    await openPath(p);
    if (!samePath(cur()?.doc.path, p)) throw `Não foi possível abrir ${p}`;
    return { text: `Aberto: ${cur().doc.path} (${lineCount(cur().text)} linhas). É agora o separador activo`, label: `Abriu ${cur().doc.name}` };
  },

  async ler_arquivo({ caminho }) {
    const p = iaPath(caminho);
    const open = state.tabs.find((x) => samePath(x.doc.path, p));
    if (open === cur()) stash();
    const text = open ? open.text : (await invoke("open_path", { path: p })).content;
    return { text: `Arquivo: ${p}\nLinhas: ${lineCount(text)}\n\n${clipText(text, IA_MAX_READ)}`, label: `Leu ${baseName(p)}` };
  },

  async listar_pasta({ caminho, profundidade = 3 }) {
    const root = caminho ? iaPath(caminho) : iaRoot();
    if (!root) throw "Não há pasta de trabalho: abre ou guarda um arquivo primeiro";
    const depth = Math.min(5, Math.max(1, Number(profundidade) || 3));
    const lines = [];
    let count = 0, cut = false;
    async function walk(dir, d, pad) {
      const items = await invoke("list_dir", { path: dir });
      for (const it of items) {
        if (count >= 600) { cut = true; return; }
        count++;
        lines.push(`${pad}${it.name}${it.is_dir ? "\\" : ""}`);
        if (it.is_dir && d < depth) await walk(it.path, d + 1, pad + "  ");
      }
    }
    await walk(root, 1, "");
    return {
      text: `Pasta: ${root}\n(só pastas e arquivos Markdown e de texto)\n\n${lines.join("\n") || "(vazia)"}${cut ? "\n[… a lista foi cortada em 600 entradas]" : ""}`,
      label: `Viu ${baseName(root)} (${count} ${count === 1 ? "entrada" : "entradas"})`,
    };
  },

  async procurar_na_pasta({ texto, maiusculas = false }) {
    const root = iaRoot();
    if (!root) throw "Não há pasta de trabalho";
    if (!texto) throw "Falta o texto";
    const r = await invoke("search_dir", { path: root, query: texto, case: !!maiusculas });
    const lines = r.hits.slice(0, 200).map((h) => `${h.rel}:${h.line}: ${h.text.trim().slice(0, 200)}`);
    return {
      text: `${r.hits.length} resultados em ${r.files} arquivos${r.truncated ? " (cortado)" : ""}\n\n${lines.join("\n")}`,
      label: `Procurou "${texto}" · ${r.hits.length} em ${r.files} ${r.files === 1 ? "arquivo" : "arquivos"}`,
    };
  },

  async criar_arquivo({ caminho, conteudo = "", abrir = true }) {
    const p = iaPath(caminho);
    const dir = parentOf(p);
    if (!dir) throw "Caminho inválido";
    await ensureDir(dir);
    const path = await invoke("create_file", { dir, name: baseName(p) });
    if (conteudo) await invoke("save_file", { path, content: conteudo, crlf: store.get("eolNew", "crlf") !== "lf", bom: false });
    if (side.root) await refreshTree();
    if (abrir) await openPath(path);
    return { text: `Criado e guardado: ${path}${abrir ? " (aberto no separador activo)" : ""}`, label: `Criou ${relPath(path)}` };
  },

  async criar_pasta({ caminho }) {
    const p = iaPath(caminho);
    await ensureDir(p);
    if (side.root) await refreshTree();
    return { text: `Pasta pronta: ${p}`, label: `Criou a pasta ${relPath(p)}` };
  },

  async mudar_nome({ caminho, novo_nome }) {
    const p = iaPath(caminho);
    const np = await invoke("rename_path", { path: p, name: String(novo_nome || "") });
    movePaths(p, np);
    if (side.root) await refreshTree();
    return { text: `Agora chama-se: ${np}`, label: `${baseName(p)} passou a ${baseName(np)}` };
  },

  async mover({ caminho, pasta }) {
    const p = iaPath(caminho);
    const dest = iaPath(pasta);
    await ensureDir(dest);
    const np = await invoke("move_path", { path: p, dir: dest });
    movePaths(p, np);
    if (side.root) await refreshTree();
    return { text: `Movido para: ${np}`, label: `Moveu ${baseName(p)} para ${relPath(dest) || baseName(dest)}` };
  },

  async apagar({ caminho }) {
    const p = iaPath(caminho);
    if (iaRoot() && pkey(p) === pkey(iaRoot())) throw "Não apago a pasta de trabalho inteira";
    const ok = await trashPath(p, await isDir(p));
    if (!ok) return { text: "A pessoa não deixou apagar", label: `Não apagou ${baseName(p)}`, ok: false };
    return { text: `Foi para a Reciclagem: ${p}`, label: `Apagou ${baseName(p)} (Reciclagem)` };
  },

  async guardar({ todos = false }) {
    if (!cur()) throw "Não há nenhum documento aberto";
    const ok = todos ? await saveAll() : await save();
    if (!ok) throw "Não foi guardado";
    return { text: todos ? "Todos guardados" : `Guardado: ${cur().doc.path}`, label: todos ? "Guardou todos" : `Guardou ${cur().doc.name}` };
  },

  async interface({ accao, texto = "" }) {
    const need = () => { if (!cur()) throw "Não há nenhum documento aberto"; };
    switch (accao) {
      case "modo_ler": need(); setMode("read", { keepFocus: true }); return done("Modo Ler");
      case "modo_codigo": need(); setMode("code", { keepFocus: true }); return done("Modo Código");
      case "lado_a_lado": need(); setMode("split", { keepFocus: true }); return done("Lado a lado");
      case "mostrar_pasta": if (!side.on) toggleSide(); return done("Painel da pasta aberto");
      case "esconder_pasta": if (side.on) toggleSide(); return done("Painel da pasta fechado");
      case "mostrar_sumario": if (!toc.on) toggleToc(); return done("Sumário aberto");
      case "esconder_sumario": if (toc.on) toggleToc(); return done("Sumário fechado");
      case "procurar":
        need();
        openFind(false);
        ui.findInput.value = texto;
        runFind(true);
        return done(`Procurou "${texto}" no documento`, `${find.matches.length} ocorrências`);
      case "procurar_na_pasta":
        openSearchDir();
        side.q.value = texto;
        await runSearch();
        return done(`Procurou "${texto}" no painel da pasta`);
      case "ir_para_linha": {
        need();
        const n = Math.max(1, parseInt(texto, 10) || 1);
        if (state.mode === "read") setMode("split", { keepFocus: true });
        const lines = ui.src.value.split("\n");
        const at = lines.slice(0, Math.min(n, lines.length) - 1).reduce((s, l) => s + l.length + 1, 0);
        ui.src.focus({ preventScroll: true });
        ui.src.setSelectionRange(at, at + (lines[n - 1] || "").length);
        revealIndex(at);
        return done(`Foi para a linha ${n}`);
      }
      case "mudar_separador": {
        const q = texto.toLowerCase();
        const t = state.tabs.find((x) => x.doc.name.toLowerCase() === q || samePath(x.doc.path, texto))
          || state.tabs.find((x) => x.doc.name.toLowerCase().includes(q));
        if (!t) throw `Não há separador com "${texto}"`;
        activate(t);
        return done(`Mudou para ${t.doc.name}`);
      }
      case "fechar_separador": need(); { const n = cur().doc.name; await closeTab(); return done(`Fechou ${n}`); }
      case "tema_claro": store.set("theme", "light"); applyTheme("light"); return done("Tema claro");
      case "tema_escuro": store.set("theme", "dark"); applyTheme("dark"); return done("Tema escuro");
      default: throw `Acção desconhecida: ${accao}`;
    }
    function done(label, extra) { return { text: extra ? `${label}: ${extra}` : label, label }; }
  },

  async guardar_imagem({ imagem, nome, alt = "" }) {
    const t = cur();
    if (!t?.doc.path) throw "O documento activo ainda não está guardado: guarda-o primeiro, para a imagem ficar ao lado dele";
    let url = null;
    for (const m of ia.conv?.msgs || []) {
      const i = m._imgs?.indexOf(Number(imagem));
      if (i >= 0) url = m.content.filter((p) => p.type === "image_url")[i]?.image_url.url;
    }
    if (!url) throw `Não há Imagem ${imagem} nesta conversa`;
    const [, mime, data] = url.match(/^data:image\/([a-z+]+);base64,(.*)$/i) || [];
    if (!data) throw "Formato de imagem desconhecido";
    const ext = { jpeg: "jpg", "svg+xml": "svg" }[mime.toLowerCase()] || mime.toLowerCase();
    const rel = await invoke("save_image", { dir: t.doc.dir, ext, data, name: nome || null });
    if (side.root) refreshTree();
    const link = rel.includes(" ") ? `<${rel}>` : rel;
    return { text: `Guardada em ${rel}\nLink Markdown: ![${alt}](${link})`, label: `Guardou a Imagem ${imagem} em ${rel}` };
  },

  async memoria({ accao, texto = "" }) {
    texto = String(texto).trim();
    if (accao === "lembrar") {
      if (!texto) throw "Falta o que lembrar";
      if (!ia.memory.some((m) => m.toLowerCase() === texto.toLowerCase())) ia.memory.push(texto.slice(0, 500));
      ia.memory = ia.memory.slice(-100);
      await iaSave("memoria.json", ia.memory);
      return { text: `Guardado na memória (${ia.memory.length} ${ia.memory.length === 1 ? "item" : "itens"})`, label: "Guardou na memória" };
    }
    if (accao === "esquecer") {
      const q = texto.toLowerCase();
      const before = ia.memory.length;
      ia.memory = ia.memory.filter((m) => !q || !m.toLowerCase().includes(q));
      await iaSave("memoria.json", ia.memory);
      const n = before - ia.memory.length;
      return { text: `Esquecidos ${n}`, label: `Esqueceu ${n} ${n === 1 ? "item" : "itens"}` };
    }
    return { text: ia.memory.map((m, i) => `${i + 1}. ${m}`).join("\n") || "(vazia)", label: "Viu a memória" };
  },

  async conversas_anteriores({ procurar = "", id = "" }) {
    const fmt = new Intl.DateTimeFormat("pt", { dateStyle: "medium", timeStyle: "short" });
    if (id) {
      const c = await iaLoad(`conversa-${String(id).replace(/[^0-9a-z_-]/gi, "")}.json`, null);
      if (!c) throw `Não há conversa com o id ${id}`;
      const lines = c.msgs.filter((m) => (m.role === "user" || m.role === "assistant") && (m._text || typeof m.content === "string") && (m._text || m.content))
        .map((m) => `${m.role === "user" ? "Pessoa" : "Assistente"}: ${m._text ?? m.content}`);
      return { text: clipText(`Conversa "${c.title}" (${fmt.format(c.updated)})\n\n${lines.join("\n\n")}`, 30_000), label: `Leu a conversa "${c.title}"` };
    }
    let list = ia.index.filter((c) => c.id !== ia.conv?.id);
    if (procurar) {
      const q = procurar.toLowerCase();
      const found = [];
      for (const c of list.slice(0, 80)) {
        if (c.title.toLowerCase().includes(q)) { found.push(c); continue; }
        const full = await iaLoad(`conversa-${c.id}.json`, null);
        if (full && JSON.stringify(full.msgs.map((m) => m._text ?? (typeof m.content === "string" ? m.content : ""))).toLowerCase().includes(q)) found.push(c);
      }
      list = found;
    }
    return {
      text: list.slice(0, 40).map((c) => `- id ${c.id} · ${fmt.format(c.updated)} · ${c.title}`).join("\n") || "Nenhuma conversa",
      label: procurar ? `Procurou "${procurar}" nas conversas · ${list.length}` : `Viu as conversas anteriores (${list.length})`,
    };
  },
};

/* ---------- Ligações ao resto do programa ---------- */

on("activate", () => { if (!ia.el.hidden) drawCtx(); });
on("tabs", () => { if (!ia.el.hidden) drawCtx(); });

drawHead();
if (store.get("chat", false)) toggleChat(true);
