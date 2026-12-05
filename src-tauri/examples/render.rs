//! Renderizador real para o preview no navegador (tools/preview/server.py).
//! Lê Markdown da entrada e escreve o HTML que o programa mostra no modo Ler.
//! Compila com: cargo build --example render

#[path = "../src/markdown.rs"]
#[allow(dead_code)]
mod markdown;

use std::io::{Read, Write};

fn main() {
    let mut src = String::new();
    std::io::stdin()
        .read_to_string(&mut src)
        .expect("entrada em UTF-8");
    std::io::stdout()
        .write_all(markdown::render(&src).as_bytes())
        .expect("escrever o HTML");
}
