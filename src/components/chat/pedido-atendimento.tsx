"use client";

import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { catalogoVarejo, camposPedido } from "@/lib/pedido-varejo";
import { confirmarMudanca, STATUS_LABEL } from "@/lib/pedido-status";
import { precisaConfirmarEntrega } from "@/lib/pagamento";
import { ORIGEM_LABEL } from "@/lib/pedido-origem";
import { atualizarStatusPedido } from "@/lib/actions/pedidos";
import { formatarMoeda } from "@/lib/formatacao";
import { diaChat } from "@/lib/chat";
import type { PedidoStatus } from "@/lib/types/database";
import { Modal } from "../modal";
import { Confirmacao, type Acao } from "../confirmacao";
import { ConfirmarRecebimento } from "../confirmar-recebimento";
import { NovoPedidoForm } from "../novo-pedido-form";
import { PedidoDetalheModal, type Pedido } from "../pedido-detalhe-modal";
import { Button } from "../ui/button";
import { useToast } from "../ui/toast";

async function consultar(cliente: string, id: string) {
  const db = createClient();
  const venda = db.from("pedidos").select(camposPedido).eq("tipo_venda","varejo").eq("cliente_id",cliente);
  if (id === "novo") {
    const [catalogo, ficha, abertos] = await Promise.all([
      catalogoVarejo(db),
      db.from("clientes").select("id,nome,telefone,endereco").eq("id",cliente).single().throwOnError(),
      venda.not("status","in","(entregue,cancelado)").order("data_pedido",{ ascending:false }).throwOnError(),
    ]);
    return { catalogo, ficha: ficha.data, abertos: abertos.data };
  }
  const [catalogo, pedido] = await Promise.all([catalogoVarejo(db), venda.eq("id",id).single().throwOnError()]);
  const detalhe: Pedido = pedido.data;
  return { catalogo, pedido: detalhe };
}

export default function PedidoAtendimento({ cliente, id, abrir, fechar, aoAlterar }: {
  cliente: string; id: string; abrir: (id: string) => void; fechar: () => void; aoAlterar: () => void;
}) {
  const [dados, mostrar] = useState<Awaited<ReturnType<typeof consultar>>>();
  const [erro, falhar] = useState(false);
  const [revisao, revisar] = useState(0);
  const [ocupado, ocupar] = useState(false);
  const [aviso, confirmar] = useState<Acao | null>(null);
  const [entrega, confirmarEntrega] = useState<Pedido | null>(null);
  const [outra, criarOutra] = useState(false);
  const toast = useToast();
  useEffect(() => {
    let atual = true;
    consultar(cliente, id).then(r => { if (atual) mostrar(r); }).catch(() => { if (atual) falhar(true); });
    return () => { atual = false; };
  }, [cliente, id, revisao]);

  function recarregar() {
    falhar(false);
    revisar(r => r + 1);
  }

  function atualizar(pedido: Pedido) {
    mostrar(d => d?.pedido ? { ...d, pedido } : d);
    recarregar();
    aoAlterar();
  }

  function mover(pedido: Pedido, status: PedidoStatus) {
    if (ocupado || pedido.status === status) return;
    if (status === "entregue" && precisaConfirmarEntrega(pedido)) return confirmarEntrega(pedido);
    async function salvar() {
      ocupar(true);
      try {
        const salvo = await atualizarStatusPedido(pedido.id, status, pedido.updated_at);
        atualizar({ ...pedido, status, ...salvo });
        toast(STATUS_LABEL[status]);
      } catch {
        toast("Não foi possível mover o pedido. Confira a etapa, o pagamento e o estoque.", "error");
        recarregar();
      } finally { ocupar(false); }
    }
    const cuidado = confirmarMudanca(pedido, status) ?? (status === "cancelado" ? {
      titulo: "Cancelar este pedido?", texto: "Os itens e as embalagens voltarão ao estoque.",
      botao: "Cancelar pedido", destrutiva: true,
    } : null);
    if (cuidado) confirmar({ ...cuidado, confirmar: salvar });
    else void salvar();
  }

  if (!dados || erro) return <Modal open onClose={fechar} title={id === "novo" ? "Novo pedido" : "Pedido"}>
    {erro ? <div className="space-y-4">
      <p role="alert" className="text-sm text-erro-text">Não foi possível abrir esta ficha. Confira o vínculo com o cliente.</p>
      <Button variant="secondary" onClick={recarregar}>Tentar novamente</Button>
    </div> : <p role="status" className="text-sm text-neutro-500">Carregando pedido…</p>}
  </Modal>;

  const { pedido, catalogo, abertos, ficha } = dados;
  if (pedido) return <>
    <PedidoDetalheModal pedido={pedido} {...catalogo} emAtendimento atualizando={ocupado}
      onClose={fechar} onStatusChange={(_, status) => mover(pedido, status)} onUpdated={atualizar} />
    {aviso && <Confirmacao acao={aviso} fechar={() => confirmar(null)} />}
    {entrega && <ConfirmarRecebimento entregar pedido={entrega} atualizar={atualizar} fechar={() => confirmarEntrega(null)} />}
  </>;

  if (abertos.length && !outra) return <Modal open onClose={fechar} title="Já existe pedido em andamento"
    description="Confira a compra antes de criar outra. Pedidos do site já estão no sistema.">
    <ul className="divide-y divide-border">
      {abertos.map(p => <li key={p.id}>
        <button type="button" className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-3 text-left text-sm hover:bg-berinjela-50"
          onClick={() => abrir(p.id)}>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{ORIGEM_LABEL[p.origem]} · #{p.id.slice(0,8)} · {formatarMoeda(p.valor_total)}</span>
            <span className="mt-1 block text-xs text-neutro-500">{diaChat(p.data_pedido)} · {STATUS_LABEL[p.status]}</span>
            <span className="mt-1 block text-xs wrap-anywhere">{p.pedido_itens.map(i => `${i.quantidade}× ${i.produtos?.nome}`).join(" · ")}</span>
          </span>
          <ChevronRight className="size-4 shrink-0" />
        </button>
      </li>)}
    </ul>
    <div className="mt-5 flex flex-wrap justify-end gap-2">
      <Button variant="ghost" onClick={fechar}>Voltar</Button>
      <Button variant="secondary" onClick={() => criarOutra(true)}>É outra compra</Button>
    </div>
  </Modal>;

  return <Modal open onClose={fechar} title="Novo pedido pelo WhatsApp" maxWidth="max-w-4xl">
    <NovoPedidoForm {...catalogo} clienteInicial={ficha} chat={{ clienteId: cliente, abertos: abertos.map(p => p.id) }}
      onSuccess={pedidoId => {
        toast("Pedido criado no Kanban.");
        aoAlterar();
        abrir(pedidoId);
      }} />
  </Modal>;
}
