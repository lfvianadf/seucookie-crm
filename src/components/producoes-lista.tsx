"use client";

import { useState, type ComponentProps } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, Cookie, Factory, Pencil } from "lucide-react";
import { ProducaoModal } from "@/components/producao-modal";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import { Busca } from "@/components/ui/busca";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { Select } from "@/components/ui/field";
import { excluirProducao } from "@/lib/actions/producao";
import { dataLocal, instanteProducao, mesValido, rotuloMes } from "@/lib/competencia";
import { textoParaBusca } from "@/lib/formatacao";
import type { Database } from "@/lib/types/database";

type Producao = Database["public"]["Tables"]["producoes"]["Row"] & {
  receitas: { nome: string } | null;
  produtos: { nome: string; foto_url: string | null } | null;
};

export function ProducoesLista({ producoes, receitas, produtos }: {
  producoes: Producao[];
} & Pick<ComponentProps<typeof ProducaoModal>, "receitas" | "produtos">) {
  const [busca, setBusca] = useState("");
  const filtro = useSearchParams().get("mes");
  const mes = mesValido(filtro) ? filtro : "";
  const termo = textoParaBusca(busca);
  const lista = producoes.map(p => ({ ...p, dia: dataLocal(instanteProducao(p.data)) }));
  const meses = [...new Set(lista.map(p => p.dia.slice(0, 7)))];
  const visiveis = lista.filter(p => p.dia.startsWith(mes) &&
    textoParaBusca([p.receitas?.nome, p.produtos?.nome].join(" ")).includes(termo));
  const total = visiveis.reduce((soma, p) => soma + p.quantidade_produzida, 0);

  function mudarMes(valor: string) {
    const url = new URL(window.location.href);
    if (valor) url.searchParams.set("mes", valor);
    else url.searchParams.delete("mes");
    window.history.replaceState(null, "", url);
  }

  if (!producoes.length) return <EmptyState icon={Factory} title="Nenhuma produção registrada." />;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Busca label="Buscar produto ou receita" valor={busca} onChange={setBusca} />
        <div className="w-full sm:w-56">
          <Select aria-label="Mês da produção" value={mes} onChange={e => mudarMes(e.target.value)}>
            <option value="">Todos os meses</option>
            {mes && !meses.includes(mes) && <option value={mes}>{rotuloMes(mes)}</option>}
            {meses.map(m => <option key={m} value={m}>{rotuloMes(m)}</option>)}
          </Select>
        </div>
      </div>
      {visiveis.length ? (
        <section className="rounded-[1.25rem] border border-border bg-white shadow-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border p-4 sm:px-6 sm:py-5">
            <h2 className="text-lg font-bold tracking-[-0.03em]">Histórico de fornadas</h2>
            <p className="text-sm text-neutro-500" role="status">
              {visiveis.length} {visiveis.length === 1 ? "fornada" : "fornadas"} · <strong className="text-berinjela">{total.toLocaleString("pt-BR")} {total === 1 ? "cookie" : "cookies"}</strong>
            </p>
          </div>
          <ul className="divide-y divide-border">
            {visiveis.map(p => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-berinjela-50/40 sm:px-6">
                <Link href={`/insumos/producao/${p.id}`} className="group flex min-w-0 flex-1 basis-60 items-center gap-3 py-1 sm:gap-4">
                  <span className="relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-berinjela-50 text-neutro-500">
                    {p.produtos?.foto_url ? <Image src={p.produtos.foto_url} alt="" fill sizes="48px" className="object-cover" />
                      : <Cookie className="size-6" strokeWidth={1.5} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[15px] font-semibold wrap-anywhere group-hover:underline">
                      {p.produtos?.nome ?? p.receitas?.nome ?? "Fornada"} <ArrowUpRight className="size-3.5 shrink-0 text-neutro-400" />
                    </span>
                    <span className="mt-0.5 block text-[13px] text-neutro-500">
                      <time dateTime={p.dia}>{p.dia.split("-").reverse().join("/")}</time>
                      {p.receitas && p.receitas.nome !== p.produtos?.nome && " · " + p.receitas.nome}
                    </span>
                  </span>
                  <span className="text-right text-sm font-semibold text-salvia-text">
                    +{p.quantidade_produzida} <span className="block text-xs font-medium sm:inline">{p.quantidade_produzida === 1 ? "cookie" : "cookies"}</span>
                  </span>
                </Link>
                <div className="ml-auto flex items-center gap-1">
                  <ProducaoModal receitas={receitas} produtos={produtos} producaoExistente={p} trigger={
                    <IconButton aria-label={`Editar produção de ${p.produtos?.nome ?? "cookies"}`} title="Editar produção">
                      <Pencil className="size-4" />
                    </IconButton>
                  } />
                  <ConfirmDeleteButton itemName={`Produção de ${p.quantidade_produzida} ${p.produtos?.nome ?? "cookies"}`}
                    label="produção" onConfirm={excluirProducao.bind(null, p.id)} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : <EmptyState icon={Factory} title="Nenhuma produção encontrada." action={
        <Button variant="secondary" onClick={() => { setBusca(""); mudarMes(""); }}>Limpar filtros</Button>
      } />}
    </>
  );
}
