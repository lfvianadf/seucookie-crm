"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { Archive, ArchiveRestore, Cookie, ListChecks, Package, Pencil, Star, Trash2, X } from "lucide-react";
import { Confirmacao, type Acao } from "./confirmacao";
import { DisponibilidadeToggle } from "./disponibilidade-toggle";
import { ProdutoModal } from "./produto-modal";
import { Badge } from "./ui/badge";
import { Busca } from "./ui/busca";
import { Button } from "./ui/button";
import { EmptyState } from "./ui/empty-state";
import { Select } from "./ui/field";
import { useToast } from "./ui/toast";
import { gerenciarCardapio, salvarDestaqueSite } from "@/lib/actions/produtos";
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
  const [selecao, setSelecao] = useState<string[] | null>(null);
  const [confirmacao, setConfirmacao] = useState<Acao | null>(null);
  const [pendente, iniciar] = useTransition();
  const toast = useToast();
  const arquivados = filtro === "arquivados";
  const selecionando = selecao !== null || arquivados;
  const termo = textoParaBusca(busca);
  const visiveis = produtos.filter(p => {
    if (p.arquivado !== arquivados) return false;
    if (filtro === "baixo" && (p.codigo_natal || p.saldo > ESTOQUE_BAIXO)) return false;
    if (filtro === "site" && (!p.disponivel || p.canal === "encomenda")) return false;
    if ((filtro === "varejo" || filtro === "encomenda") && !produtoValeNoTipoVenda(p.canal, filtro)) return false;
    return textoParaBusca([p.nome, p.capitulo, p.numero_receita, p.tipo_produto === "box" ? "box caixa" : "cookie", p.codigo_natal].join(" ")).includes(termo);
  });
  const marcados = visiveis.filter(p => selecao?.includes(p.id));
  const total = marcados.length;
  const todos = total > 0 && total === visiveis.length;

  function pedirConfirmacao(acao: "arquivar" | "restaurar" | "excluir") {
    const item = total === 1 ? "1 produto" : `${total} produtos`;
    const verbo = { arquivar: "Arquivar", restaurar: "Restaurar", excluir: "Excluir" }[acao];
    const aviso = {
      arquivar: "Os produtos saem do cardápio e do site. O estoque e o histórico ficam salvos. Para restaurar, use o filtro Arquivados.",
      restaurar: "Os produtos voltam ao cardápio. Confira a disponibilidade no site após restaurar.",
      excluir: "A exclusão é permanente. Se houver algum produto com histórico, nenhum será excluído.",
    }[acao];
    setConfirmacao({
      titulo: `${verbo} ${item}?`,
      texto: `${marcados.map(p => p.nome).join(", ")}. ${aviso}`,
      botao: verbo,
      destrutiva: acao === "excluir",
      confirmar: () => iniciar(async () => {
        try {
          const { erro } = await gerenciarCardapio(marcados.map(p => p.id), acao, arquivados);
          if (erro) return toast(erro, "error");
          const resultado = { arquivar: "arquivado", restaurar: "restaurado", excluir: "excluído" }[acao];
          toast(`${item} ${resultado}${total === 1 ? "" : "s"}.`);
          setSelecao(null);
        } catch {
          toast("Confira o cardápio antes de tentar novamente.", "error");
        }
      }),
    });
  }

  if (!produtos.length) return <EmptyState icon={Cookie} title="Nenhum produto cadastrado." />;

  return (
    <>
      {destaque !== undefined && <DestaqueSite key={destaque} produtos={produtos} fixo={destaque} />}
      <fieldset disabled={pendente} className="mb-4 flex min-w-0 flex-wrap items-center justify-between gap-3">
        <Busca label="Buscar produto, seção ou nº da receita" placeholder="Buscar no cardápio" valor={busca}
          onChange={valor => { setBusca(valor); setSelecao(selecionando ? [] : null); }} />
        <div className="flex min-w-0 items-center gap-2 max-sm:w-full">
          <Select value={filtro} onChange={e => { setFiltro(e.target.value); setSelecao(null); }} aria-label="Filtrar cardápio" className="sm:w-52!">
            <option value="">Todos os ativos</option>
            <option value="site">Disponíveis no site</option>
            <option value="varejo">Varejo</option>
            <option value="encomenda">Encomendas</option>
            <option value="baixo">Estoque baixo</option>
            <option value="arquivados">Arquivados ({produtos.filter(p => p.arquivado).length})</option>
          </Select>
          {!arquivados && <Button type="button" variant="secondary" disabled={!selecionando && !visiveis.length}
            aria-pressed={selecionando} onClick={() => setSelecao(selecionando ? null : [])}>
            <ListChecks aria-hidden className="size-4 max-[360px]:hidden" />{selecionando ? "Cancelar" : "Selecionar"}
          </Button>}
        </div>
        <div className="flex w-full items-center justify-between gap-2 text-[13px] font-medium text-neutro-500">
          <span role="status">{visiveis.length} {visiveis.length === 1 ? "produto" : "produtos"}</span>
          {selecionando && !!visiveis.length && (
            <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold text-berinjela">
              <input type="checkbox" className="size-4 accent-rosa" checked={todos}
                ref={el => { if (el) el.indeterminate = total > 0 && !todos; }}
                onChange={() => setSelecao(todos ? [] : visiveis.map(p => p.id))} />
              Selecionar todos
            </label>
          )}
        </div>
      </fieldset>
      {!visiveis.length && <EmptyState icon={Cookie} title="Nenhum produto encontrado." action={
        <Button variant="secondary" onClick={() => { setBusca(""); setFiltro(""); setSelecao(null); }}>Limpar filtros</Button>
      } />}
      {[true, false].map(comFoto => {
        const itens = visiveis.filter(p => !!p.foto_url === comFoto);
        if (!itens.length) return null;
        return (
          <ul key={String(comFoto)} aria-label={comFoto ? "Produtos com foto" : "Produtos sem foto"}
            className="mb-5 grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-4 xl:gap-5">
            {itens.map(p => {
              const box = p.tipo_produto === "box";
              const soNaCaixa = p.codigo_natal?.startsWith("natal-cookie-");
              const marcado = selecao?.includes(p.id);
              const preco = Number(p.preco);
              const margem = p.custo !== null ? preco - p.custo : null;
              const descricao = [
                box && p.qtd_cookies_box ? `Box com ${p.qtd_cookies_box} cookies` : p.capitulo,
                !box && p.acrescimo_box > 0 && `+${formatarMoeda(p.acrescimo_box)} em box`,
                p.numero_receita && `Nº ${p.numero_receita}`,
              ].filter(Boolean).join(" · ");
              const Icone = box ? Package : Cookie;
              const conteudo = (
                <span className={`grid h-full w-full items-center gap-3.5 p-3.5 text-left ${comFoto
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
                  {!selecionando && <span className={`absolute top-3 right-3 hidden size-8 place-items-center rounded-full transition-colors group-hover:text-rosa sm:grid ${comFoto ? "bg-white/95 text-berinjela shadow-sm" : "text-neutro-500"}`}>
                    <Pencil className="size-3.5" />
                  </span>}
                  <span className={`flex min-w-0 flex-1 flex-col ${comFoto ? "sm:p-5 sm:pb-4" : "self-stretch"}`}>
                    <span className={`mb-1 text-xs font-medium text-neutro-500 ${selecionando ? "pr-8" : "sm:pr-6"}`}>{CANAL_LABEL[p.canal]}</span>
                    <span className="text-[17px] leading-tight font-bold tracking-[-0.025em] wrap-anywhere group-hover:text-rosa">
                      {p.nome}
                    </span>
                    {descricao && <span className="mt-1 text-xs wrap-anywhere text-neutro-500">{descricao}</span>}
                    <span className="mt-auto flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 pt-3">
                      <span className="text-lg font-bold tracking-[-0.04em] sm:text-[21px]">{soNaCaixa ? "Só na caixa" : formatarMoeda(preco)}</span>
                      {margem !== null && (
                        <span className={`text-xs font-medium ${margem >= 0 ? "text-salvia-text" : "text-erro-text"}`}>
                          Margem {formatarMoeda(margem)}{preco > 0 && ` · ${Math.round(margem / preco * 100)}%`}
                        </span>
                      )}
                    </span>
                  </span>
                </span>
              );
              return (
                <li key={p.id} className={`group relative flex min-w-0 scroll-mb-36 flex-col overflow-hidden rounded-[1.25rem] border bg-white shadow-sm transition hover:shadow-md ${marcado ? "border-rosa ring-2 ring-rosa/20" : "border-border hover:border-berinjela/25"}`}>
                  {selecionando ? (
                    <label className="flex flex-1 cursor-pointer after:absolute after:inset-0">
                      {conteudo}
                      <span className="absolute top-2 right-2 grid size-8 place-items-center rounded-lg bg-white/95">
                        <input type="checkbox" className="size-5 accent-rosa" aria-label={`Selecionar ${p.nome}`}
                          checked={!!marcado} disabled={pendente} onChange={e => setSelecao(e.target.checked
                            ? [...(selecao ?? []), p.id] : (selecao ?? []).filter(id => id !== p.id))} />
                      </span>
                    </label>
                  ) : <ProdutoModal produtoExistente={p} boxCookieIdsExistentes={p.ids} receitas={receitas} cookiesDisponiveis={cookies} trigger={
                    <button type="button" aria-haspopup="dialog" className="w-full focus-visible:-outline-offset-4">
                      <span className="sr-only">Editar </span>{conteudo}
                    </button>
                  } />
                  }
                  <div className="mx-3.5 mt-auto flex min-h-[60px] flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-border py-2 text-[13px] font-medium sm:mx-5">
                    <span className={p.codigo_natal ? "text-neutro-500" : p.saldo <= 0 ? "text-erro-text" : p.saldo <= ESTOQUE_BAIXO ? "text-atencao-text" : "text-neutro-700"}>
                      {p.codigo_natal ? "Sob demanda" : p.saldo === 0 ? "Sem estoque" : `${p.saldo} ${box ? "cookies disponíveis" : "em estoque"}`}
                    </span>
                    {arquivados ? <Badge tone="neutral">Arquivado</Badge> :
                      p.canal === "encomenda" ? <Badge tone="neutral">Fora do site</Badge> :
                      selecionando || (box && !p.codigo_natal) ? <Badge tone={p.disponivel ? "salvia" : "neutral"}>{p.disponivel ? "Disponível" : "Indisponível"}</Badge> :
                      <DisponibilidadeToggle id={p.id} nome={p.nome} disponivel={p.disponivel} soNaCaixa={soNaCaixa} />}
                  </div>
                </li>
              );
            })}
          </ul>
        );
      })}
      {total > 0 && (
        <div className="h-32 sm:h-20">
          <div role="group" aria-label="Ações da seleção" className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-xl flex-wrap items-center gap-2 rounded-2xl border border-border bg-white p-3 shadow-modal computador:left-[5.5rem]">
            <span role="status" className="flex-1 whitespace-nowrap pl-1 text-sm font-semibold">{total} {total === 1 ? "selecionado" : "selecionados"}</span>
            <Button variant="ghost" className="size-11 px-0! sm:order-last" disabled={pendente} aria-label="Limpar seleção" onClick={() => setSelecao(null)}>
              <X aria-hidden className="size-5" />
            </Button>
            <div className="flex w-full gap-2 sm:w-auto">
              <Button className="flex-1" disabled={pendente} onClick={() => pedirConfirmacao(arquivados ? "restaurar" : "arquivar")}>
                {arquivados ? <ArchiveRestore aria-hidden className="size-4" /> : <Archive aria-hidden className="size-4" />}
                {arquivados ? "Restaurar" : "Arquivar"}
              </Button>
              <Button variant="destructive" className="flex-1" disabled={pendente} onClick={() => pedirConfirmacao("excluir")}>
                <Trash2 aria-hidden className="size-4" />Excluir
              </Button>
            </div>
          </div>
        </div>
      )}
      {confirmacao && <Confirmacao acao={confirmacao} fechar={() => setConfirmacao(null)} />}
    </>
  );
}
