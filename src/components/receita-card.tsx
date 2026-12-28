"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { AlertCircle, ArrowUpRight, BookOpen, Cookie, Copy, Pencil, Trash2 } from "lucide-react";
import { ReceitaModal } from "@/components/receita-modal";
import { ReceitaCustoModal } from "@/components/receita-custo-modal";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import { Busca } from "@/components/ui/busca";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { useToast } from "@/components/ui/toast";
import { calcularCustoPrecificacao, type ItemCusto } from "@/lib/receita-custo";
import { duplicarReceita, excluirReceita, type IngredienteReceita } from "@/lib/actions/receitas";
import type { UnidadeBase, CategoriaInsumo } from "@/lib/types/database";
import { formatarMoeda, textoParaBusca } from "@/lib/formatacao";

type Insumo = { id: string; nome: string; unidade_base: UnidadeBase; categoria: CategoriaInsumo };
type Receita = {
  id: string;
  nome: string;
  foto: string | null;
  rendimento_cookies: number;
  custoReceita: number;
  custoPorCookie: number;
  cookiesPossiveis: number;
  itens: IngredienteReceita[];
  detalhamento: ItemCusto[];
};

export function ReceitasLista({ receitas, insumos }: { receitas: Receita[]; insumos: Insumo[] }) {
  const [busca, setBusca] = useState("");
  const [disponiveis, setDisponiveis] = useState(false);
  const termo = textoParaBusca(busca);
  const comEstoque = receitas.filter(r => r.cookiesPossiveis > 0);
  const visiveis = (disponiveis ? comEstoque : receitas).filter(r =>
    textoParaBusca(r.nome).includes(termo) || r.detalhamento.some(i => textoParaBusca(i.nome).includes(termo))
  );

  if (!receitas.length) return <EmptyState icon={BookOpen} title="Nenhuma receita cadastrada." />;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Busca label="Buscar receita ou ingrediente" valor={busca} onChange={setBusca} />
        <div className="flex items-center gap-2 text-[13px] font-medium" role="group" aria-label="Filtrar receitas">
          <button type="button" aria-pressed={!disponiveis} onClick={() => setDisponiveis(false)}
            className="min-h-11 cursor-pointer rounded-lg px-3 text-neutro-500 hover:bg-berinjela-100/60 aria-pressed:bg-berinjela aria-pressed:text-white">
            Todas ({receitas.length})
          </button>
          <button type="button" aria-pressed={disponiveis} onClick={() => setDisponiveis(true)}
            className="min-h-11 cursor-pointer rounded-lg px-3 text-salvia-text hover:bg-salvia-bg aria-pressed:bg-salvia-text aria-pressed:text-white">
            Com estoque ({comEstoque.length})
          </button>
        </div>
      </div>
      {visiveis.length ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-4">
          {visiveis.map(r => <ReceitaCard key={r.id} receita={r} insumos={insumos} />)}
        </div>
      ) : <EmptyState icon={BookOpen} title="Nenhuma receita encontrada." action={
        <Button variant="secondary" onClick={() => { setBusca(""); setDisponiveis(false); }}>Limpar filtros</Button>
      } />}
    </>
  );
}

function ReceitaCard({ receita, insumos }: { receita: Receita; insumos: Insumo[] }) {
  const [modal, setModal] = useState<"ficha" | "editar" | "excluir" | null>(null);
  const [duplicando, iniciar] = useTransition();
  const toast = useToast();
  const { id, nome, foto, rendimento_cookies, custoReceita, custoPorCookie, cookiesPossiveis, detalhamento } = receita;
  const limite = detalhamento.find(i => i.ehGargalo);
  const referencia = calcularCustoPrecificacao(custoPorCookie, detalhamento, receita.itens.length);
  const custoPrecificacao = referencia === null ? "Pendente" : formatarMoeda(referencia);

  function duplicar() {
    iniciar(async () => {
      try {
        await duplicarReceita(id);
        setModal(null);
        toast("Receita duplicada");
      } catch {
        setModal(null);
        toast("Não foi possível duplicar a receita.", "error");
      }
    });
  }

  return (
    <article className="min-w-0">
      <ReceitaCustoModal open={modal === "ficha"} onOpenChange={aberto => setModal(aberto ? "ficha" : null)}
        nome={nome} rendimento={rendimento_cookies} custoReceita={custoReceita} custoPorCookie={custoPorCookie}
        custoPrecificacao={custoPrecificacao} cookiesPossiveis={cookiesPossiveis} itens={detalhamento}
        acoes={
          <>
            <IconButton aria-label={`Excluir ${nome}`} title="Excluir" tone="destructive" size="toque" className="mr-auto"
              disabled={duplicando} onClick={() => setModal("excluir")}><Trash2 className="size-4" /></IconButton>
            <IconButton aria-label="Duplicar receita" tone="secondary" loading={duplicando} onClick={duplicar}><Copy /></IconButton>
            <IconButton aria-label="Editar receita" tone="secondary" aria-haspopup="dialog" disabled={duplicando} onClick={() => setModal("editar")}><Pencil /></IconButton>
          </>
        }>
        <span className="flex w-full items-center gap-3">
          <span className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-rosa/10 text-rosa">
            {foto ? <Image src={foto} alt="" fill sizes="64px" className="object-cover" />
              : <Cookie className="size-7" strokeWidth={1.5} />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold wrap-anywhere">{nome}</span>
            <span className="mt-1 block text-[13px] text-neutro-500">{receita.itens.length} {receita.itens.length === 1 ? "insumo" : "insumos"} · Rende {rendimento_cookies} cookies</span>
          </span>
          <ArrowUpRight aria-hidden className="size-4 shrink-0 text-neutro-400 transition-colors group-hover:text-rosa" />
        </span>
        <span className="mt-5 grid w-full gap-y-2 text-[13px] text-neutro-500 sm:grid-cols-[1fr_2fr] sm:items-end">
          <span className="flex items-center justify-between gap-2 sm:block sm:pr-3">
            Por cookie
            <strong className="block text-lg font-semibold tracking-tight text-berinjela sm:mt-1">{formatarMoeda(custoPorCookie)}</strong>
          </span>
          <span className="flex items-center justify-between gap-2 sm:block sm:border-l sm:border-border sm:pl-4">
            Custo de precificação (+10%)
            <strong className="block text-lg font-semibold tracking-tight text-berinjela sm:mt-1">{custoPrecificacao}</strong>
          </span>
          <span className="flex items-center justify-between gap-2 sm:col-span-2">
            Por receita
            <strong className="text-lg font-semibold tracking-tight text-berinjela">{formatarMoeda(custoReceita)}</strong>
          </span>
        </span>
        <span className="mt-4 flex w-full items-center gap-2 border-t border-border pt-3 text-[13px]">
          {cookiesPossiveis > 0 ? (
            <span className="text-salvia-text">Estoque para <strong>{cookiesPossiveis} {cookiesPossiveis === 1 ? "cookie" : "cookies"}</strong></span>
          ) : (
            <span className="flex items-center gap-1.5 text-erro-text wrap-anywhere">
              <AlertCircle className="size-4 shrink-0" />{limite ? "Falta " + limite.nome : "Sem ingredientes disponíveis"}
            </span>
          )}
        </span>
      </ReceitaCustoModal>
      {modal === "editar" && <ReceitaModal insumos={insumos} open onOpenChange={() => setModal(null)} receitaExistente={receita} />}
      <ConfirmDeleteButton semBotao open={modal === "excluir"} onOpenChange={() => setModal(null)}
        itemName={nome} label="receita" onConfirm={excluirReceita.bind(null, id)} />
    </article>
  );
}
