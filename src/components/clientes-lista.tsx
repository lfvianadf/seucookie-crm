"use client";

import { useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, Gift, Stamp, Target, Users } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Busca } from "@/components/ui/busca";
import { EmptyState } from "@/components/ui/empty-state";
import { COOKIE_CARIMBO_BASE64 } from "@/lib/assets/cookie-carimbo-base64";
import { calcularFidelidade, carimbosVisiveis, META_FIDELIDADE } from "@/lib/fidelidade";
import { textoParaBusca } from "@/lib/formatacao";
import { formatarTelefone, normalizarTelefone } from "@/lib/telefone";

// O desenho completo do cartão só é necessário ao abrir a ficha.
const ClienteDetalheModal = dynamic(() => import("./cliente-detalhe-modal").then(m => m.ClienteDetalheModal), { ssr: false });

export type Cliente = {
  id: string;
  nome: string;
  telefone: string;
  endereco: string | null;
  pedidos: number;
  saldo: number;
};

export function ClientesLista({ clientes }: { clientes: Cliente[] }) {
  const params = useSearchParams();
  const [busca, setBusca] = useState(params.get("q") ?? "");
  const termo = textoParaBusca(busca);
  const telefone = normalizarTelefone(termo);
  const selecionado = clientes.find(c => c.id === params.get("cliente"));
  const lista = clientes.map(c => ({ ...c, fidelidade: calcularFidelidade(c.saldo) }));
  const comSaldo = lista.filter(c => c.saldo > 0).sort((a, b) => b.saldo - a.saldo);
  const comCortesia = comSaldo.filter(c => c.fidelidade.cortesias > 0);
  const cortesias = comCortesia.reduce((total, c) => total + c.fidelidade.cortesias, 0);
  const filtros = [
    { chave: "", nome: "Todos", titulo: "Todos os clientes", icone: Users, cor: "bg-berinjela-50 text-berinjela", itens: lista },
    { chave: "fidelidade", nome: "Com saldo", titulo: "Cartões com saldo", icone: Stamp, cor: "bg-rosa/10 text-rosa", itens: comSaldo },
    { chave: "quase", nome: "Quase lá", titulo: "A até 3 cookies da cortesia", icone: Target, cor: "bg-atencao-bg text-atencao-text",
      itens: comSaldo.filter(c => !c.fidelidade.cortesias && c.fidelidade.faltam <= 3) },
    { chave: "cortesia", nome: "Com cortesia", titulo: "Cortesias a entregar", icone: Gift, cor: "bg-salvia-bg text-salvia-text", itens: comCortesia },
  ];
  const filtro = filtros.find(f => f.chave === params.get("filtro")) ?? filtros[0];
  const visiveis = filtro.itens.filter(c => textoParaBusca(c.nome).includes(termo) ||
    (telefone && normalizarTelefone(c.telefone).includes(telefone)));

  function mudar(chave: "cliente" | "filtro", valor?: string, consulta = busca) {
    const url = new URL(window.location.href);
    if (valor) url.searchParams.set(chave, valor);
    else url.searchParams.delete(chave);
    if (consulta) url.searchParams.set("q", consulta);
    else url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
  }

  if (!clientes.length) return <EmptyState icon={Users} title="Nenhum cliente cadastrado." />;

  return (
    <>
      <div role="group" aria-label="Filtrar clientes" className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-3">
        {filtros.map(({ chave, nome, icone: Icone, cor, itens }) => {
          const ativo = filtro.chave === chave;
          return (
            <button type="button" key={chave} aria-pressed={ativo} onClick={() => mudar("filtro", chave)}
              className="flex min-w-0 items-center gap-2 rounded-2xl border border-border bg-white px-2 py-3 min-[360px]:gap-2.5 min-[360px]:px-3 text-left text-berinjela shadow-sm transition hover:border-berinjela/30 aria-pressed:bg-berinjela aria-pressed:text-white sm:gap-3 sm:px-4 sm:py-4 xl:gap-4 xl:px-5">
              <span className={`grid size-8 shrink-0 place-items-center rounded-xl min-[360px]:size-9 sm:size-11 sm:rounded-2xl ${ativo ? "bg-white/15 text-white" : cor}`}>
                <Icone className="size-[18px] sm:size-[21px]" strokeWidth={1.8} />
              </span>
              <span className="flex flex-col gap-1">
                <span className={`text-xs font-medium sm:text-sm ${ativo ? "text-white/85" : "text-neutro-500"}`}>{nome}</span>
                <strong className="text-[22px] leading-none font-bold tracking-tight sm:text-[27px]">{itens.length}</strong>
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-5 mb-4 flex flex-wrap items-center justify-between gap-2 sm:mt-7 sm:mb-5">
        <div className="flex flex-wrap items-center gap-x-3">
          <h2 className="text-lg font-bold tracking-[-0.03em] sm:text-xl">{filtro.titulo}</h2>
          {cortesias > 0 && !termo && filtro.chave === "" && (
            <button type="button" onClick={() => mudar("filtro", "cortesia")}
              className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-semibold tracking-normal text-salvia-text hover:underline">
              <Gift className="size-4" />{cortesias} {cortesias === 1 ? "cortesia" : "cortesias"} a entregar
            </button>
          )}
        </div>
        <Busca label="Buscar por nome ou telefone" valor={busca} onChange={setBusca} />
      </div>
      <span className="sr-only" role="status">
        {visiveis.length === 1 ? "1 cliente encontrado" : `${visiveis.length} clientes encontrados`}
      </span>
      {visiveis.length ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-4 md:max-[855px]:grid-cols-2 xl:gap-5"
          style={{ "--carimbo": `url("${COOKIE_CARIMBO_BASE64}")` } as CSSProperties}>
          {visiveis.map(c => {
            const carimbos = carimbosVisiveis(c.fidelidade);
            const gratis = c.fidelidade.cortesias;
            return (
              <li key={c.id} className="min-w-0">
                <button type="button" aria-haspopup="dialog" onClick={() => mudar("cliente", c.id)}
                  className="group flex h-full w-full cursor-pointer flex-col gap-5 rounded-[1.25rem] border border-border bg-white p-5 text-left shadow-sm transition md:max-[855px]:p-3.5 duration-200 motion-safe:hover:-translate-y-0.5 hover:border-berinjela/25 hover:shadow-md">
                  <span className="flex w-full items-center gap-3.5 md:max-[855px]:gap-2">
                    <Avatar nome={c.nome} className="size-12 text-base" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-base leading-snug font-bold tracking-[-0.025em] wrap-anywhere">{c.nome}</span>
                      <span className="mt-1 block text-sm text-neutro-500">{formatarTelefone(c.telefone)}</span>
                    </span>
                    <ArrowUpRight aria-hidden className="size-[18px] shrink-0 self-start text-neutro-400 transition motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5 group-hover:text-rosa" />
                  </span>
                  <span className="mt-auto w-full">
                    <span className="mb-2.5 flex h-6 items-center justify-between gap-1 text-[13px]">
                      {gratis ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-salvia-bg px-2.5 py-1 text-xs font-semibold text-salvia-text">
                          <Gift className="size-3.5" />{gratis} {gratis === 1 ? "cortesia" : "cortesias"}
                        </span>
                      ) : <span className="font-medium text-neutro-500">Fidelidade</span>}
                      <span className="font-bold">{carimbos} <span className="font-medium text-neutro-500">de {META_FIDELIDADE}</span></span>
                    </span>
                    <span aria-hidden className="flex justify-between gap-1.5 md:max-[855px]:gap-1">
                      {Array.from({ length: META_FIDELIDADE }, (_, i) => (
                        <span key={i} className={`aspect-square min-w-0 flex-1 rounded-full ${i >= carimbos
                          ? "border border-dashed border-berinjela/20 bg-neutro-50"
                          : "bg-[image:var(--carimbo)] bg-[length:68%] bg-center bg-no-repeat " + (carimbos === META_FIDELIDADE ? "bg-salvia" : "bg-berinjela")}`} />
                      ))}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={Users} title="Nenhum cliente encontrado." action={
          <Button variant="secondary" onClick={() => { setBusca(""); mudar("filtro", "", ""); }}>Limpar filtros</Button>
        } />
      )}
      {selecionado && <ClienteDetalheModal key={selecionado.id} cliente={selecionado} onClose={() => mudar("cliente")} />}
    </>
  );
}
