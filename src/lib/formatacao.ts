import type { PedidoOrigem, PedidoStatus } from "@/lib/types/database";
import type { FormaPagamento } from "./pagamento";

const MOEDA_BR = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
});

export function formatarMoeda(valor: number | string) {
  return MOEDA_BR.format(Number(valor));
}

type ProdutoPedido = { quantidade: number; produtos: { nome: string } | null };
type ItemPedido = ProdutoPedido & {
  preco_unitario: number;
  pedido_item_composicao: ProdutoPedido[];
};

function descrever(produto: ProdutoPedido) {
  return `${produto.quantidade}x ${produto.produtos?.nome ?? "—"}`;
}

export function formatarItemPedido(item: ItemPedido) {
  const sabores = item.pedido_item_composicao.map(descrever).join(", ");
  return sabores ? `${descrever(item)} (${sabores})` : descrever(item);
}

function linhaWhatsApp(item: ItemPedido) {
  const subtotal = formatarMoeda(item.quantidade * item.preco_unitario);
  const sabores = item.pedido_item_composicao.map(descrever).join(", ");
  const linha = `• ${descrever(item)} — ${subtotal}`;
  return sabores ? `${linha}\n   _${sabores}_` : linha;
}

type Instrucao = {
  origem: PedidoOrigem; observacoes?: string | null; status?: PedidoStatus;
  pagamento_recebido?: boolean | null; link_cartao_enviado_em?: string | null;
  forma_pagamento?: FormaPagamento | null;
};

export function instrucaoOriginal(pedido: Instrucao) {
  if (pedido.origem !== "whatsapp" && pedido.origem !== "site") return;
  return pedido.observacoes?.match(/^WhatsApp · (.+)$/m)?.[1];
}

export function observacoesAtendimento(entrega: string, pagamento: string, observacoes: string) {
  const acordo = entrega && pagamento ? `WhatsApp · ${entrega} · ${pagamento}` : "";
  return [acordo,observacoes.trim()].filter(Boolean).join("\n");
}

export function instrucaoChat(pedido: Instrucao) {
  const instrucao = instrucaoOriginal(pedido);
  if (pedido.pagamento_recebido && pedido.forma_pagamento)
    return instrucao?.replace(/ · (Pix|Enviar link do cartão|Na retirada)$/, "");
  if (pedido.pagamento_recebido || pedido.status === "cancelado")
    return instrucao?.replace(/ · Enviar link do cartão$/, " · Cartão");
  if (pedido.link_cartao_enviado_em)
    return instrucao?.replace(/ · Enviar link do cartão$/, " · Link enviado");
  return instrucao;
}

export type PedidoParaWhatsApp = {
  observacoes?: string | null;
  desconto?: number;
  pagamento_recebido?: boolean | null;
  id: string;
  origem: PedidoOrigem;
  status: PedidoStatus;
  valor_total: number;
  pedido_itens: ItemPedido[];
};

export function mensagemPedidoWhatsApp(pedido: PedidoParaWhatsApp, nome: string) {
  const primeiroNome = nome.trim().split(/\s+/)[0];
  const oi = primeiroNome ? `Oi, ${primeiroNome}!` : "Oi!";
  const codigo = pedido.origem === "site" ? ` #${pedido.id.slice(0, 8)}` : "";
  const recebido = pedido.origem === "site" && pedido.status === "novo" && !instrucaoChat(pedido);
  const assunto = recebido
    ? `Recebemos seu pedido${codigo} pelo site.`
    : `Podemos falar sobre seu pedido${codigo}?`;

  return [
    `${oi} Aqui é do Seu Cookie. ${assunto}`,
    "",
    ...pedido.pedido_itens.map(linhaWhatsApp),
    "",
    ...(pedido.desconto ? [`Desconto: − ${formatarMoeda(pedido.desconto)}`] : []),
    `*Total* ${formatarMoeda(pedido.valor_total)}`,
    ...(recebido && !pedido.pagamento_recebido ? ["", "Vamos combinar o pagamento e a entrega ou retirada?"] : []),
  ].join("\n");
}

/** Aceita o formato brasileiro colado e o ponto decimal de teclados numéricos. */
export function lerMoeda(texto: string) {
  const valor = texto.trim().replace(/^R\$\s*/i, "");
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(valor)) {
    return Number(valor.replaceAll(".", "").replace(",", "."));
  }
  return /^\d+([.,]\d{1,2})?$/.test(valor) ? Number(valor.replace(",", ".")) : NaN;
}

export function textoParaBusca(texto: string) {
  return texto.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}
