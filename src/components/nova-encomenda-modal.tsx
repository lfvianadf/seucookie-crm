"use client";

import { IconButton } from "@/components/ui/icon-button";
import type { EmbalagemDisponivel } from "@/lib/embalagens";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Modal } from "@/components/modal";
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

export function NovaEncomendaModal({
  produtos,
  embalagens,
  boxCookies,
}: {
  embalagens: EmbalagemDisponivel[];
  produtos: Produto[];
  boxCookies: BoxCookies;
}) {
  const [open, setOpen] = useState(false);
  const toast = useToast();

  return (
    <>
      <IconButton aria-label="Nova encomenda" tone="primary" size="toque" aria-haspopup="dialog" onClick={() => setOpen(true)}><Plus /></IconButton>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Nova encomenda"
        description="Preço de atacado, combinado com data de entrega."
        maxWidth="max-w-3xl"
      >
        <NovoPedidoForm
          embalagens={embalagens}
          produtos={produtos}
          boxCookies={boxCookies}
          tipoVenda="encomenda"
          onSuccess={() => {
            setOpen(false);
            toast("Encomenda criada");
          }}
        />
      </Modal>
    </>
  );
}
