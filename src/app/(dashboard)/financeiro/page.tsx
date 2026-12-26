import Link from "next/link";
import { ArrowUpRight, Boxes, ChevronDown, Pencil, Plus, ShoppingCart, TriangleAlert } from "lucide-react";
import { carregarFinanceiro, type ResumoFinanceiro } from "@/lib/financeiro";
import { datasDoPeriodo, mesAtual, periodoDasDatas, periodoDoMes, rotuloMes } from "@/lib/competencia";
import { excluirPerda } from "@/lib/actions/perdas";
import { PerdaModal } from "@/components/perda-modal";
import { excluirCustoMensal } from "@/lib/actions/financeiro";
import { SeletorPeriodo } from "@/components/seletor-periodo";
import { CustoMensalModal, EncerrarCusto } from "@/components/custo-mensal-modal";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { PageHeader } from "@/components/ui/page-header";
import { formatarMoeda as reais } from "@/lib/formatacao";

const painel = "min-w-0 rounded-2xl border border-border bg-white shadow-sm";
const titulo = "text-lg font-bold tracking-[-0.03em] text-berinjela";

function parcela(custo: ResumoFinanceiro["custos"][number]) {
  const rateio = custo.fracaoDias < 1 ? " · " + (custo.fracaoDias * 100).toFixed(1).replace(".", ",") + "% de " + reais(custo.valorIntegral) : "";
  const numero = custo.tipo === "parcelado" ? " · Parcela " + custo.parcela?.numero + "/" + custo.parcela?.total : "";
  return rotuloMes(custo.mes) + numero + rateio;
}

export default async function FinanceiroPage({ searchParams }: {
  searchParams: Promise<{ inicio?: string; fim?: string }>;
}) {
  const { inicio, fim } = await searchParams;
  const selecionado = inicio && fim ? periodoDasDatas(inicio, fim) : null;
  const periodo = selecionado ?? periodoDoMes(mesAtual());
  const datas = datasDoPeriodo(periodo);
  const mes = datas.inicio.slice(0, 7);
  const { resumo: f, perdas, produtos } = await carregarFinanceiro(periodo);
  const custoZerado = f.itensVarejo.some(item => item.unidadesSemCusto > 0);
  const custos = new Map<string, typeof f.custos>();
  for (const c of f.custos) {
    const grupo = custos.get(c.id);
    if (grupo) grupo.push(c);
    else custos.set(c.id, [c]);
  }
  const canais = [
    ["Pedidos", f.varejo.pedidos, f.encomenda.pedidos],
    ["Vendas", reais(f.varejo.vendas), reais(f.encomenda.vendas)],
    ["Custo dos itens", reais(f.varejo.custoDosVendidos), reais(f.encomenda.custoDosVendidos)],
    ["Lucro bruto", reais(f.varejo.lucroBruto), reais(f.encomenda.lucroBruto)],
    ["Margem bruta", f.varejo.margemBruta.toFixed(1).replace(".", ",") + "%", f.encomenda.margemBruta.toFixed(1).replace(".", ",") + "%"],
  ];
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Financeiro"
        action={
          <>
            <PerdaModal produtos={produtos} trigger={
              <Button variant="secondary" className="w-full sm:w-auto"><TriangleAlert className="size-4" />Registrar perda</Button>
            } />
            <CustoMensalModal mes={mes} trigger={
              <Button className="w-full sm:w-auto"><Plus className="size-4" />Novo custo</Button>
            } />
          </>
        }
      />
      {(inicio || fim) && !selecionado && <p role="alert" className="mb-3 text-sm text-erro-text">Intervalo inválido. Exibindo o mês atual.</p>}
      <SeletorPeriodo key={datas.inicio + datas.fim} periodo={periodo} />

      <div className="grid gap-4 lg:grid-cols-[1fr_1.12fr]">
        <section className={painel + " flex flex-col overflow-hidden"}>
          <div className="flex flex-1 flex-col p-4 sm:p-5">
            <h2 className={titulo}>Resultado do período</h2>
            <dl className="mt-3 flex flex-1 flex-col divide-y divide-border text-sm">
              {([
                ["Vendas", f.vendas],
                ["Produtos e embalagens", -f.custoDosVendidos],
                ["Custos lançados", -f.custosFixos],
                ["Perdas", -f.perdas],
              ] as const).map(([nome, valor]) => (
                <div key={nome} className="flex flex-1 flex-wrap items-center justify-between gap-2 py-2.5">
                  <dt className="text-neutro-700">{nome}</dt>
                  <dd className="font-medium">{reais(valor || 0)}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 bg-berinjela px-5 py-4 text-white">
            <div>
              <p className="font-medium">{f.lucro < 0 ? "Prejuízo" : "Lucro"}{custoZerado && " parcial"}</p>
              <p className="text-xs text-white/85">{f.pedidos} {f.pedidos === 1 ? "pedido" : "pedidos"} · Margem bruta de {f.margemBruta.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</p>
            </div>
            <strong className="text-2xl font-semibold tracking-tight">{reais(f.lucro)}</strong>
          </div>
        </section>
        <section className={painel + " p-4 sm:p-5"}>
          <h2 className={titulo}>Por canal de venda</h2>
          <table className="mt-3 w-full table-fixed text-right text-xs sm:text-sm">
            <thead className="text-neutro-500">
              <tr><th className="w-[31%]"><span className="sr-only">Indicador</span></th><th className="pb-2 font-medium">Varejo</th><th className="pb-2 font-medium">Encomendas</th></tr>
            </thead>
            <tbody>
              {canais.map(([nome, varejo, encomendas]) => (
                <tr key={nome} className="border-t border-border">
                  <th scope="row" className="py-2 text-left font-normal text-neutro-700">{nome}</th>
                  <td className="py-2 font-medium wrap-anywhere">{varejo}</td>
                  <td className="py-2 font-medium wrap-anywhere">{encomendas}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs leading-relaxed text-neutro-500">
            O varejo entra na data do pedido, pelo valor líquido quando informado. Encomendas entram no acerto. Cancelamentos ficam de fora.
          </p>
        </section>
      </div>

      {f.itensVarejo.length > 0 && (
        <details className={painel + " group mt-5"} open={custoZerado && f.itensVarejo.length <= 6}>
          <summary className="flex list-none items-center justify-between gap-3 rounded-2xl px-4 py-4 sm:px-5 [&::-webkit-details-marker]:hidden">
            <span>
              <span className={titulo}>Produtos vendidos no varejo</span>
              {custoZerado && (
                <span className="mt-1 flex items-start gap-1.5 text-[13px] leading-5 text-atencao-text">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                  Há itens com custo de receita zerado. O lucro pode estar acima do real.
                </span>
              )}
            </span>
            <ChevronDown className="size-5 shrink-0 text-neutro-500 transition-transform group-open:rotate-180" />
          </summary>
          <ul className="divide-y divide-border border-t border-border">
            {f.itensVarejo.map(item => (
              <li key={item.produtoId} className="flex items-center gap-3 px-4 py-3 text-sm sm:gap-4 sm:px-5">
                <span className="min-w-12 shrink-0 rounded-lg bg-berinjela-50 px-2 py-1.5 text-center text-xs font-semibold">{item.quantidade} un.</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold wrap-anywhere">{item.nome}</p>
                  {item.unidadesSemCusto > 0 && <p className="mt-0.5 text-xs text-atencao-text">
                    Custo zerado{item.unidadesSemCusto < item.quantidade && ` em ${item.unidadesSemCusto} un.`}
                  </p>}
                </div>
                <span className="shrink-0 font-semibold">{reais(item.valorBruto)}</span>
              </li>
            ))}
          </ul>
          <p className="border-t border-border px-4 py-3 text-xs leading-relaxed text-neutro-500 sm:px-5">
            Valores dos itens antes de descontos e taxas. As vendas acima já incluem esses pedidos.
          </p>
        </details>
      )}

      <section className={painel + " mt-5"}>
        <div className="border-b border-border px-4 py-4 sm:px-5">
          <h2 className={titulo}>Custos lançados</h2>
          <p className="mt-1 text-[13px] leading-relaxed text-neutro-500">
            As compras de <Link href="/maquinario" className="font-semibold text-rosa hover:underline">Maquinário</Link> já entram aqui.
            {" "}Os valores são proporcionais aos dias selecionados.
          </p>
        </div>
        {custos.size ? (
          <ul className="divide-y divide-border">
            {Array.from(custos.values()).map(grupo => {
              const custo = grupo[0];
              return (
                <li key={custo.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="text-sm font-medium wrap-anywhere">{custo.descricao}</p>
                    <p className="mt-1 text-xs text-neutro-500">
                      {custo.unidades_maquinario ? "Maquinário · " : ""}
                      {custo.tipo === "parcelado" && grupo.length > 1 && "Parcelado em " + custo.parcela?.total + " vezes"}
                      {custo.tipo === "recorrente" && (custo.encerradoEm ? "Mensal até " + rotuloMes(custo.encerradoEm) : "Mensal")}
                      {custo.tipo === "recorrente" && grupo.length === 1 && " · "}
                      {grupo.length === 1 && parcela(custo)}
                    </p>
                    {grupo.length > 1 && (
                      <details className="text-xs text-neutro-500">
                        <summary className="cursor-pointer py-2 font-medium text-rosa">{grupo.length} meses no período</summary>
                        {grupo.map(c => <p key={c.mes} className="py-1">{parcela(c)} · {reais(c.valor)}</p>)}
                      </details>
                    )}
                  </div>
                  <span className="text-sm font-semibold">{reais(grupo.reduce((s, c) => s + c.valor, 0))}</span>
                  <div className="ml-auto flex items-center gap-1">
                    <CustoMensalModal mes={custo.mes} maquinario={!!custo.unidades_maquinario} custoExistente={{ ...custo, valor: custo.valorIntegral, parcelas: custo.parcela?.total ?? null }}
                      trigger={<IconButton aria-label={"Editar " + custo.descricao} title="Editar lançamento"><Pencil className="size-4" /></IconButton>} />
                    {custo.tipo === "recorrente" ? (
                      !custo.encerradoEm && (
                        <EncerrarCusto id={custo.id} descricao={custo.descricao} meses={grupo.map(c => c.mes)} />
                      )
                    ) : (
                      <ConfirmDeleteButton itemName={custo.descricao} label={custo.unidades_maquinario ? "custo e equipamento do patrimônio" : undefined}
                        onConfirm={excluirCustoMensal.bind(null, custo.id)} />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <p className="px-5 py-7 text-sm text-neutro-500">Nenhum custo neste período.</p>}
      </section>
      {perdas.length > 0 && (
        <section className={painel + " mt-4"}>
          <div className="border-b border-border p-4 sm:px-5">
            <h2 className={titulo}>Perdas · {f.cookiesPerdidos} {f.cookiesPerdidos === 1 ? "cookie" : "cookies"}</h2>
            <p className="mt-1 text-xs text-neutro-500">Cada perda desconta o custo de produção. Excluir devolve as unidades ao estoque.</p>
          </div>
          <ul className="divide-y divide-border">
            {perdas.map(p => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3 text-sm sm:px-5">
                <div className="min-w-0 flex-1 wrap-anywhere">
                  <p className="font-medium">{p.quantidade} × {p.produtos?.nome ?? "Cookie"}</p>
                  <p className="mt-1 text-xs text-neutro-500">
                    {new Date(p.data).toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" })}
                    {p.motivo && " · " + p.motivo}
                  </p>
                </div>
                <span className="font-semibold">{reais(p.custo_unitario * p.quantidade)}</span>
                <ConfirmDeleteButton itemName={"a perda de " + p.quantidade + " × " + (p.produtos?.nome ?? "cookie")} label="perda" onConfirm={excluirPerda.bind(null, p.id)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <section className={painel + " p-5"}>
          <h2 className={titulo + " flex items-center gap-2"}><ShoppingCart className="size-4" />Compras de insumos</h2>
          <p className="mt-3 text-xl font-semibold">{reais(f.comprasDeInsumo)}</p>
          <p className="mt-2 text-sm text-neutro-500">Saída de caixa do período. O lucro já considera os insumos dos produtos vendidos.</p>
        </section>
        <section className={painel + " p-5"}>
          <h2 className={titulo + " flex items-center gap-2"}><Boxes className="size-4" />Estoque de hoje</h2>
          <p className="mt-3 text-xl font-semibold">{f.estoque.cookies} cookies</p>
          <p className="mt-2 text-sm text-neutro-500">Custo de {reais(f.estoque.custo)} · Venda potencial de {reais(f.estoque.venda)}</p>
        </section>
      </div>
      {f.encomendasAbertas > 0 && (
        <section className="mt-4 rounded-2xl border border-atencao/30 bg-atencao-bg p-5">
          <Link className="inline-flex items-center gap-2 font-semibold hover:underline" href="/encomendas">
            Encomendas em aberto ({f.encomendasAbertas}) <ArrowUpRight className="size-4" />
          </Link>
          {f.aReceber.pedidos > 0 && <p className="mt-2 text-sm">A receber pelas entregas sem acerto ({f.aReceber.pedidos}) · <strong>{reais(f.aReceber.valor)}</strong></p>}
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer py-2 font-medium">Ver projeção com todas as encomendas em aberto</summary>
            <p>Vendas estimadas de {reais(f.faturamentoEstimado)} · Lucro estimado de {reais(f.lucroEstimado)}</p>
            <p className="mt-2 text-xs">Inclui o resultado selecionado e todas as encomendas sem acerto, de qualquer data, pelo valor integral. A projeção fica fora das metas.</p>
          </details>
        </section>
      )}
    </div>
  );
}
