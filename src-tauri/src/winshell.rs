//! Integração com o Windows: registo no Explorador, aplicação predefinida,
//! lista de atalhos da barra de tarefas e identidade da aplicação.
//!
//! O instalador (src-tauri/windows/hooks.nsh) escreve as mesmas chaves.
//! Estas funções servem a versão portátil e a verificação do estado.

use serde::Serialize;

pub const PROGID: &str = "MDControl.Markdown";
pub const APP_ID: &str = "ao.ezzo.mdcontrol";
pub const REG_NAME: &str = "MDControl";
pub const CAPS: &str = r"Software\MDControl\Capabilities";
pub const EXTS: &[&str] = &["md", "markdown", "mdown", "mkd"];

#[derive(Serialize, Default)]
pub struct ShellStatus {
    /// Estamos no Windows.
    pub supported: bool,
    /// O programa está registado (instalador ou registo manual).
    pub registered: bool,
    /// O MD Control abre os `.md` por defeito.
    pub is_default: bool,
    /// Instalado para todos os utilizadores (Program Files).
    pub machine: bool,
}

#[cfg(windows)]
mod imp {
    use super::*;
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
    use winreg::RegKey;

    fn wide(s: &OsStr) -> Vec<u16> {
        s.encode_wide().chain(std::iter::once(0)).collect()
    }

    fn exe() -> String {
        std::env::current_exe()
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default()
    }

    fn exe_name() -> String {
        std::env::current_exe()
            .ok()
            .and_then(|p| p.file_name().map(|n| n.to_string_lossy().into_owned()))
            .unwrap_or_else(|| "md-control.exe".into())
    }

    /// Mesma identidade que os atalhos criados pelo instalador,
    /// para a barra de tarefas agrupar a janela com o atalho fixado.
    pub fn set_app_id() {
        let id = wide(OsStr::new(APP_ID));
        unsafe {
            windows_sys::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID(id.as_ptr());
        }
    }

    /// Junta o arquivo à lista de recentes do Windows e à lista de atalhos.
    pub fn add_recent(path: &std::path::Path) {
        let w = wide(path.as_os_str());
        unsafe {
            windows_sys::Win32::UI::Shell::SHAddToRecentDocs(
                windows_sys::Win32::UI::Shell::SHARD_PATHW as u32,
                w.as_ptr() as *const core::ffi::c_void,
            );
        }
    }

    fn notify_assoc_changed() {
        unsafe {
            windows_sys::Win32::UI::Shell::SHChangeNotify(
                // SHCNE_ASSOCCHANGED é u32, mas a função recebe i32 (0x0800_0000 cabe)
                windows_sys::Win32::UI::Shell::SHCNE_ASSOCCHANGED as i32,
                windows_sys::Win32::UI::Shell::SHCNF_IDLIST,
                std::ptr::null(),
                std::ptr::null(),
            );
        }
    }

    fn read(root: &RegKey, path: &str, name: &str) -> Option<String> {
        root.open_subkey(path)
            .ok()?
            .get_value::<String, _>(name)
            .ok()
    }

    fn matches_us(progid: &str) -> bool {
        let p = progid.to_ascii_lowercase();
        p == PROGID.to_ascii_lowercase() || p.ends_with(&exe_name().to_ascii_lowercase())
    }

    pub fn status() -> ShellStatus {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
        let user = hkcu.open_subkey(CAPS).is_ok();
        let machine = hklm.open_subkey(CAPS).is_ok();

        let base = r"Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.md";
        let choice = read(&hkcu, &format!(r"{base}\UserChoiceLatest"), "ProgId")
            .or_else(|| read(&hkcu, &format!(r"{base}\UserChoiceLatest\ProgId"), "ProgId"))
            .or_else(|| read(&hkcu, &format!(r"{base}\UserChoice"), "ProgId"));

        let is_default = match choice {
            Some(p) => matches_us(&p),
            None => read(&hkcu, r"Software\Classes\.md", "")
                .or_else(|| read(&hklm, r"Software\Classes\.md", ""))
                .map(|p| matches_us(&p))
                .unwrap_or(false),
        };

        ShellStatus {
            supported: true,
            registered: user || machine,
            is_default,
            machine: machine && !user,
        }
    }

    /// Regista o programa só para o utilizador actual (versão portátil).
    /// Não muda a aplicação predefinida: isso é sempre escolha do utilizador.
    pub fn register_user() -> std::io::Result<()> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let exe = exe();
        let open = format!("\"{exe}\" \"%1\"");
        let icon = format!("\"{exe}\",0");

        let (k, _) = hkcu.create_subkey(format!(r"Software\Classes\{PROGID}"))?;
        k.set_value("", &"Documento Markdown")?;
        let (k, _) = hkcu.create_subkey(format!(r"Software\Classes\{PROGID}\DefaultIcon"))?;
        k.set_value("", &icon)?;
        let (k, _) = hkcu.create_subkey(format!(r"Software\Classes\{PROGID}\shell\open"))?;
        k.set_value("", &"Abrir com MD Control")?;
        let (k, _) =
            hkcu.create_subkey(format!(r"Software\Classes\{PROGID}\shell\open\command"))?;
        k.set_value("", &open)?;

        let app = format!(r"Software\Classes\Applications\{}", exe_name());
        let (k, _) = hkcu.create_subkey(&app)?;
        k.set_value("FriendlyAppName", &"MD Control")?;
        let (k, _) = hkcu.create_subkey(format!(r"{app}\shell\open\command"))?;
        k.set_value("", &open)?;

        let (caps, _) = hkcu.create_subkey(CAPS)?;
        caps.set_value("ApplicationName", &"MD Control")?;
        caps.set_value(
            "ApplicationDescription",
            &"Leitor e editor de arquivos Markdown",
        )?;
        caps.set_value("ApplicationIcon", &icon)?;
        let (assoc, _) = hkcu.create_subkey(format!(r"{CAPS}\FileAssociations"))?;
        let (types, _) = hkcu.create_subkey(format!(r"{app}\SupportedTypes"))?;

        for ext in EXTS {
            assoc.set_value(format!(".{ext}"), &PROGID)?;
            types.set_value(format!(".{ext}"), &"")?;
            let (k, _) = hkcu.create_subkey(format!(r"Software\Classes\.{ext}\OpenWithProgids"))?;
            k.set_value(PROGID, &"")?;
            let verb = format!(r"Software\Classes\SystemFileAssociations\.{ext}\shell\MDControl");
            let (k, _) = hkcu.create_subkey(&verb)?;
            k.set_value("", &"Abrir com MD Control")?;
            k.set_value("Icon", &icon)?;
            let (k, _) = hkcu.create_subkey(format!(r"{verb}\command"))?;
            k.set_value("", &open)?;
        }

        let (k, _) = hkcu.create_subkey(r"Software\RegisteredApplications")?;
        k.set_value(REG_NAME, &CAPS)?;

        notify_assoc_changed();
        Ok(())
    }

    /// Apaga o que `register_user` escreveu.
    pub fn unregister_user() -> std::io::Result<()> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let _ = hkcu.delete_subkey_all(format!(r"Software\Classes\{PROGID}"));
        let _ = hkcu.delete_subkey_all(format!(r"Software\Classes\Applications\{}", exe_name()));
        let _ = hkcu.delete_subkey_all(r"Software\MDControl");
        for ext in EXTS {
            if let Ok(k) = hkcu.open_subkey_with_flags(
                format!(r"Software\Classes\.{ext}\OpenWithProgids"),
                winreg::enums::KEY_ALL_ACCESS,
            ) {
                let _ = k.delete_value(PROGID);
            }
            let _ = hkcu.delete_subkey_all(format!(
                r"Software\Classes\SystemFileAssociations\.{ext}\shell\MDControl"
            ));
        }
        if let Ok(k) = hkcu.open_subkey_with_flags(
            r"Software\RegisteredApplications",
            winreg::enums::KEY_ALL_ACCESS,
        ) {
            let _ = k.delete_value(REG_NAME);
        }
        notify_assoc_changed();
        Ok(())
    }

    /// Corrige um registo do utilizador que aponta para outro executável
    /// (uma cópia de desenvolvimento ou uma pasta que já não existe).
    /// Com o programa instalado, apaga-o e fica valendo o do instalador;
    /// na versão portátil, volta a apontar para este executável.
    pub fn repair() {
        // A versão de desenvolvimento nunca mexe no registo
        if cfg!(debug_assertions) {
            return;
        }
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let key = format!(r"Software\Classes\{PROGID}\shell\open\command");
        let Some(cmd) = read(&hkcu, &key, "") else {
            return;
        };
        let me = exe();
        if me.is_empty() || cmd.to_ascii_lowercase().contains(&me.to_ascii_lowercase()) {
            return;
        }
        let machine = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(CAPS).is_ok();
        let _ = if machine {
            unregister_user()
        } else {
            register_user()
        };
    }

    /// Página das definições do Windows onde se escolhe a aplicação predefinida.
    pub fn default_apps_url(machine: bool) -> String {
        let scope = if machine {
            "registeredAppMachine"
        } else {
            "registeredAppUser"
        };
        format!("ms-settings:defaultapps?{scope}={REG_NAME}")
    }
}

#[cfg(not(windows))]
mod imp {
    use super::*;
    pub fn set_app_id() {}
    pub fn add_recent(_: &std::path::Path) {}
    pub fn status() -> ShellStatus {
        ShellStatus::default()
    }
    pub fn register_user() -> std::io::Result<()> {
        Err(std::io::Error::other("só disponível no Windows"))
    }
    pub fn unregister_user() -> std::io::Result<()> {
        Err(std::io::Error::other("só disponível no Windows"))
    }
    pub fn repair() {}
    pub fn default_apps_url(_: bool) -> String {
        String::new()
    }
}

pub use imp::*;
