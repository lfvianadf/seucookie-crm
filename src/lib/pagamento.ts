export const FORMAS_PAGAMENTO = {
  pix: "Pix",
  dinheiro: "Dinheiro",
  credito: "Cartão de crédito",
  debito: "Cartão de débito",
  link_cartao: "Cartão por link",
  transferencia: "Transferência bancária",
  ifood: "Repasse do iFood",
};

export type FormaPagamento = keyof typeof FORMAS_PAGAMENTO;

export const camposRecebimento = "status,pagamento_recebido,forma_pagamento,desconto,valor_total,valor_liquido_recebido,updated_at,link_cartao_enviado_em";

export function totalComDesconto(valor: number, desconto: number) {
  return (Math.round(valor * 100) - Math.round(desconto * 100)) / 100;
}

export function precisaConfirmarEntrega(pedido: {
  valor_total: number;
  valor_liquido_recebido: number | null;
  pagamento_recebido: boolean | null;
  forma_pagamento: FormaPagamento | null;
}) {
  return (pedido.valor_liquido_recebido ?? pedido.valor_total) > 0
    && (!pedido.pagamento_recebido || !pedido.forma_pagamento);
}
