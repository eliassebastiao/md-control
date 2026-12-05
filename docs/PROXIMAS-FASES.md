# Próximas fases

Ordem recomendada: **0.2 → 3 (o que falta) → 4 → 5**. Marca cada item no `ROADMAP.md` quando estiver feito e actualiza o `ESTADO.md`.

Cada tarefa tem: **o quê**, **onde**, **como** (sugestão, podes escolher outro caminho se for melhor), **aceite quando**.

---

## 0. Primeira compilação e verificação no Windows (fazer primeiro)

O código das versões 0.1–0.3 **nunca foi compilado**. Antes de funcionalidades novas, tem de compilar e funcionar.

### 0.1 Compilar — feito (5 Dez 2026)

`cargo build`, `cargo clippy` e `cargo test` sem erros nem avisos. Só havia um erro: `SHChangeNotify` recebe o evento em `i32`. O `Cargo.lock` está no repositório. `cargo tauri build` também funciona: gera `MD Control_0.4.0_x64-setup.exe` (4,4 MB) com o `hooks.nsh`, a língua portuguesa e o modo `both` aceites pelo NSIS. Falta o GitHub Actions. A tabela abaixo fica como referência histórica.

No Windows com Rust (`cargo install tauri-cli --version "^2" --locked`) ou pelo GitHub Actions (push para `main`):

```powershell
cd src-tauri
cargo test
cargo tauri build
```

**Onde é mais provável haver erros** (escrito sem compilador, com base no código-fonte das bibliotecas):

| Arquivo | O que verificar |
| --- | --- |
| `winshell.rs` | Assinaturas do `windows-sys 0.59`: `SHAddToRecentDocs(u32, *const c_void)` com `SHARD_PATHW as u32`; `SHChangeNotify(SHCNE_ID, SHCNF_FLAGS, ...)`; `SetCurrentProcessExplicitAppUserModelID(PCWSTR)`. Se a feature `Win32_UI_Shell` não chegar, acrescenta a que o erro pedir |
| `winshell.rs` | `winreg 0.55`: `set_value(nome, &valor)` com `&"texto"` (T = `&str`) e `&String`. Se o compilador se queixar, usa `&"texto".to_string()` |
| `main.rs` | `WebviewWindowBuilder::zoom_hotkeys_enabled`, `app.emit_to(label, ...)`, `tauri_plugin_opener::reveal_item_in_dir` (precisa do opener ≥ 2.2) |
| `main.rs` | O closure `target` em `open_from_shell` é usado duas vezes. Se não for `Copy`, transforma-o numa função |
| `capabilities/default.json` | Nomes das permissões (`core:window:allow-set-theme`, etc.): o `tauri build` diz quais não existem |
| `tauri.conf.json` | `bundle.windows.nsis.installerHooks`, `languages: ["Portuguese"]`, `resources` como objecto |
| `windows/hooks.nsh` | `${MAINBINARYNAME}` dentro das macros; `System::Call` do SHChangeNotify |

Depois de compilar, faz commit de `src-tauri/Cargo.lock` (é uma aplicação, o lock deve estar no repositório).

### 0.2 Lista de verificação no Windows

Instala o `MD Control_0.3.0_x64-setup.exe` duas vezes, primeiro "Só para mim" e depois "Para todos" (desinstala entre as duas). Em cada uma:

- [ ] O instalador está em português; o atalho no Menu Iniciar existe; a opção de atalho no ambiente de trabalho funciona
- [ ] Duplo clique num `.md` abre o MD Control (se ainda não for o predefinido, abre a escolha do Windows)
- [ ] Clique direito num `.md`: **Abrir com → MD Control** e **Abrir com MD Control** (no Windows 11, em "Mostrar mais opções")
- [ ] Clique direito numa pasta: **Novo → Documento Markdown** cria `Novo Documento Markdown.md`
- [ ] Os `.md` mostram o ícone `md-file.ico`
- [ ] O aviso "Os arquivos .md ainda abrem noutro programa" → **Abrir sempre com o MD Control** abre as Definições na página do MD Control. Depois de escolher, o aviso desaparece ao voltar à janela
- [ ] Com o programa aberto, duplo clique noutro `.md` abre um **separador** na mesma janela (não um segundo processo)
- [ ] Fixar na barra de tarefas: a janela e o atalho fixado ficam no mesmo ícone (AUMID). Clique direito no ícone mostra os arquivos recentes
- [ ] Guardar um arquivo com CRLF mantém CRLF; com BOM mantém o BOM; acentos correctos
- [ ] Colar uma imagem (captura com Win+Shift+S, depois Ctrl V no editor) cria `imagens/imagem-….png` e o link aparece na pré-visualização
- [ ] Editar o arquivo no Bloco de Notas com o MD Control aberto: ao voltar, recarrega (ou pergunta, se houver alterações)
- [ ] Fechar com alterações pergunta; fechar o processo à força e reabrir oferece recuperar o rascunho
- [ ] Barra de título no tema escuro quando o tema escuro está activo
- [ ] Desinstalar remove o programa, o clique direito, o "Novo" e o registo em Aplicações predefinidas
- [ ] Versão portátil (`.zip`): **Registar e escolher** regista o programa no HKCU e abre as Definições

Corrige o que falhar em commits pequenos. Só depois passa à Fase 3.

---

## Fase 3 — Leitura rica (versão 0.4) — feita

Tudo implementado na versão 0.4.0 (ver `ESTADO.md`, secção leitura.js). **O que falta**:

1. **Copiar o KaTeX e o Mermaid para `ui/vendor`** (pedir ao dono do projecto antes de descarregar):
   - `ui/vendor/katex/`: `katex.min.js`, `katex.min.css`, a pasta `fonts/` e o `LICENSE` (MIT), da release oficial em <https://github.com/KaTeX/KaTeX/releases>
   - `ui/vendor/mermaid/`: `mermaid.min.js` e o `LICENSE` (MIT), do pacote npm `mermaid` (`dist/mermaid.min.js`)
   - Acrescentar os dois aos créditos do README
   - Testar: o `exemplo.md` tem fórmulas e um fluxograma. Confirmar se o Mermaid precisa de `'unsafe-eval'` na CSP; se precisar, decidir com o dono do projecto
2. Verificar na app real: imprimir para PDF, exportar HTML (abrir noutro PC), copiar código
3. ~~Medir o tempo do render num documento de 1000 linhas em release~~ Feito: 30 ms na primeira vez e 13 ms ao escrever, num documento de 1500 linhas (`cargo test --release documento_grande -- --nocapture`)

As especificações originais ficam abaixo como referência.

### 3.1 Sumário lateral

- **O quê**: painel à esquerda da pré-visualização (Ler e Lado a lado) com os títulos H1–H3 do documento. Clique rola até ao título. O título visível no momento fica marcado. No modo Código, clique leva à linha do título.
- **Onde**: `ui/index.html` (painel dentro de `.stage`), `ui/styles.css`, `ui/app.js` (nova secção "Sumário").
- **Como**: depois de `fixDoc()`, lê `ui.doc.querySelectorAll("h1,h2,h3")` (já têm `id`). Marca o título activo com `IntersectionObserver` no `#previewPane`. Para o modo Código, encontra a linha com uma expressão regular `^#{1,3}\s` no texto, ignorando blocos ``` (reutiliza a lógica de `highlight()`). Botão para mostrar/esconder na barra de topo e atalho `Ctrl Shift O`. Lembra o estado em `localStorage`. Largura 240, linhas de 28–32 px, indentação por nível, texto secundário, o título activo a texto principal com uma linha fina à esquerda (não usar o ponto de tinta).
- **Aceite quando**: o sumário acompanha o documento enquanto se escreve (Lado a lado), funciona em claro e escuro, esconde-se em janelas com menos de 900 px.

### 3.2 Cores nos blocos de código e botão copiar

- **O quê**: os blocos ```` ```rust ````, ```` ```js ````, etc. aparecem com cores na pré-visualização. Um botão "Copiar" aparece ao passar o rato.
- **Como (recomendado)**: no Rust, com o crate `syntect` (feature `default-fancy`, Rust puro). Em `markdown.rs`, percorre os eventos do pulldown-cmark. Em `CodeBlock(Fenced(lang))`, junta o texto e gera HTML com `ClassedHTMLGenerator` (classes CSS, não cores inline). As cores ficam em `styles.css`, a partir dos tokens (poucas cores, nos dois temas). Acrescenta as classes ao `ammonia`, se for preciso (as classes já são permitidas). Carrega o `SyntaxSet` uma vez com `std::sync::OnceLock`.
- **Alternativa**: highlight.js copiado para `ui/vendor/` com a licença. Exige um build ou o arquivo minificado no repositório.
- **Copiar**: em `fixDoc()`, acrescenta um botão a cada `pre`. Usa `navigator.clipboard.writeText`; confirma com o texto "Copiado" durante 1,5 s, sem toast.
- **Aceite quando**: pelo menos rust, js/ts, json, bash/powershell, python, html, css, sql, yaml e toml têm cores. Um bloco sem língua fica sem cores. O documento de 1000 linhas continua a actualizar em menos de 150 ms.

### 3.3 Alertas do GitHub

- **O quê**: `> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]`, `> [!CAUTION]` aparecem como blocos com título e cor própria.
- **Como**: `pulldown-cmark` ≥ 0.11 tem `Options::ENABLE_GFM`, que gera `BlockQuote(Some(kind))` e escreve uma classe no HTML (confirma na versão que usares; se for preciso, sobe o `pulldown-cmark`). Estilo: linha à esquerda de 2 px na cor semântica, título pequeno ("Nota", "Dica", "Importante", "Aviso", "Cuidado") em português, sem ícones coloridos nem fundos fortes.
- **Aceite quando**: os cinco tipos aparecem bem em claro e escuro; uma citação normal continua igual.

### 3.4 Fórmulas matemáticas

- **O quê**: `$x^2$` e `$$ ... $$` aparecem como fórmulas.
- **Como**: `Options::ENABLE_MATH` (pulldown-cmark ≥ 0.11) gera `InlineMath` e `DisplayMath`. Escreve-os como `<span class="math-inline">` e `<div class="math-display">` com o TeX escapado. No JS, desenha-os com **KaTeX** copiado para `ui/vendor/katex/` (js, css, fonts, LICENSE). Carrega o KaTeX **só** quando o documento tem fórmulas (`<script>` criado em tempo de execução: a CSP `script-src 'self'` permite arquivos locais).
- **Aceite quando**: fórmulas simples e em bloco aparecem bem; um documento sem fórmulas não carrega o KaTeX.

### 3.5 Diagramas Mermaid

- **O quê**: os blocos ```` ```mermaid ```` aparecem como diagrama.
- **Como**: **mermaid.js** em `ui/vendor/mermaid/` com a licença, carregado só quando é preciso. Tema `base` com as variáveis dos tokens (fundo da superfície, linhas `--line-2`, texto `--text`, destaque `--accent`). Se o diagrama tiver erros, mostra o código e uma mensagem curta. Confirma se a CSP precisa de `'unsafe-eval'`; se precisar, decide com o dono do projecto.
- **Aceite quando**: fluxogramas, sequências e gantt simples aparecem nos dois temas, e o diagrama volta a desenhar-se ao mudar de tema.

### 3.6 Front matter YAML

- **O quê**: o bloco `---` no início (título, data, etiquetas) aparece como uma pequena tabela discreta no topo do documento formatado, e não como texto solto.
- **Como**: `Options::ENABLE_YAML_STYLE_METADATA_BLOCKS` gera `MetadataBlock`. No Rust, lê pares `chave: valor` simples (sem precisar de `serde_yaml`) e escreve `<table class="front-matter">`.
- **Aceite quando**: front matter com 3–10 chaves aparece como tabela; um documento sem front matter não muda.

### 3.7 Exportar HTML e PDF, imprimir

- **HTML**: comando Rust `export_html(path, title, body)` que grava um HTML autónomo com o CSS do documento incorporado. Imagens locais incorporadas como `data:` (até ~5 MB no total) ou mantidas relativas, à escolha do utilizador. Menu ⋯ → **Exportar HTML…** (diálogo Guardar como, com nome sugerido `<nome>.html`).
- **Imprimir / PDF**: `window.print()` com `@media print` que esconde tudo menos `#doc` (margens de 20 mm, letra 11 pt, sem cores de fundo). O utilizador escolhe "Microsoft Print to PDF". Menu ⋯ → **Imprimir…** e `Ctrl P`.
- **PDF directo (opcional)**: a API `PrintToPdf` do WebView2 (`ICoreWebView2_7`) através de `webview.with_webview(...)` e do crate `webview2-com`. Comando `export_pdf(path)`.
- **Aceite quando**: o HTML exportado abre bem noutro PC, sem o MD Control; o PDF tem quebras de página razoáveis (sem cortar linhas de tabelas nem blocos de código curtos: `break-inside: avoid`).

### 3.8 Tamanho da letra e largura de leitura

- **O quê**: no menu ⋯, ou num pequeno controlo na barra de estado no modo Ler: letra (14–20 px, passo de 1) e largura (Estreita 600 / Normal 720 / Larga 880 / Total).
- **Como**: variáveis CSS `--read-size` e `--read-width` em `.doc`; guardar em `localStorage`.
- **Aceite quando**: muda logo e fica guardado depois de reiniciar.

### 3.9 Rolagem sincronizada por linha (Lado a lado)

- **O quê**: hoje a rolagem é proporcional. Deve alinhar pela linha: o bloco que está no topo do editor fica no topo da pré-visualização, e vice-versa.
- **Como**: em `markdown.rs`, usa `Parser::new_ext(...).into_offset_iter()`. Para cada bloco de topo (parágrafo, título, lista, tabela, bloco de código, citação), calcula a linha de início pelo deslocamento. Gera o HTML de cada bloco e injecta `data-line="N"` na primeira tag. Permite `data-line` no `ammonia` (`add_generic_attributes`). No JS, faz uma busca binária pelos `[data-line]` para converter linha ↔ posição.
- **Aceite quando**: num documento longo com imagens e tabelas, rolar um lado mantém o outro no mesmo sítio (±1 bloco).

---

## Fase 4 — Pastas e definições (versão 0.5) — feita

Tudo implementado na versão 0.5.0 (ver `ESTADO.md`: `pastas.rs`, `pastas.js`, `definicoes.js`). Testado com `cargo test` e no preview, com uma pasta falsa no mock. **O que falta**: verificar na app real a Reciclagem, o `.gitignore` na procura e a sessão ao fechar e abrir o programa. A actualização automática do painel com o crate `notify` (opcional) não foi feita: o painel lê a pasta outra vez quando a janela ganha foco e depois de cada operação.

Decisões tomadas:
- A pasta do painel é a do arquivo activo e **mantém-se** enquanto o arquivo activo estiver dentro dela; o botão ↑ sobe uma pasta. Fica guardada, para o painel aparecer também no ecrã inicial.
- Os nomes novos e as mudanças de nome escrevem-se **no próprio painel**, como no Explorador (Enter confirma, Esc cancela).
- Apagar fecha os separadores desse arquivo que não têm alterações; os que têm ficam abertos e marcados "Apagado do disco".
- Só a janela `main` guarda e reabre a sessão (as janelas `doc-N` são de passagem).
- "Ao abrir um arquivo" nas Definições: Último modo / Ler / Código.
- Letra do editor: 12, 13, 14, 15, 16 ou 18 px (linha = letra × 1,54).

Especificação original:

### 4.1 Painel de arquivos

- **O quê**: barra lateral opcional com a árvore da pasta do arquivo activo (só pastas e `.md`/`.markdown`/`.txt`, sem `node_modules`, `.git`, `target`). Clique abre num separador. Clique direito: Novo arquivo, Nova pasta, Mudar o nome, Mostrar no Explorador, Apagar (para a Reciclagem).
- **Como**: comandos Rust `list_dir(path) -> Vec<Entry {name, path, is_dir}>` (lido só quando a pasta se abre), `create_file`, `rename_path`, `trash_path` (crate `trash`). Opcional: actualização automática com o crate `notify`, a emitir `fs-changed` para a janela.
- **Design**: largura 240–280, linhas de 32 px, ícones de pasta e arquivo de traço 1,5, o arquivo activo com a superfície elevada. Atalho para mostrar/esconder: `Ctrl Shift E` (`Ctrl B` já é negrito).

### 4.2 Procurar em todos os arquivos da pasta

- **O quê**: `Ctrl Shift F` abre uma procura na pasta. Resultados agrupados por arquivo, com a linha e o texto à volta; clique abre o arquivo na linha.
- **Como**: comando Rust `search_dir(path, query, case)` que percorre a pasta (crate `walkdir` ou `ignore`, respeitando o `.gitignore`), só arquivos de texto até 2 MB, no máximo 1000 resultados. Corre em `async` para não bloquear.

### 4.3 Janela de definições

- **O quê**: diálogo **Definições** (menu ⋯ e `Ctrl ,`) com: tema (Sistema / Claro / Escuro); modo inicial (último usado / Ler / Código); quebra de linha; ortografia; fins de linha para arquivos novos (CRLF / LF); tamanho da letra do editor; reabrir os arquivos da última sessão; aviso de predefinido (mostrar ou não).
- **Como**: tudo em `localStorage` com as chaves que já existem (`theme`, `mode`, `wrap`, `spell`, `noticeDismissed`) e chaves novas. Se for preciso partilhar entre janelas ao vivo, usa o evento `storage`.

### 4.4 Reabrir a última sessão

- **O quê**: ao abrir o programa sem arquivo, reabre os separadores da última vez (se a definição estiver ligada; por defeito ligada).
- **Como**: guarda `session` em `localStorage` (caminhos, separador activo, modo) quando os separadores mudam. Na janela `main`, sem `initial_file`, reabre (ignora os arquivos que já não existem).

---

## Assistente de IA (versão 0.6) — feito

Pedido do dono do projecto (5 Dez 2026): um assistente que lê a pasta e o arquivo aberto, escreve no Markdown à vista, abre outros arquivos, mexe em todo o programa, tem memória e conversas anteriores, aceita várias imagens e organiza a pasta. Implementado em `ia.rs` e `agente.js` (ver `ESTADO.md`). Testado com `cargo test` e no preview com um fornecedor falso.

Decisões tomadas:
- **Cada pessoa põe a sua chave**, guardada no Cofre de credenciais do Windows (nunca no repositório nem no `localStorage`).
- **Fornecedor livre**: qualquer API compatível com a da OpenAI, configurada em ⋯ → **Provedor de IA** (atalhos para OpenAI, Anthropic, OpenRouter, Gemini, Ollama, ou outro endereço). **Procurar modelos** lê `{endereço}/models`.
- Botão antes da Pasta, `Ctrl Shift A`; o chat flutua e arrasta-se.
- A escrita no documento aparece ao vivo e desfaz-se com um só Ctrl Z. As alterações ficam por guardar; o assistente só guarda quando a pessoa pede. Apagar vai sempre para a Reciclagem e pede confirmação.
- `criar_arquivo` grava logo no disco (para organizar muitos arquivos sem deixar separadores por guardar).

**O que falta**:
- Testar na app real com pelo menos um fornecedor (OpenAI ou Anthropic) e com o Ollama: streaming, chamadas de ferramentas, imagens, erros de chave e de saldo.
- Alguns fornecedores ou modelos não suportam ferramentas ou imagens: nesse caso o erro do fornecedor aparece no chat. Se for comum, acrescentar no Provedor de IA uma opção "sem ferramentas".
- O pedido só pára quando chega o pedaço seguinte da resposta (a interface pára logo; o Rust acaba quando o fornecedor mandar mais um pedaço).

---

## Fase 5 — Distribuição (versão 1.0)

**Decisões do dono do projecto (5 Dez 2026)**: a primeira versão pública é a **1.0.0**, assinada. O editor e a assinatura ficam em nome da **EZZO Digital** (sem nomes pessoais; já está em `tauri.conf.json`, `Cargo.toml` e `LICENSE`). Mudar para 1.0.0 só quando a versão assinada estiver pronta a publicar, nos três sítios do costume.

### 5.1 Assinatura digital

- **Porquê**: sem assinatura o Windows mostra "O Windows protegeu o seu PC" (SmartScreen). A assinatura não tira o aviso logo: a reputação ganha-se com as transferências.
- **Certificado**: **de organização**, em nome de "EZZO Digital". Exige a empresa registada com esse nome exacto (registo comercial, NIF, morada e telefone verificáveis). O Azure Trusted Signing pode não aceitar empresas de Angola; as alternativas são certificados OV da Certum, Sectigo ou SSL.com (chave num token USB ou na nuvem, nunca num arquivo).
- **Como**: Azure Trusted Signing (~10 USD/mês) ou o certificado OV escolhido. Precisa de identidade verificada e de uma decisão do dono do projecto: **pergunta antes**. No Tauri: `bundle.windows.signCommand` com o `trusted-signing-cli`, ou um passo de assinatura no workflow. Os segredos ficam nos Secrets do GitHub, **nunca** no repositório.

### 5.2 Actualizações automáticas — feita, falta a chave

Implementado: `actualizar.rs` (`check_update`, `install_update`), `actualizar.js` (aviso discreto, uma vez por dia, menu ⋯ → Procurar actualizações), `src-tauri/updater.conf.json` (liga `createUpdaterArtifacts` só no workflow, para a compilação local não precisar da chave) e o workflow (assina e gera `latest.json`; anexos sem espaços: `MD-Control_x.y.z_x64-setup.exe`). Testado no preview com o mock (`#update`).

**Para ligar** (o dono do projecto gera a chave; a senha é dele):
1. `cargo tauri signer generate -w "$env:USERPROFILE\.tauri\md-control.key"` — escolhe uma senha. Guarda a chave privada e a senha num sítio seguro: **sem elas não se podem publicar actualizações**.
2. No GitHub, Settings → Secrets → Actions: `TAURI_SIGNING_PRIVATE_KEY` (conteúdo do `.key`) e `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
3. Em `tauri.conf.json`, `plugins.updater`: `pubkey` (conteúdo do `.key.pub`, que é público), `endpoints: ["https://github.com/eliassebastiao/md-control/releases/latest/download/latest.json"]`, `windows.installMode: "passive"`. Sem isto, as actualizações ficam desligadas e o programa funciona normalmente.
4. A primeira versão com o updater (1.0.0) tem de ser instalada à mão; daí em diante actualiza-se sozinha.

Especificação original:

- **Como**: `tauri-plugin-updater`. `cargo tauri signer generate` cria as chaves: a privada vai para o secret `TAURI_SIGNING_PRIVATE_KEY` e a pública para `tauri.conf.json → plugins.updater.pubkey`. Endpoint: `https://github.com/eliassebastiao/md-control/releases/latest/download/latest.json`. Põe `bundle.createUpdaterArtifacts: true`, e o workflow tem de gerar e publicar o `latest.json` com a assinatura.
- **Interface**: verificação discreta no arranque (no máximo 1 vez por dia). Se houver versão nova, um aviso na barra `.notice` ("Versão 1.1 disponível · Actualizar") e nunca um diálogo a interromper.

### 5.3 winget

- `wingetcreate new <url do instalador da release>`; identificador `EZZO.MDControl`; PR para `microsoft/winget-pkgs`. Melhor depois da assinatura.

### 5.4 Pré-visualização no painel do Explorador (opcional, difícil)

- Um preview handler COM (`IPreviewHandler`) em DLL separada (crate `cdylib` com `windows-rs` + `#[implement]`), registado em `shellex\{8895b1c6-b41f-4c1c-a562-0d564250836f}` para `.md`. Pode desenhar HTML com uma instância de WebView2. Estima vários dias. Faz só se o dono do projecto pedir.

### 5.5 Editor CodeMirror 6 (vários cursores)

- **Porquê**: vários cursores, desfazer por separador, melhor desempenho em arquivos enormes.
- **Como**: introduz um build: `ui-src/` com Vite e `@codemirror/*`, saída para `ui/` (ou `dist/`) com `build.beforeBuildCommand` em `tauri.conf.json`. O workflow passa a instalar o Node. Mantém as cores dos tokens (tema CodeMirror próprio). As funções de formatação e de procura (`replaceRange`, `togglePrefix`, `tidyTable`…) passam a usar transacções do CodeMirror. Um `EditorState` por separador.
- **Atenção**: é uma mudança grande. Faz num ramo, com um commit por passo, e mantém o editor actual até o novo estar completo.

---

## Dívidas técnicas e riscos conhecidos

| Item | Detalhe | Sugestão |
| --- | --- | --- |
| Desfazer entre separadores | Trocar de separador apaga o histórico do `Ctrl Z` (um só textarea) | Resolvido com o CodeMirror (5.5). Até lá, documentado |
| `assetProtocol.scope: ["**"]` | A pré-visualização pode ler imagens de qualquer pasta | Põe `scope: []` e, ao abrir um documento, chama `app.asset_protocol_scope().allow_directory(dir, true)` no Rust |
| Arquivos enormes | Acima de 600 000 caracteres, o editor fica sem cores | Aceitável. Com o CodeMirror há virtualização |
| Sem MSI | Só NSIS | Se uma empresa pedir MSI, junta `msi` a `bundle.targets` e replica o `hooks.nsh` num fragmento WiX |
| Rótulos `doc-N` e window-state | O tamanho de cada janela extra é guardado por rótulo | Aceitável |
| `ci/windows.yml` duplicado | Cópia do workflow por causa de uma limitação das ferramentas | Ver LIMPEZA.md |
