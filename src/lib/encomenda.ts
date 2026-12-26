import type { PedidoTipoVenda, ProdutoCanal } from "@/lib/types/database";
import type { BadgeTone } from "@/components/ui/badge";

export const TIPO_VENDA_LABEL: Record<PedidoTipoVenda, string> = {
  varejo: "Varejo",
  encomenda: "Encomenda",
};

// Ordem em que os grupos de canal aparecem no Cardápio.
export const CANAL_ORDEM: ProdutoCanal[] = ["varejo", "ambos", "encomenda"];

export const CANAL_LABEL: Record<ProdutoCanal, string> = {
  varejo: "Varejo",
  ambos: "Varejo e encomenda",
  encomenda: "Encomenda",
};

// Só aparece no seletor de cadastro do produto, pra ajudar a decidir.
export const CANAL_HINT: Record<ProdutoCanal, string> = {
  varejo: "Venda pelo site ou no balcão.",
  ambos: "O mesmo preço vale para os dois canais.",
  encomenda: "Exclusivo para encomendas, fora do site.",
};

export function agruparPorCanal<T extends { canal: ProdutoCanal }>(
  itens: T[]
) {
  return CANAL_ORDEM.map((canal) => ({
    canal,
    label: CANAL_LABEL[canal],
    itens: itens.filter((item) => item.canal === canal),
  })).filter((grupo) => grupo.itens.length > 0);
}

/** Um produto de encomenda serve pedidos de encomenda; 'ambos' serve os dois. */
export function produtoValeNoTipoVenda(
  canal: ProdutoCanal,
  tipoVenda: PedidoTipoVenda
) {
  return canal === tipoVenda || canal === "ambos";
}

/**
 * O embed `encomenda_acertos(id)` do PostgREST é 1:1 (índice único em
 * pedido_id), então o schema cache normalmente tipa como objeto único.
 * Mas quando o cache ainda não reconheceu a constraint de unicidade — ou
 * simplesmente não há relação — ele volta como array vazio `[]`, não
 * `null`. `!![]` é `true` em JS, então checar `!!campo` direto faz um
 * pedido SEM acerto passar como "tem acerto". Esta função aceita os três
 * formatos possíveis e nunca erra pro lado otimista.
 */
export function temAcertoRegistrado(
  valor: { id: string } | { id: string }[] | null | undefined
): boolean {
  if (!valor) return false;
  if (Array.isArray(valor)) return valor.length > 0;
  return true;
}

export type SituacaoEncomenda =
  | "agendada"
  | "atrasada"
  | "entregue_pendente"
  | "acertada"
  | "cancelada";

export const SITUACAO_ENCOMENDA_LABEL: Record<SituacaoEncomenda, string> = {
  agendada: "Agendada",
  atrasada: "Atrasada",
  entregue_pendente: "Aguardando acerto",
  acertada: "Acertada",
  cancelada: "Cancelada",
};

export const SITUACAO_ENCOMENDA_TONE: Record<SituacaoEncomenda, BadgeTone> = {
  agendada: "neutral",
  atrasada: "erro",
  entregue_pendente: "atencao",
  acertada: "salvia",
  cancelada: "neutral",
};

export function situacaoEncomenda(pedido: {
  status: string;
  entrega: string | null;
  acerto: { valor_recebido: number } | null;
}, hoje: string): SituacaoEncomenda {
  if (pedido.status === "cancelado") return "cancelada";
  if (pedido.acerto) return "acertada";
  if (pedido.status === "entregue") return "entregue_pendente";
  return pedido.entrega && pedido.entrega < hoje ? "atrasada" : "agendada";
}

export function resumirEncomendas(lista: {
  situacao: SituacaoEncomenda;
  valor_total: number;
  acerto: { valor_recebido: number } | null;
}[]) {
  const quantidades = { agendada: 0, atrasada: 0, entregue_pendente: 0, acertada: 0, cancelada: 0 };
  let entregar = 0, receber = 0, recebido = 0;
  for (const e of lista) {
    quantidades[e.situacao]++;
    if (e.situacao === "cancelada") continue;
    if (e.acerto) recebido += Number(e.acerto.valor_recebido);
    else if (e.situacao === "entregue_pendente") receber += Number(e.valor_total);
    else entregar += Number(e.valor_total);
  }
  return { quantidades, entregar, receber, recebido };
}
