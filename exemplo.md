---
titulo: Plano de lançamento
data: 2026-12-05
equipa: [Marta, Edson, Rui]
estado: em curso
---

# Plano de lançamento do site Tecnato

Este documento junta as decisões da equipa sobre o novo site, as datas e o que falta fazer antes de **15 de Janeiro**. Ver também as [notas da reunião](notas.md) e o [repositório](https://github.com/ezzo/tecnato).

## Objectivos

1. Publicar o catálogo de cursos com preços actualizados
2. Abrir as inscrições online para Fevereiro
3. Reduzir os pedidos por telefone em 30% vs Dezembro

## Tarefas

- [x] Migrar o domínio para a Vercel
- [x] Rever os textos da página inicial
- [ ] Fotografias das salas de formação
- [ ] Formulário de inscrição com pagamento por referência

## Calendário

| Fase | Responsável | Início | Fim |
|------|-------------|-------:|----:|
| Conteúdo | Marta | 02/12 | 20/12 |
| Design | Edson | 09/12 | 06/01 |
| Testes | Equipa | 06/01 | 13/01 |

> [!WARNING]
> O formulário precisa de estar pronto antes da campanha de rádio, senão os contactos chegam todos por telefone.

### Configuração do deploy

```bash
vercel link
vercel env pull .env.local
vercel --prod
```

Usa `npm run build` localmente antes de cada deploy para apanhar erros de tipos.

```ts
export function preco(curso: Curso, desconto = 0): number {
  // Preço final em kwanzas, arredondado
  return Math.round(curso.preco * (1 - desconto));
}
```

### Fluxo de inscrição

```mermaid
flowchart LR
  A[Formulário] --> B{Pago?}
  B -- Sim --> C[Confirmação]
  B -- Não --> D[Referência]
```

> [!TIP]
> A receita esperada é $R = n \times p$, com $n$ inscritos e preço $p$.

$$
R_{total} = \sum_{i=1}^{k} n_i \, p_i
$$

---

Notas finais com uma referência[^1].

[^1]: Dados da reunião de 28 de Novembro.
