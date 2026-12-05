// Falso Tauri para ver a interface num navegador. Ver build.py.
// #empty no endereço: arranca sem arquivo.
(function () {
  const noop = () => Promise.resolve();
  const win = { setTitle: noop, setTheme: noop, onCloseRequested: noop, onFocusChanged: noop, destroy: noop };
  const DIR = "C:\\EZZO\\Exemplo";

  // Pasta falsa em memória: caminho -> texto (arquivos) ou null (pastas)
  const fs = new Map([
    [DIR, null],
    [`${DIR}\\docs`, null],
    [`${DIR}\\docs\\guia.md`, "# Guia\n\nComo usar o MD Control no dia a dia.\n\n## Procurar\n\nO Markdown procura-se com Ctrl Shift F.\n"],
    [`${DIR}\\docs\\notas.txt`, "Notas soltas sobre Markdown e tabelas.\n"],
    [`${DIR}\\imagens`, null],
    [`${DIR}\\node_modules`, null],
    [`${DIR}\\LEIA-ME.md`, "# Leia-me\n\nProjecto de exemplo em Markdown.\n"],
    [`${DIR}\\exemplo.md`, ""],
    [`${DIR}\\foto.png`, ""],
  ]);
  const MD = /\.(md|markdown|mdown|mkd|txt)$/i;
  const SKIP = /^(node_modules|target|\..*)$/i;
  const base = (p) => p.slice(p.lastIndexOf("\\") + 1);
  const parent = (p) => p.slice(0, p.lastIndexOf("\\"));
  const find = (p) => [...fs.keys()].find((k) => k.toLowerCase() === p.toLowerCase());
  const doc = (path, content) => ({ path, name: base(path), dir: parent(path), content, crlf: true, bom: false, stamp: 1 });
  const text = (p) => (p.toLowerCase() === `${DIR}\\exemplo.md`.toLowerCase() ? window.__MOCK_SRC : fs.get(find(p)));
  const bad = (name) => (!name.trim() ? "O nome não pode ficar vazio" : /[\\/:*?"<>|]/.test(name) ? "O nome não pode ter esse carácter" : null);

  function list(path) {
    const out = [...fs.keys()].filter((k) => parent(k).toLowerCase() === path.toLowerCase())
      .map((k) => ({ name: base(k), path: k, is_dir: fs.get(k) === null }))
      .filter((e) => (e.is_dir ? !SKIP.test(e.name) : MD.test(e.name)));
    return out.sort((a, b) => b.is_dir - a.is_dir || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  }

  function search(root, query, cs) {
    const hits = [];
    const files = new Set();
    const q = cs ? query : query.toLowerCase();
    for (const k of [...fs.keys()].sort()) {
      if (fs.get(k) === null || !MD.test(k) || !k.toLowerCase().startsWith(root.toLowerCase() + "\\")) continue;
      text(k).split("\n").forEach((line, n) => {
        const l = cs ? line : line.toLowerCase();
        for (let i = l.indexOf(q); i >= 0 && q; i = l.indexOf(q, i + q.length)) {
          hits.push({ path: k, rel: k.slice(root.length + 1), line: n + 1, col: i, at: i, len: query.length, text: line });
          files.add(k);
        }
      });
    }
    return { hits: hits.slice(0, 1000), files: files.size, truncated: hits.length > 1000 };
  }

  // Conversão mínima, só para textos que não são o exemplo
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  function tiny(md) {
    let line = 1;
    return md.split(/\n{2,}/).map((b) => {
      const at = ` data-line="${line}"`;
      line += b.split("\n").length + 1;
      const h = b.match(/^(#{1,6})\s+(.*)/);
      if (h) return `<h${h[1].length}${at}>${esc(h[2])}</h${h[1].length}>`;
      if (/^\s*[-*]\s/.test(b)) return `<ul${at}>` + b.split("\n").map((l) => `<li>${esc(l.replace(/^\s*[-*]\s+/, ""))}</li>`).join("") + "</ul>";
      return `<p${at}>${esc(b)}</p>`;
    }).join("\n");
  }

  const fail = (msg) => { throw msg; };
  const commands = {
    initial_file: () => (location.hash.startsWith("#empty") ? null : doc(`${DIR}\\exemplo.md`, window.__MOCK_SRC)),
    open_path: ({ path }) => (find(path) !== undefined ? doc(find(path), text(path)) : fail("O arquivo já não existe")),
    // O server.py converte com o renderizador real do programa. Sem ele (outro servidor),
    // usa o HTML pré-gerado do exemplo ou, em último caso, uma conversão mínima com um aviso
    render_markdown: async ({ src }) => {
      try {
        const r = await fetch("/render", { method: "POST", body: src });
        if (r.ok) return await r.text();
      } catch { /* sem server.py */ }
      if (src === window.__MOCK_SRC && window.__MOCK_HTML) return window.__MOCK_HTML;
      return '<p class="doc-empty">Conversão simplificada: corre python tools/preview/server.py para ver o modo Ler real</p>' + tiny(src);
    },
    shell_status: () => ({ supported: true, registered: true, is_default: location.hash !== "#notdefault", machine: false }),
    file_stamp: ({ path }) => (find(path) !== undefined ? 1 : null),
    pick_open_many: () => [],
    save_file: ({ path, content }) => { fs.set(find(path) || path, content); return doc(find(path) || path, content); },
    pick_export: ({ name }) => `${DIR}\\${name}`,
    export_html: ({ path, body, css, embed }) => { console.log("exportar", path, body.length, css.length, embed); return { path, skipped: 0 }; },
    reveal_in_explorer: ({ path }) => console.log("explorador", path),
    list_dir: ({ path }) => (find(path) !== undefined ? list(find(path)) : fail("Não foi possível abrir a pasta")),
    create_file: ({ dir, name }) => {
      if (bad(name)) fail(bad(name));
      const p = `${dir}\\${MD.test(name) ? name.trim() : name.trim() + ".md"}`;
      if (find(p) !== undefined) fail("Já existe um arquivo com esse nome");
      fs.set(p, "");
      return p;
    },
    create_dir: ({ dir, name }) => {
      if (bad(name)) fail(bad(name));
      const p = `${dir}\\${name.trim()}`;
      if (find(p) !== undefined) fail("Já existe uma pasta com esse nome");
      fs.set(p, null);
      return p;
    },
    rename_path: ({ path, name }) => {
      if (bad(name)) fail(bad(name));
      const old = find(path), np = `${parent(old)}\\${name.trim()}`;
      if (find(np) !== undefined && np.toLowerCase() !== old.toLowerCase()) fail("Já existe um arquivo ou pasta com esse nome");
      for (const k of [...fs.keys()]) {
        if (k === old || k.startsWith(old + "\\")) { const v = fs.get(k); fs.delete(k); fs.set(np + k.slice(old.length), v); }
      }
      return np;
    },
    trash_path: ({ path }) => {
      const old = find(path);
      for (const k of [...fs.keys()]) if (k === old || k.startsWith(old + "\\")) fs.delete(k);
    },
    search_dir: ({ path, query, case: cs }) => search(path, query, cs),
    move_path: ({ path, dir }) => {
      const old = find(path), np = `${find(dir) || fail("A pasta de destino não existe")}\\${base(old)}`;
      if (find(np) !== undefined) fail("Já existe um arquivo ou pasta com esse nome no destino");
      for (const k of [...fs.keys()]) {
        if (k === old || k.startsWith(old + "\\")) { const v = fs.get(k); fs.delete(k); fs.set(np + k.slice(old.length), v); }
      }
      return np;
    },
    save_image: ({ name }) => `imagens/${name || "imagem-1"}.png`,
    // Agente. O navegador não liga a fornecedores reais (a chave fica no Cofre e os
    // pedidos saem do Rust): sem #iafalso no endereço, avisa; com #iafalso, usa um
    // fornecedor falso só para testar a interface. Conversas no localStorage
    ia_key_set: ({ provider, key }) => { if (key) keys.set(provider, key); else keys.delete(provider); },
    ia_key_has: ({ provider }) => keys.has(provider),
    ia_models: async ({ url }) => {
      if (!fake) fail(NO_REAL);
      await wait(400);
      if (!url.startsWith("http")) fail("O endereço tem de começar por https:// ou http://");
      if (url.includes("erro")) fail("A chave foi recusada pelo fornecedor: Invalid API key");
      return ["gpt-5", "gpt-5-mini", "claude-opus-5-5", "claude-sonnet-5-5", "llama3:8b", "gemini-2.5-pro"];
    },
    ia_chat: ({ req }) => (fake ? fakeChat(req) : fail(NO_REAL)),
    ia_cancel: ({ id }) => { cancelled.add(id); },
    ia_read: ({ name }) => localStorage.getItem(`mockia:${name}`),
    ia_write: ({ name, content }) => { localStorage.setItem(`mockia:${name}`, content); },
    ia_remove: ({ name }) => { localStorage.removeItem(`mockia:${name}`); },
    ia_image: () => fail("Simulação: sem imagens do disco no navegador"),
    // #update no endereço: há uma versão nova; #portatil: versão portátil
    check_update: () => (location.hash.includes("update") ? { version: "1.0.0", notes: "Notas", portable: location.hash.includes("portatil") } : null),
    install_update: async () => {
      for (const p of [20, 60, 100]) { await new Promise((r) => setTimeout(r, 300)); listeners["update-progress"]?.({ payload: p }); }
      fail("Simulação: o instalador não corre no navegador");
    },
  };

  const listeners = {};
  const keys = new Map();
  const cancelled = new Set();
  const fake = location.hash.includes("iafalso");
  const NO_REAL = "O preview no navegador não liga a fornecedores de IA. Abre o MD Control (cargo tauri dev ou o instalador) para usar o agente";
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // Modelo falso: pede uma ferramenta conforme a pergunta e depois responde em streaming
  async function fakeChat({ id, messages }) {
    const last = messages[messages.length - 1];
    const user = [...messages].reverse().find((m) => m.role === "user");
    const q = (typeof user.content === "string" ? user.content : user.content[0].text).toLowerCase();
    const call = (name, args) => {
      listeners["ia-delta"]?.({ payload: { id, text: "", tool: name } });
      return { content: "", reasoning: "A pessoa quer que eu trate disto. Primeiro leio o documento.", tool_calls: [{ id: `c${Date.now()}`, name, arguments: JSON.stringify(args) }], finish: "tool_calls" };
    };
    await wait(300);
    if (last.role === "user") {
      for (const part of ["A pessoa quer ", "que eu trate disto. ", "Primeiro leio o documento."]) {
        await wait(120);
        listeners["ia-delta"]?.({ payload: { id, text: "", think: part, tool: null } });
      }
      if (q.includes("erro")) fail("O fornecedor recusou por excesso de pedidos ou falta de saldo: sem saldo");
      if (q.includes("escreve")) return call("escrever_documento", { texto: `# Notas da reunião

## Decisões

- Lançar a versão 1.0.0
- Assinar em nome da EZZO Digital

| Tarefa | Quem |
| --- | --- |
| Testar | Elias |
`, como: "substituir_tudo" });
      if (q.includes("edita")) return call("editar_documento", { edicoes: [{ procurar: "Decisões", substituir: "Decisões tomadas" }] });
      if (q.includes("pasta")) return call("listar_pasta", {});
      if (q.includes("cria")) return call("criar_arquivo", { caminho: "notas/ideias.md", conteudo: `# Ideias
` });
      if (q.includes("apaga")) return call("apagar", { caminho: "docs/notas.txt" });
      if (q.includes("lembra")) return call("memoria", { accao: "lembrar", texto: "Prefere títulos curtos" });
      return call("ler_documento", {});
    }
    const reply = last.content.startsWith("Erro")
      ? "Não consegui: " + last.content
      : `Feito. **Resumo**:

- O documento tem títulos, listas e uma tabela
- Está tudo em Markdown limpo

| Item | Estado |
| --- | --- |
| Leitura | ok |

Mais detalhes em [unslop](https://github.com/heydamir/unslop).`;
    let out = "";
    for (const part of reply.match(/.{1,12}/gs)) {
      if (cancelled.has(id)) fail("Parado");
      await wait(40);
      out += part;
      listeners["ia-delta"]?.({ payload: { id, text: part, think: "", tool: null } });
    }
    return { content: out, reasoning: "", tool_calls: [], finish: "stop" };
  }
  window.__TAURI__ = {
    event: { listen: (name, fn) => { listeners[name] = fn; return Promise.resolve(noop); } },
    window: { getCurrentWindow: () => win },
    webview: { getCurrentWebview: () => ({ onDragDropEvent: noop }) },
    webviewWindow: { getCurrentWebviewWindow: () => ({ label: "main", listen: noop }) },
    opener: { openUrl: (u) => { console.log("abrir", u); return Promise.resolve(); } },
    core: {
      invoke: async (cmd, args) => (commands[cmd] ? commands[cmd](args || {}) : null),
      convertFileSrc: (p) => p,
    },
  };
})();
