"use client";

import type { EmbalagemDisponivel } from "@/lib/embalagens";
import type { FinalizacaoDisponivel } from "@/lib/finalizacoes";

import type { Pedido } from "./pedido-detalhe-modal";
import { useEffect, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ArrowUpRight, CalendarDays, ClipboardList, Columns3, List, MapPin } from "lucide-react";
import { atualizarStatusPedido } from "@/lib/actions/pedidos";
import { useToast } from "@/components/ui/toast";
import { Confirmacao, type Acao } from "./confirmacao";
import { ConfirmarRecebimento } from "./confirmar-recebimento";
import { SeletorMes } from "./seletor-mes";
import { Avatar } from "./ui/avatar";
import { Busca } from "./ui/busca";
import { Button } from "./ui/button";
import { EmptyState } from "./ui/empty-state";
import { Select } from "./ui/field";
import { WhatsAppPedido } from "@/components/whatsapp-pedido";
import {
  confirmarMudanca,
  STATUS_ORDEM,
  STATUS_LABEL,
  STATUS_TONE,
} from "@/lib/pedido-status";
import { ORIGEM_LABEL, ORIGEM_TONE } from "@/lib/pedido-origem";
import { Badge, BadgeDot } from "@/components/ui/badge";
import type { PedidoStatus, TipoProduto } from "@/lib/types/database";
import { formatarItemPedido, formatarMoeda, textoParaBusca, instrucaoChat } from "@/lib/formatacao";

import { normalizarTelefone } from "@/lib/telefone";
import { dataLocal } from "@/lib/competencia";
import { FORMAS_PAGAMENTO, precisaConfirmarEntrega } from "@/lib/pagamento";

const PedidoDetalheModal = dynamic(() => import("./pedido-detalhe-modal").then(m => m.PedidoDetalheModal), { ssr: false });
const dataCurta = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Fortaleza", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
});

function SituacaoPagamento({ pedido }: { pedido: Pedido }) {
  if (pedido.status === "cancelado" || pedido.pagamento_recebido == null ||
      (pedido.valor_liquido_recebido ?? pedido.valor_total) <= 0) return null;
  if (pedido.pagamento_recebido) return <span className="mt-1 block text-xs font-semibold text-salvia-text">
    {pedido.forma_pagamento ? `Pago · ${FORMAS_PAGAMENTO[pedido.forma_pagamento]}` : "Pagamento recebido"}
  </span>;
  if (pedido.status === "entregue") return <span className="mt-1 block text-xs font-semibold text-atencao-text">Pagamento pendente</span>;
  return null;
}

type Produto = { id: string; nome: string; preco: number; tipo_produto: TipoProduto };

export function PedidosKanban({
  mes,
  fimDoDia,
  fila,
  pedidosIniciais,
  produtos,
  embalagens,
  finalizacoes,
}: {
  mes?: string;
  fimDoDia?: number;
  fila?: PedidoStatus | "pagamento";
  pedidosIniciais: Pedido[];
  embalagens: EmbalagemDisponivel[];
  finalizacoes: FinalizacaoDisponivel[];
  produtos: Produto[];
}) {
  const router = useRouter();
  const hoje = fimDoDia ? dataLocal(new Date(fimDoDia - 1)) : undefined;
  useEffect(() => {
    if (!fimDoDia) return;
    const virada = setTimeout(() => router.refresh(), fimDoDia - Date.now());
    return () => clearTimeout(virada);
  }, [fimDoDia, router]);

  useEffect(() => {
    const supabase = createClient();
    // Busca a venda completa após o commit, mantendo o período e o filtro da tela.
    let timer: ReturnType<typeof setTimeout>;
    function recarregar() {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 250);
    }
    const canal = supabase.channel("pedidos-da-loja")
      .on("postgres_changes", {
        event: "INSERT", schema: "public", table: "pedidos", filter: "origem=in.(site,whatsapp)",
      }, recarregar)
      .on("postgres_changes", {
        event:"UPDATE", schema:"public", table:"pedidos", filter:"tipo_venda=eq.varejo",
      }, recarregar)
      .subscribe();
    let ocultoDesde = 0;
    const aoVoltar = () => {
      if (document.hidden) ocultoDesde = Date.now();
      else if (ocultoDesde && Date.now() - ocultoDesde > 30_000) router.refresh();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      clearTimeout(timer);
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
  const params = useSearchParams();
  const [busca, setBusca] = useState(params.get("q") ?? "");
  const [filtro, setFiltro] = useState("");
  const [modo, setModo] = useState<"quadro" | "lista">(fila ? "lista" : "quadro");
  const selecionado = pedidos.find(p => p.id === params.get("pedido"));

  function abrir(id?: string) {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("pedido", id);
    else url.searchParams.delete("pedido");
    window.history.replaceState(null, "", url);
  }

  const termo = textoParaBusca(busca);
  const telefone = /^[\d\s()+-]+$/.test(termo) ? normalizarTelefone(termo) : "";
  const filtrados = pedidos.filter(p =>
    !termo || p.id.startsWith(termo.replace(/^#/, "")) || textoParaBusca(p.clientes?.nome ?? "").includes(termo) ||
    (telefone && normalizarTelefone(p.clientes?.telefone ?? "").includes(telefone)) ||
    p.pedido_itens.some(i => textoParaBusca(formatarItemPedido(i)).includes(termo))
  );
  const grupos = STATUS_ORDEM.map(status => ({ status, itens: filtrados.filter(p => p.status === status) }));
  const lista = filtrados.filter(p => !filtro || p.status === filtro);

  const seletorEtapa = (
    <Select aria-label="Filtrar por etapa" value={filtro} onChange={e => setFiltro(e.target.value)}>
      <option value="">Todas as etapas</option>
      {grupos.map(({ status, itens }) => <option key={status} value={status}>{STATUS_LABEL[status]} ({itens.length})</option>)}
    </Select>
  );

  const [, startTransition] = useTransition();
  const toast = useToast();

  const [confirmacao, confirmar] = useState<Acao | null>(null);
  const [entrega, confirmarEntrega] = useState<Pedido | null>(null);

  function atualizar(pedido: Pedido) {
    setPedidos(lista => lista.map(p => p.id === pedido.id ? pedido : p));
  }

  function moverPedido(id: string, status: PedidoStatus) {
    const pedido = pedidos.find(p => p.id === id);
    if (!pedido || pedido.status === status) return;
    if (status === "entregue" && precisaConfirmarEntrega(pedido)) return confirmarEntrega(pedido);
    const aviso = confirmarMudanca(pedido, status);
    const mudar = () => atualizarEtapa(pedido, status);
    if (aviso) confirmar({ ...aviso, confirmar: mudar });
    else mudar();
  }

  function atualizarEtapa(pedido: Pedido, status: PedidoStatus) {
    const { id, status: anterior } = pedido;
    setPedidos((prev) => prev.map((p) => p.id === id ? { ...p, status } : p));
    startTransition(async () => {
      try {
        const salvo = await atualizarStatusPedido(id, status, pedido.updated_at);
        if (salvo) setPedidos(lista => lista.map(p => p.id === id && p.status === status ? { ...p, ...salvo } : p));
        toast(status === "cancelado"
          ? "Pedido cancelado. Estoque atualizado."
          : `Pedido movido para "${STATUS_LABEL[status]}"`);
      } catch {
        if (anterior) setPedidos((prev) => prev.map((p) =>
          p.id === id && p.status === status ? { ...p, status: anterior } : p));
        router.refresh();
        toast(anterior === "cancelado"
          ? "Não foi possível reabrir. Confira o estoque de cookies e embalagens."
          : "Não foi possível alterar o status.", "error");
      }
    });
  }

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-96 flex-wrap items-center gap-3">
          {fila ? (
            <div className="flex flex-col gap-0.5">
              <strong className="text-base">{fila === "pagamento" ? "Entregues com pagamento pendente" : STATUS_LABEL[fila]}</strong>
              <span className="text-xs text-neutro-500">Todos os meses</span>
            </div>
          ) : mes ? (
            <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
              <SeletorMes mes={mes} />
              <Link href="/pedidos" prefetch={false} className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-rosa hover:bg-berinjela-50">Ver hoje</Link>
            </div>
          ) : hoje && (
            <div className="flex items-center justify-between gap-3 max-sm:w-full">
              <span className="inline-flex items-center gap-2 text-sm font-bold">
                <CalendarDays aria-hidden className="size-4" />
                Hoje, {hoje.slice(5).split("-").reverse().join("/")}
              </span>
              <Link href={`/pedidos?mes=${hoje.slice(0, 7)}`} prefetch={false}
                className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-rosa hover:bg-berinjela-50">
                Ver mês
              </Link>
            </div>
          )}
          <div className="min-w-0 flex-1 basis-60">
            <Busca label="Nome, telefone, produto ou #pedido" placeholder="Buscar pedido ou cliente" valor={busca} onChange={setBusca} />
          </div>
        </div>
        {fila ? (
          <Link href="/pedidos" prefetch={false} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-strong bg-white px-4 text-sm font-semibold transition-colors hover:bg-berinjela-50">
            Ver pedidos de hoje
          </Link>
        ) : (
          <div role="group" aria-label="Exibição dos pedidos" className="grid grid-cols-2 rounded-xl border border-border bg-white p-1 text-[13px] font-semibold shadow-sm max-sm:w-full">
            {(["quadro", "lista"] as const).map(m => (
              <button key={m} type="button" aria-pressed={modo === m} onClick={() => setModo(m)}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 text-neutro-500 transition-colors hover:bg-berinjela-50 aria-pressed:bg-berinjela aria-pressed:text-white sm:min-h-9">
                {m === "quadro" ? <><Columns3 className="size-4" />Quadro</> : <><List className="size-4" />Lista</>}
              </button>
            ))}
          </div>
        )}
        {modo === "quadro" && filtrados.length > 0 && <div className="w-full md:hidden">{seletorEtapa}</div>}
      </div>

      {!filtrados.length ? (
        <EmptyState icon={ClipboardList} title={termo ? "Nenhum pedido encontrado." : fila === "pagamento" ? "Nenhum pagamento pendente." : fila ? "Nenhum pedido nessa etapa." : mes ? "Nenhum pedido neste mês." : "Nenhum pedido hoje."}
          action={termo ? <Button variant="secondary" onClick={() => setBusca("")}>Limpar busca</Button> : undefined} />
      ) : modo === "lista" ? (
        <section className="overflow-hidden rounded-[1.25rem] border border-border bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4 sm:px-5">
            <h2 role="status" className="text-base font-bold">{lista.length} {lista.length === 1 ? "pedido" : "pedidos"}</h2>
            {!fila && <div className="w-full min-[460px]:w-56">{seletorEtapa}</div>}
          </div>
          <ul className="divide-y divide-border">
            {lista.map(p => (
              <li key={p.id}>
                <button type="button" aria-haspopup="dialog" onClick={() => abrir(p.id)}
                  className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 px-4 py-4 text-left transition-colors hover:bg-berinjela-50/60 focus-visible:-outline-offset-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_10rem_10rem_8rem_1.25rem]">
                  <span className="flex min-w-0 items-center gap-3 max-lg:col-span-2">
                    <Avatar nome={p.clientes?.nome ?? "Cliente"} />
                    <span className="min-w-0">
                      <span className="block text-[15px] font-bold wrap-anywhere group-hover:text-rosa">{p.clientes?.nome ?? "Cliente avulso"}</span>
                      <span className="mt-0.5 block text-[13px] wrap-anywhere text-neutro-500">{p.pedido_itens.map(formatarItemPedido).join(" · ")}</span>
                      {instrucaoChat(p) && <span className="mt-1 block text-xs text-neutro-500">{instrucaoChat(p)}</span>}
                    </span>
                  </span>
                  <span className="text-[13px] text-neutro-500 max-lg:col-span-2 max-lg:row-start-3">
                    <time dateTime={p.data_pedido} className="font-medium text-neutro-700">{dataCurta.format(new Date(p.data_pedido))}</time>
                    <span className="lg:block"><span className="lg:hidden"> · </span>{ORIGEM_LABEL[p.origem]} · #{p.id.slice(0, 8)}</span>
                  </span>
                  <span className="justify-self-start">
                    <Badge tone={STATUS_TONE[p.status]}><BadgeDot tone={STATUS_TONE[p.status]} />{STATUS_LABEL[p.status]}</Badge>
                    <SituacaoPagamento pedido={p} />
                  </span>
                  <span className={`text-right text-[15px] font-bold ${p.status === "cancelado" ? "text-neutro-500 line-through" : ""}`}>{formatarMoeda(p.valor_total)}</span>
                  <ArrowUpRight className="size-4 text-neutro-400 group-hover:text-rosa max-lg:hidden" />
                </button>
              </li>
            ))}
          </ul>
          {!lista.length && <p className="p-6 text-sm text-neutro-500">Nenhum pedido nessa etapa.</p>}
        </section>
      ) : (
        <div className="grid min-w-0 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {grupos.map(({ status, itens }) => (
            <section key={status} aria-label={STATUS_LABEL[status]}
              onDragOver={e => { if (arrastando) { e.preventDefault(); setColunaAlvo(status); } }}
              onDragLeave={() => setColunaAlvo(atual => atual === status ? null : atual)}
              onDrop={e => {
                e.preventDefault();
                if (arrastando) moverPedido(arrastando, status);
                setArrastando(null);
                setColunaAlvo(null);
              }}
              className={`${filtro && filtro !== status ? "max-md:hidden" : ""} min-w-0 rounded-[1.25rem] border border-border bg-berinjela-100/45 p-2.5 transition-shadow ${
                colunaAlvo === status ? "ring-2 ring-rosa" : ""
              }`}>
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1.5 pt-1.5">
                <h2 className="flex items-center gap-2 text-[15px] font-bold tracking-[-0.02em]">
                  <BadgeDot tone={STATUS_TONE[status]} />{STATUS_LABEL[status]}
                  <span className="rounded-lg bg-white px-2 py-0.5 text-xs font-semibold text-neutro-500">{itens.length}</span>
                </h2>
                {itens.length > 0 && status !== "cancelado" && (
                  <span className="text-[13px] font-semibold text-neutro-500">{formatarMoeda(itens.reduce((s, p) => s + Number(p.valor_total), 0))}</span>
                )}
              </div>
              <ul className="space-y-2.5">
                {itens.map(p => (
                  <li key={p.id} draggable
                    onDragStart={e => { e.dataTransfer.setData("text/plain", p.id); setArrastando(p.id); }}
                    onDragEnd={() => { setArrastando(null); setColunaAlvo(null); }}
                    className={`rounded-2xl border border-border bg-white p-4 shadow-sm transition-shadow hover:shadow-md active:cursor-grabbing ${arrastando === p.id ? "opacity-40" : ""}`}>
                    <button type="button" aria-haspopup="dialog" onClick={() => abrir(p.id)} className="group block w-full rounded-lg text-left">
                      <span className="flex items-center gap-2.5">
                        <Avatar nome={p.clientes?.nome ?? "Cliente"} className="size-9 text-[13px]" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-bold wrap-anywhere group-hover:text-rosa">{p.clientes?.nome ?? "Cliente avulso"}</span>
                          <time dateTime={p.data_pedido} className="block text-xs text-neutro-500">{dataCurta.format(new Date(p.data_pedido))}</time>
                        </span>
                        <ArrowUpRight className="size-4 shrink-0 text-neutro-400 group-hover:text-rosa" />
                      </span>
                      <span className="mt-3 block text-sm leading-relaxed wrap-anywhere text-neutro-700">{p.pedido_itens.map(formatarItemPedido).join(" · ")}</span>
                      {instrucaoChat(p) && (
                        <span className="mt-1 block text-xs leading-relaxed text-neutro-500">{instrucaoChat(p)}</span>
                      )}
                      {!instrucaoChat(p) && p.clientes?.endereco && (
                        <span className="mt-1 flex items-center gap-1 text-xs text-neutro-500">
                          <MapPin className="size-3.5 shrink-0" /><span className="truncate">{p.clientes.endereco}</span>
                        </span>
                      )}
                      <SituacaoPagamento pedido={p} />
                    </button>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                        <Badge tone={ORIGEM_TONE[p.origem]}>{ORIGEM_LABEL[p.origem]}{(p.origem === "site" || p.origem === "whatsapp") && ` #${p.id.slice(0, 8)}`}</Badge>
                        <span className={`text-[15px] font-bold ${status === "cancelado" ? "text-neutro-500 line-through" : ""}`}>{formatarMoeda(p.valor_total)}</span>
                      </div>
                      {status !== "entregue" && status !== "cancelado" && <WhatsAppPedido pedido={p} />}
                    </div>
                  </li>
                ))}
              </ul>
              {!itens.length && <p className="rounded-xl border border-dashed border-border-strong px-3 py-5 text-center text-[13px] text-neutro-500">
                {arrastando ? "Solte o pedido aqui" : "Nenhum pedido"}
              </p>}
            </section>
          ))}
        </div>
      )}

      {confirmacao && <Confirmacao acao={confirmacao} fechar={() => confirmar(null)} />}
      {entrega && <ConfirmarRecebimento entregar pedido={entrega} atualizar={atualizar} fechar={() => confirmarEntrega(null)} />}
      {selecionado && <PedidoDetalheModal key={selecionado.id}
        embalagens={embalagens}
        finalizacoes={finalizacoes}
        pedido={selecionado}
        produtos={produtos}
        onStatusChange={moverPedido}
        onClose={() => abrir()}
        onDeleted={(id) => {
          setPedidos((prev) => prev.filter((p) => p.id !== id));
          abrir();
        }}
        onUpdated={atualizar}
      />}
    </>
  );
}
