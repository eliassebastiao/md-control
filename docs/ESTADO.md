# Estado do projecto

Última actualização: 5 de Dezembro de 2026, versão **0.3.0** (Fases 1 e 2 escritas).

## Resumo

| Item | Estado |
| --- | --- |
| Código Rust (backend) | Escrito, **nunca compilado** com as dependências reais |
| Interface (ui/) | Escrita e testada num navegador com um falso Tauri (`tools/preview`) |
| Instalador NSIS e integração com o Windows | Escrito, **nunca testado num Windows real** |
| Compilação automática (GitHub Actions) | Escrita em `.github/workflows/windows.yml`, ainda não correu |
| Repositório GitHub | `https://github.com/eliassebastiao/md-control` (público). O push inicial **ainda não foi feito**. O repositório local tem `origin` configurado |
| Fase 1 — Integração com o Windows | Feita (falta verificar no Windows) |
| Fase 2 — Editor profissional | Feita (falta verificar no Windows) |
| Fases 3, 4, 5 | Por fazer. Ver `PROXIMAS-FASES.md` |

### O que já foi verificado e como

- **Funções Rust puras** (`base64_decode`, `clean_stem`, `rel_link`, `free_name`, `strip_verbatim`, `file_args`): copiadas para um crate isolado e testadas com `cargo test`. Passam.
- **Sintaxe Rust**: `rustfmt --check` em todos os arquivos `.rs`. Passa.
- **APIs usadas**: confirmadas lendo o código-fonte de `tauri-apps/tauri` (v2.13) e `tauri-apps/plugins-workspace` (dialog, opener 2.7, single-instance 2.5, window-state). Confirmado também que o NSIS do Tauri tem a língua `Portuguese` e as macros `NSIS_HOOK_*`.
- **Interface**: testada no Chrome com Playwright e o mock, sem erros na consola. Testados: separadores, formatar e desfazer, alinhar tabelas, procurar e substituir (código e leitura), rascunhos e recuperação, diálogo de fecho, quebra de linha com números alinhados, alinhamento exacto entre as cores e o texto do editor, temas claro e escuro.
- **Não verificado**: compilação com Tauri, comportamento no Windows (registo, instalador, instância única, lista de atalhos, definições predefinidas, WebView2).

## Arquitectura

```
MD Control/
├── CLAUDE.md                     instruções para agentes (começa aqui)
├── docs/                         esta documentação
├── .github/workflows/windows.yml compila no Windows; artefactos e releases (etiquetas v*)
├── ci/windows.yml                CÓPIA do workflow (ver LIMPEZA.md)
├── commit.cmd, scripts/commit.ps1 fila de commits (ver COMO-TRABALHAMOS.md)
├── src-tauri/                    backend Rust
│   ├── Cargo.toml
│   ├── build.rs
│   ├── tauri.conf.json           janela, segurança (CSP), instalador, associações
│   ├── capabilities/default.json permissões das janelas "main" e "doc-*"
│   ├── windows/hooks.nsh         registo do Windows feito pelo instalador
│   ├── icons/                    icon.ico (programa), md-file.ico (arquivos .md), PNGs
│   └── src/
│       ├── main.rs               comandos, janelas, instância única
│       ├── markdown.rs           Markdown → HTML seguro
│       └── winshell.rs           registo do Windows, predefinido, recentes, AUMID
├── ui/                           interface servida directamente pelo Tauri (sem build)
│   ├── index.html
│   ├── styles.css                direcção de design no topo
│   ├── app.js                    toda a lógica da interface
│   ├── logo-preto.png, logo-branco.png
│   └── fonts/                    IBM Plex Sans e Mono (woff2) + licença OFL
├── tools/preview/                interface no navegador com falso Tauri
├── logo/                         logos originais (preto e branco)
├── exemplo.md                    arquivo de exemplo (ver LIMPEZA.md)
├── README.md, ROADMAP.md, LICENSE (MIT)
```

Não há Node nem npm. `tauri.conf.json` aponta `frontendDist` para `../ui`. `withGlobalTauri: true` expõe a API em `window.__TAURI__`.

### Backend (src-tauri/src)

**Dependências**: `tauri 2` (feature `protocol-asset`), `tauri-plugin-dialog`, `tauri-plugin-opener`, `tauri-plugin-single-instance`, `tauri-plugin-window-state`, `serde`, `pulldown-cmark 0.12` (feature `html`), `ammonia 4`. Só no Windows: `winreg 0.55`, `windows-sys 0.59` (`Win32_Foundation`, `Win32_UI_Shell`).

**Estrutura `Doc`** (devolvida ao JS): `path, name, dir, content (sempre \n), crlf, bom, stamp`. `stamp` = data de modificação em ms × 1000 + (tamanho % 1000). Fica abaixo de 2^53 para o JS não perder precisão.

**Estado partilhado `Windows`**: `docs` (rótulo da janela → caminhos abertos nos separadores), `pending` (arquivo à espera de uma janela nova), `last_focused` (última janela com foco), `counter` (para os rótulos `doc-N`).

**Comandos** (`#[tauri::command]`, nomes iguais no JS):

| Comando | O que faz |
| --- | --- |
| `initial_file()` | Arquivo a abrir ao arrancar: o pendente desta janela, ou o argumento da linha de comandos (janela `main`) |
| `set_window_docs(paths)` | A interface diz que arquivos esta janela tem abertos |
| `new_window()`, `new_window_with(path)` | Cria uma janela `doc-N` (opcionalmente com um arquivo) |
| `open_path(path)` | Lê um arquivo → `Doc` |
| `pick_open(dir)`, `pick_open_many(dir)` | Diálogo Abrir (um / vários) |
| `pick_save(name, dir)` | Diálogo Guardar como → caminho |
| `save_file(path, content, crlf, bom)` | Guarda com segurança (temporário + rename), repõe CRLF/BOM, devolve `Doc` |
| `render_markdown(src)` | pulldown-cmark (tabelas, notas, riscado, tarefas) + ammonia |
| `file_stamp(path)` | `stamp` actual ou `null` se o arquivo não existe |
| `save_image(dir, ext, data)` | Grava imagem colada (base64) em `dir/imagens/imagem-<segundos>.<ext>` → link relativo |
| `import_image(dir, src)` | Copia imagem para `dir/imagens/` (nome limpo, sem colisões) → link relativo |
| `pick_image(dir)` | Diálogo de escolha de imagem |
| `reveal_in_explorer(path)` | Mostra o arquivo no Explorador |
| `shell_status()` | `{supported, registered, is_default, machine}` |
| `shell_register(enable)` | Regista/remove o programa no HKCU (versão portátil) |
| `open_default_apps()` | Abre `ms-settings:defaultapps?registeredAppUser|Machine=MDControl` |

**Instância única**: `tauri-plugin-single-instance` (primeiro plugin a ser registado). Um segundo arranque com arquivos chama `open_from_shell`: se uma janela já tem o arquivo, foca-a e emite `open-file`. Senão emite `open-file` para a última janela focada (abre num separador). Se não houver janelas, cria uma.

**winshell.rs**: `set_app_id()` define o AUMID do processo como `ao.ezzo.mdcontrol`, igual ao dos atalhos do instalador; sem isto a barra de tarefas separa a janela do atalho fixado. `add_recent()` chama `SHAddToRecentDocs` (lista de atalhos). `status()` lê `FileExts\.md\UserChoiceLatest` / `UserChoice` para saber o predefinido. `register_user()` / `unregister_user()` escrevem/apagam as mesmas chaves que o instalador, mas em HKCU.

### Instalador (NSIS)

`tauri.conf.json → bundle.windows.nsis`: `installMode: both` (só para mim / todos), `languages: ["Portuguese"]`, `installerHooks: windows/hooks.nsh`, WebView2 `embedBootstrapper`. Só o alvo `nsis` (sem MSI).

O Tauri já cria `.md → MDControl.Markdown` (ProgID) com o verbo `open`. O `hooks.nsh` acrescenta (em `SHCTX` = HKCU ou HKLM conforme o modo):

- `Software\Classes\MDControl.Markdown`: nome "Documento Markdown", `DefaultIcon` = `$INSTDIR\md-file.ico`, verbo em português
- `Software\Classes\.<ext>\OpenWithProgids\MDControl.Markdown` (Abrir com)
- `Software\Classes\Applications\md-control.exe` (+ `SupportedTypes`)
- `Software\Classes\SystemFileAssociations\.<ext>\shell\MDControl` (clique direito "Abrir com MD Control")
- `Software\Classes\.md\ShellNew` `NullFile` (Novo → Documento Markdown)
- `Software\MDControl\Capabilities` + `Software\RegisteredApplications\MDControl` (Aplicações predefinidas)
- `SHChangeNotify` no fim. O desinstalador apaga tudo isto.

Extensões: `md`, `markdown`, `mdown`, `mkd`.

### Interface (ui/app.js)

Um único arquivo, por secções (procura pelos comentários `/* ---------- ... ---------- */`):

- **Estado**: `state.tabs` (separadores), `state.active`, `state.mode` (`read` | `code` | `split`), `state.wrap`, `state.spell`. Um separador (`makeTab`) guarda `doc, text, saved, stamp, sel, scrollSrc, scrollPrev, rendered, html, diskGone, draftKey`. `isDirty(t)` = `t.text !== t.saved`.
- **Um só `<textarea id="src">`** para todos os separadores. `activate(t)` guarda o separador anterior (`stash`) e carrega o novo. Limitação conhecida: o histórico de desfazer perde-se ao trocar de separador.
- **Editor com cores**: o textarea tem texto transparente. Por baixo, a camada `#hl` desenha o mesmo texto com cores (`highlight()` / `inline()`), e `#fl` desenha as marcas da procura. Ambas são movidas com `transform` no `scroll`. Mesma fonte, tamanho, `tab-size` e padding: **qualquer mudança de tipografia tem de ser feita nos dois** (`.hl, #src` em styles.css). Acima de 600 000 caracteres ou 12 000 linhas o editor passa a texto simples (classe `plain`).
- **Números de linha**: um `<div>` por linha em `#gutterNums`. Com quebra de linha, cada número fica com a altura da linha correspondente em `#hl`.
- **Pré-visualização**: `render_markdown` no Rust, com 120 ms de espera. `fixDoc()` cria âncoras nos títulos, converte imagens locais com `convertFileSrc` (protocolo `asset:`) e activa as caixas de tarefa. Links: `#âncora` rola, `http(s)/mailto` abre no navegador, `.md` relativo abre num separador.
- **Procurar**: no modo Ler usa a CSS Custom Highlight API (`::highlight(find)`). Nos modos Código e Lado a lado usa a camada `#fl` e selecciona no textarea. Substituir usa sempre o texto-fonte.
- **Edição**: todas as alterações passam por `replaceRange()` / `replaceAllText()`, que usam `document.execCommand("insertText")` para manter o `Ctrl Z`.
- **Rascunhos**: `localStorage` com a chave `draft:<caminho em minúsculas>` ou `draft:untitled:<id>`, 1,2 s depois de cada alteração. São apagados ao guardar ou ao descartar. Ao abrir um arquivo com rascunho diferente, oferece recuperar. Os rascunhos sem título aparecem no ecrã inicial.
- **Mudanças externas**: `checkDisk()` quando a janela ganha foco. Compara `file_stamp` com `tab.stamp`: sem alterações locais recarrega, com alterações pergunta, e se o arquivo foi apagado mostra "Apagado do disco" na barra de estado.
- **Preferências** em `localStorage`: `theme`, `mode`, `wrap`, `spell`, `recent`, `noticeDismissed`.
- **Atalhos**: um único `keydown` em `document` (secção "Atalhos"). Os de formatação só funcionam com o foco no editor. Usa `e.code` para `Ctrl Shift 7/8/9` (teclado português).

### Segurança

- CSP em `tauri.conf.json` (`script-src 'self'`, `img-src` com `asset:` e `https:`, `style-src 'unsafe-inline'` para os `style` das tabelas).
- O HTML do Markdown passa pelo `ammonia` (remove scripts e eventos). Permitidos a mais: `input[type,checked,disabled]`, `style` em `th/td`, `id` e `class` em todas as tags.
- `assetProtocol.scope: ["**"]` deixa a pré-visualização mostrar imagens de qualquer pasta. Para restringir, ver PROXIMAS-FASES, secção de riscos.

## Histórico de commits (locais)

1. `MD Control 0.2.0` — base + Fase 1 (feito pelo dono do projecto)
2. `Logo do MD Control` — ícones e logo na interface
3. Fila preparada pelo Claude em `.commits/` (grava-se com `commit.cmd`): fila de commits, backend Fase 2, interface Fase 2, documentação 0.3.0, documentação para agentes
