/* MD Control — actualizações automáticas (Fase 5.2)
   Script clássico: partilha as funções e o estado de app.js.
   Procura no arranque, no máximo uma vez por dia, só na janela principal.
   Se houver versão nova, mostra um aviso na barra de avisos; nunca um diálogo a interromper. */
"use strict";

const RELEASES = "https://github.com/eliassebastiao/md-control/releases/latest";
const DAY = 24 * 60 * 60 * 1000;

const upd = { el: $("updNotice"), text: $("updText"), go: $("updGo"), info: null, busy: false };

/** manual: pedido no menu (avisa também quando não há nada, ou quando falha). */
async function checkUpdate(manual = false) {
  if (upd.busy) return;
  if (manual) toast("A procurar actualizações");
  let info;
  try {
    info = await invoke("check_update");
  } catch (e) {
    if (manual) toast(String(e));
    return;
  } finally {
    store.set("updChecked", Date.now());
  }
  if (!info) {
    if (manual) toast("Tens a versão mais recente");
    upd.el.hidden = true;
    return;
  }
  // "Agora não" esconde esta versão até haver outra, a não ser que se peça no menu
  if (!manual && store.get("updSkip", null) === info.version) return;
  upd.info = info;
  upd.text.textContent = `Versão ${info.version} disponível`;
  upd.go.textContent = info.portable ? "Transferir" : "Actualizar";
  upd.go.disabled = false;
  upd.el.hidden = false;
}

async function installUpdate() {
  const info = upd.info;
  if (!info || upd.busy) return;
  if (info.portable) {
    T?.opener?.openUrl(RELEASES).catch((e) => toast(String(e)));
    return;
  }
  // O instalador fecha o programa: primeiro as alterações por guardar
  stash();
  const dirty = state.tabs.filter(isDirty);
  if (dirty.length) {
    const r = await dialog("Guardar antes de actualizar?",
      `O MD Control fecha para instalar a versão ${info.version} e volta a abrir`, [
        { id: "cancel", label: "Cancelar" },
        { id: "save", label: "Guardar e actualizar", primary: true },
      ]);
    if (r !== "save" || !(await saveAll())) return;
  }
  upd.busy = true;
  upd.go.disabled = true;
  upd.text.textContent = `A transferir a versão ${info.version}`;
  try {
    await invoke("install_update");
  } catch (e) {
    toast(String(e));
    upd.text.textContent = `Versão ${info.version} disponível`;
    upd.go.disabled = false;
  } finally {
    upd.busy = false;
  }
}

upd.go.addEventListener("click", installUpdate);
$("updClose").addEventListener("click", () => {
  if (upd.info) store.set("updSkip", upd.info.version);
  upd.el.hidden = true;
});

T?.event?.listen("update-progress", (e) => {
  if (upd.busy && upd.info) upd.text.textContent = `A transferir a versão ${upd.info.version} · ${e.payload}%`;
});

// Só a janela principal procura sozinha, e no máximo uma vez por dia
if ((webviewWindow?.label ?? "main") === "main" && Date.now() - store.get("updChecked", 0) > DAY) {
  setTimeout(() => checkUpdate(false), 5000);
}
