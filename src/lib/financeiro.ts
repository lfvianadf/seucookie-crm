import { todas } from "@/lib/supabase/todas";
import { createClient } from "@/lib/supabase/server";
import { calcularMargemPedido, custoItem, resumirMargens } from "@/lib/margem-pedido";
import { instanteProducao, mesDe, mesesInterceptados, parcelaNoPeriodo, type Periodo } from "@/lib/competencia";
import { calcularCustoReceita } from "@/lib/receita-custo";
import { temAcertoRegistrado } from "@/lib/encomenda";
import { totalEscolhido } from "@/lib/preco-box";
import type { TipoCusto } from "@/lib/types/database";

export type ResumoCanal = ReturnType<typeof resumirMargens>;

export type ResumoFinanceiro = ResumoCanal & {
  varejo: ResumoCanal;
  /** Preço registrado em cada item, antes de descontos e taxas do pedido. */
  itensVarejo: {
    produtoId: string;
    nome: string;
    quantidade: number;
    valorBruto: number;
    unidadesSemCusto: number;
  }[];
  /**
   * Consignado: só conta como venda no mês do ACERTO (encomenda_acertos.data),
   * não no mês da entrega. Antes do acerto, o valor potencial aparece em
   * `aReceber`, não aqui — contar na entrega mostraria dinheiro que ainda
   * não é seu, exatamente o problema que motivou o ciclo de acerto.
   */
  encomenda: ResumoCanal;
  /** encomendas entregues e ainda sem acerto — saldo em aberto, não do mês */
  aReceber: { valor: number; pedidos: number };
  /**
   * vendas do período (reconhecidas) + TODA encomenda não cancelada que
   * ainda não tem acerto — programada, atrasada ou já entregue —, pelo
   * valor cheio do pedido. É a visão geral de "quanto isso tende a valer",
   * sem filtro de mês pras encomendas em aberto (elas podem ter sido feitas
   * ou entregues em qualquer época). Não é faturamento de verdade: nunca
   * soma no `vendas`/`lucro` acima.
   */
  faturamentoEstimado: number;
  encomendasAbertas: number;
  /** faturamentoEstimado − custo estimado dos itens dessas encomendas − custos fixos do período */
  lucroEstimado: number | null;
  cookiesProduzidos: number;
  /** dinheiro que saiu comprando insumo no mês (lotes lançados) */
  comprasDeInsumo: number;
  custosFixos: number;
  /** custo de produção do que se perdeu no mês */
  perdas: number;
  cookiesPerdidos: number;
  /** vendas − custo dos vendidos − custos fixos − perdas */
  lucro: number | null;
  /**
   * Estoque parado de cookies, AGORA — não é do mês selecionado como o
   * resto. O que está na prateleira é o que está, independente de qual mês
   * você esteja olhando.
   */
  estoque: {
    cookies: number;
    /** quanto custou produzir o que está parado */
    custo: number | null;
    /** quanto entra se vender tudo pelo preço de tabela */
    venda: number;
  };
  custos: {
    id: string;
    mes: string;
    encerradoEm: string | null;
    descricao: string;
    /** já rateado pelos dias do período que caem neste mês-calendário */
    valor: number;
    /** valor cheio da parcela, antes do rateio — pra UI mostrar "de quanto" */
    valorIntegral: number;
    unidades_maquinario: number | null;
    tipo: TipoCusto;
    /** "3 de 10" em parcelado; null nos demais */
    parcela: { numero: number; total: number | null } | null;
    /** 1 quando o período cobre o mês inteiro; menor que 1 se cruzou a virada */
    fracaoDias: number;
    /** true quando vem repetido de um mês anterior, não lançado neste */
    herdado: boolean;
  }[];
};

export async function producoesNoPeriodo(supabase: Awaited<ReturnType<typeof createClient>>, { inicio, fim }: Periodo) {
  // Inclui a meia-noite UTC para ler o dia de produção do formulário antigo.
  const registros = await todas(supabase.from("producoes")
    .select("id, quantidade_produzida, data, receitas(nome), produtos(nome, foto_url)")
    .gte("data", inicio.toISOString().slice(0, 10) + "T00:00:00Z")
    .lt("data", fim.toISOString())
    .order("data", { ascending: false }).order("id"));
  return registros.filter(p => {
    const data = instanteProducao(p.data);
    return data >= inicio && data < fim;
  });
}

/**
 * Números do período.
 *
 * Duas visões de custo, que respondem perguntas diferentes e por isso não se
 * somam. `custoDosVendidos` reúne os custos registrados de bases, finalizações e embalagens,
 * enquanto `comprasDeInsumo` é o caixa (o que você gastou
 * repondo estoque). Um mês em que você estoca muito tem compras altas sem
 * que a margem tenha piorado.
 *
 * O lucro usa o custo dos vendidos, não as compras — senão o resultado
 * oscilaria conforme o calendário de idas ao mercado.
 */
export async function carregarFinanceiro(periodo: Periodo) {
  const supabase = await createClient();
  const { inicio, fim } = periodo;

  const custosPedido = "pedido_custos_receita(produto_id, custo_unitario, sugestoes_finalizacao), pedido_finalizacoes(quantidade, preco_unitario), pedido_finalizacoes_historico(revisao), pedido_embalagens(quantidade, preco_unitario), pedido_embalagens_historico(revisao)";
  const itensPedido = "pedido_itens(produto_id, quantidade, preco_unitario, pedido_item_composicao(cookie_produto_id, quantidade))";
  const [
    pedidos, acertosDoMes, encomendas, producoes, lotes, perdasDoMes,
    custosMensais, produtos, receitas, receitaInsumos, insumos,
  ] = await Promise.all([
    // varejo continua por data_pedido; encomenda vem das outras duas
    // queries (acerto do mês, e o saldo pendente sem filtro de mês)
    todas(supabase
      .from("pedidos")
      .select(
        `id, data_pedido, origem, valor_total, valor_liquido_recebido, status, tipo_venda, ${itensPedido}, ${custosPedido}`
      )
      .eq("tipo_venda", "varejo")
      .neq("status", "cancelado")
      .gte("data_pedido", inicio.toISOString())
      .lt("data_pedido", fim.toISOString()).order("id")),
    todas(supabase
      .from("encomenda_acertos")
      .select(
        `id, data, valor_recebido, pedido_id, pedidos!inner(status, valor_total, ${itensPedido}, ${custosPedido}), encomenda_acerto_itens(produto_id, qtd_entregue, qtd_sobra)`
      )
      .neq("pedidos.status", "cancelado")
      .gte("data", inicio.toISOString())
      .lt("data", fim.toISOString()).order("id")),
    // As metas usam a data do pedido. O saldo em aberto usa todas as datas.
    todas(supabase
      .from("pedidos")
      .select(
        `id, data_pedido, valor_total, status, encomenda_acertos(id), ${itensPedido}, ${custosPedido}`
      )
      .eq("tipo_venda", "encomenda")
      .neq("status", "cancelado").order("id")),
    producoesNoPeriodo(supabase, periodo),
    todas(supabase
      .from("insumo_lotes")
      .select("quantidade, preco_unitario")
      .is("ajuste_id", null)
      .gte("data", inicio.toISOString())
      .lt("data", fim.toISOString()).order("id")),
    todas(supabase
      .from("perdas")
      .select("id, data, motivo, quantidade, custo_unitario, produtos(nome)")
      .gte("data", inicio.toISOString())
      .lt("data", fim.toISOString()).order("id")),
    todas(supabase.from("custos_mensais").select("*").order("descricao").order("id")),
    todas(supabase
      .from("produtos")
      .select("id, nome, codigo_natal, receita_id, preco, qtd_estoque, tipo_produto").order("nome").order("id")),
    todas(supabase.from("receitas").select("id, rendimento_cookies").order("id")),
    todas(supabase.from("receita_insumos").select("*").order("receita_id").order("id")),
    todas(supabase.from("insumos").select("*").order("id")),
  ]);
  const meses = new Map(mesesInterceptados(periodo).map(({ mes }) =>
    [mes, { mes, vendas: 0, pedidos: 0, encomendas: 0, cookiesProduzidos: 0, lucro: 0 as number | null }]
  ));

  // Nas metas, os dois canais medem cookies pela data do pedido.
  for (const [canal, lista] of [["pedidos", pedidos], ["encomendas", encomendas]] as const) {
    for (const pedido of lista) {
      const data = new Date(pedido.data_pedido);
      if (data < inicio || data >= fim) continue;
      const linha = meses.get(mesDe(data))!;
      for (const item of pedido.pedido_itens) {
        // A composição já inclui todas as caixas da linha.
        linha[canal] += item.pedido_item_composicao.length
          ? totalEscolhido(item.pedido_item_composicao) : item.quantidade;
      }
    }
  }

  let cookiesProduzidos = 0;
  for (const producao of producoes) {
    cookiesProduzidos += producao.quantidade_produzida;
    const linha = meses.get(mesDe(instanteProducao(producao.data)));
    if (linha) linha.cookiesProduzidos += producao.quantidade_produzida;
  }

  // o lote guarda preço por unidade base, então quantidade × preço já dá o
  // valor pago pela compra inteira
  const comprasDeInsumo = lotes.reduce(
    (s, l) => s + Number(l.quantidade) * Number(l.preco_unitario),
    0
  );

  // custo de receita por produto, calculado uma vez só
  const custoPorProduto = new Map<string, number>();
  for (const produto of produtos) {
    if (!produto.receita_id) continue;
    const receita = receitas.find((r) => r.id === produto.receita_id);
    if (!receita) continue;
    const { custoPorCookie } = calcularCustoReceita(
      receita,
      receitaInsumos,
      insumos
    );
    if (custoPorCookie != null) custoPorProduto.set(produto.id, custoPorCookie);
  }

  const varejoDoMes = pedidos.map(p => ({
    id: p.id, data: p.data_pedido, encomenda: false, ...calcularMargemPedido(p),
  }));
  // Só o que foi vendido entra no acerto. A sobra descartada já aparece nas perdas.
  const encomendasDoMes = acertosDoMes.flatMap(a => !a.pedidos || a.pedidos.status === "cancelado" ? [] : [{
    id: a.pedido_id, data: a.data, encomenda: true, ...calcularMargemPedido(a.pedidos, a),
  }]);
  const margens = [...varejoDoMes, ...encomendasDoMes].sort((a, b) => b.data.localeCompare(a.data));
  for (const { data, vendas, margem } of margens) {
    const linha = meses.get(mesDe(data));
    if (!linha) continue;
    linha.vendas += vendas;
    linha.lucro = linha.lucro == null || margem == null ? null : linha.lucro + margem;
  }
  const varejo = resumirMargens(varejoDoMes);
  const encomenda = resumirMargens(encomendasDoMes);
  const total = resumirMargens(margens);

  // A mesma caixa pode ocupar várias linhas do pedido, uma para cada combinação.
  // O preço e o custo são os da venda, inclusive para produtos fora do cardápio.
  const nomes = new Map(produtos.map(p => [p.id, p.nome]));
  const porProduto = new Map<string, ResumoFinanceiro["itensVarejo"][number]>();
  for (const pedido of pedidos) {
    const custos = new Map(pedido.pedido_custos_receita.map(c => [c.produto_id, c.custo_unitario]));
    for (const item of pedido.pedido_itens) {
      const { produto_id, quantidade, preco_unitario } = item;
      const linha = porProduto.get(produto_id) ?? {
        produtoId: produto_id, nome: nomes.get(produto_id) ?? "Produto", quantidade: 0, valorBruto: 0, unidadesSemCusto: 0,
      };
      linha.quantidade += quantidade;
      linha.valorBruto += quantidade * Math.round(preco_unitario * 100);
      if (custoItem(item, custos) == null) linha.unidadesSemCusto += quantidade;
      porProduto.set(produto_id, linha);
    }
  }
  const itensVarejo = Array.from(porProduto.values(), item => ({ ...item, valorBruto: item.valorBruto / 100 }))
    .sort((a, b) => b.valorBruto - a.valorBruto || a.nome.localeCompare(b.nome, "pt-BR"));

  // todas as encomendas não canceladas sem acerto ainda — programada,
  // atrasada ou entregue. temAcertoRegistrado trata o embed vindo como
  // objeto, array ou null (ver comentário na função)
  const encomendasSemAcerto = encomendas.filter(
    (p) => !temAcertoRegistrado(p.encomenda_acertos)
  );

  // "a receber" é só a fatia já entregue — saldo em aberto de verdade,
  // mesmo critério que sempre teve
  const pendentesSemAcerto = encomendasSemAcerto.filter(
    (p) => p.status === "entregue"
  );
  const aReceber = {
    valor: pendentesSemAcerto.reduce((s, p) => s + Number(p.valor_total), 0),
    pedidos: pendentesSemAcerto.length,
  };

  const abertas = resumirMargens(encomendasSemAcerto.map(p => calcularMargemPedido(p)));

  // um custo recorrente pode contribuir com pedaços de mais de uma parcela
  // se o período cruzar a virada do mês — cada pedaço rateado vira uma linha

  const custos = custosMensais.flatMap((c) =>
    parcelaNoPeriodo(c, periodo).map((f) => ({
      id: c.id,
      mes: f.mes,
      encerradoEm: c.encerrado_em?.slice(0, 7) ?? null,
      descricao: c.descricao,
      valor: Number(c.valor) * f.fracaoDias,
      valorIntegral: Number(c.valor),
      unidades_maquinario: c.unidades_maquinario,
      tipo: c.tipo,
      parcela: { numero: f.numero, total: f.total },
      fracaoDias: f.fracaoDias,
      herdado: f.mes !== c.competencia.slice(0, 7),
    }))
  );

  let custosFixos = 0;
  for (const custo of custos) {
    custosFixos += custo.valor;
    const linha = meses.get(custo.mes);
    if (linha?.lucro != null) linha.lucro -= custo.valor;
  }

  // usa o custo congelado na perda, não o custo de receita de hoje — a perda
  // aconteceu com o preço de insumo daquele momento
  let perdas = 0;
  let cookiesPerdidos = 0;
  for (const perda of perdasDoMes) {
    const custo = Number(perda.custo_unitario) * perda.quantidade;
    perdas += custo;
    cookiesPerdidos += perda.quantidade;
    const linha = meses.get(mesDe(perda.data));
    if (linha?.lucro != null) linha.lucro -= custo;
  }

  const lucro = total.lucroBruto == null ? null : total.lucroBruto - custosFixos - perdas;
  const faturamentoEstimado = total.vendas + abertas.vendas;
  const lucroEstimado = lucro == null || abertas.lucroBruto == null ? null : lucro + abertas.lucroBruto;

  // Só cookies: a box não tem estoque próprio, ela é composta na hora do
  // pedido a partir dos cookies. Somá-la contaria o mesmo cookie duas vezes.
  const cookiesEmEstoque = produtos.filter(
    (p) => p.tipo_produto === "cookie"
  );

  const estoque = cookiesEmEstoque.reduce<ResumoFinanceiro["estoque"]>(
    (acc, p) => {
      const qtd = Number(p.qtd_estoque) || 0;
      const custo = qtd ? custoPorProduto.get(p.id) : 0;
      return {
        cookies: acc.cookies + qtd,
        custo: acc.custo == null || custo == null ? null : acc.custo + custo * qtd,
        venda: acc.venda + Number(p.preco) * qtd,
      };
    },
    { cookies: 0, custo: 0, venda: 0 }
  );

  const resumo: ResumoFinanceiro = {
    ...total,
    itensVarejo,
    encomendasAbertas: encomendasSemAcerto.length,
    varejo,
    encomenda,
    aReceber,
    faturamentoEstimado,
    lucroEstimado,
    cookiesProduzidos,
    comprasDeInsumo,
    custosFixos,
    perdas,
    cookiesPerdidos,
    lucro,
    estoque,
    custos,
  };
  return {
    resumo,
    margens,
    meses: Array.from(meses.values()),
    perdas: perdasDoMes.sort((a, b) => b.data.localeCompare(a.data)),
    produtos: cookiesEmEstoque.filter(p => !p.codigo_natal).map(({ id, nome, qtd_estoque }) => ({ id, nome, qtd_estoque })),
  };
}
