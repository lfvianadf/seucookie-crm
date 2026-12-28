import assert from "node:assert/strict";
import { test } from "node:test";
import { estadoEmbalagem, preverEmbalagem, preverEmbalagens, sugerirEmbalagens, trocarEmbalagem } from "../src/lib/embalagens.ts";
import { calcularMargemPedido, resumirMargens } from "../src/lib/margem-pedido.ts";

const lote = (quantidade_restante, preco_unitario) => ({ quantidade_restante, preco_unitario });
const sku = (id, nome, ...insumo_lotes) => ({
  id, nome, insumo_lotes, custo_medio_por_unidade: 0,
  estoque_atual: insumo_lotes.reduce((n, l) => n + l.quantidade_restante, 0),
});
const opcoes = [
  sku("nutella", "Adesivo (nutella)", lote(10, 0.30)),
  sku("marca", "Adesivos (seu cookie)", lote(2, 0.50), lote(8, 0.75)),
  sku("pote", "Caixinha - 1 cookie", lote(20, 0.42)),
  sku("p", "Sacola kraft P (21,5×15×8)", lote(10, 1.35)),
  sku("m", "Sacola kraft M (26×19,5×9,5)", lote(10, 1.50)),
];
const cookie = (quantidade, nome = "Nutella") => ({
  quantidade, produto_id: "cookie", preco_unitario: 12,
  produtos: { tipo_produto: "cookie", nome, canal: "varejo" }, pedido_item_composicao: [],
});
const combo = {
  quantidade: 2, produto_id: "box", produtos: { tipo_produto: "box", nome: "Combo" },
  pedido_item_composicao: [{ cookie_produto_id: "cookie", quantidade: 8 }],
};
const pedido = {
  valor_total: 10.8, origem: "manual", pedido_itens: [cookie(1)],
  pedido_custos_receita: [{ produto_id: "cookie", custo_unitario: 3 }],
  pedido_embalagens: [], pedido_embalagens_historico: [],
};
const previa = linhas => preverEmbalagens(linhas, opcoes).custo;

test("embalagens distinguem uso sem histórico, ausência confirmada, pendência e devolução", () => {
  assert.deepEqual(estadoEmbalagem(pedido), { estado: "pendente", revisao: 0 });
  const usado = { ...pedido, pedido_embalagens: [{ quantidade: 1 }] };
  assert.deepEqual(estadoEmbalagem(usado), { estado: "confirmada", revisao: 0 });
  const historico = [{ revisao: 1 }, { revisao: 3 }, { revisao: 2 }];
  assert.deepEqual(estadoEmbalagem({ ...pedido, pedido_embalagens_historico: historico }), { estado: "sem_embalagem", revisao: 3 });
  assert.equal(estadoEmbalagem({ ...usado, status: "cancelado" }).estado, "devolvidas");
  assert.equal(estadoEmbalagem({ ...usado, status: "entregue" }).estado, "confirmada");
});

test("a falta de um adesivo não aumenta a sugestão de outro sabor", () => {
  const catalogo = opcoes.filter(o => o.id !== "marca");
  const itens = [cookie(1), cookie(2, "Churros")];
  for (const ordem of [itens, [...itens].reverse()]) {
    const { linhas } = sugerirEmbalagens(ordem, catalogo);
    assert.equal(linhas.find(l => l.insumo_id === "nutella").quantidade, 1);
    assert.equal(linhas.find(l => !l.insumo_id).quantidade, 2);
    assert.equal(preverEmbalagens(linhas, catalogo).pendencia.aviso, "Escolha o item");
  }
});

test("limites por avulso, troca de P por M e receita após desconto", () => {
  for (const qtd of [1, 2, 3, 4, 5, 6]) {
    const { linhas } = sugerirEmbalagens([cookie(qtd)], opcoes);
    assert.deepEqual(linhas.map(l => [l.insumo_id, l.quantidade]), [
      ["nutella", qtd], ["pote", qtd], ...(qtd > 5 ? [] : [[qtd <= 2 ? "p" : "m", 1]]),
    ]);
  }
  const { linhas } = sugerirEmbalagens(pedido.pedido_itens, opcoes);
  assert.equal(calcularMargemPedido(pedido, null, previa(linhas)).margem, 5.73);
  linhas[2].insumo_id = "m";
  const resumo = calcularMargemPedido(pedido, null, previa(linhas));
  assert.equal(resumo.embalagens, 2.22);
  assert.equal(resumo.margem, 5.58);
  assert.equal(resumo.percentual, 5.58 / 10.8 * 100);
  assert.equal(calcularMargemPedido(pedido).margem, null);
});

test("três adesivos genéricos a preços FIFO, taxa descontada uma vez e percentual sobre a receita", () => {
  const venda = { ...pedido, valor_total: 36, valor_liquido_recebido: 30, origem: "ifood", pedido_itens: [cookie(3)] };
  const { linhas } = sugerirEmbalagens(venda.pedido_itens, opcoes);
  assert.equal(calcularMargemPedido(venda, null, previa(linhas)).margem, 17.34);
  linhas[0].insumo_id = "marca";
  const resumo = calcularMargemPedido(venda, null, previa(linhas));
  assert.equal(resumo.taxas, 6);
  assert.equal(resumo.embalagens, 4.51);
  assert.equal(resumo.margem, 16.49);
  assert.equal(resumo.percentual, 16.49 / 36 * 100);
  const consumos = [
    { id: 2, insumo_id: "marca", quantidade: 1, preco_unitario: 0.75 },
    { id: 1, insumo_id: "marca", quantidade: 2, preco_unitario: 0.50 },
  ];
  const novoPreco = [sku("marca", "Adesivo Seu Cookie", lote(10, 9))];
  const corrigir = quantidade => preverEmbalagem({ insumo_id: "marca", quantidade }, novoPreco, consumos).custo;
  assert.equal(corrigir(2), 1);
  assert.equal(corrigir(3), 1.75);
  assert.equal(corrigir(4), 10.75);
  assert.equal(calcularMargemPedido({ ...venda, pedido_embalagens: consumos }).embalagens, 1.75);
});

test("unifica o mesmo SKU ao trocar adesivos em pedido misto e valida o saldo total", () => {
  const { linhas } = sugerirEmbalagens([cookie(2), cookie(1, "Outro sabor"), combo], opcoes);
  const trocadas = trocarEmbalagem(linhas, 0, "marca");
  assert.deepEqual(trocadas.map(l => [l.insumo_id, l.quantidade]), [["marca", 3], ["pote", 3], ["m", 1]]);
  assert.equal(preverEmbalagens(trocadas, opcoes).previsoes[0].custo, 1.75);
  assert.equal(linhas[0].insumo_id, "nutella");
  for (const quantidade of [0, -1, 0.5, 2147483648]) {
    const r = preverEmbalagens([{ insumo_id: "p", quantidade }], opcoes);
    assert.equal(r.custo, null);
    assert.ok(r.pendencia);
  }
  assert.equal(previa([]), null);
  assert.match(preverEmbalagens([{ insumo_id: "marca", quantidade: 11 }], opcoes).pendencia.aviso, /Saldo insuficiente/);
});

test("combo só usa sua composição, repasse não recebe sugestão e o acerto desconta as sobras", () => {
  const repasse = cookie(4, "Nutella - Repasse");
  assert.deepEqual(sugerirEmbalagens([combo, repasse], opcoes).linhas, []);
  assert.equal(sugerirEmbalagens([cookie(1), combo], opcoes).avulsos, 1);
  assert.equal(sugerirEmbalagens([cookie(1, "Outro"), cookie(2, "Segundo")], opcoes).linhas[0].quantidade, 3);
  const caixa = { ...pedido, pedido_itens: [combo], valor_total: 80,
    pedido_embalagens: [{ quantidade: 1, preco_unitario: 2 }],
    pedido_custos_receita: [...pedido.pedido_custos_receita, { produto_id: "box", custo_unitario: 15 }] };
  assert.equal(calcularMargemPedido(caixa).margem, 54);
  const vendido = { valor_recebido: 80, encomenda_acerto_itens: [{ produto_id: "box", qtd_entregue: 2, qtd_sobra: 0 }] };
  assert.equal(calcularMargemPedido(caixa, vendido).margem, 54);
  vendido.encomenda_acerto_itens[0].qtd_sobra = 1;
  assert.equal(calcularMargemPedido(caixa, vendido).margem, null);
  const acerto = { valor_recebido: 24, encomenda_acerto_itens: [{ produto_id: "cookie", qtd_entregue: 4, qtd_sobra: 1 }] };
  assert.equal(calcularMargemPedido({ ...caixa, pedido_itens: [repasse] }, acerto).margem, 13);
});

test("referências servem apenas para simular, inclusive sem saldo, cadastro ou preço", () => {
  const { linhas } = sugerirEmbalagens([cookie(1)], []);
  assert.deepEqual(linhas.map(l => preverEmbalagem(l, [], []).custo), [0.35, 0.44, 1.40]);
  assert.ok(linhas.every(l => !l.insumo_id && preverEmbalagem(l, [], []).aviso));
  const vazia = [sku("m", "Sacola M")];
  const falta = preverEmbalagem({ insumo_id: "m", quantidade: 1 }, vazia, []);
  assert.equal(falta.custo, 1.55);
  assert.ok(falta.estimado && falta.aviso);
  const semPreco = preverEmbalagem({ insumo_id: "fita", quantidade: 1 }, [sku("fita", "Fita", lote(7, 0))], []);
  assert.equal(semPreco.custo, null);
  assert.match(semPreco.aviso, /Custo pendente/);
});

test("não informada, sem embalagem e custo incompleto têm resultados distintos no período", () => {
  const antigo = calcularMargemPedido(pedido);
  assert.equal(antigo.embalagens, null);
  const sem = { ...pedido, pedido_embalagens_historico: [{ revisao: 1 }] };
  const confirmado = calcularMargemPedido(sem);
  assert.equal(confirmado.embalagens, 0);
  assert.equal(confirmado.margem, 7.8);
  assert.equal(calcularMargemPedido({ ...sem, valor_total: 0 }).percentual, null);
  for (const custo_unitario of [null, 0]) {
    assert.equal(calcularMargemPedido({ ...sem, pedido_custos_receita: [{ produto_id: "cookie", custo_unitario }] }).margem, null);
  }
  assert.equal(calcularMargemPedido({ ...sem, origem: "ifood" }).margem, null);
  assert.equal(calcularMargemPedido({ ...sem, pedido_embalagens: [{ quantidade: 1, preco_unitario: 0 }] }).margem, null);
  assert.equal(calcularMargemPedido({ ...sem, pedido_custos_receita: [] }).margem, null);
  const total = resumirMargens([antigo, confirmado]);
  assert.equal(total.vendas, 21.6);
  assert.equal(total.pendentes, 1);
  assert.equal(total.lucroBruto, null);
  assert.equal(total.contribuicao.margem, confirmado.margem);
  assert.equal(total.contribuicao.percentual, confirmado.percentual);
  assert.equal(resumirMargens([antigo]).contribuicao.margem, null);
});

test("a etapa confirmada soma o FIFO só uma vez, inclusive no acerto e na composição", () => {
  const atual = { ...pedido, valor_total: 80, origem: "ifood", valor_liquido_recebido: 72, pedido_itens: [combo],
    pedido_custos_receita: [
      { produto_id: "box", custo_unitario: 99, sugestoes_finalizacao: [] },
      { produto_id: "cookie", custo_unitario: 3, sugestoes_finalizacao: [{ quantidade: 10 }] },
    ],
    pedido_embalagens: [{ quantidade: 2, preco_unitario: 1 }],
    pedido_finalizacoes_historico: [], pedido_finalizacoes: [],
  };
  const pendente = calcularMargemPedido(atual);
  assert.equal(pendente.finalizacoes, null);
  assert.equal(pendente.margem, null);
  const sem = { ...atual, pedido_finalizacoes_historico: [{ revisao: 1 }] };
  assert.equal(calcularMargemPedido(sem).margem, 46);
  const confirmado = { ...sem, pedido_finalizacoes: [
    { quantidade: 2, preco_unitario: 1 }, { quantidade: 0.75, preco_unitario: 2 },
  ] };
  const margem = calcularMargemPedido(confirmado);
  assert.equal(margem.cookies, 24);
  assert.equal(margem.finalizacoes, 3.5);
  assert.equal(margem.taxas, 8);
  assert.equal(margem.margem, 42.5);
  assert.equal(resumirMargens([margem]).custoDosVendidos, 29.5);
  const acerto = { valor_recebido: 24, encomenda_acerto_itens: [{ produto_id: "cookie", qtd_entregue: 4, qtd_sobra: 1 }] };
  assert.equal(calcularMargemPedido({ ...confirmado, pedido_itens: [cookie(4)] }, acerto).margem, 9.5);
  const antigo = { ...confirmado, pedido_custos_receita: [{ produto_id: "cookie", custo_unitario: 4, sugestoes_finalizacao: null }] };
  assert.equal(calcularMargemPedido(antigo).margem, 38);
  assert.equal(calcularMargemPedido({ ...confirmado, pedido_finalizacoes: [{ quantidade: 1, preco_unitario: 0 }] }).margem, null);
});
