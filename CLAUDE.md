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
- **Design**: unslop a 100%. O crédito a Damir Sokolovsky (@heydamir), com link para <https://github.com/heydamir/unslop> e a licença CC BY 4.0, fica sempre em `ui/styles.css`, no README, no LICENSE e na janela "Sobre" (decisão do dono, 5 Dez 2026: no Sobre fica só na linha discreta "Licenças e créditos" do fundo; o Sobre fala da EZZO Digital).
- **Logo**: usa `ui/logo-preto.png` no tema claro e `ui/logo-branco.png` no escuro. Os originais estão em `logo/`. Não redesenhar o logo.
- **Versão**: quando mudar, muda em três sítios ao mesmo tempo: `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` e o título da janela "Sobre" em `ui/index.html`.
- **Commits pequenos**, um por assunto, com as linhas de autoria do Claude no fim (ver COMO-TRABALHAMOS).
- **O código compila** desde a versão 0.3.0 (5 de Dezembro de 2026) e `cargo test` passa. O **instalador ainda não foi testado** num Windows: ver `docs/PROXIMAS-FASES.md`, secção 0.2. Depois de mexer no Rust: `cargo fmt`, `cargo clippy` e `cargo test` sem avisos.
- Não inventar funcionalidades fora do plano sem perguntar ao dono do projecto.

## Comandos úteis

```powershell
cd src-tauri
cargo tauri dev            # abrir em desenvolvimento
cargo tauri build          # instalador em target\release\bundle\nsis
cargo test                 # testes Rust
```

```bash
python3 tools/preview/build.py   # gera a interface para o navegador
python3 tools/preview/server.py  # serve-a com o renderizador REAL do modo Ler (porta 8765)
python3 tools/preview/shots.py   # capturas de ecrã (Playwright)
```
