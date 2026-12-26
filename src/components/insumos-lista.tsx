"use client";

import { useState } from "react";
import Link from "next/link";
import { Bean, Boxes, Candy, ChevronDown, Droplets, Milk, Package, Pencil, Plus, Wallet, Wheat } from "lucide-react";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import { EntradaInsumoModal } from "@/components/entrada-insumo-modal";
import { InsumoModal } from "@/components/insumo-modal";
import { Badge } from "@/components/ui/badge";
import { Busca } from "@/components/ui/busca";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { excluirInsumo } from "@/lib/actions/insumos";
import { agruparPorCategoria, CATEGORIA_LABEL } from "@/lib/categoria-insumo";
import { formatarMoeda, textoParaBusca } from "@/lib/formatacao";
import type { Database } from "@/lib/types/database";
import { UNIDADE_GRANDE } from "@/lib/unidade";

type Insumo = Pick<Database["public"]["Tables"]["insumos"]["Row"],
  "id" | "nome" | "categoria" | "unidade_base" | "estoque_atual" | "custo_medio_por_unidade" | "arquivado">;

const icones = {
  secos: Wheat, molhados: Droplets, cremes: Milk, chocolates: Bean,
  topping: Candy, embalagens: Package, outros: Boxes, custos: Wallet,
};

export function InsumosLista({ insumos }: { insumos: Insumo[] }) {
  const [busca, setBusca] = useState("");
  const [zerados, setZerados] = useState(false);
  const termo = textoParaBusca(busca);
  const ativos = insumos.filter(i => !i.arquivado);
  const arquivados = insumos.filter(i => i.arquivado);
  const semEstoque = ativos.filter(i => i.estoque_atual <= 0);
  const visiveis = (zerados ? semEstoque : ativos).filter(i =>
    textoParaBusca(i.nome + " " + CATEGORIA_LABEL[i.categoria]).includes(termo)
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Busca label="Buscar insumo ou categoria" valor={busca} onChange={setBusca} />
        <div className="flex items-center gap-2 text-[13px] font-medium" role="group" aria-label="Filtrar estoque">
          <button type="button" aria-pressed={!zerados} onClick={() => setZerados(false)}
            className="min-h-11 cursor-pointer rounded-lg px-3 text-neutro-500 hover:bg-berinjela-100/60 aria-pressed:bg-berinjela aria-pressed:text-white">
            Todos ({ativos.length})
          </button>
          <button type="button" aria-pressed={zerados} onClick={() => setZerados(true)}
            className="min-h-11 cursor-pointer rounded-lg px-3 text-erro-text hover:bg-erro-bg aria-pressed:bg-erro aria-pressed:text-white">
            Sem estoque ({semEstoque.length})
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {agruparPorCategoria(visiveis).map(({ categoria, label, itens }) => {
          const Icone = icones[categoria];
          const esgotados = itens.filter(i => i.estoque_atual <= 0).length;
          return (
            <details key={categoria} open={esgotados > 0 || !!termo}
              className="group overflow-hidden rounded-2xl border border-border bg-white shadow-sm">
              <summary className="flex min-h-16 cursor-pointer list-none items-center gap-2.5 px-3 py-2 transition-colors hover:bg-berinjela-50/60 sm:px-5 [&::-webkit-details-marker]:hidden">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-rosa/10 text-rosa"><Icone className="size-[18px]" /></span>
                <span className="min-w-0 flex-1 text-sm font-semibold wrap-anywhere">
                  {label} <span className="ml-1 text-xs font-normal text-neutro-500">{itens.length}</span>
                </span>
                {esgotados > 0 && !zerados && <Badge tone="erro">{esgotados} sem estoque</Badge>}
                <ChevronDown className="size-4 shrink-0 text-neutro-500 transition-transform group-open:rotate-180" />
              </summary>
              <ul className="divide-y divide-border border-t border-border">
                {itens.map(i => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-x-3 px-3 py-2.5 transition-colors hover:bg-berinjela-50/40 sm:px-5">
                    <Link href={`/insumos/${i.id}`} className="grid min-h-11 min-w-0 flex-1 basis-60 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 text-sm hover:underline hover:underline-offset-4 lg:grid-cols-[1fr_7rem_10rem]">
                      <span className="font-medium wrap-anywhere">{i.nome}</span>
                      <span className={`text-right font-semibold ${i.estoque_atual <= 0 ? "text-erro-text" : ""}`}>
                        <span className="sr-only">Estoque </span>{Number(i.estoque_atual).toLocaleString("pt-BR")} {i.unidade_base}
                      </span>
                      <span className="col-span-2 text-xs text-neutro-500 lg:col-span-1 lg:text-right">
                        {formatarMoeda(i.custo_medio_por_unidade)} / {UNIDADE_GRANDE[i.unidade_base]} em média
                      </span>
                    </Link>
                    <div className="ml-auto flex items-center justify-end gap-1 max-sm:mt-1 max-sm:w-full max-sm:[&>span:first-child]:mr-auto">
                      <EntradaInsumoModal insumo={i} trigger={
                        <Button size="sm" variant="secondary" aria-label={`Registrar entrada de ${i.nome}`}>
                          <Plus className="size-4" />Entrada
                        </Button>
                      } />
                      <InsumoModal insumoExistente={i} trigger={
                        <IconButton aria-label={`Editar ${i.nome}`} title="Editar"><Pencil className="size-4" /></IconButton>
                      } />
                      <ConfirmDeleteButton itemName={i.nome} onConfirm={excluirInsumo.bind(null, i.id)} />
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </div>
      {!visiveis.length && <EmptyState icon={Package} title={!ativos.length ? "Nenhum insumo ativo." :
        zerados && !semEstoque.length ? "Todos os insumos têm estoque." : "Nenhum insumo encontrado."}
        action={ativos.length ? <Button variant="secondary" onClick={() => { setBusca(""); setZerados(false); }}>Limpar filtros</Button> : undefined} />}
      {arquivados.length > 0 && (
        <details className="mt-5 text-sm text-neutro-700">
          <summary className="cursor-pointer py-3 font-medium">Arquivados ({arquivados.length})</summary>
          <ul>{arquivados.map(i => <li key={i.id}>
            <Link className="inline-block min-h-11 py-3 underline" href={`/insumos/${i.id}`}>{i.nome}</Link>
          </li>)}</ul>
        </details>
      )}
    </>
  );
}
