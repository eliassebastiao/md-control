# Como trabalhamos

## Pessoas e papéis

- **Dono do projecto**: conta GitHub `eliassebastiao`. Escreve em português, muitas vezes por voz, e usa "arquivo" e "guardar". Prefere respostas directas e passos claros. Quer o projecto **aberto** (público, licença MIT).
- **Sessões do Claude**: escrevem o código, a documentação e preparam os commits.
- **"O outro agente"**: trata do GitHub (push, Actions, releases). Uma sessão do Claude sem acesso à conta `eliassebastiao` **não** deve tentar ligar o GitHub: já se tentou (conector MCP do GitHub, tokens) e foi complicado para o dono do projecto. Se tiveres acesso directo ao repositório, usa-o normalmente.

## Onde está o código

- No PC do dono do projecto: `C:\EZZO\MD Control` (repositório Git local, ramo `main`, `origin` = `https://github.com/eliassebastiao/md-control.git`). Até 5 Dez 2026 esteve em `E:\EZZO Workspace\MD Control`; saiu de lá porque o disco E: começou a corromper arquivos. Não uses a pasta antiga.
- No GitHub: `eliassebastiao/md-control` (público). O push inicial foi feito a 9 Dez 2026; envia com a conta `eliassebastiao` (`gh auth login`), as outras contas deste PC não têm permissão.

## Ambiente

Desde 5 de Dezembro de 2026 há sessões do Claude a correr **no PC do dono do projecto**, com Rust 1.100 (MSVC), `cargo tauri`, Python 3.14 e Git directo. Nessas sessões: compila, testa e faz commits normais (a fila `commit.cmd` não é precisa). O preview abre-se com o servidor de `.claude/launch.json` (`http://localhost:8765/tools/preview/preview.html`). O controlo do ecrã é decisão do dono do projecto: pergunta antes.

## Limitações do ambiente (sessões remotas do Claude)

Isto aconteceu nas sessões das versões 0.1 a 0.3. Pode ser diferente na tua:

- **crates.io e npm sem acesso** a partir da sessão na nuvem. Não deu para compilar Rust com dependências nem instalar pacotes npm. `git clone` de repositórios do GitHub funcionou: usa-o para ler código-fonte de bibliotecas e confirmar APIs.
- **O terminal no PC do dono do projecto (`device_bash`) não arrancou.** Os arquivos foram escritos com `device_commit_files`, que **não pode escrever em `.git` nem em `.github`**. Por isso:
  - o workflow existe em `.github/workflows/windows.yml` porque o dono do projecto o copiou de `ci/windows.yml`;
  - os commits são feitos pelo dono do projecto com `commit.cmd` (ver abaixo).
- No PC, o controlo do computador deixa só **clicar** em terminais, não escrever. Não dá para correr `git` por aí.
- Arquivos `.cmd`/`.ps1`: escreve-os com fins de linha **CRLF**. Os `.ps1` com BOM UTF-8, para o Windows PowerShell 5.1 ler os acentos.

## Commits

Um commit por assunto (backend, interface, documentação…). Mensagem em português: primeira linha curta, linha vazia, depois o detalhe. No fim de cada mensagem escrita pelo Claude:

```
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: <link da sessão, se o sistema o der>
```

### Fila de commits (quando não há acesso directo ao Git)

1. Escreve os arquivos no repositório.
2. Para cada commit, cria `.commits/NN-nome.json` (NN = ordem, 01, 02…):
   ```json
   {
     "message": "Primeira linha\n\nDetalhe...\n\nCo-Authored-By: ...",
     "files": ["ui/app.js", "ui/styles.css"]
   }
   ```
   `"files": ["*"]` grava todas as alterações. Um arquivo só pode estar em **um** commit da fila, porque o Git grava o conteúdo final do arquivo.
3. Diz ao dono do projecto: **"duplo clique em `commit.cmd`"**. O `scripts/commit.ps1` grava os commits por ordem, apaga cada JSON gravado e mostra `git log`.
4. `.commits/` e `.commit-msg` estão no `.gitignore`.

Se tiveres acesso directo ao Git, ignora a fila e faz commits normais.

## Testar

| O quê | Como |
| --- | --- |
| Interface | `cargo test gera_exemplo_preview -- --ignored` (em `src-tauri`, gera o HTML real do exemplo), depois `python tools/preview/build.py` e abre `tools/preview/preview.html` por um servidor local, ou usa `shots.py` com Playwright. O falso Tauri está em `tools/preview/mock.js`: acrescenta lá os comandos novos |
| Lógica Rust pura | `cargo test` em `src-tauri` (com rede). Sem rede: copia as funções sem dependências para um crate temporário e testa |
| Sintaxe Rust | `rustfmt --edition 2021 --check src-tauri/src/*.rs` |
| Tudo a sério | `cargo tauri build` no Windows, ou o GitHub Actions. Depois instala e segue a lista de verificação em `PROXIMAS-FASES.md`, secção 0 |
| APIs do Tauri | Lê o código: `git clone --depth 1 --filter=blob:none --sparse https://github.com/tauri-apps/tauri` (ou `plugins-workspace`) e `git sparse-checkout set` só nas pastas precisas |

Ao alterar o editor: verifica o alinhamento entre o texto real e as cores. No preview, põe `#src{-webkit-text-fill-color:rgba(255,0,0,.55)!important}` e tira uma captura: não pode haver sombras vermelhas desencontradas, com e sem quebra de linha.

## Como entregar trabalho ao dono do projecto

- Resposta curta em português: o que mudou, o que ficou por fazer, o próximo passo.
- Capturas de ecrã das mudanças visuais.
- Diz claramente o que **não** foi possível testar (por exemplo, se não compilaste).
- Quando houver commits na fila: "dá duplo clique em `commit.cmd`".

## Convenções de código

- Rust: `rustfmt`. Erros devolvidos ao JS como `String` em português, prontos para mostrar ("Não foi possível abrir X: motivo").
- JS: sem bibliotecas nem build. `"use strict"`. Funções pequenas por secção em `app.js`. Se o arquivo passar das ~1500 linhas, divide em módulos ES (`<script type="module">`): a CSP `script-src 'self'` permite.
- CSS: variáveis em `:root` e `:root[data-theme="dark"]`. Valores da escala de espaçamento de 4 px. Ver `DESIGN.md`.
- Textos da interface: sem ponto final em botões, rótulos e títulos. Sem pontos de exclamação. Português claro.
- Sempre que acrescentares um comando Rust, regista-o em `generate_handler!`, documenta-o em `ESTADO.md` e acrescenta-o ao `mock.js`.
- Permissões novas de JS (APIs `window.__TAURI__.*`) vão em `src-tauri/capabilities/default.json`. Os comandos da aplicação não precisam de permissão.
