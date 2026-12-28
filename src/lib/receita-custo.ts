import type { CategoriaInsumo, EtapaReceita, UnidadeBase } from "@/lib/types/database";

export const ETAPA_RECEITA = {
  producao: "Massa",
  recheio: "Recheio",
  finalizacao: "Finalização",
} satisfies Record<EtapaReceita, string>;

export function etapaPadrao(categoria?: CategoriaInsumo): EtapaReceita {
  return categoria === "topping" ? "finalizacao" : "producao";
}

type Insumo = {
  id: string;
  nome: string;
  unidade_base: UnidadeBase;
  categoria?: CategoriaInsumo;
  arquivado?: boolean;
  custo_medio_por_unidade: number;
  estoque_atual: number;
};

type ReceitaInsumo = {
  receita_id?: string;
  insumo_id: string;
  quantidade: number;
  etapa?: EtapaReceita;
};

type Receita = {
  id?: string;
  rendimento_cookies: number;
};

export function calcularCustoPrecificacao(custo: number | null) {
  return custo != null && Number.isFinite(custo) && custo > 0 ? custo * 1.10 : null;
}

export function calcularCustoReceita(
  receita: Receita,
  receitaInsumos: ReceitaInsumo[],
  insumos: Insumo[]
) {
  const rendimento = receita.rendimento_cookies;
  const consumoBase = new Map<string, number>();
  const itens = receitaInsumos.filter(ri => ri.receita_id === receita.id).map(ri => {
    const insumo = insumos.find(i => i.id === ri.insumo_id);
    const etapa = ri.etapa ?? etapaPadrao(insumo?.categoria);
    const quantidade = Number(ri.quantidade);
    // Como no FIFO, massa e recheio podem usar o mesmo insumo.
    if (etapa !== "finalizacao") consumoBase.set(ri.insumo_id, (consumoBase.get(ri.insumo_id) ?? 0) + quantidade);
    // A média é por kg/L/un e a ficha usa g/ml/un.
    const medio = Number(insumo?.custo_medio_por_unidade);
    const custoUnitario = medio > 0 && Number.isFinite(medio) ? medio : null;
    const custo = quantidade * medio / (insumo?.unidade_base === "un" ? 1 : 1000);
    const custoNaReceita = Number.isFinite(custo) && custo > 0 ? custo : null;
    const estoqueAtual = Number(insumo?.estoque_atual ?? 0);
    const receitasPossiveis = !insumo || insumo.arquivado || !(quantidade > 0) ? 0 : estoqueAtual / quantidade;
    return {
      insumoId: ri.insumo_id, nome: insumo?.nome ?? "Insumo indisponível", unidadeBase: insumo?.unidade_base,
      etapa, quantidade, custoUnitario, custoNaReceita, estoqueAtual, receitasPossiveis,
      custoPorCookie: custoNaReceita != null && rendimento > 0 ? custoNaReceita / rendimento : null,
    };
  });

  function custos(linhas: typeof itens) {
    const custoReceita = linhas.length && linhas.every(i => i.custoNaReceita != null)
      ? linhas.reduce((s, i) => s + i.custoNaReceita!, 0) : null;
    const custoPorCookie = custoReceita != null && rendimento > 0 ? custoReceita / rendimento : null;
    return { custoReceita, custoPorCookie };
  }

  const producao = itens.filter(i => i.etapa !== "finalizacao");
  const massa = producao.filter(i => i.etapa === "producao");
  const recheios = producao.filter(i => i.etapa === "recheio");
  const finalizacoes = itens.filter(i => i.etapa === "finalizacao");
  for (const item of producao) {
    if (item.receitasPossiveis > 0) item.receitasPossiveis = item.estoqueAtual / consumoBase.get(item.insumoId)!;
  }
  const base = custos(producao);
  const finalizacao = finalizacoes.length ? custos(finalizacoes) : null;
  const total = producao.length ? custos(itens) : base;
  const gargalo = producao.reduce<typeof itens[number] | null>(
    (limite, i) => !limite || i.receitasPossiveis < limite.receitasPossiveis ? i : limite, null
  );
  const detalhamento = itens.map(i => ({
    ...i, ehGargalo: i === gargalo,
    fatiaDoCusto: total.custoReceita && i.custoNaReceita ? i.custoNaReceita / total.custoReceita : null,
  })).sort((a, b) => (b.custoNaReceita ?? 0) - (a.custoNaReceita ?? 0));

  return {
    ...base, massa: massa.length ? custos(massa) : null, recheio: recheios.length ? custos(recheios) : null,
    finalizacao, total,
    cookiesPossiveis: gargalo ? Math.max(0, Math.floor(gargalo.receitasPossiveis * rendimento)) : 0,
    gargaloInsumoId: gargalo?.insumoId ?? null,
    detalhamento,
  };
}

export type CustoReceita = ReturnType<typeof calcularCustoReceita>;
