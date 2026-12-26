"use client";

import { useEffect, useState } from "react";
import { ChartNoAxesCombined, CheckCheck, ClipboardList, CreditCard, ListChecks, MessagesSquare, QrCode, RefreshCw, Search, Truck, Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { todas } from "@/lib/supabase/todas";
import { diaChat, exibirTelefone, horarioChat } from "@/lib/chat";
import { formatarMoeda, textoParaBusca } from "@/lib/formatacao";
import { formatarTelefone, normalizarTelefone } from "@/lib/telefone";
import { STATUS_LABEL } from "@/lib/pedido-status";
import { ORIGEM_LABEL } from "@/lib/pedido-origem";
import type { Pendencia } from "@/lib/types/chat";
import { Avatar } from "../ui/avatar";
import { Busca } from "../ui/busca";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { IconButton, IconLink } from "../ui/icon-button";
import { PageHeader } from "../ui/page-header";
import { SkeletonRow } from "../ui/skeleton";
import { PedidoAtendimento } from "./pedidos-cliente";

const filtros = [
  { id: "todas", nome: "Todas", icon: ListChecks },
  { id: "conversa", nome: "Atendimento", icon: MessagesSquare },
  { id: "pix", nome: "Pix", icon: QrCode },
  { id: "cartao", nome: "Link do cartão", icon: CreditCard },
  { id: "pagamento", nome: "A receber", icon: Wallet },
  { id: "entrega", nome: "Entregas", icon: Truck },
] as const;
type Filtro = typeof filtros[number]["id"];

function pertence(p: Pendencia, id: Filtro) {
  if (id === "todas") return true;
  if (id === "conversa") return !p.pedido_id;
  if (id === "entrega") return p.logistica;
  return p.pagamento === id;
}

function procurar(p: Pendencia, termo: string) {
  if (!termo || textoParaBusca(p.nome ?? "").includes(termo) || p.pedido_id?.startsWith(termo.replace(/^#/,""))) return true;
  const numero = normalizarTelefone(termo);
  return !!numero && /^[+\d\s().-]+$/.test(termo) && p.telefone.includes(numero);
}

function entrega(p: Pendencia) {
  if (p.status === "saiu_entrega") return "Confirmar entrega";
  if (p.detalhe?.startsWith("Retirada")) return "Combinar retirada";
  if (p.detalhe?.startsWith("Uber")) return "Aguardar Uber do cliente";
  return p.detalhe ? "Organizar entrega" : "Combinar entrega ou retirada";
}

function Linha({ p, abrir }: { p: Pendencia; abrir: () => void }) {
  const telefone = p.pedido_id ? formatarTelefone(p.telefone) : exibirTelefone(p.telefone);
  const nome = p.nome || telefone;
  const link = p.conversa_id ? `/chat?conversa=${p.conversa_id}` : `/chat?cliente=${p.cliente_id}`;
  return <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-4 transition-colors hover:bg-berinjela-50/50 md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_auto] md:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_8rem_6.25rem]">
    <div className="flex min-w-0 items-center gap-3">
      <Avatar nome={nome} className="size-10 text-sm max-[380px]:hidden" />
      <div className="min-w-0">
        <p className="truncate text-[15px] font-semibold" title={nome}>{nome}</p>
        <p className="mt-1 text-xs text-neutro-500">
          {p.pedido_id && p.origem ? `${ORIGEM_LABEL[p.origem]} · #${p.pedido_id.slice(0,8)}` : (p.nome ? telefone : "WhatsApp")}
        </p>
      </div>
    </div>
    <div className="col-span-2 min-w-0 max-md:row-start-2 md:col-span-1">
      <div className="flex flex-wrap items-center gap-1.5">
        {!p.pedido_id && <Badge tone="atencao"><MessagesSquare className="size-3.5" />Aguardando equipe</Badge>}
        {p.pagamento === "pix" && <Badge tone="atencao"><QrCode className="size-3.5" />Conferir Pix</Badge>}
        {p.pagamento === "cartao" && <Badge tone="atencao"><CreditCard className="size-3.5" />Enviar link do cartão</Badge>}
        {p.pagamento === "pagamento" && <Badge tone="atencao"><Wallet className="size-3.5" />Conferir pagamento</Badge>}
        {p.logistica && <Badge tone="salvia"><Truck className="size-3.5" />{entrega(p)}</Badge>}
      </div>
      <p className="mt-1.5 text-[13px] leading-relaxed text-neutro-500 wrap-anywhere">
        {p.status ? [STATUS_LABEL[p.status],p.pagamento && p.link_cartao_enviado_em && "Link enviado",!p.logistica && p.detalhe].filter(Boolean).join(" · ") : p.detalhe}
      </p>
    </div>
    <div className="flex flex-wrap items-center gap-2 max-md:col-span-2 max-md:row-start-3 md:col-span-2 lg:col-span-1 lg:flex-col lg:items-end lg:gap-1">
      {p.valor !== null && <span className="text-sm font-semibold tabular-nums">{formatarMoeda(p.valor)}</span>}
      <time dateTime={p.atividade} className="text-xs whitespace-nowrap text-neutro-500 tabular-nums">
        {diaChat(p.atividade)} · {horarioChat(p.atividade)}
      </time>
    </div>
    <div className="col-start-2 row-start-1 flex items-center justify-end gap-1 md:col-start-3 md:row-start-1 md:row-end-3 lg:col-start-4 lg:row-end-2">
      {p.pedido_id && <IconButton aria-haspopup="dialog" aria-label={`Abrir pedido #${p.pedido_id.slice(0,8)}`} tone="secondary" onClick={abrir}><ClipboardList /></IconButton>}
      <IconLink aria-label={`Abrir chat com ${nome}`} tone="whatsapp" href={link} prefetch={false}><MessagesSquare /></IconLink>
    </div>
  </li>;
}

export function CentralPendencias() {
  const [lista, mostrar] = useState<Pendencia[]>();
  const [erro, falhar] = useState(false);
  const [revisao, atualizar] = useState(0);
  const [filtro, escolher] = useState<Filtro>("todas");
  const [busca, buscar] = useState("");
  const [pedido, abrir] = useState<{ id: string; cliente: string }>();
  const recarregar = () => atualizar(n => n+1);

  useEffect(() => {
    const db = createClient();
    let timer: ReturnType<typeof setTimeout>;
    const renovar = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(() => atualizar(n => n+1),250);
    };
    const canal = db.channel("central-pendencias");
    for (const tabela of ["pedidos","chat_conversas","chat_contatos"]) {
      canal.on("postgres_changes",{ event:"*", schema:"public", table:tabela },renovar);
    }
    canal.subscribe();
    const intervalo = setInterval(renovar,60_000);
    document.addEventListener("visibilitychange",renovar);
    return () => {
      clearTimeout(timer);
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange",renovar);
      void db.removeChannel(canal);
    };
  }, []);

  useEffect(() => {
    let atual = true;
    const consulta = createClient().from("chat_pendencias").select("*")
      .order("atividade").order("pedido_id").order("conversa_id");
    todas(consulta).then(dados => {
      if (atual) { mostrar(dados); falhar(false); }
    }).catch(() => { if (atual) falhar(true); });
    return () => { atual = false; };
  }, [revisao]);

  const termo = textoParaBusca(busca);
  const filtradas = lista?.filter(p => pertence(p,filtro) && procurar(p,termo)) ?? [];
  const limpar = () => { escolher("todas"); buscar(""); };
  return <div className="mx-auto max-w-7xl max-sm:[&>header_p]:hidden">
    <PageHeader title="Central de pendências" description="Atendimentos e pedidos que precisam da equipe, dos mais antigos aos mais recentes."
      action={<>
        <IconLink aria-label="Indicadores do agente" href="/configuracoes?aba=indicadores" tone="secondary" size="toque"><ChartNoAxesCombined /></IconLink>
        <IconButton aria-label="Atualizar pendências" tone="secondary" size="toque" onClick={recarregar}><RefreshCw /></IconButton>
      </>} />
    <div role="group" aria-label="Filtrar pendências" className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
      {filtros.map(({ id, nome, icon: Icon }) => <button key={id} type="button" aria-pressed={filtro === id} onClick={() => escolher(id)}
        className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl sm:min-h-14 border border-border bg-white px-3 py-2 text-left text-[13px] font-semibold text-neutro-700 transition-colors hover:border-rosa/60 aria-pressed:border-berinjela aria-pressed:bg-berinjela aria-pressed:text-white sm:px-4">
        <Icon className="size-[17px] shrink-0 max-[375px]:hidden" />
        <span className="min-w-0">{nome}</span>
        <span className="ml-auto text-base font-bold tabular-nums">{lista?.filter(p => pertence(p,id)).length ?? "—"}</span>
      </button>)}
    </div>
    <div className="mt-5 mb-4 flex flex-wrap items-center justify-between gap-3">
      <Busca label="Pesquisar pendências" placeholder="Cliente, telefone ou pedido" valor={busca} onChange={buscar} />
      {lista && <p aria-live="polite" className="text-[13px] text-neutro-500">
        {filtradas.length === 1 ? "1 resultado" : filtradas.length+" resultados"}
      </p>}
    </div>
    {erro && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-erro-bg p-4 text-sm text-erro-text">
      Não foi possível atualizar as pendências. {lista && "A lista pode estar desatualizada."}
      <Button size="sm" variant="secondary" onClick={recarregar}>Tentar novamente</Button>
    </div>}
    {!lista && !erro && <div role="status" className="rounded-2xl bg-white">
      <span className="sr-only">Buscando pendências…</span>
      {[1,2,3].map(n => <SkeletonRow key={n} />)}
    </div>}
    {lista && !erro && !lista.length ? <EmptyState icon={CheckCheck} title="Tudo em dia"
      action={<p className="max-w-sm text-sm leading-relaxed text-neutro-500">Novos atendimentos, pagamentos a conferir e pedidos prontos aparecerão aqui.</p>} /> :
      lista && !erro && !filtradas.length ? <EmptyState icon={Search} title="Nenhuma pendência com esses filtros"
        action={<Button size="sm" variant="secondary" onClick={limpar}>Limpar filtros</Button>} /> : null}
    {filtradas.length > 0 && <ul className="divide-y divide-border rounded-2xl border border-border bg-white">
      {filtradas.map(p => <Linha key={p.pedido_id || p.conversa_id} p={p} abrir={() => {
        if (p.pedido_id && p.cliente_id) abrir({id:p.pedido_id,cliente:p.cliente_id});
      }} />)}
    </ul>}
    {pedido && <PedidoAtendimento key={pedido.id} id={pedido.id} cliente={pedido.cliente}
      abrir={id => abrir({...pedido,id})} fechar={() => abrir(undefined)} aoAlterar={recarregar} />}
  </div>;
}
