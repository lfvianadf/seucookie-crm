import Link from "next/link";
import { ArrowUpRight, Boxes, ChevronDown, Pencil, Plus, ReceiptText, Repeat, ShoppingCart, TriangleAlert, Wrench } from "lucide-react";
import { carregarFinanceiro, type ResumoFinanceiro } from "@/lib/financeiro";
import { datasDoPeriodo, mesAtual, mesDe, periodoDasDatas, periodoDoMes, rotuloMes } from "@/lib/competencia";
import { excluirPerda } from "@/lib/actions/perdas";
import { PerdaModal } from "@/components/perda-modal";
import { excluirCustoMensal } from "@/lib/actions/financeiro";
import { CaixaAtual, PagamentoCusto } from "@/components/caixa-atual";
import { consultarCaixa } from "@/lib/actions/caixa";
import { SeletorPeriodo } from "@/components/seletor-periodo";
import { CustoMensalModal, EncerrarCusto } from "@/components/custo-mensal-modal";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import { IconButton } from "@/components/ui/icon-button";
import { PageHeader } from "@/components/ui/page-header";
import { formatarMoeda as reais } from "@/lib/formatacao";

const painel = "min-w-0 rounded-[1.25rem] border border-border bg-white shadow-sm";
const titulo = "text-lg font-bold tracking-[-0.03em] text-berinjela";

function dinheiro(valor: number | null) {
  return valor == null ? "Pendente" : reais(valor);
}

function percentual(valor: number | null) {
  return valor == null ? "—" : valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
}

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
  const [{ resumo: f, margens, perdas, produtos }, caixa] = await Promise.all([
    carregarFinanceiro(periodo), consultarCaixa(periodo).catch(() => null),
  ]);
  const pagos = new Map(caixa?.pagamentos.map(p => [p.custo_id + p.competencia.slice(0, 7), p]));
  function pagamento(c: ResumoFinanceiro["custos"][number]) {
    return caixa && <PagamentoCusto id={c.id} descricao={c.descricao} valorIntegral={c.valorIntegral} mes={c.mes} pago={pagos.get(c.id + c.mes)} />;
  }
  const custoPendente = f.itensVarejo.some(item => item.unidadesSemCusto > 0);
  const custos = new Map<string, typeof f.custos>();
  for (const c of f.custos) {
    const grupo = custos.get(c.id);
    if (grupo) grupo.push(c);
    else custos.set(c.id, [c]);
  }
  const fatiaVarejo = f.vendas > 0 ? Math.max(0, Math.min(100, 100 * f.varejo.vendas / f.vendas)) : 0;
  const canais = [
    ["Pedidos", f.varejo.pedidos, f.encomenda.pedidos],
    ["Vendas", reais(f.varejo.vendas), reais(f.encomenda.vendas)],
    ["Custos registrados", dinheiro(f.varejo.custoDosVendidos), dinheiro(f.encomenda.custoDosVendidos)],
    ["Apurados", f.varejo.contribuicao.pedidos, f.encomenda.contribuicao.pedidos],
    ["Contribuição", dinheiro(f.varejo.contribuicao.margem), dinheiro(f.encomenda.contribuicao.margem)],
    ["Margem", percentual(f.varejo.contribuicao.percentual), percentual(f.encomenda.contribuicao.percentual)],
  ];
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Financeiro"
        action={
          <>
            <PerdaModal produtos={produtos} trigger={
              <IconButton aria-label="Registrar perda" tone="secondary" size="toque" aria-haspopup="dialog"><TriangleAlert /></IconButton>
            } />
            <CustoMensalModal mes={mes} trigger={
              <IconButton aria-label="Novo custo" tone="primary" size="toque" aria-haspopup="dialog"><Plus /></IconButton>
            } />
          </>
        }
      />
      {(inicio || fim) && !selecionado && <p role="alert" className="mb-3 text-sm text-erro-text">Intervalo inválido. Exibindo o mês atual.</p>}
      <SeletorPeriodo key={datas.inicio + datas.fim} periodo={periodo} />

      {caixa ? <CaixaAtual key={"caixa-" + datas.inicio + datas.fim} caixa={caixa} periodo={periodo} />
        : <p role="alert" className="mb-5 rounded-xl bg-atencao-bg p-4 text-sm text-atencao-text">Caixa indisponível. Atualize a página para consultar o saldo.</p>}

      <div className="grid gap-4 lg:grid-cols-[1fr_1.12fr]">
        <section className={painel + " flex flex-col overflow-hidden"}>
          <div className="bg-berinjela px-5 py-5 text-white sm:px-6 sm:py-6">
            <h2 className="text-sm font-semibold text-white/85">{f.lucro == null ? "Resultado" : f.lucro < 0 ? "Prejuízo" : "Lucro"} do período</h2>
            <strong className="mt-1 block text-3xl font-bold tracking-[-0.045em] wrap-anywhere sm:text-4xl">{dinheiro(f.lucro)}</strong>
            <p className="mt-2 text-[13px] text-white/85">
              {f.pendentes ? `${f.pendentes} de ${f.pedidos} com custos ou taxas pendentes` : f.pedidos + (f.pedidos === 1 ? " pedido" : " pedidos")}
            </p>
          </div>
          <div className="flex flex-1 flex-col px-5 py-2 sm:px-6">
            <dl className="flex flex-1 flex-col divide-y divide-border text-sm">
              {([
                ["Vendas", f.vendas],
                ["Produtos, finalizações e embalagens" + (f.pendentes ? " · parcial" : ""), f.custoDosVendidos == null ? null : -f.custoDosVendidos],
                ["Custos lançados", -f.custosFixos],
                ["Perdas", -f.perdas],
              ] as const).map(([nome, valor]) => (
                <div key={nome} className="flex flex-1 flex-wrap items-center justify-between gap-2 py-2.5">
                  <dt className="text-neutro-700">{nome}</dt>
                  <dd className={valor != null && valor > 0 ? "font-bold text-salvia-text" : "font-semibold"}>{dinheiro(valor === 0 ? 0 : valor)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
        <section className={painel + " p-4 sm:p-6"}>
          <h2 className={titulo}>Vendas por canal</h2>
          {f.vendas > 0 && (
            <div className="mt-4">
              <div className="flex justify-between gap-2 text-[13px] font-semibold">
                <span>Varejo · {Math.round(fatiaVarejo)}%</span>
                <span className="text-rosa">Encomendas · {100 - Math.round(fatiaVarejo)}%</span>
              </div>
              <div aria-hidden className="mt-2 h-2.5 overflow-hidden rounded-full bg-rosa">
                <div className="barra-meta h-full bg-berinjela" style={{ width: fatiaVarejo + "%" }} />
              </div>
            </div>
          )}
          <table className="mt-5 w-full table-fixed text-right text-xs sm:text-sm">
            <caption className="sr-only">Detalhamento por canal de venda</caption>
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
          <p className="mt-3 text-[13px] leading-relaxed text-neutro-500">
            Vendas pelo líquido do pedido ou pelo acerto da encomenda. A margem considera apenas pedidos apurados. Cancelamentos ficam de fora.
          </p>
        </section>
      </div>

      {margens.length > 0 && (
        <details className={painel + " group mt-5"}>
          <summary className="flex list-none flex-wrap items-center gap-3 rounded-2xl p-4 sm:px-5 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1 basis-52">
              <span className={titulo}>Margem de contribuição</span>
              <span className="mt-1 block text-[13px] text-neutro-500">
                {f.contribuicao.pedidos} de {f.pedidos} com custos completos · Ver por pedido
              </span>
            </span>
            <strong className="text-lg">{dinheiro(f.contribuicao.margem)}
              {f.contribuicao.percentual != null && " · " + percentual(f.contribuicao.percentual)}
            </strong>
            <ChevronDown aria-hidden className="size-5 shrink-0 text-neutro-500 transition-transform group-open:rotate-180" />
          </summary>
          <p className="border-t border-border px-4 py-3 text-[13px] leading-5 text-neutro-700 sm:px-5">
            Da receita após descontos, saem a base dos cookies, as finalizações e embalagens confirmadas e as taxas conhecidas.
            O percentual usa a receita dos pedidos apurados. As compras de insumos já entraram no caixa.
          </p>
          <ul className="max-h-[55dvh] divide-y divide-border overflow-y-auto border-t border-border">
            {margens.map(p => (
              <li key={p.id}>
                <Link prefetch={false} href={p.encomenda ? "/encomendas?encomenda=" + p.id : "/pedidos?mes=" + mesDe(p.data) + "&pedido=" + p.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm transition-colors hover:bg-berinjela-50 focus-visible:-outline-offset-2 sm:px-5">
                  <span className="min-w-0 flex-1 basis-64">
                    <span className="font-semibold">{p.encomenda ? "Encomenda" : "Pedido"} #{p.id.slice(0, 8)} · {new Date(p.data).toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" })}</span>
                    <span className="mt-1 block text-xs leading-5 text-neutro-700">
                      Receita {reais(p.receita)} · {p.legado ? "Cookies (ficha anterior)" : "Base"} {dinheiro(p.cookies)}
                      {!p.legado && <> · Finalizações {p.finalizacaoInformada ? dinheiro(p.finalizacoes) : "Não informadas"}</>} · Embalagens {p.informada ? dinheiro(p.embalagens) : "Não informada"} · Taxas {dinheiro(p.taxas)}
                    </span>
                  </span>
                  <span className={"inline-flex items-center gap-1 font-semibold " + (p.margem == null ? "text-atencao-text" : "text-berinjela")}>
                    {dinheiro(p.margem)}{p.percentual != null && " · " + percentual(p.percentual)} <ArrowUpRight aria-hidden className="size-4" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}

      {f.itensVarejo.length > 0 && (
        <details className={painel + " group mt-5"} open={custoPendente && f.itensVarejo.length <= 6}>
          <summary className="flex list-none items-center justify-between gap-3 rounded-2xl px-4 py-4 sm:px-5 [&::-webkit-details-marker]:hidden">
            <span>
              <span className={titulo}>Produtos vendidos no varejo</span>
              <span className="ml-2 text-[13px] font-medium text-neutro-500">{f.itensVarejo.length}</span>
              {custoPendente && (
                <span className="mt-1 flex items-start gap-1.5 text-[13px] leading-5 text-atencao-text">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                  Há itens sem custo de receita confirmado.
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
                    Custo pendente{item.unidadesSemCusto < item.quantidade && ` em ${item.unidadesSemCusto} un.`}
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
            {" "}O resultado considera os dias selecionados. Só o pagamento confirmado desconta a parcela inteira do caixa.
          </p>
        </div>
        {custos.size ? (
          <ul className="divide-y divide-border">
            {Array.from(custos.values()).map(grupo => {
              const custo = grupo[0];
              const Icone = custo.unidades_maquinario ? Wrench : custo.tipo === "recorrente" ? Repeat : ReceiptText;
              return (
                <li key={custo.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
                  <span className="hidden size-10 shrink-0 place-items-center rounded-xl bg-berinjela-50 text-neutro-500 sm:grid">
                    <Icone className="size-[18px]" />
                  </span>
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="text-[15px] font-semibold wrap-anywhere">{custo.descricao}</p>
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
                        {grupo.map(c => (
                          <div key={c.mes} className="flex flex-wrap items-center justify-between gap-x-2 border-t border-border py-1">
                            <span>{parcela(c)} · {reais(c.valor)}</span>
                            {pagamento(c)}
                          </div>
                        ))}
                      </details>
                    )}
                  </div>
                  <span className="text-[15px] font-bold tracking-tight">{reais(grupo.reduce((s, c) => s + c.valor, 0))}</span>
                  <div className="ml-auto flex items-center gap-1">
                    {grupo.length === 1 && pagamento(custo)}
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
          <p className="mt-2 text-sm text-neutro-500">Total pela data da compra. O lucro considera apenas o custo dos insumos usados nas vendas.</p>
        </section>
        <section className={painel + " p-5"}>
          <h2 className={titulo + " flex items-center gap-2"}><Boxes className="size-4" />Estoque de hoje</h2>
          <p className="mt-3 text-xl font-semibold">{f.estoque.cookies} cookies</p>
          <p className="mt-2 text-sm text-neutro-500">Custo da base {dinheiro(f.estoque.custo)} · Venda potencial de {reais(f.estoque.venda)}</p>
        </section>
      </div>
      {f.encomendasAbertas > 0 && (
        <section className="mt-4 rounded-2xl border border-atencao/30 bg-atencao-bg p-5">
          <Link className="inline-flex items-center gap-2 font-semibold hover:underline" href="/encomendas?filtro=abertas" prefetch={false}>
            Encomendas em aberto ({f.encomendasAbertas}) <ArrowUpRight className="size-4" />
          </Link>
          {f.aReceber.pedidos > 0 && <p className="mt-2 text-sm">A receber pelas entregas sem acerto ({f.aReceber.pedidos}) · <strong>{reais(f.aReceber.valor)}</strong></p>}
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer py-2 font-medium">Ver projeção com todas as encomendas em aberto</summary>
            <p>Vendas estimadas de {reais(f.faturamentoEstimado)} · Lucro estimado {dinheiro(f.lucroEstimado)}</p>
            <p className="mt-2 text-xs">Inclui o resultado selecionado e todas as encomendas sem acerto, de qualquer data, pelo valor integral. A projeção fica fora das metas.</p>
          </details>
        </section>
      )}
    </div>
  );
}
