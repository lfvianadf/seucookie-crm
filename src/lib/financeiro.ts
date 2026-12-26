import { createClient } from "@/lib/supabase/server";
import { custoEmbalagens } from "@/lib/embalagens";
import { instanteProducao, mesDe, mesesInterceptados, parcelaNoPeriodo, type Periodo } from "@/lib/competencia";
import { calcularCustoReceita } from "@/lib/receita-custo";
import { temAcertoRegistrado } from "@/lib/encomenda";
import type { TipoCusto } from "@/lib/types/database";

export type ResumoCanal = {
  vendas: number;
  custoDosVendidos: number;
  /** vendas − custoDosVendidos, em R$ — mesma coisa que margemBruta, só que em valor */
  lucroBruto: number;
  margemBruta: number;
  pedidos: number;
};

export type ResumoFinanceiro = {
  /** varejo.vendas + encomenda.vendas — mantido pra não quebrar OKRs */
  vendas: number;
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
  lucroEstimado: number;
  pedidos: number;
  cookiesProduzidos: number;
  /** custo de receita dos produtos vendidos no mês (varejo + encomenda) */
  custoDosVendidos: number;
  /** dinheiro que saiu comprando insumo no mês (lotes lançados) */
  comprasDeInsumo: number;
  custosFixos: number;
  /** custo de produção do que se perdeu no mês */
  perdas: number;
  cookiesPerdidos: number;
  /** vendas − custo dos vendidos − custos fixos − perdas */
  lucro: number;
  /**
   * Estoque parado de cookies, AGORA — não é do mês selecionado como o
   * resto. O que está na prateleira é o que está, independente de qual mês
   * você esteja olhando.
   */
  estoque: {
    cookies: number;
    /** quanto custou produzir o que está parado */
    custo: number;
    /** quanto entra se vender tudo pelo preço de tabela */
    venda: number;
  };
  margemBruta: number;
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

// Um ano pode ultrapassar o limite de linhas de uma resposta do PostgREST.
// A ordem por id desempata registros da mesma data.
async function todas<T>(consulta: {
  range(inicio: number, fim: number): PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
}) {
  const data: T[] = [];
  const tamanho = 500;
  while (true) {
    const pagina = await consulta.range(data.length, data.length + tamanho - 1);
    if (pagina.error) throw new Error(pagina.error.message);
    data.push(...(pagina.data ?? []));
    if (pagina.data?.length !== tamanho) return data;
  }
}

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
 * somam: `custoDosVendidos` é a margem real de cada venda (custo de receita
 * do que saiu), enquanto `comprasDeInsumo` é o caixa (o que você gastou
 * repondo estoque). Um mês em que você estoca muito tem compras altas sem
 * que a margem tenha piorado.
 *
 * O lucro usa o custo dos vendidos, não as compras — senão o resultado
 * oscilaria conforme o calendário de idas ao mercado.
 */
export async function carregarFinanceiro(periodo: Periodo) {
  const supabase = await createClient();
  const { inicio, fim } = periodo;

  const [
    pedidos, acertosDoMes, pendentes, producoes, lotes, perdasDoMes,
    custosMensais, produtos, receitas, receitaInsumos, insumos,
  ] = await Promise.all([
    // varejo continua por data_pedido; encomenda vem das outras duas
    // queries (acerto do mês, e o saldo pendente sem filtro de mês)
    todas(supabase
      .from("pedidos")
      .select(
        "id, data_pedido, valor_total, valor_liquido_recebido, status, tipo_venda, pedido_itens(produto_id, quantidade, preco_unitario), pedido_custos_receita(produto_id, custo_unitario), pedido_embalagens(quantidade, preco_unitario)"
      )
      .eq("tipo_venda", "varejo")
      .neq("status", "cancelado")
      .gte("data_pedido", inicio.toISOString())
      .lt("data_pedido", fim.toISOString()).order("id")),
    todas(supabase
      .from("encomenda_acertos")
      .select(
        "id, data, valor_recebido, pedido_id, pedidos!inner(status, pedido_custos_receita(produto_id, custo_unitario), pedido_embalagens(quantidade, preco_unitario)), encomenda_acerto_itens(produto_id, qtd_entregue, qtd_sobra)"
      )
      .neq("pedidos.status", "cancelado")
      .gte("data", inicio.toISOString())
      .lt("data", fim.toISOString()).order("id")),
    // toda encomenda não cancelada sem acerto ainda — programada, atrasada
    // ou já entregue —, sem filtro de mês. Usada tanto pro "a receber"
    // (só entregue) quanto pro "faturamento estimado" (todas)
    todas(supabase
      .from("pedidos")
      .select(
        "id, valor_total, status, encomenda_acertos(id), pedido_itens(produto_id, quantidade), pedido_custos_receita(produto_id, custo_unitario), pedido_embalagens(quantidade, preco_unitario)"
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
    todas(supabase.from("receita_insumos").select("*").order("receita_id").order("insumo_id")),
    todas(supabase.from("insumos").select("*").order("id")),
  ]);
  const meses = new Map(mesesInterceptados(periodo).map(({ mes }) =>
    [mes, { mes, vendas: 0, pedidos: 0, cookiesProduzidos: 0, lucro: 0 }]
  ));

  function somarVenda(data: string, valor: number, custo: number) {
    const linha = meses.get(mesDe(data));
    if (!linha) return;
    linha.vendas += valor;
    linha.pedidos++;
    linha.lucro += valor - custo;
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
    custoPorProduto.set(produto.id, custoPorCookie);
  }

  function custoDoPedido(pedido: (typeof pedidos)[number] | (typeof pendentes)[number]) {
    const custos = new Map(pedido.pedido_custos_receita.map((c) => [c.produto_id, c.custo_unitario]));
    return pedido.pedido_itens.reduce(
      (s, item) => s + (custos.get(item.produto_id) ?? 0) * item.quantidade,
      custoEmbalagens(pedido.pedido_embalagens)
    );
  }

  function montarResumoCanal(lista: typeof pedidos): ResumoCanal {
    // iFood cobra comissão/taxa — quando o valor líquido de fato recebido
    // está registrado, ele conta em vez do valor cheio do pedido
    let canalVendas = 0;
    let canalCusto = 0;
    for (const pedido of lista) {
      const valor = Number(pedido.valor_liquido_recebido ?? pedido.valor_total);
      const custo = custoDoPedido(pedido);
      somarVenda(pedido.data_pedido, valor, custo);
      canalVendas += valor;
      canalCusto += custo;
    }
    return {
      vendas: canalVendas,
      custoDosVendidos: canalCusto,
      lucroBruto: canalVendas - canalCusto,
      margemBruta:
        canalVendas > 0 ? ((canalVendas - canalCusto) / canalVendas) * 100 : 0,
      pedidos: lista.length,
    };
  }

  const varejo = montarResumoCanal(pedidos);

  // A mesma caixa pode ocupar várias linhas do pedido, uma para cada combinação.
  // O preço e o custo são os da venda, inclusive para produtos fora do cardápio.
  const nomes = new Map(produtos.map(p => [p.id, p.nome]));
  const porProduto = new Map<string, ResumoFinanceiro["itensVarejo"][number]>();
  for (const pedido of pedidos) {
    const comCusto = new Set(pedido.pedido_custos_receita.filter(c => c.custo_unitario > 0).map(c => c.produto_id));
    for (const { produto_id, quantidade, preco_unitario } of pedido.pedido_itens) {
      const linha = porProduto.get(produto_id) ?? {
        produtoId: produto_id, nome: nomes.get(produto_id) ?? "Produto", quantidade: 0, valorBruto: 0, unidadesSemCusto: 0,
      };
      linha.quantidade += quantidade;
      linha.valorBruto += quantidade * Math.round(preco_unitario * 100);
      if (!comCusto.has(produto_id)) linha.unidadesSemCusto += quantidade;
      porProduto.set(produto_id, linha);
    }
  }
  const itensVarejo = Array.from(porProduto.values(), item => ({ ...item, valorBruto: item.valorBruto / 100 }))
    .sort((a, b) => b.valorBruto - a.valorBruto || a.nome.localeCompare(b.nome, "pt-BR"));

  // Encomenda vem dos ACERTOS do mês, não dos pedidos criados no mês — é a
  // competência do dinheiro. Custo usa (entregue - sobra): a sobra que
  // voltou ao estoque não é custo de venda, e a que virou perda já entra em
  // `perdas` separadamente — somar aqui contaria o prejuízo duas vezes.
  const acertosLista = acertosDoMes.filter((a) => a.pedidos?.status !== "cancelado");
  const encomenda: ResumoCanal = {
    vendas: acertosLista.reduce((s, a) => s + Number(a.valor_recebido), 0),
    custoDosVendidos: acertosLista.reduce((soma, acerto) => {
      const custos = new Map(acerto.pedidos?.pedido_custos_receita.map((c) => [c.produto_id, c.custo_unitario]));
      const custoAcerto = acerto.encomenda_acerto_itens.reduce(
        (s, item) =>
          s +
          (custos.get(item.produto_id) ?? 0) *
            Math.max(item.qtd_entregue - item.qtd_sobra, 0),
        custoEmbalagens(acerto.pedidos?.pedido_embalagens ?? [])
      );
      somarVenda(acerto.data, Number(acerto.valor_recebido), custoAcerto);
      return soma + custoAcerto;
    }, 0),
    lucroBruto: 0, // preenchido abaixo, depois de vendas/custo calculados
    margemBruta: 0,
    pedidos: acertosLista.length,
  };
  encomenda.lucroBruto = encomenda.vendas - encomenda.custoDosVendidos;
  encomenda.margemBruta =
    encomenda.vendas > 0
      ? ((encomenda.vendas - encomenda.custoDosVendidos) / encomenda.vendas) * 100
      : 0;

  // todas as encomendas não canceladas sem acerto ainda — programada,
  // atrasada ou entregue. temAcertoRegistrado trata o embed vindo como
  // objeto, array ou null (ver comentário na função)
  const encomendasSemAcerto = pendentes.filter(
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

  const vendas = varejo.vendas + encomenda.vendas;
  const custoDosVendidos = varejo.custoDosVendidos + encomenda.custoDosVendidos;

  // faturamento estimado: vendas já reconhecidas + TODA encomenda em aberto
  // (programada, atrasada ou entregue), pelo valor cheio do pedido — visão
  // geral de pipeline, não só o que já foi entregue
  const valorEncomendasSemAcerto = encomendasSemAcerto.reduce(
    (s, p) => s + Number(p.valor_total),
    0
  );
  const custoEncomendasSemAcerto = encomendasSemAcerto.reduce(
    (s, p) => s + custoDoPedido(p),
    0
  );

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
    if (linha) linha.lucro -= custo.valor;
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
    if (linha) linha.lucro -= custo;
  }

  const lucro = vendas - custoDosVendidos - custosFixos - perdas;

  const faturamentoEstimado = vendas + valorEncomendasSemAcerto;
  const lucroEstimado =
    faturamentoEstimado -
    (custoDosVendidos + custoEncomendasSemAcerto) -
    custosFixos -
    perdas;

  // Só cookies: a box não tem estoque próprio, ela é composta na hora do
  // pedido a partir dos cookies. Somá-la contaria o mesmo cookie duas vezes.
  const cookiesEmEstoque = produtos.filter(
    (p) => p.tipo_produto === "cookie"
  );

  const estoque = cookiesEmEstoque.reduce(
    (acc, p) => {
      const qtd = Number(p.qtd_estoque) || 0;
      return {
        cookies: acc.cookies + qtd,
        custo: acc.custo + (custoPorProduto.get(p.id) ?? 0) * qtd,
        venda: acc.venda + Number(p.preco) * qtd,
      };
    },
    { cookies: 0, custo: 0, venda: 0 }
  );

  const resumo: ResumoFinanceiro = {
    vendas,
    itensVarejo,
    encomendasAbertas: encomendasSemAcerto.length,
    varejo,
    encomenda,
    aReceber,
    faturamentoEstimado,
    lucroEstimado,
    pedidos: varejo.pedidos + encomenda.pedidos,
    cookiesProduzidos,
    custoDosVendidos,
    comprasDeInsumo,
    custosFixos,
    perdas,
    cookiesPerdidos,
    lucro,
    estoque,
    margemBruta: vendas > 0 ? ((vendas - custoDosVendidos) / vendas) * 100 : 0,
    custos,
  };
  return {
    resumo,
    meses: Array.from(meses.values()),
    perdas: perdasDoMes.sort((a, b) => b.data.localeCompare(a.data)),
    produtos: cookiesEmEstoque.filter(p => !p.codigo_natal).map(({ id, nome, qtd_estoque }) => ({ id, nome, qtd_estoque })),
  };
}
