"use client";

import { Activity, useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BookOpen, Factory, Package, Plus, Receipt, RefreshCw } from "lucide-react";
import { ContextoNotas } from "./modal-notas";
import { InsumosLista } from "./insumos-lista";
import { InsumoModal } from "./insumo-modal";
import { ReceitasLista } from "./receita-card";
import { ReceitaModal } from "./receita-modal";
import { ProducoesLista } from "./producoes-lista";
import { ProducaoModal } from "./producao-modal";
import { PageHeader } from "./ui/page-header";
import { Button } from "./ui/button";
import { IconButton } from "./ui/icon-button";
import { calcularCustoReceita } from "@/lib/receita-custo";
import type { Database } from "@/lib/types/database";

const Ficha = dynamic(() => import("./ficha-operacional").then(m => m.FichaOperacional), { ssr: false });

type Tabelas = Database["public"]["Tables"];
export type DadosOperacionais = {
  insumos: Pick<Tabelas["insumos"]["Row"], "id" | "nome" | "categoria" | "unidade_base" | "arquivado" | "custo_medio_por_unidade" | "estoque_atual">[];
  receitas: (Pick<Tabelas["receitas"]["Row"], "id" | "nome" | "rendimento_cookies"> & {
    receita_insumos: Pick<Tabelas["receita_insumos"]["Row"], "insumo_id" | "receita_id" | "quantidade">[];
  })[];
  produtos: Pick<Tabelas["produtos"]["Row"], "id" | "nome" | "foto_url" | "receita_id">[];
  producoes: Tabelas["producoes"]["Row"][];
};

const abas = [
  { id: "insumos", nome: "Insumos", icone: Package },
  { id: "receitas", nome: "Receitas", icone: BookOpen },
  { id: "producoes", nome: "Produções", icone: Factory },
];

export function Operacional({ insumos, receitas, produtos, producoes, children }: DadosOperacionais & { children: React.ReactNode }) {
  const params = useSearchParams();
  const caminho = usePathname();
  const aba = abas.find(a => a.id === params.get("aba"))?.id ?? "insumos";
  const insumo = params.get("insumo");
  const fornada = params.get("fornada");
  const router = useRouter();
  const [retorno, setRetorno] = useState("/insumos");
  const [atualizando, iniciar] = useTransition();

  const fichas = useMemo(() => receitas.map(({ receita_insumos, ...r }) => ({
    ...r, ...calcularCustoReceita(r, receita_insumos, insumos),
    foto: produtos.find(p => p.receita_id === r.id && p.foto_url)?.foto_url ?? null,
    itens: receita_insumos.map(({ insumo_id, quantidade }) => ({ insumo_id, quantidade })),
  })), [insumos, produtos, receitas]);
  const fornadas = useMemo(() => {
    const porReceita = new Map(receitas.map(r => [r.id, r]));
    const porProduto = new Map(produtos.map(p => [p.id, p]));
    return producoes.map(p => ({ ...p, receitas: porReceita.get(p.receita_id) ?? null, produtos: porProduto.get(p.produto_id) ?? null }));
  }, [producoes, produtos, receitas]);

  // Uma nova leitura ao voltar depois de alguns minutos, sem consultas em segundo plano.
  useEffect(() => {
    const inicio = Date.now();
    function aoVoltar() {
      if (!document.hidden && Date.now() - inicio > 300_000) iniciar(() => router.refresh());
    }
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [router, insumos]);

  return (
    <div className="mx-auto max-w-6xl max-sm:[&>header>div:last-child]:w-full max-sm:[&>header>div:last-child>span>button]:w-full">
      <PageHeader title="Operacional" action={
        <>
          {aba === "insumos" && (
            <Link href="/insumos/notas" onNavigate={() => setRetorno("/insumos" + window.location.search)} scroll={false} prefetch={false} aria-haspopup="dialog"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong bg-white px-3 text-sm font-semibold transition-colors hover:bg-berinjela-50">
              <Receipt className="size-4" />Notas fiscais
            </Link>
          )}
          {aba === "insumos" && <InsumoModal trigger={<Button><Plus className="size-4" />Novo insumo</Button>} />}
          {aba === "receitas" && <ReceitaModal insumos={insumos} trigger={<Button><Plus className="size-4" />Nova receita</Button>} />}
          {aba === "producoes" && <ProducaoModal receitas={receitas} produtos={produtos} abrirAoEntrar={params.get("nova") === "1" && !fornada && !insumo} />}
        </>
      } />

      <div className="mb-6 flex items-center justify-between gap-1 border-b border-border-strong">
        <nav aria-label="Operacional" className="flex min-w-0 flex-1 gap-4 sm:gap-6">
          {abas.map(({ id, nome, icone: Icone }) => {
            const url = new URLSearchParams(params);
            if (id === "insumos") url.delete("aba"); else url.set("aba", id);
            const href = "/insumos" + (url.size ? "?" + url : "");
            return (
              <Link key={id} href={href} prefetch={false} aria-current={aba === id ? "page" : undefined}
                onNavigate={e => { e.preventDefault(); if (aba !== id) window.history.pushState(null, "", href); }}
                className="-mb-px flex min-h-12 items-center justify-center gap-2 border-b-[3px] border-transparent px-0.5 text-[13px] font-medium text-neutro-500 transition-colors hover:text-berinjela aria-[current=page]:border-rosa aria-[current=page]:font-bold aria-[current=page]:text-berinjela sm:px-1 sm:text-[15px]">
                <Icone className="hidden size-[18px] sm:block" />{nome}
                <span className="hidden text-xs font-medium text-neutro-500 lg:inline">{id === "insumos" ? insumos.filter(i => !i.arquivado).length : id === "receitas" ? receitas.length : producoes.length}</span>
              </Link>
            );
          })}
        </nav>
        <IconButton title="Atualizar dados" aria-label="Atualizar dados do Operacional" disabled={atualizando}
          onClick={() => iniciar(() => router.refresh())}>
          <RefreshCw className={`size-4 ${atualizando ? "animate-spin" : ""}`} />
        </IconButton>
      </div>

      <Activity mode={aba === "insumos" ? "visible" : "hidden"}><InsumosLista insumos={insumos} /></Activity>
      <Activity mode={aba === "receitas" ? "visible" : "hidden"}><ReceitasLista receitas={fichas} insumos={insumos} /></Activity>
      <Activity mode={aba === "producoes" ? "visible" : "hidden"}><ProducoesLista producoes={fornadas} /></Activity>
      {caminho === "/insumos" && (insumo || fornada) && (
        <Ficha key={insumo || fornada} insumoId={insumo} fornadaId={fornada} insumos={insumos} fichas={fichas} fornadas={fornadas} produtos={produtos} />
      )}
      <ContextoNotas value={{ insumos, retorno }}>{children}</ContextoNotas>
    </div>
  );
}
