"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { ArrowUpRight, Pencil, Plus } from "lucide-react";
import { AjusteInventarioModal } from "./ajuste-inventario-modal";
import { EntradaInsumoModal } from "./entrada-insumo-modal";
import { ConfirmDeleteButton } from "./confirm-delete-button";
import { ProducaoModal } from "./producao-modal";
import { excluirProducao } from "@/lib/actions/producao";
import { excluirInsumo } from "@/lib/actions/insumos";
import { InsumoModal } from "./insumo-modal";
import { LoteModal } from "./lote-modal";
import { LinkFicha } from "./link-ficha";
import { Modal } from "./modal";
import { Button } from "./ui/button";
import { IconButton } from "./ui/icon-button";
import { Skeleton } from "./ui/skeleton";
import type { DadosOperacionais } from "./operacional";
import type { ReceitasLista } from "./receita-card";
import type { ProducoesLista } from "./producoes-lista";
import { diaDoFormulario, instanteProducao } from "@/lib/competencia";
import { formatarMoeda } from "@/lib/formatacao";
import { UNIDADE_GRANDE } from "@/lib/unidade";
import { createClient } from "@/lib/supabase/client";

type Insumo = DadosOperacionais["insumos"][number];
type Fichas = {
  insumoId: string | null;
  fornadaId: string | null;
  insumos: Insumo[];
  produtos: DadosOperacionais["produtos"];
  fichas: ComponentProps<typeof ReceitasLista>["receitas"];
  fornadas: ComponentProps<typeof ProducoesLista>["producoes"];
};

function fechar() {
  if (window.history.state?.fichaOperacional) return window.history.back();
  const url = new URL(window.location.href);
  url.searchParams.delete("insumo");
  url.searchParams.delete("fornada");
  window.history.replaceState(null, "", url);
}

const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza" });
const quantidade = (q: number) => q.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

async function buscarHistorico(id: string) {
  const db = createClient();
  const [{ data: lotes }, { data: ajustes }] = await Promise.all([
    db.from("insumo_lotes").select("id,quantidade,quantidade_restante,preco_unitario,data")
      .eq("insumo_id", id).is("ajuste_id", null).order("data", { ascending: false }).throwOnError(),
    db.from("insumo_ajustes").select("id,quantidade_anterior,quantidade_fisica,motivo,data")
      .eq("insumo_id", id).order("data", { ascending: false }).throwOnError(),
  ]);
  return { lotes, ajustes };
}

// A chave é o próprio insumo recebido do servidor. Uma revalidação substitui o objeto e invalida a leitura.
const historicos = new WeakMap<Insumo, ReturnType<typeof buscarHistorico>>();

function Historico({ insumo }: { insumo: Insumo }) {
  const [consulta, setConsulta] = useState<Awaited<ReturnType<typeof buscarHistorico>> | "erro" | null>(null);
  const [tentativa, repetir] = useState(0);
  useEffect(() => {
    let ativo = true;
    const pedido = historicos.get(insumo) ?? buscarHistorico(insumo.id);
    historicos.set(insumo, pedido);
    pedido.then(dados => { if (ativo) setConsulta(dados); }).catch(() => {
      historicos.delete(insumo);
      if (ativo) setConsulta("erro");
    });
    return () => { ativo = false; };
  }, [insumo, tentativa]);

  if (!consulta) return <Skeleton className="h-24" />;
  if (consulta === "erro") return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm text-erro-text">
      Não foi possível carregar o histórico.
      <Button variant="secondary" size="sm" onClick={() => { setConsulta(null); repetir(t => t + 1); }}>Tentar novamente</Button>
    </div>
  );

  const { lotes, ajustes } = consulta;
  const unidade = insumo.unidade_base;
  return (
    <>
      <section>
        <h3 className="text-base font-bold tracking-tight">Entradas de compra</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-neutro-500">O consumo começa pelo lote mais antigo. Quando o estoque zera, a receita mantém o último custo médio.</p>
        {lotes.length ? (
          <ul className="mt-3 divide-y divide-border rounded-2xl border border-border">
            {lotes.map(lote => (
              <li key={lote.id} className="flex items-center gap-2 p-3 text-sm">
                <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">{diaDoFormulario(lote.data).split("-").reverse().join("/")}</p>
                    <p className="mt-0.5 text-xs text-neutro-500">{formatarMoeda(lote.preco_unitario * (unidade === "un" ? 1 : 1000))} / {UNIDADE_GRANDE[unidade]}</p>
                  </div>
                  <div className="sm:text-right">
                    <p className="font-medium">{quantidade(lote.quantidade)} {unidade}</p>
                    <p className="mt-0.5 text-xs text-neutro-500">{lote.quantidade_restante > 0 ? `Saldo de ${quantidade(lote.quantidade_restante)} ${unidade}` : "Lote esgotado"}</p>
                  </div>
                </div>
                <LoteModal lote={lote} unidadeBase={unidade} trigger={
                  <IconButton aria-label={`Corrigir entrada de ${diaDoFormulario(lote.data).split("-").reverse().join("/")}`} title="Corrigir entrada"><Pencil className="size-4" /></IconButton>
                } />
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-neutro-500">Nenhuma entrada registrada.</p>}
      </section>
      {ajustes.length > 0 && (
        <section>
          <h3 className="text-base font-bold tracking-tight">Ajustes de inventário</h3>
          <ul className="mt-3 divide-y divide-border rounded-2xl border border-border">
            {ajustes.map(a => (
              <li key={a.id} className="px-4 py-3 text-sm">
                <div className="flex flex-wrap justify-between gap-1">
                  <strong>{quantidade(a.quantidade_anterior)} → {quantidade(a.quantidade_fisica)} {unidade}</strong>
                  <time className="text-xs text-neutro-500" dateTime={a.data}>{new Date(a.data).toLocaleString("pt-BR", { timeZone: "America/Fortaleza", dateStyle: "short", timeStyle: "short" })}</time>
                </div>
                <p className="mt-1 wrap-anywhere text-neutro-700">{a.motivo}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export function FichaOperacional({ insumoId, fornadaId, insumos, fichas, fornadas, produtos }: Fichas) {
  const insumo = insumos.find(i => i.id === insumoId);
  const fornada = fornadas.find(f => f.id === fornadaId);
  if (insumo) {
    const porReceita = new Map(fichas.flatMap(r => {
      const item = r.itens.find(i => i.insumo_id === insumo.id);
      return item && r.rendimento_cookies > 0 ? [[r.id, item.quantidade / r.rendimento_cookies] as const] : [];
    }));
    const usos = fornadas.filter(p => porReceita.has(p.receita_id));
    return (
      <Modal open onClose={fechar} maxWidth="max-w-2xl" title={insumo.nome} description={insumo.arquivado ? "Insumo arquivado" : undefined}>
        <div className="space-y-6">
          <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-berinjela-50 p-4 text-[13px] text-neutro-500">
            <div><dt>Estoque atual</dt><dd className="mt-1 text-lg font-bold tracking-tight wrap-anywhere text-berinjela">{quantidade(insumo.estoque_atual)} {insumo.unidade_base}</dd></div>
            <div><dt>Custo médio</dt><dd className="mt-1 text-lg font-bold tracking-tight wrap-anywhere text-berinjela">{formatarMoeda(insumo.custo_medio_por_unidade)} <span className="text-sm font-medium">/ {UNIDADE_GRANDE[insumo.unidade_base]}</span></dd></div>
          </dl>
          {!insumo.arquivado && (
            <div className="flex flex-wrap items-center gap-2">
              <EntradaInsumoModal insumo={insumo} trigger={<IconButton aria-label="Registrar entrada" tone="primary" size="toque" aria-haspopup="dialog"><Plus /></IconButton>} />
              <AjusteInventarioModal insumo={insumo} />
              <InsumoModal insumoExistente={insumo} trigger={
                <IconButton aria-label="Editar insumo" tone="secondary" size="toque" aria-haspopup="dialog"><Pencil /></IconButton>
              } />
              <div className="ml-auto"><ConfirmDeleteButton itemName={insumo.nome} label="insumo" size="toque"
                onConfirm={async () => { await excluirInsumo(insumo.id); fechar(); }} /></div>
            </div>
          )}
          <Historico insumo={insumo} />
          <section>
            <h3 className="text-base font-bold tracking-tight">Consumo nas fornadas</h3>
            <p className="mt-1 text-[13px] text-neutro-500">{usos.length ? "Estimativa com as quantidades e o rendimento das receitas atuais." : "Nenhuma produção usou esse insumo ainda."}</p>
            <ul className="mt-2 divide-y divide-border">
              {usos.map(p => (
                <li key={p.id}>
                  <LinkFicha tipo="fornada" id={p.id} className="group flex items-center justify-between gap-3 py-3 text-sm">
                    <span className="min-w-0"><span className="block font-semibold wrap-anywhere group-hover:underline">{p.produtos?.nome ?? p.receitas?.nome}</span>
                      <span className="text-xs text-neutro-500">{dia.format(instanteProducao(p.data))} · {p.quantidade_produzida} cookies</span>
                    </span>
                    <span className="ml-auto shrink-0 font-medium">{quantidade(p.quantidade_produzida * (porReceita.get(p.receita_id) ?? 0))} {insumo.unidade_base}</span>
                    <ArrowUpRight className="size-4 shrink-0 text-neutro-500" />
                  </LinkFicha>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </Modal>
    );
  }

  if (!fornada) return <Modal open onClose={fechar} title="Registro indisponível"><p className="text-sm">Confira se este item ainda está cadastrado.</p></Modal>;
  const receita = fichas.find(r => r.id === fornada.receita_id);
  const fator = receita?.rendimento_cookies ? fornada.quantidade_produzida / receita.rendimento_cookies : 0;
  return (
    <Modal open onClose={fechar} title={fornada.produtos?.nome ?? receita?.nome ?? "Fornada"} maxWidth="max-w-xl"
      description={`${dia.format(instanteProducao(fornada.data))} · ${fornada.quantidade_produzida} cookies produzidos`}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-berinjela-50 p-4">
        <span className="text-sm font-medium">Custo estimado</span>
        <strong className="text-xl tracking-tight">{receita ? formatarMoeda(receita.custoReceita * fator) : "—"}</strong>
      </div>
      <h3 className="text-base font-bold tracking-tight">Insumos da fornada</h3>
      <p className="mt-1 text-[13px] leading-relaxed text-neutro-500">Estimativa com a ficha atual de {receita?.nome ?? "produção"} e os custos médios de hoje.</p>
      {receita?.detalhamento.length ? (
        <ul className="mt-4 divide-y divide-border">
          {receita.detalhamento.map(item => (
            <li key={item.insumoId}>
              <LinkFicha tipo="insumo" id={item.insumoId} className="group flex items-center gap-3 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold wrap-anywhere group-hover:underline">{item.nome}</span>
                  <span className="text-xs text-neutro-500">{quantidade(item.quantidade * fator)} {item.unidadeBase}</span>
                </span>
                <span className="font-semibold">{formatarMoeda(item.custoNaReceita * fator)}</span>
                <ArrowUpRight className="size-4 text-neutro-500" />
              </LinkFicha>
            </li>
          ))}
        </ul>
      ) : <p className="mt-4 text-sm text-neutro-500">Essa receita ainda não tem insumos cadastrados.</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <ConfirmDeleteButton size="toque" itemName={`${fornada.quantidade_produzida} × ${fornada.produtos?.nome ?? "cookies"}`}
          label="produção" onConfirm={async () => { await excluirProducao(fornada.id); fechar(); }} />
        <ProducaoModal key={`${fornada.id}-${fornada.data}-${fornada.quantidade_produzida}-${fornada.produto_id}-${fornada.receita_id}`}
          receitas={fichas} produtos={produtos.filter(p => !p.arquivado || p.id === fornada.produto_id)} producaoExistente={fornada}
          trigger={<IconButton aria-label="Editar produção" tone="secondary" size="toque" aria-haspopup="dialog"><Pencil /></IconButton>} />
      </div>
    </Modal>
  );
}
