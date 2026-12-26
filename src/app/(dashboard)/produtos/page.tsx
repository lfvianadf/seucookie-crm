import Image from "next/image";
import { Cookie, Package, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { excluirProduto } from "@/lib/actions/produtos";
import { ProdutoModal } from "@/components/produto-modal";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import { DisponibilidadeToggle } from "@/components/disponibilidade-toggle";
import { PararPropagacao } from "@/components/parar-propagacao";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { calcularCustoReceita } from "@/lib/receita-custo";
import { ESTOQUE_BAIXO } from "@/lib/estoque";
import { agruparPorCanal } from "@/lib/encomenda";
import { formatarMoeda } from "@/lib/formatacao";

export default async function ProdutosPage() {
  const supabase = await createClient();
  const [
    { data: produtos },
    { data: receitas },
    { data: receitaInsumos },
    { data: insumos },
    { data: boxItens },
  ] = await Promise.all([
    supabase
      .from("produtos")
      .select("*")
      .order("capitulo", { ascending: true })
      .order("nome", { ascending: true }),
    supabase.from("receitas").select("id, nome, rendimento_cookies").order("nome"),
    supabase.from("receita_insumos").select("*"),
    supabase.from("insumos").select("*"),
    supabase.from("produto_box_itens").select("box_id, cookie_id"),
  ]);

  const receitasLista = receitas ?? [];
  const receitaInsumosLista = receitaInsumos ?? [];
  const insumosLista = insumos ?? [];
  const produtosLista = produtos ?? [];
  const grupos = agruparPorCanal(produtosLista);
  const boxItensLista = boxItens ?? [];
  const cookiesLista = produtosLista
    .filter((p) => p.tipo_produto === "cookie" && !p.codigo_natal)
    .map((p) => ({ id: p.id, nome: p.nome }));

  return (
    <div>
      <PageHeader
        title="Cardápio"
        description="Fonte única do cardápio. O site só lê o que está disponível aqui."
        action={
          <ProdutoModal
            receitas={receitasLista}
            cookiesDisponiveis={cookiesLista}
            trigger={
              <Button className="w-full sm:w-auto">
                <Plus className="h-4 w-4" strokeWidth={2} />
                Novo produto
              </Button>
            }
          />
        }
      />

      {produtosLista.length ? (
        <div className="space-y-6">
        {grupos.map((grupo) => (
        <section key={grupo.canal}>
          {grupos.length > 1 && (
            <div className="mb-2 flex items-baseline gap-2">
              <h2 className="text-sm font-semibold text-berinjela">
                {grupo.label}
              </h2>
              <span className="text-xs text-neutro-500">{grupo.itens.length}</span>
            </div>
          )}
        <div className="grid gap-3 min-[370px]:grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))] sm:gap-4">
          {grupo.itens.map((produto) => {
            const ehBox = produto.tipo_produto === "box";

            const cookieIdsDaBox = boxItensLista
              .filter((bi) => bi.box_id === produto.id)
              .map((bi) => bi.cookie_id);

            const estoqueExibido = ehBox
              ? cookieIdsDaBox.reduce((soma, cookieId) => {
                  const cookie = produtosLista.find((p) => p.id === cookieId);
                  return soma + (cookie?.qtd_estoque ?? 0);
                }, 0)
              : produto.qtd_estoque;

            const receita = produto.receita_id
              ? receitasLista.find((r) => r.id === produto.receita_id)
              : null;
            const { custoPorCookie } = receita
              ? calcularCustoReceita(receita, receitaInsumosLista, insumosLista)
              : { custoPorCookie: 0 };
            const preco = Number(produto.preco);
            const margem = receita ? preco - custoPorCookie : null;
            const margemPercent =
              margem !== null && preco > 0 ? (margem / preco) * 100 : null;

            return (
              <ProdutoModal
                key={produto.id}
                receitas={receitasLista}
                cookiesDisponiveis={cookiesLista}
                produtoExistente={produto}
                boxCookieIdsExistentes={cookieIdsDaBox}
                trigger={
                  <div className="group relative flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-sm transition duration-200 motion-safe:hover:-translate-y-0.5 hover:border-rosa/40 hover:shadow-md">
                    <div className="relative aspect-[5/4] w-full overflow-hidden bg-berinjela-50">
                      {produto.foto_url ? (
                        <Image
                          src={produto.foto_url}
                          alt={produto.nome}
                          fill
                          sizes="(max-width: 369px) 100vw, (max-width: 768px) 50vw, 280px"
                          className="object-cover transition-transform duration-300 motion-safe:group-hover:scale-[1.025]"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-neutro-400">
                          {ehBox ? (
                            <Package className="h-8 w-8" strokeWidth={1.5} />
                          ) : (
                            <Cookie className="h-8 w-8" strokeWidth={1.5} />
                          )}
                        </div>
                      )}
                      {ehBox && (
                        <span className="absolute left-2 top-2">
                          <Badge tone="neutral">Box</Badge>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-1 flex-col p-3.5">
                      <p className="mb-1 text-sm font-semibold wrap-anywhere text-berinjela">
                        {produto.nome}
                      </p>
                      <p className="mb-2.5 text-xs text-neutro-500">
                        {ehBox && produto.qtd_cookies_box
                          ? `${produto.qtd_cookies_box} cookies`
                          : (produto.capitulo ?? "—")}
                        {!ehBox && produto.acrescimo_box > 0
                          ? ` · +${formatarMoeda(produto.acrescimo_box)} em box`
                          : ""}
                        {produto.numero_receita ? ` · nº ${produto.numero_receita}` : ""}
                        {" · "}
                        {produto.codigo_natal ? "Sob demanda" : <span
                          className={
                            estoqueExibido <= 0
                              ? "font-medium text-erro-text"
                              : estoqueExibido <= ESTOQUE_BAIXO
                                ? "font-medium text-atencao-text"
                                : undefined
                          }
                        >
                          {estoqueExibido} em estoque
                        </span>}
                      </p>
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
                        <span className="text-sm font-semibold text-berinjela">
                          {formatarMoeda(produto.preco)}
                        </span>
                        {ehBox && !produto.codigo_natal ? (
                          <Badge tone={produto.disponivel ? "salvia" : "neutral"}>
                            {produto.disponivel ? "Disponível" : "Indisponível"}
                          </Badge>
                        ) : (
                          <PararPropagacao>
                            <DisponibilidadeToggle
                              id={produto.id}
                              disponivel={produto.disponivel}
                            />
                          </PararPropagacao>
                        )}
                      </div>
                      {margem !== null && (
                        <p
                          className={`mb-3 text-xs font-medium ${
                            margem >= 0 ? "text-salvia-text" : "text-erro-text"
                          }`}
                        >
                          Margem {formatarMoeda(margem)}
                          {margemPercent !== null && ` (${margemPercent.toFixed(0)}%)`}
                        </p>
                      )}
                      <div className="mt-auto flex items-center justify-between gap-1 border-t border-border pt-2">
                        <button type="button" aria-label={"Editar " + produto.nome}
                          className="cursor-pointer rounded-md px-1 py-2 text-xs font-medium text-rosa hover:underline"
                        >
                          Editar
                        </button>
                        <PararPropagacao>
                          <ConfirmDeleteButton
                            itemName={produto.nome}
                            onConfirm={excluirProduto.bind(null, produto.id)}
                          />
                        </PararPropagacao>
                      </div>
                    </div>
                  </div>
                }
              />
            );
          })}
        </div>
        </section>
        ))}
        </div>
      ) : (
        <EmptyState
          icon={Cookie}
          title="Nenhum produto ainda. Crie o primeiro."
          action={
            <ProdutoModal
              receitas={receitasLista}
              cookiesDisponiveis={cookiesLista}
              trigger={
                <Button>
                  <Plus className="h-4 w-4" strokeWidth={2} />
                  Novo produto
                </Button>
              }
            />
          }
        />
      )}
    </div>
  );
}
