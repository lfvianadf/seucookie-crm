export type EmbalagemDisponivel = {
  id: string;
  nome: string;
  estoque_atual: number;
  custo_medio_por_unidade: number;
};

export type ConsumoEmbalagem = {
  insumo_id: string;
  nome: string;
  quantidade: number;
  preco_unitario: number;
};

export function custoEmbalagens(consumos: Pick<ConsumoEmbalagem, "quantidade" | "preco_unitario">[]) {
  return consumos.reduce((soma, consumo) => soma + consumo.quantidade * consumo.preco_unitario, 0);
}

export function listaEmbalagens(quantidades: Record<string, number>) {
  return Object.entries(quantidades)
    .filter(([, qtd]) => qtd > 0)
    .map(([insumo_id, quantidade]) => ({ insumo_id, quantidade }));
}
