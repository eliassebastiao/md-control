# Plano do MD Control

Detalhe de cada tarefa, com critérios de aceitação: [`docs/PROXIMAS-FASES.md`](docs/PROXIMAS-FASES.md). Antes da Fase 3: compilar e verificar no Windows (secção 0 desse documento).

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
