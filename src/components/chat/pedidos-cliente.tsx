"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Loader2, Plus, RefreshCw } from "lucide-react";
import { diaChat } from "@/lib/chat";
import { createClient } from "@/lib/supabase/client";
import { formatarMoeda, instrucaoChat } from "@/lib/formatacao";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/pedido-status";
import { FORMAS_PAGAMENTO } from "@/lib/pagamento";
import { ORIGEM_LABEL } from "@/lib/pedido-origem";
import { IconButton } from "../ui/icon-button";
import { Badge } from "../ui/badge";

export const PedidoAtendimento = dynamic(() => import("./pedido-atendimento"), {
  ssr: false,
  loading: () => <div role="status" className="fixed inset-0 z-50 grid place-items-center bg-white/60">
    <Loader2 aria-hidden className="size-6 animate-spin text-rosa" /><span className="sr-only">Abrindo pedido…</span>
  </div>,
});

async function consultar(cliente: string) {
  const db = createClient();
  function vendas() {
    return db.from("pedidos").select("id,origem,status,valor_total,data_pedido,observacoes,pagamento_recebido,forma_pagamento,link_cartao_enviado_em,pedido_itens(quantidade,produtos(nome))")
      .eq("cliente_id", cliente).eq("tipo_venda", "varejo").order("data_pedido",{ ascending:false }).order("id",{ ascending:false });
  }
  const [abertos, anteriores] = await Promise.all([
    vendas().not("status","in","(cancelado,entregue)").throwOnError(),
    vendas().in("status",["cancelado","entregue"]).limit(5).throwOnError(),
  ]);
  return [...abertos.data, ...anteriores.data.slice(0,Math.max(0,5-abertos.data.length))];
}

export function PedidosCliente({ cliente, revisao, aoAlterar }: {
  cliente: string; revisao: number; aoAlterar: () => void;
}) {
  const [pedidos, mostrar] = useState<Awaited<ReturnType<typeof consultar>>>();
  const [erro, falhar] = useState(false);
  const [tentativa, tentar] = useState(0);
  const [id, abrir] = useState("");
  const [expandir, historico] = useState(false);
  useEffect(() => {
    let ativo = true;
    consultar(cliente).then(lista => { if (ativo) { mostrar(lista); falhar(false); } })
      .catch(() => { if (ativo) falhar(true); });
    return () => { ativo = false; };
  }, [cliente, revisao, tentativa]);

  // A ficha destaca as compras abertas sem empurrar as notas para o fim da tela.
  const abertos = pedidos?.filter(p => p.status !== "entregue" && p.status !== "cancelado").length ?? 0;
  const visiveis = Math.max(1,abertos);
  const anteriores = (pedidos?.length ?? 0) - visiveis;
  return <section aria-label="Pedidos do cliente" className="space-y-2">
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">Pedidos</h3>
      <IconButton aria-label="Novo pedido" tone="primary" aria-haspopup="dialog" onClick={() => abrir("novo")}><Plus /></IconButton>
    </div>
    {erro ? <div role="alert" className="flex items-center justify-between gap-2 text-xs text-erro-text">
      Não foi possível carregar os pedidos.
      <IconButton aria-label="Recarregar pedidos" onClick={() => tentar(n => n+1)}><RefreshCw /></IconButton>
    </div> : !pedidos ? <p role="status" className="text-sm text-neutro-500">Carregando pedidos…</p> :
      !pedidos.length && <p className="text-sm text-neutro-500">Nenhum pedido de varejo.</p>}
    {pedidos?.slice(0,expandir ? pedidos.length : visiveis).map(p => {
      const aberto = p.status !== "entregue" && p.status !== "cancelado";
      const cobrar = p.pagamento_recebido === false && p.status !== "cancelado" && p.valor_total > 0;
      return <button key={p.id} type="button" aria-haspopup="dialog" onClick={() => abrir(p.id)}
        aria-label={`Abrir pedido #${p.id.slice(0,8)} de ${formatarMoeda(p.valor_total)}`}
        className={`block w-full cursor-pointer space-y-2 rounded-xl border px-3 py-3 text-left transition-colors hover:border-rosa hover:bg-berinjela-50 ${aberto ? "border-border-strong bg-neutro-50" : "border-border"}`}>
        <span className="flex items-center justify-between gap-1">
          <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge>
          <ChevronRight className="size-4 shrink-0 text-neutro-500" />
        </span>
        <span className="flex flex-wrap items-baseline justify-between gap-1 text-xs">
          <span className="text-neutro-500">{ORIGEM_LABEL[p.origem]} · {diaChat(p.data_pedido).slice(0,5)}</span>
          <span className="text-sm font-bold tabular-nums">{formatarMoeda(p.valor_total)}</span>
        </span>
        <span className="block text-xs leading-relaxed wrap-anywhere">{p.pedido_itens.map(i => `${i.quantidade}× ${i.produtos?.nome ?? "Item"}`).join(" · ")}</span>
        {aberto && instrucaoChat(p) && <span className="block text-xs leading-relaxed text-neutro-500">{instrucaoChat(p)}</span>}
        <span className="flex flex-wrap items-center justify-between gap-1 text-xs text-neutro-500">
          <span>#{p.id.slice(0,8)}</span>
          {cobrar ? <span className="font-semibold text-atencao-text">A receber</span> :
            p.pagamento_recebido && <span className="font-semibold text-salvia-text">Pago{p.forma_pagamento && ` · ${FORMAS_PAGAMENTO[p.forma_pagamento]}`}</span>}
        </span>
      </button>;
    })}
    {anteriores > 0 && <button type="button" aria-expanded={expandir} onClick={() => historico(v => !v)}
      className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-1 rounded-lg px-2 text-[13px] font-medium text-neutro-700 hover:bg-berinjela-50">
      {expandir ? "Recolher histórico" : `Pedidos anteriores (${anteriores})`}
      <ChevronDown className={`size-4 ${expandir ? "rotate-180" : ""}`} />
    </button>}
    {id && <PedidoAtendimento key={id} cliente={cliente} id={id} abrir={abrir} fechar={() => abrir("")}
      aoAlterar={() => { tentar(r => r+1); aoAlterar(); }} />}
  </section>;
}
