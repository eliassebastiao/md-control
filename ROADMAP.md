# Plano do MD Control

Detalhe de cada tarefa, com critérios de aceitação: [`docs/PROXIMAS-FASES.md`](docs/PROXIMAS-FASES.md). O código compila desde 5 de Dezembro de 2026; falta a verificação do instalador num Windows (secção 0.2 desse documento).

## Fase 1 — Integração com o Windows (versão 0.2) ✓

- [x] Instalador em português, "Só para mim" ou "Para todos os utilizadores"
- [x] Atalho no Menu Iniciar e opção de atalho no ambiente de trabalho
- [x] WebView2 incluído no instalador (bootstrapper)
- [x] Versão portátil em `.zip`
- [x] Aparece em **Abrir com** para `.md`, `.markdown`, `.mdown`, `.mkd`
- [x] **Abrir com MD Control** no clique direito
- [x] **Novo → Documento Markdown** no clique direito numa pasta
- [x] Ícone próprio para os arquivos `.md`
- [x] Registo em Aplicações predefinidas e botão "Tornar predefinido"
- [x] Registo no Windows a partir da versão portátil
- [x] Instância única: abrir outro arquivo usa a janela vazia ou abre uma janela nova
- [x] Arquivos recentes na lista de atalhos da barra de tarefas
- [x] Barra de título no tema claro ou escuro
- [x] Lembra tamanho e posição das janelas
- [x] Mostrar o arquivo no Explorador
- [x] Guardar seguro (escreve num temporário e substitui)
- [x] Compilação automática no GitHub Actions

## Fase 2 — Editor profissional (versão 0.3) ✓

- [x] Separadores para vários arquivos, com `Ctrl Tab`, `Ctrl W` e clique do meio
- [x] Cores de sintaxe Markdown no editor, sem bibliotecas externas
- [x] Quebra de linha opcional (`Alt Z`) com números de linha alinhados
- [x] Procurar e substituir (`Ctrl F`, `Ctrl H`), também no modo Ler
- [x] Barra de formatação e atalhos (`Ctrl B`, `Ctrl I`, `Ctrl K`, `Ctrl E`…)
- [x] Colar, arrastar ou escolher imagens: ficam numa pasta `imagens` ao lado do arquivo
- [x] Rascunhos automáticos e recuperação depois de uma falha
- [x] Aviso quando o arquivo muda ou é apagado fora do programa
- [x] Verificação ortográfica (usa os idiomas do Windows)
- [x] Alinhar tabelas (`Alt Shift F`)
- [x] Abrir vários arquivos de uma vez
- [x] Janela de atalhos de teclado
- [ ] Vários cursores (fica para quando o editor passar a CodeMirror)

## Fase 3 — Leitura rica (versão 0.4) ✓

- [x] Sumário lateral com os títulos (`Ctrl Shift O`)
- [x] Cores nos blocos de código e botão copiar
- [x] Alertas `> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`
- [x] Fórmulas e diagramas Mermaid: código pronto; falta copiar o KaTeX e o Mermaid para `ui/vendor` (ver PROXIMAS-FASES, 3.4 e 3.5)
- [x] Front matter YAML como tabela
- [x] Exportar HTML, imprimir e PDF (`Ctrl P`)
- [x] Tamanho da letra e largura de leitura
- [x] Rolagem sincronizada por linha

## Fase 4 — Pastas e definições ✓ (versão 0.5)

- [x] Painel de arquivos da pasta (`Ctrl Shift E`): abrir, criar, mudar o nome, apagar para a Reciclagem
- [x] Procurar em todos os arquivos da pasta (`Ctrl Shift F`)
- [x] Janela de definições (`Ctrl ,`)
- [x] Reabrir os arquivos da última vez

## Assistente de IA ✓ (versão 0.6)

- [x] Chat flutuante (`Ctrl Shift A`) que lê a pasta e o documento, escreve ao vivo, edita, abre, cria, move, muda o nome e apaga (com confirmação)
- [x] Mexe no programa: modos, painel da pasta, Sumário, procurar, guardar
- [x] Várias imagens por mensagem, guardadas na pasta `imagens` com o link
- [x] Memória entre conversas e conversas anteriores
- [x] Provedor de IA: qualquer API compatível com a OpenAI, chave no Cofre do Windows, procura dos modelos pelo endereço
- [ ] Testar com fornecedores reais na app

## Fase 5 — Distribuição

- [ ] Assinatura digital (Azure Trusted Signing) para tirar o aviso do SmartScreen
- [ ] Actualizações automáticas
- [ ] Publicação no winget
- [ ] Pré-visualização de `.md` no painel do Explorador
