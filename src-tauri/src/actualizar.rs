//! Actualizações automáticas (Fase 5.2).
//!
//! O programa pergunta ao GitHub se há versão nova (`latest.json` da última
//! versão publicada). A actualização vem assinada com a chave do projecto e
//! só é aceite se a assinatura bater com a chave pública em `tauri.conf.json`.
//!
//! Sem `plugins.updater` na configuração (ainda sem chave), as actualizações
//! ficam desligadas e o programa funciona como antes.

use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Runtime, State};
use tauri_plugin_updater::{Update, UpdaterExt};

/// A actualização encontrada pela última procura, à espera de ser instalada.
#[derive(Default)]
pub struct Pending(Mutex<Option<Update>>);

#[derive(Serialize)]
pub struct Info {
    pub version: String,
    pub notes: Option<String>,
    /// Versão portátil: não se instala sozinha, abre-se a página das versões.
    pub portable: bool,
}

/// Há chave pública e endereço configurados.
pub fn configured<R: Runtime>(app: &AppHandle<R>) -> bool {
    app.config().plugins.0.contains_key("updater")
}

/// Liga o plugin, se estiver configurado.
pub fn init<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    if configured(app) {
        app.plugin(tauri_plugin_updater::Builder::new().build())?;
    }
    Ok(())
}

/// O instalador põe o `uninstall.exe` ao lado do programa; a versão portátil não o tem.
pub fn is_portable() -> bool {
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|d| !d.join("uninstall.exe").exists()))
        .unwrap_or(true)
}

#[tauri::command]
pub async fn check_update(
    app: AppHandle,
    pending: State<'_, Pending>,
) -> Result<Option<Info>, String> {
    if !configured(&app) {
        return Err("As actualizações automáticas ainda não estão ligadas nesta versão".into());
    }
    let updater = app.updater().map_err(|e| e.to_string())?;
    let found = updater
        .check()
        .await
        .map_err(|e| format!("Não foi possível procurar actualizações: {e}"))?;
    let info = found.as_ref().map(|u| Info {
        version: u.version.clone(),
        notes: u.body.clone(),
        portable: is_portable(),
    });
    *pending.0.lock().unwrap() = found;
    Ok(info)
}

/// Transfere, confirma a assinatura e corre o instalador (o programa fecha e volta a abrir).
#[tauri::command]
pub async fn install_update(app: AppHandle, pending: State<'_, Pending>) -> Result<(), String> {
    let update = pending
        .0
        .lock()
        .unwrap()
        .take()
        .ok_or_else(|| "Procura primeiro se há uma versão nova".to_string())?;
    let mut got = 0usize;
    let mut last = -1i64;
    update
        .download_and_install(
            |chunk, total| {
                got += chunk;
                if let Some(total) = total.filter(|t| *t > 0) {
                    let pct = (got as u64 * 100 / total) as i64;
                    if pct != last {
                        last = pct;
                        let _ = app.emit("update-progress", pct);
                    }
                }
            },
            || {},
        )
        .await
        .map_err(|e| format!("A actualização falhou: {e}"))?;
    app.restart()
}
