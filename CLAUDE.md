# MD Control — instruções para agentes

Leitor e editor de arquivos Markdown para Windows, em Rust com Tauri 2. Interface em HTML/CSS/JS sem dependências, desenhada segundo **unslop**.

**Lê estes documentos antes de mexer em qualquer coisa, por esta ordem:**

1. [`docs/ESTADO.md`](docs/ESTADO.md) — o que está feito, como funciona, mapa dos arquivos e de cada comando
2. [`docs/COMO-TRABALHAMOS.md`](docs/COMO-TRABALHAMOS.md) — fluxo de trabalho, commits, testes, limitações do ambiente
3. [`docs/DESIGN.md`](docs/DESIGN.md) — regras de design (unslop) que são **obrigatórias**
4. [`docs/PROXIMAS-FASES.md`](docs/PROXIMAS-FASES.md) — o que falta fazer, com especificação e critérios de aceitação
5. [`docs/LIMPEZA.md`](docs/LIMPEZA.md) — o que remover e arrumar quando tudo estiver feito

## Regras que nunca se quebram

- **Idioma**: interface, mensagens, comentários e commits em **português**. O dono do projecto diz "arquivo" (não "ficheiro") e "guardar" (não "salvar").
- **Design**: unslop a 100%. O crédito a Damir Sokolovsky (@heydamir), com link para <https://github.com/heydamir/unslop> e a licença CC BY 4.0, fica sempre em `ui/styles.css`, na janela "Sobre", no README e no LICENSE.
- **Logo**: usa `ui/logo-preto.png` no tema claro e `ui/logo-branco.png` no escuro. Os originais estão em `logo/`. Não redesenhar o logo.
- **Versão**: quando mudar, muda em três sítios ao mesmo tempo: `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` e o título da janela "Sobre" em `ui/index.html`.
- **Commits pequenos**, um por assunto, com as linhas de autoria do Claude no fim (ver COMO-TRABALHAMOS).
- **O código nunca foi compilado** até à versão 0.3.0. A primeira tarefa de qualquer sessão com acesso a Rust/Windows é compilar e corrigir. Ver `docs/PROXIMAS-FASES.md`, secção 0.
- Não inventar funcionalidades fora do plano sem perguntar ao dono do projecto.

## Comandos úteis

```powershell
cd src-tauri
cargo tauri dev            # abrir em desenvolvimento
cargo tauri build          # instalador em target\release\bundle\nsis
cargo test                 # testes Rust
```

```bash
python3 tools/preview/build.py   # interface no navegador, sem compilar
python3 tools/preview/shots.py   # capturas de ecrã (Playwright)
```
