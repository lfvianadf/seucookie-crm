import { MessageCircle } from "lucide-react";
import { linkWhatsApp } from "@/lib/telefone";
import type { PedidoOrigem, PedidoStatus } from "@/lib/types/database";

type Pedido = {
  id: string;
  origem: PedidoOrigem;
  status: PedidoStatus;
  clientes: { nome: string; telefone: string } | null;
};

export function WhatsAppPedido({ pedido }: { pedido: Pedido }) {
  const cliente = pedido.clientes;
  if (!cliente?.telefone) return null;

  const nome = cliente.nome.trim().split(/\s+/)[0];
  const saudacao = nome ? `Oi, ${nome}!` : "Oi!";
  const referencia = pedido.origem === "site" ? ` #${pedido.id.slice(0, 8)}` : "";
  const assunto = pedido.origem === "site" && pedido.status === "novo"
    ? `Recebemos seu pedido${referencia} pelo site. Vamos combinar o pagamento e a entrega ou retirada?`
    : `Podemos falar sobre seu pedido${referencia}?`;
  const link = linkWhatsApp(cliente.telefone, `${saudacao} Aqui é do Seu Cookie. ${assunto}`);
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
