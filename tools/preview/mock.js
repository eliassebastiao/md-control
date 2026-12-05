// Falso Tauri para ver a interface num navegador. Ver build.py.
// #empty no endereço: arranca sem arquivo.
(function () {
  const noop = () => Promise.resolve();
  const win = { setTitle: noop, setTheme: noop, onCloseRequested: noop, onFocusChanged: noop, destroy: noop };
  const DIR = "E:\\EZZO Workspace\\Exemplo";
  const doc = (name, content) => ({ path: `${DIR}\\${name}`, name, dir: DIR, content, crlf: true, bom: false, stamp: 1 });

  // Conversão mínima, só para textos que não são o exemplo
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  function tiny(md) {
    return md.split(/\n{2,}/).map((b) => {
      const h = b.match(/^(#{1,6})\s+(.*)/);
      if (h) return `<h${h[1].length}>${esc(h[2])}</h${h[1].length}>`;
      if (/^\s*[-*]\s/.test(b)) return "<ul>" + b.split("\n").map((l) => `<li>${esc(l.replace(/^\s*[-*]\s+/, ""))}</li>`).join("") + "</ul>";
      return `<p>${esc(b)}</p>`;
    }).join("\n");
  }

  const commands = {
    initial_file: () => (location.hash === "#empty" ? null : doc("exemplo.md", window.__MOCK_SRC)),
    open_path: ({ path }) => doc(path.split("\\").pop(), "# Outro arquivo\n\n- Ponto um\n- Ponto dois\n"),
    render_markdown: ({ src }) => (src === window.__MOCK_SRC && window.__MOCK_HTML ? window.__MOCK_HTML : tiny(src)),
    shell_status: () => ({ supported: true, registered: true, is_default: location.hash !== "#notdefault", machine: false }),
    file_stamp: () => 1,
    pick_open_many: () => [],
    save_file: ({ path, content }) => ({ ...doc(path.split("\\").pop(), content), path }),
    pick_export: ({ name }) => `${DIR}\\${name}`,
    export_html: ({ path, body, css, embed }) => { console.log("exportar", path, body.length, css.length, embed); return { path, skipped: 0 }; },
  };

  window.__TAURI__ = {
    window: { getCurrentWindow: () => win },
    webview: { getCurrentWebview: () => ({ onDragDropEvent: noop }) },
    webviewWindow: { getCurrentWebviewWindow: () => ({ listen: noop }) },
    opener: { openUrl: (u) => { console.log("abrir", u); return Promise.resolve(); } },
    core: {
      invoke: async (cmd, args) => (commands[cmd] ? commands[cmd](args || {}) : null),
      convertFileSrc: (p) => p,
    },
  };
})();
