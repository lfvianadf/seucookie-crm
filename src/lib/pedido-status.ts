import { formatarMoeda } from "./formatacao";
import type { PedidoStatus } from "@/lib/types/database";
import type { BadgeTone } from "@/components/ui/badge";

export const STATUS_ORDEM: PedidoStatus[] = [
  "novo",
  "em_producao",
  "pronto",
  "saiu_entrega",
  "entregue",
  "cancelado",
];

export const STATUS_LABEL: Record<PedidoStatus, string> = {
  novo: "Recebido",
  em_producao: "Em produção",
  pronto: "Pedido pronto",
  saiu_entrega: "Rota de entrega",
  entregue: "Pedido entregue",
  cancelado: "Cancelado",
};

export const STATUS_TONE: Record<PedidoStatus, BadgeTone> = {
  novo: "neutral",
  em_producao: "atencao",
  pronto: "salvia",
  saiu_entrega: "atencao",
  entregue: "salvia",
  cancelado: "erro",
};

export const STATUS_SELECT_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-berinjela-50 text-neutro-700",
  salvia: "bg-salvia-bg text-salvia-text",
  atencao: "bg-atencao-bg text-atencao-text",
  erro: "bg-erro-bg text-erro-text",
};

export function confirmarMudanca(
  pedido: {
    status: PedidoStatus;
    pagamento_recebido: boolean | null;
    desconto: number;
    valor_total: number;
    valor_liquido_recebido: number | null;
    pedido_finalizacoes: unknown[];
  },
  status: PedidoStatus,
) {
  const avisoDesconto = status === "cancelado" && pedido.desconto > 0
    ? `O desconto de ${formatarMoeda(pedido.desconto)} será removido. ` : "";
  if (status === "cancelado" && pedido.pedido_finalizacoes.length) {
    const estorno = pedido.pagamento_recebido && pedido.status === "entregue"
      ? formatarMoeda(pedido.valor_liquido_recebido ?? pedido.valor_total) + " serão estornados do caixa. "
      : pedido.pagamento_recebido ? "O pagamento será desmarcado. " : "";
    return {
      titulo: "Cancelar este pedido?",
      texto: estorno + avisoDesconto + "Os cookies e as embalagens voltam ao estoque. As finalizações já usadas continuam baixadas.",
      botao: "Cancelar pedido",
      destrutiva: true,
    };
  }
  if (!pedido.pagamento_recebido || (pedido.status !== "entregue" && status !== "cancelado")) return;
  const valor = formatarMoeda(pedido.valor_liquido_recebido ?? pedido.valor_total);
  return {
    titulo: status === "cancelado" ? "Cancelar o pedido pago?" : "Reabrir o pedido pago?",
    texto: (pedido.status === "entregue" ? valor + " serão estornados do caixa. " : "")
      + (status === "cancelado" ? avisoDesconto + "O pagamento será desmarcado e o estoque será devolvido."
        : "O pagamento continua confirmado e volta ao caixa quando o pedido for entregue de novo."),
    botao: status === "cancelado" ? "Cancelar pedido" : "Reabrir pedido",
    destrutiva: true,
  };
}
