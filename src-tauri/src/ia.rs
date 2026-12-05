//! Assistente de IA.
//!
//! Fala com qualquer fornecedor compatível com a API da OpenAI (`/models` e
//! `/chat/completions`): OpenAI, Anthropic, OpenRouter, Gemini, Ollama no
//! próprio computador, ou outro. Cada pessoa usa a sua chave, que fica no
//! Cofre de credenciais do Windows e não volta à interface depois de guardada.
//!
//! O ciclo do agente corre na interface, porque as ferramentas mexem no
//! editor. Aqui ficam os pedidos, o streaming das respostas e as conversas e
//! a memória guardadas no disco (pasta `ia` dos dados do programa).

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashSet};
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};

/// Pedidos que a pessoa mandou parar.
#[derive(Default)]
pub struct Cancel(Mutex<HashSet<String>>);

const STOPPED: &str = "Parado";

/// Endereço sem a barra final. Só http e https.
pub fn base(url: &str) -> Result<String, String> {
    let u = url.trim().trim_end_matches('/');
    if !(u.starts_with("https://") || u.starts_with("http://")) || u.len() < 10 {
        return Err("O endereço tem de começar por https:// ou http://".into());
    }
    Ok(u.to_string())
}

/// Nome da credencial no Cofre: uma chave por provedor (id criado pela interface).
fn target(provider: &str) -> Result<String, String> {
    if provider.is_empty()
        || provider.len() > 64
        || !provider
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err("Provedor inválido".into());
    }
    Ok(format!("MD Control/IA/{provider}"))
}

fn clip(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        return s.to_string();
    }
    let mut out: String = s.chars().take(max).collect();
    out.push('…');
    out
}

/// Mensagem curta para um erro HTTP, com o detalhe que o fornecedor mandou.
pub fn http_error(status: u16, body: &str) -> String {
    let detail = serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|v| {
            [
                v.pointer("/error/message"),
                v.get("error"),
                v.get("message"),
                v.pointer("/0/error/message"),
            ]
            .into_iter()
            .flatten()
            .find_map(|m| m.as_str().map(str::to_string))
        })
        .unwrap_or_default();
    let head = match status {
        401 | 403 => "A chave foi recusada pelo fornecedor",
        404 => "O endereço ou o modelo não existe neste fornecedor",
        429 => "O fornecedor recusou por excesso de pedidos ou falta de saldo",
        500..=599 => "O fornecedor está com problemas",
        _ => "O fornecedor recusou o pedido",
    };
    match (detail.trim(), status) {
        ("", 0) => head.to_string(),
        ("", s) => format!("{head} ({s})"),
        (d, _) => format!("{head}: {}", clip(d.trim_end_matches('.'), 300)),
    }
}

fn net_error(e: reqwest::Error) -> String {
    if e.is_timeout() {
        "O fornecedor demorou demasiado a responder".into()
    } else if e.is_connect() {
        "Não foi possível ligar ao fornecedor: confirma o endereço e a Internet".into()
    } else {
        format!("A ligação falhou: {e}")
    }
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(180))
        .user_agent(concat!("MD Control/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| format!("Não foi possível preparar a ligação: {e}"))
}

fn request(
    c: &reqwest::Client,
    method: reqwest::Method,
    url: &str,
    key: Option<&str>,
) -> reqwest::RequestBuilder {
    let mut r = c.request(method, url);
    if let Some(k) = key.filter(|k| !k.is_empty()) {
        r = r.bearer_auth(k);
        // A Anthropic aceita as duas formas; a lista de modelos só a dela
        if url.contains("anthropic.com") {
            r = r
                .header("x-api-key", k)
                .header("anthropic-version", "2023-06-01");
        }
    }
    r
}

/* ---------- Chave no Cofre do Windows ---------- */

#[cfg(windows)]
mod cofre {
    use windows_sys::Win32::Security::Credentials::{
        CredDeleteW, CredFree, CredReadW, CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE,
        CRED_TYPE_GENERIC,
    };

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(Some(0)).collect()
    }

    pub fn set(target: &str, secret: &str) -> Result<(), String> {
        let mut name = wide(target);
        let mut user = wide("MD Control");
        let blob = secret.as_bytes();
        // SAFETY: estrutura C simples; todos os ponteiros vivem até ao fim da chamada.
        let ok = unsafe {
            let mut c: CREDENTIALW = std::mem::zeroed();
            c.Type = CRED_TYPE_GENERIC;
            c.TargetName = name.as_mut_ptr();
            c.UserName = user.as_mut_ptr();
            c.CredentialBlobSize = blob.len() as u32;
            c.CredentialBlob = blob.as_ptr() as *mut u8;
            c.Persist = CRED_PERSIST_LOCAL_MACHINE;
            CredWriteW(&c, 0)
        };
        if ok == 0 {
            Err("Não foi possível guardar a chave no Cofre do Windows".into())
        } else {
            Ok(())
        }
    }

    pub fn get(target: &str) -> Option<String> {
        let name = wide(target);
        let mut p: *mut CREDENTIALW = std::ptr::null_mut();
        // SAFETY: o Windows aloca a credencial; libertamo-la com CredFree depois de copiar.
        unsafe {
            if CredReadW(name.as_ptr(), CRED_TYPE_GENERIC, 0, &mut p) == 0 || p.is_null() {
                return None;
            }
            let c = &*p;
            let bytes = if c.CredentialBlob.is_null() {
                Vec::new()
            } else {
                std::slice::from_raw_parts(c.CredentialBlob, c.CredentialBlobSize as usize).to_vec()
            };
            CredFree(p as *const _);
            String::from_utf8(bytes).ok().filter(|s| !s.is_empty())
        }
    }

    pub fn delete(target: &str) {
        let name = wide(target);
        // SAFETY: só lê o nome; falhar (não existe) não faz mal.
        unsafe {
            CredDeleteW(name.as_ptr(), CRED_TYPE_GENERIC, 0);
        }
    }
}

#[cfg(not(windows))]
mod cofre {
    pub fn set(_: &str, _: &str) -> Result<(), String> {
        Err("O Cofre de credenciais só existe no Windows".into())
    }
    pub fn get(_: &str) -> Option<String> {
        None
    }
    pub fn delete(_: &str) {}
}

/// Guarda a chave deste provedor. Vazia: apaga-a.
#[tauri::command]
pub fn ia_key_set(provider: String, key: String) -> Result<(), String> {
    let t = target(&provider)?;
    let key = key.trim();
    if key.is_empty() {
        cofre::delete(&t);
        Ok(())
    } else {
        cofre::set(&t, key)
    }
}

/// Há uma chave guardada para este provedor.
#[tauri::command]
pub fn ia_key_has(provider: String) -> bool {
    target(&provider).is_ok_and(|t| cofre::get(&t).is_some())
}

/* ---------- Modelos ---------- */

/// Lista de modelos de `/models`, no formato da OpenAI (`data[].id`) ou da Ollama (`models[].name`).
pub fn parse_models(v: &Value) -> Vec<String> {
    let list = v.get("data").or_else(|| v.get("models")).unwrap_or(v);
    let mut out: Vec<String> = list
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|m| {
                    m.as_str()
                        .or_else(|| {
                            m.get("id")
                                .or_else(|| m.get("name"))
                                .and_then(Value::as_str)
                        })
                        .map(|s| s.trim_start_matches("models/").to_string())
                })
                .filter(|s| !s.is_empty())
                .collect()
        })
        .unwrap_or_default();
    out.sort_by_key(|s| s.to_lowercase());
    out.dedup();
    out
}

/// Procura os modelos do fornecedor. `key`: a chave escrita agora e ainda
/// não guardada; sem ela usa a do Cofre.
#[tauri::command]
pub async fn ia_models(
    provider: String,
    url: String,
    key: Option<String>,
) -> Result<Vec<String>, String> {
    let base = base(&url)?;
    let key = key
        .filter(|k| !k.trim().is_empty())
        .map(|k| k.trim().to_string())
        .or_else(|| target(&provider).ok().and_then(|t| cofre::get(&t)));
    let resp = request(
        &client()?,
        reqwest::Method::GET,
        &format!("{base}/models"),
        key.as_deref(),
    )
    .send()
    .await
    .map_err(net_error)?;
    let status = resp.status();
    let text = resp.text().await.map_err(net_error)?;
    if !status.is_success() {
        return Err(http_error(status.as_u16(), &text));
    }
    let v: Value = serde_json::from_str(&text)
        .map_err(|_| "A resposta não parece de uma API compatível com a OpenAI".to_string())?;
    let models = parse_models(&v);
    if models.is_empty() {
        return Err("O fornecedor não devolveu nenhum modelo".into());
    }
    Ok(models)
}

/* ---------- Conversa ---------- */

/// Uma chamada de ferramenta pedida pelo modelo.
#[derive(Default, Serialize, Clone, Debug, PartialEq)]
pub struct Call {
    pub id: String,
    pub name: String,
    pub arguments: String,
}

/// A resposta do modelo, montada pedaço a pedaço.
#[derive(Default, Debug)]
pub struct Reply {
    pub content: String,
    /// Pensamento do modelo, quando o fornecedor o manda (`reasoning_content`, `reasoning`, `thinking`).
    pub reasoning: String,
    pub calls: BTreeMap<u64, Call>,
    pub finish: Option<String>,
}

impl Reply {
    /// Junta um pedaço (streaming) ou a resposta inteira. Devolve o texto
    /// novo, o pensamento novo e o nome de uma ferramenta quando aparece pela primeira vez.
    pub fn feed(&mut self, v: &Value) -> (String, String, Option<String>) {
        let mut text = String::new();
        let mut think = String::new();
        let mut tool = None;
        let Some(choice) = v.pointer("/choices/0") else {
            return (text, think, tool);
        };
        if let Some(f) = choice.get("finish_reason").and_then(Value::as_str) {
            self.finish = Some(f.to_string());
        }
        let Some(d) = choice.get("delta").or_else(|| choice.get("message")) else {
            return (text, think, tool);
        };
        if let Some(t) = d.get("content").and_then(Value::as_str) {
            self.content.push_str(t);
            text.push_str(t);
        }
        if let Some(t) = ["reasoning_content", "reasoning", "thinking"]
            .iter()
            .find_map(|k| d.get(*k).and_then(Value::as_str))
        {
            self.reasoning.push_str(t);
            think.push_str(t);
        }
        for (n, c) in d
            .get("tool_calls")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .enumerate()
        {
            let i = c.get("index").and_then(Value::as_u64).unwrap_or(n as u64);
            let e = self.calls.entry(i).or_default();
            if let Some(id) = c
                .get("id")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
            {
                e.id = id.to_string();
            }
            let Some(f) = c.get("function") else { continue };
            if let Some(name) = f
                .get("name")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
            {
                if e.name.is_empty() {
                    e.name = name.to_string();
                    tool = Some(e.name.clone());
                }
            }
            match f.get("arguments") {
                Some(Value::String(s)) => e.arguments.push_str(s),
                // A Ollama manda os argumentos já como objecto
                Some(Value::Null) | None => {}
                Some(other) => e.arguments = other.to_string(),
            }
        }
        (text, think, tool)
    }

    pub fn into_json(self) -> Value {
        let calls: Vec<Call> = self
            .calls
            .into_iter()
            .filter(|(_, c)| !c.name.is_empty())
            .map(|(i, mut c)| {
                if c.id.is_empty() {
                    c.id = format!("call_{i}");
                }
                if c.arguments.trim().is_empty() {
                    c.arguments = "{}".into();
                }
                c
            })
            .collect();
        json!({
            "content": self.content,
            "reasoning": self.reasoning,
            "tool_calls": calls,
            "finish": self.finish
        })
    }
}

/// Um pedido de conversa vindo da interface.
#[derive(Deserialize)]
pub struct ChatRequest {
    /// Id do pedido, para os eventos e para parar.
    id: String,
    /// Id do provedor (chave no Cofre).
    provider: String,
    url: String,
    model: String,
    messages: Value,
    tools: Value,
}

/// Uma volta da conversa: manda as mensagens e as ferramentas, e vai
/// emitindo `ia-delta` `{ id, text, think, tool }` enquanto a resposta chega.
/// Devolve `{ content, reasoning, tool_calls: [{ id, name, arguments }], finish }`.
#[tauri::command]
pub async fn ia_chat(
    app: AppHandle,
    cancel: State<'_, Cancel>,
    req: ChatRequest,
) -> Result<Value, String> {
    let ChatRequest {
        id,
        provider,
        url,
        model,
        messages,
        tools,
    } = req;
    let base = base(&url)?;
    if model.trim().is_empty() {
        return Err("Escolhe um modelo no Provedor de IA".into());
    }
    let key = cofre::get(&target(&provider)?);
    let mut body = json!({ "model": model.trim(), "messages": messages, "stream": true });
    if tools.as_array().is_some_and(|t| !t.is_empty()) {
        body["tools"] = tools;
    }
    let resp = request(
        &client()?,
        reqwest::Method::POST,
        &format!("{base}/chat/completions"),
        key.as_deref(),
    )
    .header(reqwest::header::CONTENT_TYPE, "application/json")
    .body(body.to_string())
    .send()
    .await
    .map_err(net_error)?;

    let status = resp.status();
    if !status.is_success() {
        let text = resp.text().await.unwrap_or_default();
        return Err(http_error(status.as_u16(), &text));
    }
    let sse = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.contains("event-stream"));

    let mut reply = Reply::default();
    let send = |(text, think, tool): (String, String, Option<String>)| {
        if !text.is_empty() || !think.is_empty() || tool.is_some() {
            let _ = app.emit(
                "ia-delta",
                json!({ "id": id, "text": text, "think": think, "tool": tool }),
            );
        }
    };

    if !sse {
        // Fornecedor sem streaming: a resposta vem inteira
        let text = resp.text().await.map_err(net_error)?;
        let v: Value = serde_json::from_str(&text)
            .map_err(|_| "A resposta não parece de uma API compatível com a OpenAI".to_string())?;
        send(reply.feed(&v));
        return Ok(reply.into_json());
    }

    let mut stream = resp.bytes_stream();
    let mut buf: Vec<u8> = Vec::new();
    let result = 'read: loop {
        let Some(chunk) = stream.next().await else {
            break 'read Ok(());
        };
        if cancel.0.lock().unwrap().remove(&id) {
            break 'read Err(STOPPED.to_string());
        }
        let chunk = match chunk {
            Ok(c) => c,
            Err(e) => break 'read Err(net_error(e)),
        };
        buf.extend_from_slice(&chunk);
        while let Some(pos) = buf.iter().position(|b| *b == b'\n') {
            let line: Vec<u8> = buf.drain(..=pos).collect();
            let line = String::from_utf8_lossy(&line);
            let Some(data) = line.trim().strip_prefix("data:") else {
                continue;
            };
            let data = data.trim();
            if data == "[DONE]" {
                break 'read Ok(());
            }
            let Ok(v) = serde_json::from_str::<Value>(data) else {
                continue;
            };
            if v.get("error").is_some() {
                break 'read Err(http_error(0, data));
            }
            send(reply.feed(&v));
        }
    };
    cancel.0.lock().unwrap().remove(&id);
    result.map(|_| reply.into_json())
}

/// Pára um pedido em curso.
#[tauri::command]
pub fn ia_cancel(cancel: State<'_, Cancel>, id: String) {
    cancel.0.lock().unwrap().insert(id);
}

/* ---------- Imagens largadas no chat ---------- */

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn base64(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for c in bytes.chunks(3) {
        let n = (c[0] as u32) << 16
            | (*c.get(1).unwrap_or(&0) as u32) << 8
            | *c.get(2).unwrap_or(&0) as u32;
        for i in 0..4 {
            if i <= c.len() {
                out.push(B64[(n >> (18 - 6 * i) & 63) as usize] as char);
            } else {
                out.push('=');
            }
        }
    }
    out
}

/// Lê uma imagem do disco como `data:` URL, para a juntar à conversa.
#[tauri::command]
pub fn ia_image(path: String) -> Result<String, String> {
    let p = std::path::Path::new(&path);
    let ext = p
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        _ => return Err("O assistente só aceita imagens PNG, JPG, GIF, WebP ou BMP".into()),
    };
    let bytes = std::fs::read(p).map_err(|e| format!("Não foi possível ler a imagem: {e}"))?;
    if bytes.len() > 20 * 1024 * 1024 {
        return Err("A imagem é demasiado grande (máximo 20 MB)".into());
    }
    Ok(format!("data:{mime};base64,{}", base64(&bytes)))
}

/* ---------- Conversas e memória no disco ---------- */

/// Só nomes simples, dentro da pasta `ia`: letras, números, `-`, `_` e `.json`.
pub fn check_name(name: &str) -> Result<(), String> {
    let stem = name.strip_suffix(".json").unwrap_or("");
    if stem.is_empty()
        || stem.len() > 80
        || !stem
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(format!("Nome inválido: {name}"));
    }
    Ok(())
}

fn store_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|d| d.join("ia"))
        .map_err(|e| format!("Não foi possível encontrar a pasta de dados: {e}"))
}

#[tauri::command]
pub fn ia_read(app: AppHandle, name: String) -> Result<Option<String>, String> {
    check_name(&name)?;
    match std::fs::read_to_string(store_dir(&app)?.join(&name)) {
        Ok(s) => Ok(Some(s)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("Não foi possível ler {name}: {e}")),
    }
}

/// Escreve primeiro num temporário e depois troca: nunca fica meio arquivo.
#[tauri::command]
pub fn ia_write(app: AppHandle, name: String, content: String) -> Result<(), String> {
    check_name(&name)?;
    let dir = store_dir(&app)?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("Não foi possível criar a pasta: {e}"))?;
    let tmp = dir.join(format!("{name}.tmp"));
    std::fs::write(&tmp, content).map_err(|e| format!("Não foi possível guardar {name}: {e}"))?;
    std::fs::rename(&tmp, dir.join(&name))
        .map_err(|e| format!("Não foi possível guardar {name}: {e}"))
}

#[tauri::command]
pub fn ia_remove(app: AppHandle, name: String) -> Result<(), String> {
    check_name(&name)?;
    match std::fs::remove_file(store_dir(&app)?.join(&name)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
            Err(format!("Não foi possível apagar {name}: {e}"))
        }
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enderecos() {
        assert_eq!(
            base(" https://api.openai.com/v1/ ").unwrap(),
            "https://api.openai.com/v1"
        );
        assert_eq!(
            base("http://localhost:11434/v1").unwrap(),
            "http://localhost:11434/v1"
        );
        assert!(base("api.openai.com").is_err());
        assert!(base("file:///c:/x").is_err());
    }

    #[test]
    fn modelos_openai_ollama_e_gemini() {
        let v = json!({ "data": [{ "id": "gpt-b" }, { "id": "GPT-a" }, { "id": "gpt-b" }] });
        assert_eq!(parse_models(&v), ["GPT-a", "gpt-b"]);
        let v = json!({ "models": [{ "name": "llama3:8b" }] });
        assert_eq!(parse_models(&v), ["llama3:8b"]);
        let v = json!({ "data": [{ "id": "models/gemini-2.5-pro" }] });
        assert_eq!(parse_models(&v), ["gemini-2.5-pro"]);
        assert!(parse_models(&json!({ "x": 1 })).is_empty());
    }

    #[test]
    fn junta_texto_e_ferramentas_do_streaming() {
        let mut r = Reply::default();
        let (_, think, _) =
            r.feed(&json!({ "choices": [{ "delta": { "reasoning_content": "Vou ler" } }] }));
        assert_eq!(think, "Vou ler");
        let (t, _, tool) = r.feed(&json!({ "choices": [{ "delta": { "content": "Olá" } }] }));
        assert_eq!((t.as_str(), tool), ("Olá", None));
        let (_, _, tool) = r.feed(&json!({ "choices": [{ "delta": { "tool_calls": [
            { "index": 0, "id": "c1", "function": { "name": "ler_documento", "arguments": "{\"a\":" } }
        ] } }] }));
        assert_eq!(tool.as_deref(), Some("ler_documento"));
        let (_, _, tool) = r.feed(&json!({ "choices": [{ "delta": { "tool_calls": [
            { "index": 0, "function": { "arguments": "1}" } } ] }, "finish_reason": "tool_calls" }] }));
        assert_eq!(tool, None);
        let out = r.into_json();
        assert_eq!(out["content"], "Olá");
        assert_eq!(out["reasoning"], "Vou ler");
        assert_eq!(out["finish"], "tool_calls");
        assert_eq!(out["tool_calls"][0]["id"], "c1");
        assert_eq!(out["tool_calls"][0]["arguments"], "{\"a\":1}");
    }

    #[test]
    fn resposta_inteira_e_argumentos_em_objecto() {
        let mut r = Reply::default();
        r.feed(
            &json!({ "choices": [{ "message": { "content": null, "tool_calls": [
            { "function": { "name": "guardar", "arguments": { "todos": true } } }
        ] }, "finish_reason": "tool_calls" }] }),
        );
        let out = r.into_json();
        assert_eq!(out["tool_calls"][0]["id"], "call_0");
        assert_eq!(out["tool_calls"][0]["arguments"], "{\"todos\":true}");
    }

    #[test]
    fn erros_legiveis() {
        assert_eq!(
            http_error(401, r#"{"error":{"message":"Invalid key."}}"#),
            "A chave foi recusada pelo fornecedor: Invalid key"
        );
        assert_eq!(
            http_error(404, "not found"),
            "O endereço ou o modelo não existe neste fornecedor (404)"
        );
        assert_eq!(
            http_error(0, r#"{"error":"sem saldo"}"#),
            "O fornecedor recusou o pedido: sem saldo"
        );
    }

    #[test]
    fn base64_como_o_padrao() {
        assert_eq!(base64(b""), "");
        assert_eq!(base64(b"f"), "Zg==");
        assert_eq!(base64(b"fo"), "Zm8=");
        assert_eq!(base64(b"foo"), "Zm9v");
        assert_eq!(base64(b"foobar"), "Zm9vYmFy");
    }

    #[test]
    fn ids_de_provedor() {
        assert!(target("openai").is_ok());
        assert!(target("p-1733_x").is_ok());
        assert!(target("../x").is_err());
        assert!(target("").is_err());
    }

    #[test]
    fn nomes_guardados() {
        assert!(check_name("conversas.json").is_ok());
        assert!(check_name("conversa-1733.json").is_ok());
        assert!(check_name("../x.json").is_err());
        assert!(check_name("x.txt").is_err());
        assert!(check_name(".json").is_err());
    }

    #[cfg(windows)]
    #[test]
    fn cofre_guarda_le_e_apaga() {
        let t = &target("teste-automatico").unwrap();
        cofre::set(t, "chave-de-teste").unwrap();
        assert_eq!(cofre::get(t).as_deref(), Some("chave-de-teste"));
        cofre::delete(t);
        assert_eq!(cofre::get(t), None);
    }
}
