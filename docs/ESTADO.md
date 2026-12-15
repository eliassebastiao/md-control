# Estado do projecto

Última actualização: 5 de Dezembro de 2026, versão **0.6.0** (Fases 1 a 4 e o assistente de IA; o instalador compila).

## Resumo

| Item | Estado |
| --- | --- |
| Código Rust (backend) | **Compila** sem avisos (`cargo build`, `cargo clippy`) e `cargo test` passa (33 testes), no PC do dono do projecto com Rust 1.100 (MSVC) |
| Interface (ui/) | Testada num navegador com um falso Tauri (`tools/preview`), já com o HTML do renderizador real |
| Instalador NSIS e integração com o Windows | Escrito, **nunca testado num Windows real** |
| Compilação automática (GitHub Actions) | Escrita em `.github/workflows/windows.yml`, ainda não correu |
| Repositório GitHub | `https://github.com/eliassebastiao/md-control` (público). Push inicial feito a 9 Dez 2026; o ramo `main` local segue `origin/main` |
| Fase 1 — Integração com o Windows | Feita (falta verificar no Windows) |
| Fase 2 — Editor profissional | Feita (falta verificar no Windows) |
| Fase 3 — Leitura rica | Feita, com KaTeX e Mermaid em `ui/vendor` (desde 15 Dez 2026) |
| Fase 4 — Pastas e definições | Feita: painel de arquivos, procurar na pasta, Definições, reabrir a sessão (falta verificar na app real) |
| Agente de IA | Feito: chat flutuante assinado com o logo, pensamento e tarefas que se mostram ou ocultam, Provedor de IA com vários provedores (nome, endereço, chave, modelo), ferramentas, memória e conversas (falta testar com um fornecedor real na app) |
| Fase 5 | 5.2 (actualizações) feita, à espera da chave. O resto por fazer. Ver `PROXIMAS-FASES.md` |

### O que já foi verificado e como

- **Compilação** (5 Dez 2026): `cargo build` com as dependências reais. Havia um único erro (tipo do evento em `SHChangeNotify`), corrigido. O executável de desenvolvimento arranca e abre o `exemplo.md`.
- **Testes Rust**: `cargo test` (33 testes: renderizador, base64, caminhos, imagens incorporadas no HTML exportado, pastas: listar, nomes, criar, mudar o nome, mover, procurar, limite de resultados; assistente: endereços, lista de modelos (OpenAI, Ollama, Gemini), streaming com ferramentas e pensamento, ids de provedor, respostas sem streaming, erros, nomes guardados, base64, Cofre do Windows). `cargo clippy` sem avisos.
- **Instalador**: `cargo tauri build` gera `target\release\bundle\nsis\MD Control_x.y.z_x64-setup.exe`. Ainda não foi instalado e testado.
- **APIs usadas**: confirmadas lendo o código-fonte de `tauri-apps/tauri` (v2.13) e `tauri-apps/plugins-workspace` (dialog, opener 2.7, single-instance 2.5, window-state). Confirmado também que o NSIS do Tauri tem a língua `Portuguese` e as macros `NSIS_HOOK_*`.
- **Interface**: testada no Chrome com Playwright e o mock, sem erros na consola. Testados: separadores, formatar e desfazer, alinhar tabelas, procurar e substituir (código e leitura), rascunhos e recuperação, diálogo de fecho, quebra de linha com números alinhados, alinhamento exacto entre as cores e o texto do editor, temas claro e escuro.
- **Interface da Fase 3** no preview: sumário (clique, título activo, modo Código), letra e largura, exportar (mock), rolagem por linha no Lado a lado, tema escuro, alertas, cores de código, front matter.
- **Interface da Fase 4** no preview (o mock tem uma pasta falsa em memória): abrir pastas, menu do clique direito, criar arquivo e pasta, nome repetido, mudar o nome (também de um arquivo aberto: o separador acompanha), apagar (fecha o separador), procurar e saltar para o resultado em Código e em Ler, Definições (tema, letra do editor, fins de linha), reabrir a sessão pela ordem certa, ignorando arquivos que já não existem.
- **Agente** no preview, com o fornecedor falso do mock (só com `#iafalso` no endereço; sem isso o preview avisa que não liga a fornecedores reais): Provedor de IA (atalhos de fornecedor, procurar e filtrar modelos, guardar), chat (sugestões, resposta em Markdown, passos das ferramentas), escrever ao vivo e desfazer tudo com um Ctrl Z, editar, criar arquivo com pasta nova, listar a pasta, apagar com confirmação (recusado), erro do fornecedor com "Tentar outra vez", parar, conversas anteriores, imagens juntadas e guardar_imagem, tema escuro, reabrir o chat e a conversa depois de recarregar.
- **Não verificado**: o assistente com um fornecedor real (streaming, ferramentas e imagens dependem do fornecedor e do modelo); instalar com o instalador; Reciclagem e `.gitignore` na app real; comportamento no Windows (registo, instância única, lista de atalhos, definições predefinidas); imprimir e exportar na app real; fórmulas e diagramas com as bibliotecas locais de `ui/vendor` (colocadas em 15 Dez 2026, ainda sem verificação visual na app).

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
│       ├── ia.rs                 assistente: fornecedor compatível com a OpenAI, chave no Cofre, conversas
│       ├── actualizar.rs         Fase 5.2: procurar e instalar versões novas (tauri-plugin-updater)
│       ├── pastas.rs             Fase 4: listar, criar, mudar o nome, Reciclagem, procurar na pasta
│       └── winshell.rs           registo do Windows, predefinido, recentes, AUMID
├── ui/                           interface servida directamente pelo Tauri (sem build)
│   ├── index.html
│   ├── styles.css                direcção de design no topo
│   ├── app.js                    lógica principal da interface
│   ├── leitura.js                Fase 3: sumário, letra e largura, imprimir, exportar, copiar, KaTeX, Mermaid
│   ├── pastas.js                 Fase 4: painel da pasta (árvore, clique direito) e procurar na pasta
│   ├── actualizar.js             Fase 5.2: aviso de versão nova, uma vez por dia
│   ├── definicoes.js             Fase 4: janela de Definições, letra do editor, reabrir a sessão
│   ├── agente.js                 assistente: chat flutuante, Provedor de IA, ciclo do agente e ferramentas
│   ├── vendor/                   katex/ e mermaid/ (js, css, fontes e licenças), carregados só quando são precisos
│   ├── logo-preto.png, logo-branco.png
│   └── fonts/                    IBM Plex Sans e Mono (woff2) + licença OFL
├── tools/preview/                interface no navegador com falso Tauri
├── logo/                         logos originais (preto e branco)
├── exemplo.md                    arquivo de exemplo (ver LIMPEZA.md)
├── README.md, ROADMAP.md, LICENSE (MIT)
```

Não há Node nem npm. `tauri.conf.json` aponta `frontendDist` para `../ui`. `withGlobalTauri: true` expõe a API em `window.__TAURI__`.

### Backend (src-tauri/src)

**Dependências**: `tauri 2` (feature `protocol-asset`), `tauri-plugin-dialog`, `tauri-plugin-opener`, `tauri-plugin-single-instance`, `tauri-plugin-window-state`, `serde`, `pulldown-cmark 0.12` (feature `html`), `ammonia 4`, `tauri-plugin-updater 2` (ligado só se `tauri.conf.json` tiver `plugins.updater`), `trash 5` (Reciclagem), `ignore 0.4` (percorrer pastas respeitando o `.gitignore`), `syntect 5` + `two-face 0.4` (motor `onig`, compilado em C com o MSVC; o `fancy-regex` não suporta a sintaxe da PowerShell), `reqwest 0.13` (sem features por defeito: `stream`, `rustls-no-provider`) + `rustls 0.23` (`ring`; o `main` instala-o como fornecedor de criptografia) + `futures-util` + `serde_json` para o assistente. Só no Windows: `winreg 0.55`, `windows-sys 0.59` (`Win32_Foundation`, `Win32_UI_Shell`, `Win32_Security_Credentials` para o Cofre).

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
| `render_markdown(src)` | `markdown.rs`: pulldown-cmark (tabelas, notas, riscado, tarefas, alertas GFM, fórmulas, front matter) + cores do syntect + ammonia. Cada bloco de topo leva `data-line="N"` |
| `pick_export(name, dir)` | Diálogo Guardar para `.html` |
| `export_html(path, title, body, css, dir, embed)` | HTML autónomo; com `embed`, imagens locais em `data:` até 5 MB. Devolve `{path, skipped}` |
| `file_stamp(path)` | `stamp` actual ou `null` se o arquivo não existe |
| `save_image(dir, ext, data, name?)` | Grava imagem colada (base64) em `dir/imagens/<nome limpo ou imagem-<segundos>>.<ext>` → link relativo |
| `import_image(dir, src)` | Copia imagem para `dir/imagens/` (nome limpo, sem colisões) → link relativo |
| `pick_image(dir)` | Diálogo de escolha de imagem |
| `reveal_in_explorer(path)` | Mostra o arquivo no Explorador |
| `list_dir(path)` | `pastas.rs`: pastas e arquivos `.md/.markdown/.mdown/.mkd/.txt`, sem ocultos, `node_modules`, `.git`, `target`. Pastas primeiro, ordem alfabética → `[{name, path, is_dir}]` |
| `create_file(dir, name)`, `create_dir(dir, name)` | Cria vazio (sem extensão junta `.md`); falha se já existir. Nomes verificados segundo as regras do Windows (`CON`, `:` etc.) → caminho novo |
| `rename_path(path, name)` | Muda o nome na mesma pasta (só maiúsculas/minúsculas é permitido) → caminho novo |
| `move_path(path, dir)` | Move para outra pasta com o mesmo nome; falha se o destino já tiver esse nome ou for a própria pasta → caminho novo |
| `trash_path(path)` | Manda para a Reciclagem (crate `trash`) |
| `ia_key_set(provider, key)`, `ia_key_has(provider)` | `ia.rs`: chave da API no Cofre de credenciais do Windows, uma por provedor (`MD Control/IA/<id do provedor>`). Chave vazia apaga. A chave nunca volta à interface |
| `ia_models(provider, url, key?)` | `GET {url}/models` → lista de nomes (`data[].id` da OpenAI, `models[].name` da Ollama; tira o `models/` da Gemini). `key` = a escrita agora, ainda não guardada |
| `ia_chat(req)` | `req = {id, provider, url, model, messages, tools}`. `POST {url}/chat/completions` com `stream: true`. Emite `ia-delta` `{id, text, think, tool}` e devolve `{content, reasoning, tool_calls: [{id, name, arguments}], finish}`. O pensamento vem de `reasoning_content`, `reasoning` ou `thinking`, conforme o fornecedor. Aceita respostas sem streaming. Na Anthropic junta `x-api-key` e `anthropic-version` |
| `ia_cancel(id)` | Pára o pedido no próximo pedaço que chegar |
| `ia_read(name)`, `ia_write(name, content)`, `ia_remove(name)` | Arquivos `*.json` em `<dados do programa>/ia/` (conversas e memória). Só nomes simples; escreve por temporário |
| `ia_image(path)` | Imagem do disco (largada no chat) → `data:` URL, até 20 MB |
| `check_update()` | `actualizar.rs`: pergunta ao endpoint se há versão nova → `{version, notes, portable}` ou `null`. Erro se as actualizações não estiverem configuradas. Guarda a actualização em `Pending` |
| `install_update()` | Transfere, confirma a assinatura, corre o instalador (modo `passive`) e reinicia. Emite `update-progress` (0–100). Portátil = sem `uninstall.exe` ao lado do `.exe` |
| `search_dir(path, query, case)` | `async`, numa thread à parte. Respeita o `.gitignore`, só arquivos Markdown até 2 MB, pára aos 1000 → `{hits: [{path, rel, line, col, at, len, text}], files, truncated}`. `col` = coluna na linha, `at` = início dentro de `text` (pedaço à volta), ambos em caracteres |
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
- **Rolagem por linha** (Lado a lado): `editorLineAtY` / `editorYOfLine` convertem linha ↔ posição no editor; `previewAnchors()` lê os `[data-line]` da pré-visualização; `mapAnchors()` interpola entre blocos. Sem `data-line`, volta à rolagem proporcional.
- **Ganchos**: `on(nome, fn)` e `emit(nome)` em `app.js`. Eventos: `rendered`, `text`, `activate`, `mode`, `theme`, `tabs` (separadores mudaram: `syncWindowDocs`), `start-empty`. O `start()` corre no `DOMContentLoaded`, depois de todos os scripts.
- **leitura.js** (Fase 3): sumário (`parseHeadings` lê o texto, ignora blocos de código e front matter; liga-se aos títulos da pré-visualização pelo `data-line`), letra e largura (`--read-size`, `--read-width`), `printDoc()` (imprime sempre em claro, `@media print`), `exportHtml()` (o CSS vem de `docCss()`, as regras de `.doc` de styles.css), botão Copiar, KaTeX (`.math-inline`, `.math-display`) e Mermaid (`code.language-mermaid`) carregados de `ui/vendor` só quando há fórmulas ou diagramas. Uma falha a carregar fica lembrada e o texto original fica visível.
- **pastas.js** (Fase 4): painel `.side` à esquerda (`Ctrl Shift E`). A pasta de topo é a do arquivo activo e mantém-se enquanto o arquivo activo estiver dentro dela (o botão ↑ sobe uma pasta). Cada pasta lê-se com `list_dir` só quando se abre; ao voltar à janela, a árvore lê-se outra vez. Nomes novos e mudanças de nome escrevem-se no próprio painel (`askName`). `movePaths()` actualiza separadores, rascunhos, recentes e pastas abertas depois de mudar o nome. Apagar fecha os separadores sem alterações e marca os outros como apagados. **Procurar na pasta** (`Ctrl Shift F`): `search_dir` 300 ms depois de escrever; clicar abre o arquivo, selecciona o resultado no editor e, no modo Ler, rola até ele e marca-o com `::highlight(jump)`.
- **definicoes.js** (Fase 4): janela Definições (`Ctrl ,`). A letra do editor muda `LINE` (em `app.js`) e as variáveis `--ed-size` / `--ed-line`, usadas por `.hl`, `#src`, números e linha actual. As outras janelas recebem as mudanças pelo evento `storage`. **Sessão**: só a janela `main` guarda `session` = `{paths, active, mode}` a cada mudança e a reabre no `start-empty` (se `reopen`), pela mesma ordem, sem avisar dos arquivos que já não existem.
- **actualizar.js** (Fase 5.2): na janela `main`, 5 s depois de arrancar e no máximo uma vez por dia (`updChecked`), chama `check_update`. Versão nova → aviso `#updNotice` na barra `.notices` (por baixo dos separadores). "Agora não" guarda `updSkip` = versão. Antes de instalar, pede para guardar as alterações. Menu ⋯ → Procurar actualizações (manual, avisa sempre).
- **agente.js** (Agente): botão `#btnChat` antes da Pasta e `Ctrl Shift A`. Chat `.chat` fixo em baixo à direita, arrasta-se pelo cabeçalho (`chatPos`; duplo clique volta ao canto). Cabeçalho com o logo e "Agente". Cada resposta é uma "volta" (`newTurn`): assinatura com o logo (`.ia-mark`, máscara do `logo-preto.png` na cor do texto, por isso segue o tema; com `busy` desenha-se e apaga-se enquanto trabalha) e o estado ("A pensar", "A escrever", a tarefa em curso), o bloco `details.work` "Pensou · N tarefas" (pensamento do modelo, textos intermédios e as tarefas) e o texto final em Markdown. O botão de lista no cabeçalho abre ou fecha todos os blocos e fica como preferência (`iaWork`). **Provedor de IA** (⋯): lista de provedores à esquerda (os cinco conhecidos vêm de origem e podem ser editados ou apagados; "Novo provedor"), formulário com nome, endereço, chave (vai para o Cofre ao sair do campo) e modelo (escrito ou escolhido da lista de `ia_models`). As mudanças guardam-se logo; "Usar este provedor" valida e torna-o o activo. **Ciclo do agente** (`runAgent`): até 40 voltas; cada volta chama `ia_chat` com o prompt de sistema (estado do programa, memória, conversas recentes, refeito a cada volta), as mensagens no formato da OpenAI (resultados antigos encurtados, imagens antigas tiradas) e `IA_TOOLS`; executa as ferramentas pedidas (`TOOLS`) e responde a cada chamada. Ferramentas: `ler_documento`, `escrever_documento` (escreve aos poucos com `setRangeText` e no fim aplica tudo com um só `replaceRange`, para um Ctrl Z), `editar_documento` (trechos exactos e únicos), `abrir_arquivo`, `ler_arquivo`, `listar_pasta`, `procurar_na_pasta`, `criar_arquivo` (já guardado no disco), `criar_pasta`, `mudar_nome`, `mover`, `apagar` (`trashPath` de pastas.js, com o diálogo de confirmação), `guardar`, `interface` (modos, painel, sumário, procurar, linha, separadores, tema), `guardar_imagem`, `memoria`, `conversas_anteriores`. Caminhos relativos partem da pasta de trabalho (`side.root` ou a pasta do documento). Conversas: `ia/conversa-<id>.json` + índice `ia/conversas.json` (até 200); memória `ia/memoria.json`. As imagens juntadas reduzem-se a 2000 px e numeram-se por conversa (`Imagem N`).
- **Preferências** em `localStorage`: `theme`, `mode`, `startMode` (`last` | `read` | `code`), `wrap`, `spell`, `edSize`, `eolNew` (`crlf` | `lf`), `reopen`, `session`, `recent`, `noticeDismissed`, `toc`, `readSize`, `readWidth`, `side`, `sideRoot`, `sideOpen`, `updChecked`, `updSkip`, `iaProviders` (`[{id, name, url, model}]`, sem chaves), `iaActive`, `iaWork`, `iaConv`, `chat`, `chatPos`.
- **Atalhos**: um único `keydown` em `document` (secção "Atalhos"). Os de formatação só funcionam com o foco no editor. Usa `e.code` para `Ctrl Shift 7/8/9` (teclado português).

### Segurança

- CSP em `tauri.conf.json` (`script-src 'self'`, `img-src` com `asset:` e `https:`, `style-src 'unsafe-inline'` para os `style` das tabelas).
- O HTML do Markdown passa pelo `ammonia` (remove scripts, eventos e `style`). Permitidos a mais: `input[type,checked,disabled]`, `id`, `class` e `data-line` em todas as tags. O alinhamento das tabelas usa as classes `align-left|center|right`.
- Mermaid com `securityLevel: "strict"`.
- Assistente: a chave da API fica no Cofre de credenciais do Windows e os pedidos saem do Rust; a interface só sabe se há chave. As respostas do modelo passam pelo mesmo `render_markdown` (ammonia). Apagar pede sempre confirmação à pessoa; o resto das alterações ao documento fica por guardar e desfaz-se com Ctrl Z.
- `assetProtocol.scope: ["**"]` deixa a pré-visualização mostrar imagens de qualquer pasta. Para restringir, ver PROXIMAS-FASES, secção de riscos.

## Histórico de commits (locais)

1. `MD Control 0.2.0` — base + Fase 1 (feito pelo dono do projecto)
2. `Logo do MD Control` — ícones e logo na interface
3. Fila preparada pelo Claude em `.commits/` (grava-se com `commit.cmd`): fila de commits, backend Fase 2, interface Fase 2, documentação 0.3.0, documentação para agentes
4. Sessão de 5 Dez 2026 (Git directo no PC): primeira compilação, backend e interface da Fase 3, preview com o renderizador real, documentação 0.4.0, instalador compilado, Fase 4 (pastas, procura, Definições, sessão) e versão 0.5.0, actualizações automáticas, tabelas como planilha, assistente de IA e versão 0.6.0
