"use client";

import type { ConsumoEmbalagem, EmbalagemDisponivel } from "@/lib/embalagens";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MapPin } from "lucide-react";
import { atualizarStatusPedido } from "@/lib/actions/pedidos";
import { useToast } from "@/components/ui/toast";
import { PedidoDetalheModal } from "@/components/pedido-detalhe-modal";
import { WhatsAppPedido } from "@/components/whatsapp-pedido";
import {
  STATUS_ORDEM,
  STATUS_LABEL,
  STATUS_COLUNA_ACCENT,
} from "@/lib/pedido-status";
import { ORIGEM_LABEL, ORIGEM_TONE } from "@/lib/pedido-origem";
import { Badge } from "@/components/ui/badge";
import type { PedidoOrigem, PedidoStatus, TipoProduto } from "@/lib/types/database";
import { formatarMoeda } from "@/lib/formatacao";

type Item = {
  id: string;
  produto_id: string;
  quantidade: number;
  preco_unitario: number;
  produtos: { nome: string; tipo_produto: TipoProduto } | null;
  pedido_item_composicao: {
    quantidade: number;
    produtos: { nome: string } | null;
  }[];
};

type Pedido = {
  id: string;
  status: PedidoStatus;
  origem: PedidoOrigem;
  valor_total: number;
  valor_liquido_recebido: number | null;
  observacoes: string | null;
  data_pedido: string;
  clientes: { nome: string; telefone: string; endereco: string | null } | null;
  pedido_embalagens: ConsumoEmbalagem[];
  pedido_itens: Item[];
};

type Produto = { id: string; nome: string; preco: number; tipo_produto: TipoProduto };

export function PedidosKanban({
  pedidosIniciais,
  produtos,
  embalagens,
}: {
  pedidosIniciais: Pedido[];
  embalagens: EmbalagemDisponivel[];
  produtos: Produto[];
}) {
  const router = useRouter();
  useEffect(() => {
    const supabase = createClient();
    // Busca a venda completa após o commit, mantendo o mês e o filtro da tela.
    const canal = supabase.channel("pedidos-do-site")
      .on("postgres_changes", {
        event: "INSERT", schema: "public", table: "pedidos", filter: "origem=eq.site",
      }, () => router.refresh())
      .subscribe();
    const aoVoltar = () => {
      if (!document.hidden) router.refresh();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      document.removeEventListener("visibilitychange", aoVoltar);
      void supabase.removeChannel(canal);
    };
  }, [router]);

  // A cópia local existe pra mover o cartão na hora, sem esperar o servidor.
  // Mas ela não pode ignorar dados novos: quando uma Server Action revalida a
  // rota (pedido criado, editado, excluído), o servidor manda outra lista em
  // pedidosIniciais e é ela que vale. Sincroniza durante o render, que é o
  // padrão do React pra estado derivado de prop — em efeito, a tela ainda
  // pintaria um frame com a lista velha.
  const [pedidos, setPedidos] = useState(pedidosIniciais);
  const [listaDoServidor, setListaDoServidor] = useState(pedidosIniciais);
  if (pedidosIniciais !== listaDoServidor) {
    setListaDoServidor(pedidosIniciais);
    setPedidos(pedidosIniciais);
  }

  const [arrastando, setArrastando] = useState<string | null>(null);
  const [colunaAlvo, setColunaAlvo] = useState<PedidoStatus | null>(null);
  const [pedidoSelecionadoId, setPedidoSelecionadoId] = useState<string | null>(null);
  const primeiroStatusComPedido =
    STATUS_ORDEM.find((status) => pedidosIniciais.some((p) => p.status === status)) ??
    STATUS_ORDEM[0];
  const [statusMobile, setStatusMobile] =
    useState<PedidoStatus>(primeiroStatusComPedido);
  const [, startTransition] = useTransition();
  const toast = useToast();

  function moverPedido(id: string, status: PedidoStatus) {
    const anterior = pedidos.find((p) => p.id === id)?.status;
    setPedidos((prev) => prev.map((p) => p.id === id ? { ...p, status } : p));
    startTransition(async () => {
      try {
        await atualizarStatusPedido(id, status);
        toast(`Pedido movido para "${STATUS_LABEL[status]}"`);
      } catch {
        if (anterior) setPedidos((prev) => prev.map((p) =>
          p.id === id && p.status === status ? { ...p, status: anterior } : p));
        toast(anterior === "cancelado"
          ? "Não foi possível reabrir. Confira o estoque das embalagens."
          : "Não foi possível alterar o status.", "error");
      }
    });
  }

  const pedidoSelecionado = pedidos.find((p) => p.id === pedidoSelecionadoId) ?? null;

  return (
    <>
      <div
        className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 md:hidden"
        role="tablist"
        aria-label="Status dos pedidos"
      >
        {STATUS_ORDEM.map((status) => {
          const total = pedidos.filter((p) => p.status === status).length;
          const ativo = statusMobile === status;
          return (
            <button
              key={status}
              type="button"
              role="tab"
              aria-selected={ativo}
              onClick={() => setStatusMobile(status)}
              className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition-colors ${
                ativo
                  ? "border-berinjela bg-berinjela text-white"
                  : "border-border-strong bg-white text-berinjela"
              }`}
            >
              {STATUS_LABEL[status]}
              <span className={ativo ? "text-white/70" : "text-neutro-500"}>
                {total}
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {STATUS_ORDEM.map((status) => {
        const itens = pedidos.filter((p) => p.status === status);
        const isAlvo = colunaAlvo === status;

        return (
          <div
            key={status}
            onDragOver={(e) => {
              e.preventDefault();
              setColunaAlvo(status);
            }}
            onDragLeave={() => setColunaAlvo((atual) => (atual === status ? null : atual))}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer.getData("text/plain");
              if (id) moverPedido(id, status);
              setArrastando(null);
              setColunaAlvo(null);
            }}
            className={`min-h-48 flex-col rounded-xl border border-border border-t-2 bg-berinjela-50/50 transition-shadow duration-150 md:flex ${
              statusMobile === status ? "flex" : "hidden"
            } ${STATUS_COLUNA_ACCENT[status]} ${
              isAlvo ? "shadow-[0_0_0_2px_var(--rosa)]" : ""
            }`}
          >
            <div className="flex items-center justify-between px-3 py-3">
              <h2 className="text-sm font-semibold text-berinjela">
                {STATUS_LABEL[status]}
              </h2>
              <span className="rounded-md bg-white px-2 py-0.5 text-xs font-medium text-neutro-500">
                {itens.length}
              </span>
            </div>

            <div className="flex min-h-28 flex-1 flex-col gap-2 px-2 pb-2">
              {itens.map((pedido) => {
                const resumoItens = pedido.pedido_itens
                  .map((item) => {
                    const base = `${item.quantidade}x ${item.produtos?.nome ?? "—"}`;
                    if (!item.pedido_item_composicao.length) return base;
                    const composicao = item.pedido_item_composicao
                      .map((c) => `${c.quantidade}x ${c.produtos?.nome ?? "—"}`)
                      .join(", ");
                    return `${base} (${composicao})`;
                  })
                  .join(", ");

                return (
                  <div
                    key={pedido.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", pedido.id);
                      setArrastando(pedido.id);
                    }}
                    onDragEnd={() => setArrastando(null)}
                    onClick={() => setPedidoSelecionadoId(pedido.id)}
                    className={`cursor-pointer rounded-lg border border-border bg-white p-3 shadow-sm transition-all duration-150 ease-out hover:shadow-md active:cursor-grabbing ${
                      arrastando === pedido.id ? "opacity-40" : ""
                    }`}
                  >
                    <div className="mb-1 flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                        <p className="truncate text-sm font-medium text-berinjela">
                          {pedido.clientes?.nome ?? "—"}
                        </p>
                        {pedido.origem !== "manual" && (
                          <Badge tone={ORIGEM_TONE[pedido.origem]} className="shrink-0">
                            {ORIGEM_LABEL[pedido.origem]}{pedido.origem === "site" && ` #${pedido.id.slice(0, 8)}`}
                          </Badge>
                        )}
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-berinjela">
                        {formatarMoeda(pedido.valor_total)}
                      </span>
                    </div>
                    {resumoItens && (
                      <p className="mb-1 text-xs text-neutro-600">{resumoItens}</p>
                    )}
                    {pedido.clientes?.endereco && (
                      <p className="flex items-center gap-1 text-xs text-neutro-500">
                        <MapPin className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                        <span className="truncate">{pedido.clientes.endereco}</span>
                      </p>
                    )}
                    {status !== "entregue" && status !== "cancelado" && <WhatsAppPedido pedido={pedido} />}
                  </div>
                );
              })}
              {!itens.length && (
                <p className="px-2 py-6 text-center text-xs text-neutro-400">
                  Nenhum pedido
                </p>
              )}
            </div>
          </div>
        );
      })}
      </div>

      <PedidoDetalheModal
        embalagens={embalagens}
        pedido={pedidoSelecionado}
        produtos={produtos}
        onStatusChange={moverPedido}
        onClose={() => setPedidoSelecionadoId(null)}
        onDeleted={(id) => {
          setPedidos((prev) => prev.filter((p) => p.id !== id));
          setPedidoSelecionadoId(null);
        }}
        onUpdated={(pedidoAtualizado) => {
          setPedidos((prev) =>
            prev.map((p) => (p.id === pedidoAtualizado.id ? pedidoAtualizado : p))
          );
        }}
      />
    </>
  );
}
