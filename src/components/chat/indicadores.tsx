"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, CircleDollarSign, ListChecks, MessagesSquare, RefreshCw, ShoppingBag, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { IndicadoresAgente } from "@/lib/types/chat";
import { formatarMoeda } from "@/lib/formatacao";
import { IconButton, IconLink } from "../ui/icon-button";
import { Skeleton } from "../ui/skeleton";
import { StatTile } from "../ui/stat-tile";

const taxa = new Intl.NumberFormat("pt-BR", { style:"percent", maximumFractionDigits:1 });

function proporcao(n: number, total: number) {
  return total ? taxa.format(n / total) : "—";
}

function data(iso: string) {
  return iso.split("-").reverse().join("/");
}

function Resultados({ dados: d }: { dados: IndicadoresAgente }) {
  const repasse = proporcao(d.repasses,d.conversas);
  const conversao = proporcao(d.convertidas,d.conversas);
  return <>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatTile label="Conversas atendidas" value={String(d.conversas)} icon={MessagesSquare}
        hint={`${d.respostas} ${d.respostas === 1 ? "resposta enviada" : "respostas enviadas"}`} />
      <StatTile label="Conversão" value={conversao} icon={ArrowUpRight}
        hint={`${d.convertidas} de ${d.conversas} com venda nova`} />
      <StatTile label="Repasses à equipe" value={String(d.repasses)} icon={Users}
        hint={d.conversas ? repasse + " das conversas" : "Sem atendimentos"} />
      <StatTile label="Vendas do agente" value={formatarMoeda(d.valor)} icon={CircleDollarSign} tone="destaque"
        hint={`${d.pedidos} ${d.pedidos === 1 ? "pedido criado" : "pedidos criados"} pelo WhatsApp`} />
    </div>
    <div className="mt-5 grid gap-5 lg:grid-cols-2">
      <section className="rounded-2xl border border-border bg-white p-5 sm:p-6">
        <h3 className="flex items-center gap-2 text-base font-semibold"><ShoppingBag className="size-[18px]" />Pedidos pelo WhatsApp</h3>
        <dl className="mt-3 divide-y divide-border text-sm text-neutro-700">
          {[
            ["Pedidos criados pelo agente", String(d.pedidos)],
            ["Ticket médio", d.pedidos ? formatarMoeda(d.valor/d.pedidos) : "—"],
            ["Valor entregue e pago", formatarMoeda(d.recebido)],
            ["Valor em aberto ou em preparo", formatarMoeda(Math.max(0,d.valor-d.recebido))],
          ].map(([nome, valor]) => <div key={nome} className="flex flex-wrap justify-between gap-2 py-3">
            <dt>{nome}</dt><dd className="font-semibold text-berinjela tabular-nums">{valor}</dd>
          </div>)}
        </dl>
      </section>
      <section className="rounded-2xl border border-border bg-white p-5 sm:p-6">
        <h3 className="text-base font-semibold">Acompanhamento do site</h3>
        <p className="mt-3 text-sm text-neutro-700">
          <strong className="mr-2 text-2xl text-berinjela tabular-nums">{d.site}</strong>
          {d.site === 1 ? "pedido do site atendido" : "pedidos do site atendidos"} pelo agente
        </p>
        <p className="mt-2 text-sm leading-relaxed text-neutro-500">
          Quando o cliente termina a compra do site no WhatsApp, a venda continua atribuída ao site.
        </p>
        <div className="mt-4 border-t border-border pt-4 text-[13px] leading-relaxed text-neutro-500">
          <h4 className="mb-1 font-semibold text-berinjela">Como contamos</h4>
          Cada conversa conta uma vez no período. A conversão considera as que geraram pelo menos um pedido novo pelo agente.
          Um repasse, como a solicitação de link do cartão, pode ocorrer após a venda. Pedidos cancelados ficam fora dos valores e da conversão.
        </div>
      </section>
    </div>
  </>;
}

export function Indicadores() {
  const [dias, periodo] = useState(7);
  const [resultado, mostrar] = useState<IndicadoresAgente | null>();
  const [revisao, atualizar] = useState(0);
  useEffect(() => {
    const pedido = new AbortController();
    void createClient().rpc("chat_indicadores_agente", { p_dias: dias }).abortSignal(pedido.signal)
      .then(({ data, error }) => { if (!pedido.signal.aborted) mostrar(error ? null : data); });
    return () => pedido.abort();
  }, [dias,revisao]);
  useEffect(() => {
    const voltar = () => { if (!document.hidden) atualizar(n => n+1); };
    document.addEventListener("visibilitychange",voltar);
    return () => document.removeEventListener("visibilitychange",voltar);
  }, []);
  return <section aria-label="Indicadores do agente">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Indicadores do agente</h2>
        <p className="mt-1 text-xs text-neutro-500">
          {resultado && (dias === 1 ? data(resultado.fim) : data(resultado.inicio)+" a "+data(resultado.fim))} {resultado && "· "}Horário de Fortaleza
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Período" className="inline-flex rounded-xl bg-berinjela-100/60 p-1">
          {[1,7,30,90].map(n => <button key={n} type="button" aria-pressed={dias === n}
            className="min-h-10 cursor-pointer rounded-lg px-2 text-[13px] font-medium text-neutro-700 hover:bg-white/60 aria-pressed:bg-white aria-pressed:font-semibold aria-pressed:text-berinjela aria-pressed:shadow-sm sm:px-3"
            onClick={() => { if (dias !== n) { mostrar(undefined); periodo(n); } }}>
            {n === 1 ? "Hoje" : n+" dias"}
          </button>)}
        </div>
        <IconButton aria-label="Atualizar indicadores" tone="secondary" size="toque" loading={resultado === undefined}
          onClick={() => { mostrar(undefined); atualizar(n => n+1); }}><RefreshCw /></IconButton>
        <IconLink href="/pendencias" aria-label="Central de pendências" tone="secondary" size="toque"><ListChecks /></IconLink>
      </div>
    </div>
    {resultado === undefined ? <div role="status" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <span className="sr-only">Calculando indicadores…</span>
      {[1,2,3,4].map(i => <Skeleton className="h-36 rounded-2xl" key={i} />)}
    </div> : resultado === null ?
      <p role="alert" className="text-sm text-erro-text">Não foi possível carregar os indicadores. Atualize para tentar novamente.</p> :
      <Resultados dados={resultado} />}
  </section>;
}
