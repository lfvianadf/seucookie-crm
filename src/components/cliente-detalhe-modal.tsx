"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MapPin, MessagesSquare, Pencil, Phone, Plus, Trash2 } from "lucide-react";
import { ClienteModal } from "@/components/cliente-modal";
import type { Cliente } from "@/components/clientes-lista";
import { CartaoFidelidade } from "@/components/cartao-fidelidade";
import { FidelidadeAcoes } from "@/components/fidelidade-acoes";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import { Modal } from "@/components/modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Skeleton } from "@/components/ui/skeleton";
import { buscarPedidosDoCliente, excluirCliente } from "@/lib/actions/clientes";
import { calcularFidelidade } from "@/lib/fidelidade";
import { formatarMoeda } from "@/lib/formatacao";
import { formatarTelefone } from "@/lib/telefone";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/pedido-status";

export function ClienteDetalheModal({ cliente, onClose }: { cliente: Cliente; onClose: () => void }) {
  const [pedidos, setPedidos] = useState<Awaited<ReturnType<typeof buscarPedidosDoCliente>> | null>(null);
  const [falha, setFalha] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const { id, nome, telefone, endereco, saldo } = cliente;

  useEffect(() => {
    let ativo = true;
    buscarPedidosDoCliente(id)
      .then(dados => { if (ativo) setPedidos(dados); })
      .catch(() => { if (ativo) setFalha(true); });
    return () => { ativo = false; };
  }, [id]);

  const total = (pedidos ?? []).filter(p => p.status !== "cancelado")
    .reduce((soma, p) => soma + Number(p.valor_total), 0);

  return (
    <>
      <Modal open={!excluir} onClose={onClose} title={nome} maxWidth="max-w-3xl">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1 text-sm text-neutro-700">
            <a href={`tel:${telefone}`} className="inline-flex items-center gap-2 hover:underline">
              <Phone className="size-4 shrink-0" />{formatarTelefone(telefone)}
            </a>
            {endereco && <p className="flex items-start gap-2 wrap-anywhere"><MapPin className="mt-0.5 size-4 shrink-0" />{endereco}</p>}
          </div>
          <div className="flex items-center gap-1">
            <ClienteModal clienteExistente={cliente} trigger={
              <Button variant="secondary" size="sm" aria-label="Editar cliente"><Pencil className="size-4" />Editar</Button>
            } />
            {!cliente.pedidos && <IconButton aria-label="Excluir cliente" tone="destructive" onClick={() => setExcluir(true)}>
              <Trash2 className="size-4" />
            </IconButton>}
          </div>
        </div>
        <div className="mb-5 grid gap-2 border-b border-border pb-5 min-[370px]:grid-cols-2">
          <Link href={`/pedidos?novo=${id}`} className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-rosa text-sm font-medium text-white transition-colors hover:bg-rosa-hover">
            <Plus className="size-4" />Novo pedido
          </Link>
          <Link href={`/chat?cliente=${id}`} className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border-strong text-sm font-medium hover:bg-berinjela-50">
            <MessagesSquare className="size-4" />Abrir no Chat
          </Link>
        </div>
        <div className="grid items-start gap-6 md:grid-cols-2">
          <section className="min-w-0 space-y-3">
            <CartaoFidelidade nome={nome} fidelidade={calcularFidelidade(saldo)} />
            {saldo > 0 && <FidelidadeAcoes clienteId={id} nome={nome} telefone={telefone} saldo={saldo} />}
          </section>
          <section className="min-w-0">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-1">
              <h3 className="text-sm font-semibold">Pedidos ({cliente.pedidos})</h3>
              {total > 0 && <span className="text-xs text-neutro-500">Total de <strong className="text-berinjela">{formatarMoeda(total)}</strong></span>}
            </div>
            {falha ? <p role="alert" className="text-sm text-erro-text">Não foi possível carregar o histórico.</p>
              : !pedidos ? <Skeleton className="h-20 rounded-lg" />
              : !pedidos.length ? <p className="text-sm text-neutro-500">Nenhum pedido registrado.</p>
              : (
                <ul className="divide-y divide-border rounded-xl border border-border">
                  {pedidos.map(p => (
                    <li key={p.id} className="space-y-1.5 px-3 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-neutro-500">
                        <time dateTime={p.data_pedido}>{new Date(p.data_pedido).toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" })}</time>
                        <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge>
                      </div>
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <p className="min-w-0 wrap-anywhere text-neutro-700">{p.pedido_itens.map(item => `${item.quantidade}× ${item.produtos?.nome ?? "—"}`).join(", ")}</p>
                        <strong className="shrink-0 font-medium">{formatarMoeda(p.valor_total)}</strong>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
          </section>
        </div>
      </Modal>
      <ConfirmDeleteButton semBotao open={excluir} onOpenChange={setExcluir} label="cliente" itemName={nome}
        onConfirm={async () => { await excluirCliente(id); onClose(); }} />
    </>
  );
}
