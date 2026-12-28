import type { Database, ProdutoCanal, SugestaoFinalizacao } from "./types/database";
import type { CustosPedido } from "./embalagens";

export type FinalizacaoDisponivel = Pick<Database["public"]["Tables"]["insumos"]["Row"],
  "id" | "nome" | "unidade_base" | "estoque_atual">;

type Item = {
  produto_id: string;
  quantidade: number;
  produtos: { nome: string; canal?: ProdutoCanal } | null;
  pedido_item_composicao: { cookie_produto_id: string; quantidade: number }[];
};

export function sugerirFinalizacoes(itens: Item[], custos: CustosPedido["pedido_custos_receita"]) {
  const totais = new Map<string, SugestaoFinalizacao>();
  function somar(produto: string, cookies: number) {
    const ficha = custos.find(c => c.produto_id === produto);
    for (const uso of ficha?.sugestoes_finalizacao ?? []) {
      const anterior = totais.get(uso.insumo_id)?.quantidade ?? 0;
      totais.set(uso.insumo_id, { ...uso, quantidade: anterior + uso.quantidade * cookies });
    }
  }
  for (const item of itens) {
    if (item.produtos?.canal === "encomenda" || /\brepasse\b/i.test(item.produtos?.nome ?? "")) continue;
    // A composição já soma os cookies de todas as caixas da mesma linha.
    if (item.pedido_item_composicao.length) {
      for (const sabor of item.pedido_item_composicao) somar(sabor.cookie_produto_id, sabor.quantidade);
    } else somar(item.produto_id, item.quantidade);
  }
  return Array.from(totais.values());
}

export function lerQuantidadeFinalizacao(texto: string) {
  if (!/^\d{0,9}([.,]\d{1,3})?$/.test(texto.trim())) return null;
  return Number(texto.replace(",", ".")) || null;
}
