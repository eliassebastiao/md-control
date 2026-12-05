/* MD Control — Definições e reabrir a última sessão (Fase 4)
   Script clássico: partilha as funções e o estado de app.js.
   Tudo fica em localStorage; as outras janelas recebem as mudanças pelo evento "storage". */
"use strict";

const ED_SIZES = [12, 13, 14, 15, 16, 18];

/* ---------- Letra do editor ---------- */

function applyEdSize() {
  const size = ED_SIZES.includes(store.get("edSize", 13)) ? store.get("edSize", 13) : 13;
  LINE = Math.round(size * 1.54);
  const root = document.documentElement.style;
  root.setProperty("--ed-size", `${size}px`);
  root.setProperty("--ed-line", `${LINE}px`);
  $("edSize").textContent = size;
  $("edSmaller").disabled = size === ED_SIZES[0];
  $("edBigger").disabled = size === ED_SIZES[ED_SIZES.length - 1];
  state.lineCount = -1;
  if (cur()) refreshEditor(true);
}

function stepEdSize(dir) {
  const i = ED_SIZES.indexOf(store.get("edSize", 13));
  const next = ED_SIZES[Math.max(0, Math.min(ED_SIZES.length - 1, (i < 0 ? 1 : i) + dir))];
  store.set("edSize", next);
  applyEdSize();
}
$("edSmaller").addEventListener("click", () => stepEdSize(-1));
$("edBigger").addEventListener("click", () => stepEdSize(1));

/* ---------- Janela de Definições ---------- */

/** Valor actual de cada definição, como a janela o mostra. */
const settingValue = {
  theme: () => store.get("theme", null) || "system",
  startMode: () => store.get("startMode", "last"),
  eolNew: () => store.get("eolNew", "crlf"),
  wrap: () => state.wrap,
  spell: () => state.spell,
  reopen: () => store.get("reopen", true),
  notice: () => !store.get("noticeDismissed", false),
};

const settingSet = {
  theme: (v) => {
    const t = v === "system" ? null : v;
    if (t) store.set("theme", t); else store.del("theme");
    applyTheme(t);
  },
  startMode: (v) => store.set("startMode", v),
  eolNew: (v) => store.set("eolNew", v),
  wrap: (v) => { if (v !== state.wrap) toggleWrap(); },
  spell: (v) => { if (v !== state.spell) toggleSpell(); },
  reopen: (v) => store.set("reopen", v),
  notice: (v) => { store.set("noticeDismissed", !v); checkShell(); },
};

function drawSettings() {
  for (const seg of ui.settings.querySelectorAll(".seg")) {
    const v = settingValue[seg.dataset.set]();
    for (const b of seg.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.v === v));
  }
  for (const sw of ui.settings.querySelectorAll(".switch")) sw.checked = !!settingValue[sw.dataset.set]();
  applyEdSize();
}

function openSettings() {
  drawSettings();
  ui.settings.hidden = false;
  ui.settings.querySelector(".seg button[aria-pressed='true']")?.focus();
}

ui.settings.addEventListener("click", (e) => {
  const b = e.target.closest(".seg button");
  if (!b) return;
  settingSet[b.closest(".seg").dataset.set](b.dataset.v);
  drawSettings();
});
ui.settings.addEventListener("change", (e) => {
  const sw = e.target.closest(".switch");
  if (!sw) return;
  settingSet[sw.dataset.set](sw.checked);
  drawSettings();
});

// Outra janela mudou uma definição: aplica aqui também
window.addEventListener("storage", (e) => {
  switch (e.key) {
    case "theme": applyTheme(store.get("theme", null)); break;
    case "wrap": state.wrap = store.get("wrap", false); applyEditorPrefs(); break;
    case "spell": state.spell = store.get("spell", false); applyEditorPrefs(); break;
    case "edSize": applyEdSize(); break;
    case "noticeDismissed": checkShell(); break;
    default: return;
  }
  if (!ui.settings.hidden) drawSettings();
});

/* ---------- Reabrir a última sessão ---------- */

// Só a janela principal guarda e reabre a sessão; as outras janelas são de passagem
const isMain = (webviewWindow?.label ?? "main") === "main";
let restoring = false;

function saveSession() {
  if (!isMain || restoring) return;
  const paths = state.tabs.map((t) => t.doc.path).filter(Boolean);
  store.set("session", { paths, active: cur()?.doc.path || null, mode: state.mode });
}

async function restoreSession() {
  if (!isMain || !store.get("reopen", true)) return;
  const s = store.get("session", null);
  if (!s?.paths?.length) return;
  restoring = true;
  try {
    let active = null;
    for (const path of s.paths) {
      // Os que já não existem ficam de fora, sem avisos
      let d;
      try { d = await invoke("open_path", { path }); } catch { continue; }
      const t = openTab(d, { activateIt: !cur() });
      if (s.active && samePath(path, s.active)) active = t;
    }
    // Os separadores abrem ao lado do activo; repõe a ordem da última vez
    const order = (t) => { const i = s.paths.findIndex((p) => samePath(p, t.doc.path)); return i < 0 ? s.paths.length : i; };
    state.tabs.sort((a, b) => order(a) - order(b));
    renderTabs();
    if (active && active !== cur()) activate(active);
    if (cur() && store.get("startMode", "last") === "last" && ["read", "code", "split"].includes(s.mode)) setMode(s.mode, { keepFocus: true });
  } finally {
    restoring = false;
    saveSession();
  }
}

on("tabs", saveSession);
on("activate", saveSession);
on("mode", saveSession);
on("start-empty", restoreSession);

applyEdSize();
