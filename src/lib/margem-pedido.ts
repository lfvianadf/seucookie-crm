import type { ConsumoEmbalagem, CustosPedido } from "./embalagens";
import type { PedidoOrigem } from "./types/database";

type Item = {
  produto_id: string;
  quantidade: number;
  pedido_item_composicao: { cookie_produto_id: string; quantidade: number }[];
};

type Venda = {
  valor_total: number;
  valor_liquido_recebido?: number | null;
  origem?: PedidoOrigem;
  pedido_itens: Item[];
  pedido_custos_receita: CustosPedido["pedido_custos_receita"];
  pedido_finalizacoes: Pick<ConsumoEmbalagem, "quantidade" | "preco_unitario">[];
  pedido_finalizacoes_historico: { revisao: number }[];
  pedido_embalagens: Pick<ConsumoEmbalagem, "quantidade" | "preco_unitario">[];
  pedido_embalagens_historico: { revisao: number }[];
};

export type AcertoMargem = {
  valor_recebido: number;
  encomenda_acerto_itens: { produto_id: string; qtd_entregue: number; qtd_sobra: number }[];
};

function arredondar(valor: number) {
  const centavos = valor * 100;
  return Math.round(centavos + Number.EPSILON * Math.abs(centavos)) / 100;
}

export function custoItem(item: Item, custos: Map<string, number | null>) {
  // A composição já contém a quantidade total de sabores de todas as caixas da linha.
  if (item.pedido_item_composicao.length) {
    let total = 0;
    for (const sabor of item.pedido_item_composicao) {
      const preco = custos.get(sabor.cookie_produto_id);
      if (!preco || preco <= 0) return null;
      total += sabor.quantidade * preco;
    }
    return total;
  }
  const preco = custos.get(item.produto_id);
  return preco && preco > 0 ? preco * item.quantidade : null;
}

export function custoEmbalagens(consumos: Venda["pedido_embalagens"]) {
  if (consumos.some(c => !(c.preco_unitario > 0))) return null;
  return arredondar(consumos.reduce((soma, c) => soma + c.quantidade * c.preco_unitario, 0));
}

function itensDoAcerto(pedido: Venda, acerto: AcertoMargem) {
  if (!acerto.encomenda_acerto_itens.length) return null;
  const vendidos = new Map<string, number>();
  for (const { produto_id, qtd_entregue, qtd_sobra } of acerto.encomenda_acerto_itens) {
    vendidos.set(produto_id, (vendidos.get(produto_id) ?? 0) + qtd_entregue - qtd_sobra);
  }
  const itens: Item[] = [];
  for (const [produto_id, quantidade] of vendidos) {
    if (!quantidade) continue;
    const caixas = pedido.pedido_itens.filter(i => i.produto_id === produto_id && i.pedido_item_composicao.length);
    if (!caixas.length) itens.push({ produto_id, quantidade, pedido_item_composicao: [] });
    // Com devolução parcial, o acerto não diz quais sabores voltaram.
    else if (caixas.reduce((n, i) => n + i.quantidade, 0) !== quantidade) return null;
    else itens.push(...caixas);
  }
  return itens;
}

function custoCookies(pedido: Venda, acerto?: AcertoMargem | null) {
  const itens = acerto ? itensDoAcerto(pedido, acerto) : pedido.pedido_itens;
  if (!itens || (!itens.length && !acerto)) return null;
  const custos = new Map(pedido.pedido_custos_receita.map(c => [c.produto_id, c.custo_unitario]));
  let total = 0;
  for (const item of itens) {
    const custo = custoItem(item, custos);
    if (custo == null) return null;
    total += custo;
  }
  return arredondar(total);
}

export function pedidoLegado(custos: Venda["pedido_custos_receita"]) {
  return !custos.length || custos.some(c => c.sugestoes_finalizacao == null);
}

export function calcularMargemPedido(pedido: Venda, acerto?: AcertoMargem | null, previaEmbalagens?: number | null) {
  // valor_total já traz os descontos. O líquido do iFood já desconta a comissão.
  const receita = acerto?.valor_recebido ?? pedido.valor_total;
  const vendas = acerto?.valor_recebido ?? pedido.valor_liquido_recebido ?? receita;
  const taxas = !acerto && pedido.origem === "ifood" && pedido.valor_liquido_recebido == null
    ? null : arredondar(receita - vendas);
  const cookies = custoCookies(pedido, acerto);
  const informada = pedido.pedido_embalagens.length > 0 || pedido.pedido_embalagens_historico.length > 0;
  const embalagens = previaEmbalagens !== undefined
    ? previaEmbalagens === null ? null : arredondar(previaEmbalagens)
    : informada ? custoEmbalagens(pedido.pedido_embalagens) : null;
  // O custo congelado antes do corte já podia incluir a cobertura.
  const legado = pedidoLegado(pedido.pedido_custos_receita);
  const finalizacaoInformada = !legado && pedido.pedido_finalizacoes_historico.length > 0;
  const finalizacoes = finalizacaoInformada ? custoEmbalagens(pedido.pedido_finalizacoes) : null;
  const margem = cookies == null || embalagens == null || taxas == null || (!legado && finalizacoes == null)
    ? null : arredondar(vendas - cookies - embalagens - (finalizacoes ?? 0));
  const percentual = margem != null && receita > 0 ? margem / receita * 100 : null;
  return { receita, vendas, taxas, cookies, embalagens, informada, legado, finalizacaoInformada, finalizacoes, margem, percentual };
}

export type MargemPedido = ReturnType<typeof calcularMargemPedido>;

export function resumirMargens(lista: MargemPedido[]) {
  const completas = lista.filter((p): p is MargemPedido & { margem: number } => p.margem != null);
  const pendentes = lista.length - completas.length;
  const vendas = arredondar(lista.reduce((s, p) => s + p.vendas, 0));
  const custos = lista.flatMap(p => [p.cookies, p.embalagens, p.finalizacoes]).filter(v => v != null);
  const custoDosVendidos = custos.length || !lista.length ? arredondar(custos.reduce((s, v) => s + v, 0)) : null;
  const receitaApurada = arredondar(completas.reduce((s, p) => s + p.receita, 0));
  const margem = completas.length || !lista.length ? arredondar(completas.reduce((s, p) => s + p.margem, 0)) : null;
  const lucroBruto = pendentes ? null : margem;
  return {
    vendas, pedidos: lista.length, pendentes, custoDosVendidos,
    contribuicao: {
      pedidos: completas.length, receita: receitaApurada, margem,
      percentual: margem != null && receitaApurada > 0 ? margem / receitaApurada * 100 : null,
    },
    lucroBruto,
    margemBruta: lucroBruto != null && vendas > 0 ? lucroBruto / vendas * 100 : null,
  };
}
