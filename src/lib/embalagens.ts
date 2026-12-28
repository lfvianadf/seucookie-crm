import type { Database, ProdutoCanal, TipoProduto } from "@/lib/types/database";

export type EmbalagemDisponivel = {
  id: string;
  nome: string;
  estoque_atual: number;
  custo_medio_por_unidade: number;
  insumo_lotes: { quantidade_restante: number; preco_unitario: number }[];
};

export type ConsumoEmbalagem = {
  id: number;
  insumo_id: string;
  nome: string;
  quantidade: number;
  preco_unitario: number;
};

export type RevisaoEmbalagens = {
  revisao: number;
  criado_em: string;
  depois: ConsumoEmbalagem[];
};

type Tabelas = Database["public"]["Tables"];
export type CustosPedido = {
  pedido_custos_receita: Omit<Tabelas["pedido_custos_receita"]["Row"], "pedido_id">[];
  pedido_embalagens: ConsumoEmbalagem[];
  pedido_embalagens_historico: RevisaoEmbalagens[];
  pedido_finalizacoes: Pick<Tabelas["pedido_finalizacoes"]["Row"], "id" | "insumo_id" | "nome" | "unidade_base" | "quantidade" | "preco_unitario">[];
  pedido_finalizacoes_historico: Pick<Tabelas["pedido_finalizacoes_historico"]["Row"], "revisao" | "criado_em" | "depois">[];
};

export type LinhaEmbalagem = {
  insumo_id: string;
  quantidade: number;
  sugestao?: string;
};

type ItemSugestao = {
  produtos: { nome: string; tipo_produto: TipoProduto; canal?: ProdutoCanal; codigo_natal?: string | null } | null;
  quantidade: number;
  pedido_item_composicao: { quantidade: number }[];
};

export function listaEmbalagens(quantidades: Record<string, number>) {
  return Object.entries(quantidades)
    .filter(([, qtd]) => qtd > 0)
    .map(([insumo_id, quantidade]) => ({ insumo_id, quantidade }));
}

function nomeSku(nome: string) {
  return nome.toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim().replace(/^adesivos\b/, "adesivo");
}

function sacola(nome: string) {
  return nome.match(/^sacola (?:kraft )?([pm])\b/)?.[1];
}

function potinho(nome: string) {
  return nome === "caixinha 1 cookie" || /^potinho\b/.test(nome);
}

function referencia(nome: string) {
  const sku = nomeSku(nome);
  if (/^adesivo\b/.test(sku)) return 0.35;
  if (potinho(sku)) return 0.44;
  const tamanho = sacola(sku);
  return tamanho === "p" ? 1.40 : tamanho === "m" ? 1.55 : null;
}

export function sugerirEmbalagens(itens: ItemSugestao[], opcoes: EmbalagemDisponivel[]) {
  const linhas: LinhaEmbalagem[] = [];
  let avulsos = 0;
  function adicionar(opcao: EmbalagemDisponivel | undefined, quantidade: number, sugestao: string) {
    const anterior = linhas.find(l => opcao ? l.insumo_id === opcao.id : !l.insumo_id && l.sugestao === sugestao);
    if (anterior) anterior.quantidade += quantidade;
    else linhas.push({ insumo_id: opcao?.id ?? "", quantidade, sugestao });
  }

  const generico = opcoes.find(o => nomeSku(o.nome) === "adesivo seu cookie");
  for (const { produtos, quantidade, pedido_item_composicao } of itens) {
    if (produtos?.tipo_produto !== "cookie" || produtos.canal === "encomenda" ||
        produtos.codigo_natal || pedido_item_composicao.length || /\b(repasse|combo)\b/i.test(produtos.nome)) continue;
    avulsos += quantidade;
    const sabor = nomeSku(produtos.nome);
    const adesivo = opcoes.find(o => nomeSku(o.nome) === "adesivo " + sabor)
      ?? opcoes.find(o => nomeSku(o.nome) === "adesivo " + sabor.split(" ")[0]);
    adicionar(adesivo ?? generico, quantidade, "Adesivo");
  }
  if (avulsos) {
    adicionar(opcoes.find(o => nomeSku(o.nome) === "caixinha 1 cookie") ?? opcoes.find(o => potinho(nomeSku(o.nome))), avulsos, "Potinho");
    if (avulsos <= 5) {
      const tamanho = avulsos <= 2 ? "p" : "m";
      adicionar(opcoes.find(o => sacola(nomeSku(o.nome)) === tamanho), 1, "Sacola " + tamanho.toUpperCase());
    }
  }
  return { linhas, avulsos };
}

export function agruparEmbalagens(consumos: ConsumoEmbalagem[]) {
  const totais: Record<string, number> = {};
  for (const c of consumos) totais[c.insumo_id] = (totais[c.insumo_id] ?? 0) + c.quantidade;
  return listaEmbalagens(totais);
}

export function estadoEmbalagem(pedido: {
  status: string;
  pedido_embalagens: { quantidade: number }[];
  pedido_embalagens_historico: { revisao: number }[];
}) {
  const revisao = Math.max(0, ...pedido.pedido_embalagens_historico.map(h => h.revisao));
  // Pode haver retiradas anteriores à criação do histórico.
  const estado = pedido.pedido_embalagens.length ? pedido.status === "cancelado" ? "devolvidas" : "confirmada"
    : revisao ? "sem_embalagem" : "pendente";
  return { estado, revisao };
}

export function trocarEmbalagem(linhas: LinhaEmbalagem[], indice: number, sku: string) {
  const repetida = linhas.findIndex(l => l.insumo_id === sku);
  if (repetida === indice) return linhas;
  const quantidade = linhas[indice].quantidade + (linhas[repetida]?.quantidade ?? 0);
  return linhas.map((l, i) => i === indice ? { insumo_id: sku, quantidade } : l)
    .filter((_, i) => i !== repetida);
}

// Uma redução devolve as retiradas mais recentes. Só o acréscimo usa os lotes de hoje.
export function preverEmbalagem(linha: LinhaEmbalagem, opcoes: EmbalagemDisponivel[], consumos: ConsumoEmbalagem[]) {
  const opcao = opcoes.find(o => o.id === linha.insumo_id);
  const anteriores = consumos.filter(c => c.insumo_id === linha.insumo_id).sort((a, b) => a.id - b.id);
  const nome = opcao?.nome ?? anteriores[0]?.nome ?? linha.sugestao ?? "Embalagem";
  if (!Number.isSafeInteger(linha.quantidade) || linha.quantidade < 1 || linha.quantidade > 2147483647) {
    return { nome, custo: null, aviso: "Quantidade inválida", estimado: false };
  }
  let restante = linha.quantidade;
  let custo: number | null = 0;
  let aviso = "";
  let estimado = false;
  function somar(qtd: number, preco: number | undefined) {
    const usada = Math.min(qtd, restante);
    if (usada <= 0) return;
    const valor = preco && preco > 0 ? preco : referencia(nome);
    if (!preco || preco <= 0) {
      aviso = "Custo pendente";
      estimado = true;
    }
    custo = valor == null || custo == null ? null : custo + usada * valor;
    restante -= usada;
  }
  for (const c of anteriores) somar(c.quantidade, c.preco_unitario);
  for (const lote of opcao?.insumo_lotes ?? []) somar(lote.quantidade_restante, lote.preco_unitario);
  if (restante > 0) {
    estimado = true;
    somar(restante, opcao?.custo_medio_por_unidade);
    aviso = !linha.insumo_id ? "Escolha o item" : !opcao ? "Item inativo"
      : "Saldo insuficiente" + (aviso ? " · " + aviso : "");
  }
  return { nome, custo, aviso, estimado };
}

export function preverEmbalagens(linhas: LinhaEmbalagem[], opcoes: EmbalagemDisponivel[], consumos: ConsumoEmbalagem[] = []) {
  const previsoes = linhas.map(l => preverEmbalagem(l, opcoes, consumos));
  const custo = previsoes.length ? previsoes.reduce<number | null>((soma, p) =>
    soma == null || p.custo == null ? null : soma + p.custo, 0) : null;
  return { previsoes, custo, pendencia: previsoes.find(p => p.aviso) };
}
