<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="ui/logo-branco.png">
    <img src="ui/logo-preto.png" alt="MD Control" height="64">
  </picture>
</p>

# MD Control

Leitor e editor de arquivos Markdown para Windows, feito em Rust com [Tauri 2](https://tauri.app).

Dás duplo clique num `.md` e ele abre formatado. Podes mudar para o código com números de linha, editar e guardar no mesmo arquivo.

## Instalar

Descarrega a versão mais recente em **[Releases](https://github.com/eliassebastiao/md-control/releases)**:

| Arquivo | Para quê |
| --- | --- |
| `MD-Control_x.y.z_x64-setup.exe` | Instalador. Regista o programa no Windows e actualiza-se sozinho |
| `MD-Control_x.y.z_x64_portatil.zip` | Versão portátil, sem instalar. Corre a partir de uma pen ou pasta |

O instalador pergunta se instalas **só para ti** (não pede administrador) ou **para todos os utilizadores** do computador.

### Aviso "O Windows protegeu o seu PC"

O instalador ainda não tem assinatura digital, por isso o Windows mostra um aviso azul do SmartScreen. Para continuar: **Mais informações → Executar mesmo assim**.

### Abrir os `.md` sempre com o MD Control

O Windows não deixa nenhum programa tornar-se predefinido sozinho: é sempre o utilizador que escolhe. Há três caminhos:

1. No MD Control, carrega em **Abrir sempre com o MD Control** (aviso no topo) ou **⋯ → Tornar predefinido para .md**. Abre as Definições do Windows na página certa: escolhe **MD Control** para `.md`.
2. No Explorador, clique direito num `.md` → **Abrir com** → **Escolher outra aplicação** → **MD Control** → **Sempre**.
3. **Definições → Aplicações → Aplicações predefinidas → MD Control**.

## O que faz

**Leitura e edição**
- **Ler**: Markdown formatado — títulos, listas, tarefas, tabelas, citações, código, notas de rodapé e imagens locais
- **Código**: o texto com cores de sintaxe, números de linha e a linha actual destacada
- **Lado a lado**: código e resultado, actualizado enquanto escreves
- **Separadores**: vários arquivos na mesma janela
- **Procurar e substituir**, também no texto formatado
- **Barra de formatação**: títulos, negrito, itálico, riscado, links, imagens, código, citações, listas, tarefas e tabelas
- **Alinhar tabelas** com um atalho
- **Imagens**: colar (`Ctrl V`), arrastar ou escolher; ficam numa pasta `imagens` ao lado do arquivo, com o link já escrito
- **Quebra de linha** opcional e **verificação ortográfica** (idiomas instalados no Windows)
- **Rascunhos automáticos**: se o PC desligar, ao abrir outra vez o programa oferece recuperar o que não foi guardado
- Avisa quando o arquivo é alterado ou apagado por outro programa
- Listas continuam ao carregar em Enter; `Tab` e `Shift Tab` indentam
- Mantém as quebras de linha do arquivo (CRLF ou LF) e o BOM
- Guarda de forma segura: escreve primeiro num temporário e só depois substitui o original
- Avisa antes de fechar ou trocar de arquivo com alterações por guardar (o ponto azul junto ao nome)
- Links para outros `.md` abrem no programa; links da web abrem no navegador

**Leitura rica**
- **Sumário** lateral com os títulos; marca onde estás e salta para cada secção
- **Cores nos blocos de código** (Rust, JavaScript, TypeScript, Python, PowerShell, Bash, SQL, JSON, YAML, TOML, HTML, CSS e muitas mais) e botão **Copiar**
- **Alertas** do GitHub: `> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`
- **Fórmulas** `$...$` e `$$...$$` e **diagramas Mermaid**
- **Front matter** YAML como uma pequena tabela no topo
- **Imprimir ou PDF** (Microsoft Print to PDF) e **exportar HTML** que abre noutro PC
- **Letra e largura de leitura** ajustáveis
- No **Lado a lado**, os dois lados rolam alinhados pela linha
- Tema claro e escuro, que segue o Windows por defeito
- O HTML perigoso dentro do Markdown é removido antes de mostrar

**Pastas e definições**
- **Painel da pasta** (`Ctrl Shift E`): a árvore da pasta do arquivo, só com pastas e Markdown. Clique direito: Novo arquivo, Nova pasta, Mudar o nome, Mostrar no Explorador, Apagar (vai para a Reciclagem)
- **Procurar na pasta** (`Ctrl Shift F`): todos os arquivos Markdown da pasta, respeitando o `.gitignore`. Os resultados agrupam-se por arquivo; um clique abre-o na linha
- **Definições** (`Ctrl ,`): tema, modo ao abrir, fins de linha dos arquivos novos, letra do editor, quebra de linha, ortografia, aviso de predefinido
- **Actualizações**: no arranque (no máximo uma vez por dia) o programa vê se há versão nova e mostra um aviso discreto. **Actualizar** transfere, confirma a assinatura e instala; a versão portátil abre a página das versões. Também em **⋯ → Procurar actualizações**
- **Reabre os arquivos da última vez** ao abrir o programa sem arquivo (pode desligar-se nas Definições)

**Agente de IA**
- **Agente** (`Ctrl Shift A`, botão antes da Pasta): um chat flutuante que se arrasta pelo cabeçalho. As respostas vêm assinadas com o logo, que se desenha enquanto o agente trabalha
- **Pensamento e tarefas**: cada resposta mostra "Pensou · N tarefas"; abre para ver o raciocínio do modelo e tudo o que fez, ou fica fechado (botão de lista no cabeçalho)
- Lê o documento aberto e a pasta; escreve no documento (o texto aparece enquanto o assistente escreve, e um `Ctrl Z` desfaz tudo); faz edições pontuais
- Abre, cria, move e muda o nome de arquivos e pastas; apaga para a Reciclagem, sempre com confirmação
- Procura na pasta, guarda, muda entre Ler, Código e Lado a lado, mostra o painel da pasta e o Sumário
- **Imagens**: juntar, colar ou largar várias imagens no chat; o assistente vê-as e pode guardá-las na pasta `imagens` com o link no Markdown
- **Memória** entre conversas e **conversas anteriores** (botão do relógio), guardadas só neste computador
- **⋯ → Provedor de IA**: vários provedores, cada um com nome, endereço, chave e modelo. Vêm de origem OpenAI, Anthropic, OpenRouter, Gemini e Ollama (no próprio PC), que se podem editar ou apagar, e **Novo provedor** junta qualquer endereço compatível com a API da OpenAI. **Procurar modelos** lê a lista do endereço da API. Cada pessoa usa a sua chave, guardada no Cofre de credenciais do Windows

**Integração com o Windows**
- **Abrir com** para `.md`, `.markdown`, `.mdown` e `.mkd`
- **Abrir com MD Control** no clique direito de qualquer `.md`. No Windows 11 está em **Mostrar mais opções**
- **Novo → Documento Markdown** no clique direito numa pasta
- Ícone próprio para os arquivos `.md`
- Uma só instância: abrir outro arquivo usa uma janela vazia, foca a janela que já o tem aberto, ou abre uma janela nova
- Arquivos recentes na lista de atalhos (clique direito no ícone da barra de tarefas)
- Lembra o tamanho e a posição das janelas
- Arrastar um ou vários `.md` para a janela
- **Mostrar no Explorador**
- A versão portátil pode registar-se no Windows (só para o utilizador actual)

### Atalhos

| Atalho | Acção |
| --- | --- |
| `Ctrl O` | Abrir (vários arquivos de uma vez) |
| `Ctrl S` | Guardar |
| `Ctrl Shift S` | Guardar como |
| `Ctrl N` | Novo arquivo |
| `Ctrl Shift N` | Nova janela |
| `Ctrl W` | Fechar separador |
| `Ctrl Tab` `Ctrl Shift Tab` | Separador seguinte, anterior |
| `Ctrl 1` `Ctrl 2` `Ctrl 3` | Ler, Código, Lado a lado |
| `Ctrl F` `Ctrl H` | Procurar, substituir |
| `Ctrl Shift O` | Sumário |
| `Ctrl Shift A` | Agente |
| `Ctrl Shift E` | Painel da pasta |
| `Ctrl Shift F` | Procurar na pasta |
| `Ctrl ,` | Definições |
| `Ctrl P` | Imprimir ou PDF |
| `F3` `Shift F3` | Resultado seguinte, anterior |
| `Ctrl B` `Ctrl I` `Ctrl Shift X` | Negrito, itálico, riscado |
| `Ctrl K` `Ctrl E` | Link, código |
| `Ctrl Shift H` | Título (alterna entre `##`, `###` e texto) |
| `Ctrl Shift Q` | Citação |
| `Ctrl Shift 8` `7` `9` | Lista, lista numerada, tarefas |
| `Alt Shift F` | Alinhar tabela |
| `Alt Z` | Quebra de linha |
| `Ctrl +` `Ctrl −` `Ctrl 0` | Zoom |

## Compilação

### Automática (GitHub Actions)

Cada envio para `main` compila numa máquina Windows do GitHub. O instalador e a versão portátil ficam em **Actions → Windows → (a execução) → Artifacts**.

Para publicar uma versão:

1. Muda a versão em `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` e no título da janela "Sobre" em `ui/index.html` (ex.: `0.6.0`)
2. Cria e envia a etiqueta:
   ```powershell
   git tag v0.6.0
   git push origin v0.6.0
   ```
3. O GitHub cria a versão em **Releases** com os arquivos.

### No teu PC

1. **Rust**: corre `rustup-init.exe` de <https://rustup.rs>. Aceita as opções por defeito, que incluem as ferramentas C++ da Microsoft.
2. **Tauri CLI**:
   ```powershell
   cargo install tauri-cli --version "^2" --locked
   ```
3. Experimentar e compilar:
   ```powershell
   cd "C:\EZZO\MD Control\src-tauri"
   cargo tauri dev                    # abre o programa em modo de desenvolvimento
   cargo tauri dev -- -- exemplo.md   # já com um arquivo
   cargo tauri build                  # gera o instalador em target\release\bundle\nsis
   cargo test                         # testes
   ```

## Estrutura

```
MD Control/
├── .github/workflows/windows.yml   compilação automática
├── src-tauri/
│   ├── src/main.rs        janelas, abrir, guardar, instância única
│   ├── src/markdown.rs    Markdown → HTML seguro (pulldown-cmark, ammonia, syntect)
│   ├── src/pastas.rs      painel da pasta e procura (trash, ignore)
│   ├── src/ia.rs          assistente: pedidos ao fornecedor, chave no Cofre, conversas
│   ├── src/actualizar.rs  actualizações automáticas
│   ├── src/winshell.rs    registo no Windows, predefinido, lista de atalhos
│   ├── windows/hooks.nsh  o que o instalador escreve no registo do Windows
│   ├── tauri.conf.json    janela, instalador, associação .md
│   ├── capabilities/      permissões das janelas
│   └── icons/             ícone do programa e dos arquivos .md
├── ui/                    interface (HTML, CSS, JS sem dependências; leitura.js = Fase 3; pastas.js e definicoes.js = Fase 4; agente.js = assistente)
├── docs/                  estado, forma de trabalhar, design, próximas fases, limpeza
├── tools/preview/         interface no navegador com um falso Tauri (testes sem compilar)
├── commit.cmd             duplo clique: grava os commits preparados (scripts/commit.ps1)
├── CLAUDE.md              instruções para agentes de IA (começam por aqui)
└── ROADMAP.md             plano das próximas fases
```

## Contribuir

Antes de mexer no código, lê [`CLAUDE.md`](CLAUDE.md) e a pasta [`docs/`](docs/): o estado actual, como trabalhamos, as regras de design e o que falta fazer, com critérios de aceitação.

## Créditos

- Design segundo **unslop** de Damir Sokolovsky ([@heydamir](https://x.com/heydamir)) — <https://github.com/heydamir/unslop> — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). A direcção de design está no topo de `ui/styles.css`.
- Fontes **IBM Plex Sans** e **IBM Plex Mono**, © IBM Corp., [SIL Open Font License 1.1](ui/fonts/OFL-IBM-Plex.txt).
- [Tauri](https://tauri.app), [pulldown-cmark](https://github.com/pulldown-cmark/pulldown-cmark), [ammonia](https://github.com/rust-ammonia/ammonia), [reqwest](https://github.com/seanmonstar/reqwest), [rustls](https://github.com/rustls/rustls), [trash](https://github.com/Byron/trash-rs), [ignore](https://github.com/BurntSushi/ripgrep/tree/master/crates/ignore), [syntect](https://github.com/trishume/syntect) e as definições de sintaxe do [bat](https://github.com/sharkdp/bat) através do [two-face](https://github.com/CosmicHorrorDev/two-face) (MIT / Apache 2.0).
- [KaTeX](https://github.com/KaTeX/KaTeX) em `ui/vendor/katex/` e [Mermaid](https://github.com/mermaid-js/mermaid) em `ui/vendor/mermaid/` (MIT).

## Licença

[MIT](LICENSE). O material de terceiros mantém a sua licença.
