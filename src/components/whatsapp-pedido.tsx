import { MessageCircle } from "lucide-react";
import { linkWhatsApp } from "@/lib/telefone";
import { mensagemPedidoWhatsApp, type PedidoParaWhatsApp } from "@/lib/formatacao";

type Pedido = PedidoParaWhatsApp & {
  clientes: { nome: string; telefone: string } | null;
};

export function WhatsAppPedido({ pedido }: { pedido: Pedido }) {
  const cliente = pedido.clientes;
  if (!cliente?.telefone) return null;

  const referencia = pedido.origem === "site" ? ` #${pedido.id.slice(0, 8)}` : "";
  const link = linkWhatsApp(cliente.telefone, mensagemPedidoWhatsApp(pedido, cliente.nome));
  if (!link) return null;

  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      draggable={false}
      onClick={(event) => event.stopPropagation()}
      className="mt-2 flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-salvia/30 bg-salvia-bg px-2 py-2 text-center text-sm font-semibold text-salvia-text transition-colors hover:bg-salvia/20 hover:text-berinjela focus-visible:ring-2 focus-visible:ring-salvia-text"
    >
      <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
      Chamar no WhatsApp
      <span className="sr-only"> — {cliente.nome}, pedido{referencia} (abre em nova aba)</span>
    </a>
  );
}
