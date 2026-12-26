import { IconLink } from "@/components/ui/icon-button";
import { MessageCircleMore, MessagesSquare } from "lucide-react";
import { linkWhatsApp } from "@/lib/telefone";
import { mensagemPedidoWhatsApp, type PedidoParaWhatsApp } from "@/lib/formatacao";

type Pedido = PedidoParaWhatsApp & {
  clientes: { id: string; nome: string; telefone: string } | null;
};

export function WhatsAppPedido({ pedido }: { pedido: Pedido }) {
  const cliente = pedido.clientes;
  if (!cliente?.telefone) return null;

  const link = linkWhatsApp(cliente.telefone, mensagemPedidoWhatsApp(pedido, cliente.nome));
  return (
    <div className="flex shrink-0 items-center justify-end gap-1.5">
      <IconLink aria-label={`Abrir conversa com ${cliente.nome} no Chat`} tone="secondary" draggable={false}
        prefetch={false} href={`/chat?cliente=${cliente.id}`}><MessagesSquare /></IconLink>
      {link && <IconLink aria-label={`Chamar ${cliente.nome} no WhatsApp (nova aba)`} tone="whatsapp" href={link}
        prefetch={false} target="_blank" rel="noopener noreferrer" draggable={false}><MessageCircleMore /></IconLink>}
    </div>
  );
}
