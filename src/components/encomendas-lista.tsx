"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, CalendarDays, CheckCheck, Clock3, Package, Truck } from "lucide-react";
import dynamic from "next/dynamic";
import type { EncomendaDetalhe } from "@/components/encomenda-detalhe-modal";
import { Avatar } from "@/components/ui/avatar";
import { Badge, BadgeDot } from "@/components/ui/badge";
import { Busca } from "@/components/ui/busca";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/field";
import { dataLocal, diaDoFormulario } from "@/lib/competencia";
import { formatarMoeda, textoParaBusca } from "@/lib/formatacao";
import { normalizarTelefone } from "@/lib/telefone";
import { resumirEncomendas, situacaoEncomenda, SITUACAO_ENCOMENDA_LABEL, SITUACAO_ENCOMENDA_TONE, type SituacaoEncomenda } from "@/lib/encomenda";
import type { EmbalagemDisponivel } from "@/lib/embalagens";
import type { FinalizacaoDisponivel } from "@/lib/finalizacoes";
import type { TipoProduto } from "@/lib/types/database";

const EncomendaDetalheModal = dynamic(() => import("./encomenda-detalhe-modal").then(m => m.EncomendaDetalheModal), { ssr: false });

type Acerto = NonNullable<EncomendaDetalhe["acerto"]>;
type Encomenda = Omit<EncomendaDetalhe, "acerto"> & {
  encomenda_acertos: Acerto | Acerto[] | null;
};

const prioridade: SituacaoEncomenda[] = ["atrasada", "entregue_pendente", "agendada", "acertada", "cancelada"];
const opcoes = {
  todas: "Todas", abertas: "Em aberto", entregar: "A entregar", atrasada: "Atrasadas", entregue_pendente: "A receber",
  agendada: "Agendadas", acertada: "Acertadas", cancelada: "Canceladas",
};
const colunas = "grid items-center gap-x-3 grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_7rem_10rem_7.5rem_1.25rem] xl:grid-cols-[minmax(0,1fr)_9rem_11rem_9rem_1.25rem]";
const dataCurta = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

export function EncomendasLista({ encomendasIniciais, produtos, embalagens, finalizacoes, hoje }: {
  encomendasIniciais: Encomenda[];
  embalagens: EmbalagemDisponivel[];
  finalizacoes: FinalizacaoDisponivel[];
  produtos: { id: string; nome: string; preco: number; tipo_produto: TipoProduto }[];
  hoje: string;
}) {
  const params = useSearchParams();
  const selecionadaId = params.get("encomenda");

  function alterar(chave: "encomenda" | "filtro", valor?: string) {
    const url = new URL(window.location.href);
    if (valor) url.searchParams.set(chave, valor);
    else url.searchParams.delete(chave);
    window.history.replaceState(null, "", url);
  }
  const selecionar = (id?: string) => alterar("encomenda", id);
  const setFiltro = (valor: string) => alterar("filtro", valor === "todas" ? undefined : valor);
  const [busca, setBusca] = useState("");
  const param = params.get("filtro");
  const filtro = param === "acertos" ? "entregue_pendente" : param && Object.hasOwn(opcoes, param) ? param : "todas";
  const [ordem, setOrdem] = useState("prioridade");

  if (!encomendasIniciais.length) return <EmptyState icon={Package} title="Nenhuma encomenda registrada." />;

  const lista = encomendasIniciais.map(({ encomenda_acertos, ...e }) => {
    const acerto = Array.isArray(encomenda_acertos) ? encomenda_acertos[0] ?? null : encomenda_acertos;
    const entrega = e.data_entrega_prevista ? diaDoFormulario(e.data_entrega_prevista) : null;
    const situacao = situacaoEncomenda({ status: e.status, entrega, acerto }, hoje);
    const data = acerto ? dataLocal(new Date(acerto.data)) : entrega ?? dataLocal(new Date(e.data_pedido));
    return { ...e, acerto, entrega, data, situacao };
  });
  const selecionada = lista.find(e => e.id === selecionadaId);
  const { quantidades, entregar, receber, recebido } = resumirEncomendas(lista);
  const aEntregar = quantidades.agendada + quantidades.atrasada;
  const totais = { ...quantidades, todas: lista.length, entregar: aEntregar, abertas: aEntregar + quantidades.entregue_pendente };
  const resumo = [
    { chave: "entregar", titulo: "A entregar", valor: entregar, icone: Truck, cor: "bg-berinjela-50 text-berinjela",
      detalhe: [quantidades.atrasada && `${quantidades.atrasada} ${quantidades.atrasada === 1 ? "atrasada" : "atrasadas"}`,
        quantidades.agendada && `${quantidades.agendada} ${quantidades.agendada === 1 ? "agendada" : "agendadas"}`].filter(Boolean).join(" · ") || "Nenhuma entrega" },
    { chave: "entregue_pendente", titulo: "A receber", valor: receber, icone: Clock3, cor: "bg-atencao-bg text-atencao-text",
      detalhe: quantidades.entregue_pendente ? `${quantidades.entregue_pendente} aguardando acerto` : "Sem acertos pendentes" },
    { chave: "acertada", titulo: "Recebido", valor: recebido, icone: CheckCheck, cor: "bg-white/15 text-white",
      detalhe: `${quantidades.acertada} ${quantidades.acertada === 1 ? "acerto" : "acertos"} no histórico` },
  ] as const;
  const termo = textoParaBusca(busca);
  const telefone = normalizarTelefone(termo);
  const visiveis = lista.filter(e => (filtro === "todas" || e.situacao === filtro ||
    (filtro === "abertas" && e.situacao !== "cancelada" && e.situacao !== "acertada") ||
    (filtro === "entregar" && (e.situacao === "agendada" || e.situacao === "atrasada"))) &&
    (!termo || textoParaBusca([e.clientes?.nome, ...e.pedido_itens.map(i => i.produtos?.nome)].join(" ")).includes(termo)
      || (telefone && normalizarTelefone(e.clientes?.telefone ?? "").includes(telefone))));
  visiveis.sort((a, b) => {
    const recentes = b.data_pedido.localeCompare(a.data_pedido);
    if (ordem === "cliente") return (a.clientes?.nome ?? "").localeCompare(b.clientes?.nome ?? "", "pt-BR") || recentes;
    if (ordem === "recentes") return recentes;
    const diferenca = prioridade.indexOf(a.situacao) - prioridade.indexOf(b.situacao);
    if (diferenca) return diferenca;
    if (a.situacao === "acertada") return b.data.localeCompare(a.data) || recentes;
    return (a.entrega ?? "9999").localeCompare(b.entrega ?? "9999") || recentes;
  });

  return (
    <>
      <div role="group" aria-label="Filtrar pelo resumo de encomendas"
        className="mb-5 grid grid-cols-2 overflow-hidden rounded-[1.25rem] border border-border bg-white shadow-sm sm:mb-6 sm:grid-cols-3">
        {resumo.map(({ chave, titulo, valor, icone: Icone, cor, detalhe }) => (
          <button key={chave} type="button" aria-pressed={filtro === chave}
            onClick={() => setFiltro(filtro === chave ? "todas" : chave)}
            className={`group relative flex min-w-0 flex-col items-start p-3.5 text-left transition-colors focus-visible:-outline-offset-4 aria-pressed:inset-ring-2 aria-pressed:inset-ring-rosa sm:p-5 xl:px-6 ${
              chave === "acertada"
                ? "bg-berinjela text-white hover:bg-[#493441] focus-visible:outline-white aria-pressed:inset-ring-[#efaec3] max-sm:col-span-2 max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:items-center max-sm:gap-x-3"
                : "text-berinjela hover:bg-berinjela-50/60 aria-pressed:bg-rosa/5"
            } ${chave === "entregue_pendente" ? "border-l border-border" : ""}`}>
            <span className="flex items-center gap-2 text-[13px] font-semibold sm:text-sm">
              <span className={`grid size-8 shrink-0 place-items-center rounded-[10px] ${cor}`}><Icone className="size-[17px]" /></span>
              {titulo}
            </span>
            <span className={`text-xl font-bold tracking-[-0.04em] wrap-anywhere lg:text-[28px] ${chave === "acertada" ? "sm:mt-2 max-sm:row-span-2" : "mt-2"}`}>{formatarMoeda(valor)}</span>
            <span className={`mt-1 text-xs sm:text-[13px] ${chave === "acertada" ? "text-white/80" : chave === "entregar" && quantidades.atrasada ? "font-semibold text-erro-text" : "text-neutro-500"}`}>{detalhe}</span>
            <ArrowUpRight aria-hidden className="absolute top-6 right-5 size-4 opacity-40 transition group-hover:opacity-100 motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5 max-sm:hidden" />
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Busca label="Buscar cliente, telefone ou produto" placeholder="Buscar cliente ou produto" valor={busca} onChange={setBusca} />
        <div className="grid w-full gap-2 min-[370px]:grid-cols-[1.2fr_1fr] sm:w-auto">
          <Select aria-label="Filtrar por situação" value={filtro} onChange={e => setFiltro(e.target.value)}>
            {(["todas", "abertas", "entregar", ...prioridade] as const).map(chave => chave !== "cancelada" || totais.cancelada > 0 || filtro === chave
              ? <option key={chave} value={chave}>{opcoes[chave]} ({totais[chave]})</option> : null)}
          </Select>
          <Select aria-label="Ordenar encomendas" value={ordem} onChange={e => setOrdem(e.target.value)}>
            <option value="prioridade">Prioridade</option>
            <option value="recentes">Recentes</option>
            <option value="cliente">Por cliente</option>
          </Select>
        </div>
      </div>

      <span className="sr-only" role="status">
        {visiveis.length === 1 ? "1 encomenda encontrada" : `${visiveis.length} encomendas encontradas`}
      </span>
      {visiveis.length ? (
        <section aria-label="Lista de encomendas" className="rounded-[1.25rem] border border-border bg-white shadow-sm">
          <div aria-hidden className={`${colunas} border-b border-border px-5 py-3.5 text-[13px] font-semibold text-neutro-500 max-lg:hidden xl:px-6`}>
            <span>Cliente e produtos</span><span>Referência</span><span>Situação</span><span className="text-right">Valor</span>
          </div>
          <ul className="divide-y divide-border">
            {visiveis.map(e => {
              const cliente = e.clientes?.nome || "Sem cliente";
              const itens = e.pedido_itens.map(i => `${i.quantidade}× ${i.produtos?.nome.replace(/\s*[–—-]\s*repasse$/i, "") ?? "Produto"}`).join(" · ");
              const tom = SITUACAO_ENCOMENDA_TONE[e.situacao];
              const pago = e.acerto && e.situacao !== "cancelada" ? e.acerto.valor_recebido : null;
              const rotuloData = e.acerto ? "Acerto" : e.entrega ? "Entrega" : "Pedido";
              return (
                <li key={e.id} className="first:rounded-t-[1.25rem] last:rounded-b-[1.25rem]">
                  <button type="button" aria-haspopup="dialog" onClick={() => selecionar(e.id)}
                    className={`group w-full cursor-pointer gap-y-3 rounded-[inherit] px-4 py-4 text-left transition-colors hover:bg-berinjela-50/55 focus-visible:-outline-offset-4 sm:px-5 xl:px-6 xl:py-5 ${colunas}`}>
                    <span className="flex min-w-0 items-center gap-3 max-lg:col-span-2">
                      <Avatar nome={cliente} className="size-11 text-sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-bold tracking-[-0.02em] wrap-anywhere group-hover:text-rosa">{cliente}</span>
                        <span className="mt-0.5 block text-[13px] leading-5 wrap-anywhere text-neutro-500">{itens}</span>
                      </span>
                      <ArrowUpRight className="size-4 shrink-0 text-neutro-400 lg:hidden" />
                    </span>
                    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-neutro-500 max-lg:col-span-2 max-lg:row-start-3 lg:flex-col lg:items-start">
                      <CalendarDays className="size-3.5 lg:hidden" />{rotuloData}
                      <time dateTime={e.data} className="text-[13px] font-medium text-neutro-700">{dataCurta.format(new Date(e.data))}</time>
                    </span>
                    <span className="min-w-0"><Badge tone={tom} className="max-w-full px-2!"><BadgeDot tone={tom} />{SITUACAO_ENCOMENDA_LABEL[e.situacao]}</Badge></span>
                    <span className="text-right">
                      <span className={`block text-[15px] font-bold tracking-[-0.02em] ${e.situacao === "cancelada" ? "text-neutro-500 line-through" : ""}`}>
                        {formatarMoeda(pago ?? e.valor_total)}
                      </span>
                      {pago !== null && Number(pago) !== Number(e.valor_total) && (
                        <span className="block text-xs text-neutro-500">de {formatarMoeda(e.valor_total)}</span>
                      )}
                    </span>
                    <ArrowUpRight className="size-4 text-neutro-400 transition group-hover:text-rosa motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5 max-lg:hidden" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <EmptyState icon={Package} title="Nenhuma encomenda encontrada." action={
          <Button variant="secondary" onClick={() => { setBusca(""); setFiltro("todas"); }}>Limpar filtros</Button>
        } />
      )}
      {selecionada && <EncomendaDetalheModal key={selecionada.id} encomenda={selecionada}
        embalagens={embalagens} finalizacoes={finalizacoes} produtos={produtos} onClose={() => selecionar()} />}
    </>
  );
}
