"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { Cookie, Package, Pencil, Star } from "lucide-react";
import { DisponibilidadeToggle } from "./disponibilidade-toggle";
import { ProdutoModal } from "./produto-modal";
import { Badge } from "./ui/badge";
import { Busca } from "./ui/busca";
import { Button } from "./ui/button";
import { EmptyState } from "./ui/empty-state";
import { Select } from "./ui/field";
import { useToast } from "./ui/toast";
import { salvarDestaqueSite } from "@/lib/actions/produtos";
import { ESTOQUE_BAIXO } from "@/lib/estoque";
import { CANAL_LABEL, produtoValeNoTipoVenda } from "@/lib/encomenda";
import { formatarMoeda, textoParaBusca } from "@/lib/formatacao";
import type { Database } from "@/lib/types/database";

type Produto = Database["public"]["Tables"]["produtos"]["Row"] & {
  saldo: number; ids: string[]; custo: number | null;
};
type Opcao = { id: string; nome: string };

function DestaqueSite({ produtos, fixo }: { produtos: Produto[]; fixo: string | null }) {
  const [selecao, setSelecao] = useState(fixo ?? "");
  const [salvando, iniciar] = useTransition();
  const toast = useToast();
  const opcoes = produtos.filter(p => p.tipo_produto === "cookie" && p.codigo_natal === null &&
    p.disponivel && produtoValeNoTipoVenda(p.canal, "varejo") && p.preco > 0 && p.qtd_estoque > 0);
  const fixado = produtos.find(p => p.id === fixo);
  const pausado = fixado && !opcoes.some(p => p.id === fixo);
  const escolha = selecao && !opcoes.some(p => p.id === selecao) ? fixo ?? "" : selecao;
  const mudou = escolha !== (fixo ?? "");

  function salvar() {
    if (!mudou || salvando) return;
    iniciar(async () => {
      try {
        const { erro } = await salvarDestaqueSite(escolha || null, fixo);
        if (erro) return toast(erro, "error");
        toast(escolha ? "Sabor fixado no site." : "Rodízio automático reativado.");
      } catch {
        toast("Não foi possível salvar o destaque. Tente novamente.", "error");
      }
    });
  }

  return (
    <form onSubmit={e => { e.preventDefault(); salvar(); }}
      className="mb-5 flex flex-wrap items-center gap-4 rounded-[1.25rem] border border-border bg-white p-4 shadow-sm sm:px-5">
      <div className="flex min-w-0 flex-1 basis-72 items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-rosa/10 text-rosa">
          <Star aria-hidden className="size-5" />
        </span>
        <div>
          <label htmlFor="destaque-site" className="font-bold tracking-[-0.02em]">Destaque da semana</label>
          <p id="destaque-ajuda" className={`mt-0.5 text-[13px] wrap-anywhere ${pausado ? "text-atencao-text" : "text-neutro-500"}`}>
            {pausado && !mudou ? `${fixado.nome} está indisponível. O rodízio vale até o sabor voltar.`
              : escolha ? "Se o sabor esgotar, o site usa o rodízio até a reposição."
              : opcoes.length ? "O site alterna os sabores em estoque toda segunda-feira."
              : "O rodízio começa quando houver um sabor disponível no site."}
          </p>
        </div>
      </div>
      <div className="flex w-full min-w-0 flex-wrap gap-2 sm:w-auto">
        <Select id="destaque-site" value={escolha} onChange={e => setSelecao(e.target.value)}
          disabled={salvando || (!opcoes.length && !fixo)} aria-describedby="destaque-ajuda" className="sm:w-60!">
          <option value="">Rodízio automático</option>
          {pausado && <option value={fixado.id} disabled>{fixado.nome} (indisponível)</option>}
          {!!opcoes.length && <optgroup label="Fixar um sabor">
            {opcoes.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </optgroup>}
        </Select>
        <Button type="submit" loading={salvando} disabled={!mudou} className="max-sm:w-full">
          Salvar destaque
        </Button>
      </div>
    </form>
  );
}

export function Cardapio({ produtos, receitas, cookies, destaque }: {
  produtos: Produto[]; receitas: Opcao[]; cookies: Opcao[]; destaque: string | null | undefined;
}) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("");
  const termo = textoParaBusca(busca);
  const visiveis = produtos.filter(p => {
    if (filtro === "baixo" && (p.codigo_natal || p.saldo > ESTOQUE_BAIXO)) return false;
    if (filtro === "site" && (!p.disponivel || p.canal === "encomenda")) return false;
    if ((filtro === "varejo" || filtro === "encomenda") && !produtoValeNoTipoVenda(p.canal, filtro)) return false;
    return textoParaBusca([p.nome, p.capitulo, p.numero_receita, p.tipo_produto].join(" ")).includes(termo);
  });

  if (!produtos.length) return <EmptyState icon={Cookie} title="Nenhum produto cadastrado." />;

  return (
    <>
      {destaque !== undefined && <DestaqueSite key={destaque} produtos={produtos} fixo={destaque} />}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Busca label="Buscar produto, seção ou nº da receita" valor={busca} onChange={setBusca} />
        <div className="flex min-w-0 items-center gap-3 max-sm:w-full">
          <span role="status" className="shrink-0 text-[13px] font-medium text-neutro-500">{visiveis.length} {visiveis.length === 1 ? "produto" : "produtos"}</span>
          <Select value={filtro} onChange={e => setFiltro(e.target.value)} aria-label="Filtrar cardápio" className="sm:w-52!">
            <option value="">Todos os produtos</option>
            <option value="site">Disponíveis no site</option>
            <option value="varejo">Varejo</option>
            <option value="encomenda">Encomendas</option>
            <option value="baixo">Estoque baixo</option>
          </Select>
        </div>
      </div>
      {!visiveis.length && <EmptyState icon={Cookie} title="Nenhum produto encontrado." action={
        <Button variant="secondary" onClick={() => { setBusca(""); setFiltro(""); }}>Limpar filtros</Button>
      } />}
      {[true, false].map(comFoto => {
        const itens = visiveis.filter(p => !!p.foto_url === comFoto);
        if (!itens.length) return null;
        return (
          <ul key={String(comFoto)} aria-label={comFoto ? "Produtos com foto" : "Produtos sem foto"}
            className="mb-5 grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-4 xl:gap-5">
            {itens.map(p => {
              const box = p.tipo_produto === "box";
              const preco = Number(p.preco);
              const margem = p.custo !== null ? preco - p.custo : null;
              const descricao = [
                box && p.qtd_cookies_box ? `Box com ${p.qtd_cookies_box} cookies` : p.capitulo,
                !box && p.acrescimo_box > 0 && `+${formatarMoeda(p.acrescimo_box)} em box`,
                p.numero_receita && `Nº ${p.numero_receita}`,
              ].filter(Boolean).join(" · ");
              const Icone = box ? Package : Cookie;
              return (
                <li key={p.id} className="group relative flex min-w-0 flex-col overflow-hidden rounded-[1.25rem] border border-border bg-white shadow-sm transition hover:border-berinjela/25 hover:shadow-md">
                  <ProdutoModal produtoExistente={p} boxCookieIdsExistentes={p.ids} receitas={receitas} cookiesDisponiveis={cookies} trigger={
                    <button type="button" aria-haspopup="dialog" className={`grid h-full w-full items-center gap-3.5 p-3.5 text-left focus-visible:-outline-offset-4 ${comFoto
                      ? "grid-cols-[6rem_minmax(0,1fr)] sm:flex sm:flex-col sm:items-stretch sm:gap-0 sm:p-0"
                      : "grid-cols-[3.25rem_minmax(0,1fr)] sm:p-5 sm:pb-4"}`}>
                      <span className={`relative grid aspect-square w-full shrink-0 place-items-center overflow-hidden rounded-2xl ${comFoto
                        ? "bg-berinjela-50 sm:aspect-[1.95] sm:rounded-none"
                        : box ? "self-start bg-berinjela-50 text-berinjela" : "self-start bg-rosa/10 text-rosa"}`}>
                        {p.foto_url ? (
                          <Image src={p.foto_url} alt="" fill sizes="(max-width: 639px) 96px, (max-width: 1024px) 48vw, 410px"
                            className="object-cover transition-transform duration-300 motion-safe:group-hover:scale-[1.035]" />
                        ) : <Icone className="size-6" strokeWidth={1.6} />}
                      </span>
                      <span className={`absolute top-3 right-3 hidden size-8 place-items-center rounded-full transition-colors group-hover:text-rosa sm:grid ${comFoto ? "bg-white/95 text-berinjela shadow-sm" : "text-neutro-500"}`}>
                        <Pencil className="size-3.5" />
                      </span>
                      <span className={`flex min-w-0 flex-1 flex-col ${comFoto ? "sm:p-5 sm:pb-4" : "self-stretch"}`}>
                        <span className="mb-1 text-xs font-medium text-neutro-500 sm:pr-6">{CANAL_LABEL[p.canal]}</span>
                        <span className="text-[17px] leading-tight font-bold tracking-[-0.025em] wrap-anywhere group-hover:text-rosa">
                          <span className="sr-only">Editar </span>{p.nome}
                        </span>
                        {descricao && <span className="mt-1 text-xs wrap-anywhere text-neutro-500">{descricao}</span>}
                        <span className="mt-auto flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 pt-3">
                          <span className="text-lg font-bold tracking-[-0.04em] sm:text-[21px]">{formatarMoeda(preco)}</span>
                          {margem !== null && (
                            <span className={`text-xs font-medium ${margem >= 0 ? "text-salvia-text" : "text-erro-text"}`}>
                              Margem {formatarMoeda(margem)}{preco > 0 && ` · ${Math.round(margem / preco * 100)}%`}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                  } />
                  <div className="mx-3.5 mt-auto flex min-h-[60px] flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-border py-2 text-[13px] font-medium sm:mx-5">
                    <span className={p.codigo_natal ? "text-neutro-500" : p.saldo <= 0 ? "text-erro-text" : p.saldo <= ESTOQUE_BAIXO ? "text-atencao-text" : "text-neutro-700"}>
                      {p.codigo_natal ? "Sob demanda" : p.saldo === 0 ? "Sem estoque" : `${p.saldo} ${box ? "cookies disponíveis" : "em estoque"}`}
                    </span>
                    {p.canal === "encomenda" ? <Badge tone="neutral">Fora do site</Badge> :
                      box && !p.codigo_natal ? <Badge tone={p.disponivel ? "salvia" : "neutral"}>{p.disponivel ? "Disponível" : "Indisponível"}</Badge> :
                      <DisponibilidadeToggle id={p.id} nome={p.nome} disponivel={p.disponivel} />}
                  </div>
                </li>
              );
            })}
          </ul>
        );
      })}
    </>
  );
}
