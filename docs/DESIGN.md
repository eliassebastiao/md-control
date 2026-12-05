# Design — unslop (obrigatório)

Todo o design segue **unslop** de Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), <https://github.com/heydamir/unslop>, licença **CC BY 4.0**. O crédito e o link ficam sempre no projecto (styles.css, janela "Sobre", README, LICENSE).

Antes de qualquer mudança visual, lê as regras do próprio unslop: `skills/unslop/SKILL.md`, `references/signs.md` e `references/tokens.md` no repositório dele (`git clone --depth 1 https://github.com/heydamir/unslop`). Este documento resume como foram aplicadas aqui.

## Direcção (topo de `ui/styles.css`)

- **Produto**: um leitor e editor de Markdown para Windows que abre com duplo clique, mostra o texto formatado ou o código, e guarda
- **Carácter**: sereno, exacto, um pouco quente
- **Mundo**: papel e tinta numa secretária de leitura
- **Momentos** (onde há riqueza visual): o documento formatado e a régua de números de linha. O resto da interface fica calmo
- **Assinatura**: o **ponto de tinta** (círculo azul de 8 px, ou 6 px nos separadores) junto ao nome quando há alterações por guardar. Combina com o ponto do logo. Não usar este ponto noutros sítios

## Tokens em uso

| Papel | Claro | Escuro |
| --- | --- | --- |
| Fundo (`--bg`) | `#fafafa` | `#141415` |
| Superfície (`--surface`) | `#ffffff` | `#19191b` |
| Elevado (`--raised`) | `#f4f4f5` | `#232325` |
| Linha fina (`--line` / `--line-2`) | texto a 8% / 14% | texto a 8% / 14% |
| Texto principal / secundário / discreto | `#171717` / `#525252` / `#737373` | `#ededed` / `#a1a1a6` / `#85858b` |
| Destaque, tinta (`--accent`) | `#2453c8` | `#8aa8f5` |
| Código no editor (`--code-ink`) | `#7a4a12` | `#d7b07a` |
| Botão principal | `#171717` com texto branco | `#ededed` com texto escuro |
| Negativo | `#dc2626` | `#e5484d` |

Contrastes verificados: o destaque sobre branco dá 6,7:1 e o destaque escuro sobre a superfície dá 7,5:1. O texto discreto fica em ~4,7:1.

- **Tipos**: IBM Plex Sans (interface e leitura) e IBM Plex Mono (código, números de linha, barra de estado, teclas). Pesos 400, 500, 600. Sem maiúsculas espaçadas, sem itálico na interface (o itálico do conteúdo Markdown mantém-se), sem espaçamento negativo em texto pequeno.
- **Espaçamento**: escala de 4 px. Barra de topo 48, separadores 36, barra de ferramentas 36, barra de estado 28, linhas do editor 20.
- **Raios**: teclas 4, botões e linhas 6–8, menus e blocos de código 10–12, diálogos 16.
- **Ícones**: traço 1,5, 16 px, na cor do texto secundário ou discreto. Definidos como `<symbol>` no topo de `index.html`.
- **Movimento**: uma curva `cubic-bezier(0.22, 1, 0.36, 1)`; 140 ms em hover, 180 ms em menus, 220–400 ms em entradas. Só se animam `opacity`, `transform` e cores.
- **Logo**: `logo-preto.png` no tema claro e `logo-branco.png` no escuro (classes `.logo-dark-ink` e `.logo-light-ink`). Ícone do programa: logo branco sobre quadrado grafite `#141415`.

## Proibido (sinais de "slop")

Gradientes de cor, texto em gradiente, brilhos, sombras coloridas, manchas de cor, emoji na interface, emblemas "Novo ✨"/"PRO", rótulos em MAIÚSCULAS espaçadas, pontos de exclamação, pontos finais em botões e rótulos, títulos em peso 700–900, pulsos e animações em loop, `transition: all`, `hover:scale`, vidro, néon, decoração sem significado.

## Ao acrescentar interface nova

1. Usa as variáveis de cor existentes. Não inventes cores novas na interface. Dentro do conteúdo (gráficos, diagramas, código colorido) pode haver mais cor, desde que cada uma signifique algo.
2. Um destaque por ecrã: a acção principal, a selecção ou o número que importa.
3. Textos curtos e específicos. "Procurar", e não "Procurar qualquer coisa…".
4. Testa no preview em claro e escuro e tira capturas.
5. Passa a lista de verificação do fim de `SKILL.md` do unslop.
