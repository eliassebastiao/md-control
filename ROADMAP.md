# Plano do MD Control

## Fase 1 — Integração com o Windows (versão 0.2)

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

## Fase 2 — Editor profissional

- [ ] Separadores para vários arquivos
- [ ] Editor CodeMirror 6 com cores de sintaxe, quebra de linha opcional, vários cursores
- [ ] Procurar e substituir (`Ctrl F`, `Ctrl H`)
- [ ] Barra de formatação e atalhos (`Ctrl B`, `Ctrl I`, `Ctrl K`)
- [ ] Colar ou arrastar imagens para uma pasta `imagens`
- [ ] Cópias automáticas e recuperação após falha
- [ ] Aviso quando o arquivo muda fora do programa
- [ ] Corretor ortográfico em português
- [ ] Formatar tabelas

## Fase 3 — Leitura rica

- [ ] Sumário lateral com os títulos
- [ ] Cores nos blocos de código e botão copiar
- [ ] Diagramas Mermaid, fórmulas KaTeX, alertas `> [!NOTE]`
- [ ] Front matter YAML como tabela
- [ ] Exportar PDF e HTML, imprimir
- [ ] Tamanho da letra e largura de leitura
- [ ] Rolagem sincronizada por linha

## Fase 4 — Pastas

- [ ] Painel de arquivos da pasta
- [ ] Procurar em todos os arquivos
- [ ] Janela de definições

## Fase 5 — Distribuição

- [ ] Assinatura digital (Azure Trusted Signing) para tirar o aviso do SmartScreen
- [ ] Actualizações automáticas
- [ ] Publicação no winget
- [ ] Pré-visualização de `.md` no painel do Explorador
