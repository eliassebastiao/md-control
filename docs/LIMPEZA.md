# Limpeza — quando tudo estiver feito

O projecto tem andaimes que só existem por causa das limitações das primeiras sessões. Remove-os **pela ordem abaixo**, cada passo num commit próprio, e só quando a condição do passo for verdadeira.

## 1. Cópia do workflow — `ci/`

- **Condição**: `.github/workflows/windows.yml` está no GitHub e o Actions já correu com sucesso pelo menos uma vez.
- **Acção**: apaga a pasta `ci/`. Confirma antes que os dois arquivos são iguais (`git diff --no-index ci/windows.yml .github/workflows/windows.yml`). Se forem diferentes, a versão certa é a de `.github/`.
- **Também**: tira a linha de `ci/` da estrutura no `docs/ESTADO.md`.

## 2. Fila de commits — `commit.cmd`, `scripts/commit.ps1`, `.commits/`, `.commit-msg`

- **Condição**: as sessões passaram a ter acesso directo ao Git (ou o dono do projecto já não precisa do duplo clique) e a pasta `.commits/` está vazia.
- **Acção**:
  1. Confirma que não há nada por gravar: `.commits/` não existe ou está vazia, e não há `.commit-msg`.
  2. Apaga `commit.cmd` e `scripts/commit.ps1` (e a pasta `scripts/`, se ficar vazia).
  3. No `.gitignore`, tira as linhas `/.commit-msg` e `/.commits/`.
  4. Em `docs/COMO-TRABALHAMOS.md`, substitui a secção "Fila de commits" por uma frase: "Commits directos com git".
  5. No `README.md`, tira a linha do `commit.cmd` da estrutura.

## 3. Pasta local de capturas — `Claude outputs/`

- Existe só no PC do dono do projecto e está no `.gitignore`. Pode ser apagada a qualquer momento. Depois, tira a linha `/Claude outputs/` do `.gitignore`.

## 4. Arquivo de exemplo na raiz — `exemplo.md`

- O mesmo conteúdo está em `tools/preview/exemplo.md`, que é o usado nos testes.
- **Acção**: apaga o `exemplo.md` da raiz. Se o dono do projecto o quiser para demonstrações, move-o para `docs/exemplo.md`.

## 5. Logos originais — `logo/`

- Os nomes têm espaços e maiúsculas misturadas (`MD control logo branco.png`, `md CONTROL LOGO PRETO.png`).
- **Acção** (pergunta antes ao dono do projecto, os arquivos são dele): renomeia com `git mv` para `logo/logo-branco.png` e `logo/logo-preto.png`. Actualiza as referências em `docs/` e `CLAUDE.md`. Se o dono do projecto preferir, guarda também o arquivo vectorial (SVG/AI) original aqui.

## 6. Ferramenta de pré-visualização — `tools/preview/`

- **Mantém**: é útil para trabalhar no design sem compilar. Só `preview.html` e `shots/` são gerados (estão no `.gitignore`).
- Se um dia a interface passar a ter um build (CodeMirror, Fase 5.5), adapta o `build.py` ao novo ponto de entrada ou substitui-o pelo `vite dev` com o mesmo `mock.js`.

## 7. Documentação

Quando as fases 3–5 estiverem feitas:

- `ROADMAP.md`: tudo marcado. Junta "Ideias futuras" se houver.
- `docs/PROXIMAS-FASES.md`: apaga as fases feitas. Deixa só a tabela de dívidas técnicas que ainda existam (ou apaga o arquivo e passa a tabela para o `ESTADO.md`).
- `docs/ESTADO.md`: actualiza o resumo (o que foi verificado no Windows, versão, data). Tira as notas de "nunca compilado".
- `CLAUDE.md`: tira a regra "O código nunca foi compilado" e a referência à secção 0.
- `README.md`: tira o aviso do SmartScreen, se o instalador já for assinado (Fase 5.1).

## 8. Verificação final

- [ ] `cargo test` e `cargo clippy -- -D warnings` sem erros em `src-tauri`
- [ ] O workflow do GitHub está verde em `main` e numa etiqueta `v*`
- [ ] A release tem o instalador e o `.zip` portátil (e o `latest.json`, se houver actualizações automáticas)
- [ ] A lista de verificação da secção 0.2 de `PROXIMAS-FASES.md` (se ainda existir) volta a passar com a versão final
- [ ] `git status` limpo e nenhum arquivo dos andaimes acima no repositório
