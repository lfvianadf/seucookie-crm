"use client";

import type { EmbalagemDisponivel } from "@/lib/embalagens";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { NovoPedidoForm } from "@/components/novo-pedido-form";
import type { TipoProduto } from "@/lib/types/database";

type Produto = {
  id: string;
  nome: string;
  preco: number;
  capitulo: string | null;
  tipo_produto: TipoProduto;
  qtd_cookies_box: number | null;
};

type BoxCookies = Record<
  string,
  { id: string; nome: string; preco: number; acrescimo_box: number }[]
>;

export function NovoPedidoModal({
  produtos,
  clienteInicial,
  embalagens,
  boxCookies,
}: {
  embalagens: EmbalagemDisponivel[];
  clienteInicial?: { id: string; nome: string; telefone: string; endereco: string | null };
  produtos: Produto[];
  boxCookies: BoxCookies;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!clienteInicial) return;
    const frame = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(frame);
  }, [clienteInicial]);
  const router = useRouter();
  function fechar() {
    setOpen(false);
    if (clienteInicial) router.replace("/pedidos");
  }
  const toast = useToast();

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" strokeWidth={2} />
        Novo pedido
      </Button>

      <Modal
        open={open}
        onClose={fechar}
        title="Novo pedido"
        description="Telefone, itens, confirmar. O mais rápido possível."
        maxWidth="max-w-3xl"
      >
        <NovoPedidoForm
          clienteInicial={clienteInicial}
          embalagens={embalagens}
          produtos={produtos}
          boxCookies={boxCookies}
          onSuccess={() => {
            fechar();
            toast("Pedido criado");
          }}
        />
      </Modal>
    </>
  );
}
