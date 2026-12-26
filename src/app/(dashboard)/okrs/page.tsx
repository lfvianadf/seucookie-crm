import Link from "next/link";
import { ArrowUpRight, ChartNoAxesColumn, Check, Cookie, Pencil, Plus, ReceiptText, TrendingUp, Wallet } from "lucide-react";
import { carregarMetas } from "@/lib/metas";
import { anoValido, datasDoPeriodo, inicioDaSemana, mesAtual, mesValido, rotuloMes, rotuloMeta } from "@/lib/competencia";
import { excluirOkr } from "@/lib/actions/okrs";
import { FONTE, formatarValor, METRICA_LABEL, progressoDoResultado } from "@/lib/okr-metrica";
import { PeriodoMeta } from "@/components/periodo-meta";
import { OkrModal } from "@/components/okr-modal";
import { ProgressoManual } from "@/components/progresso-manual";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";

const indicadores = [
  ["vendas", Wallet], ["pedidos", ReceiptText], ["lucro", TrendingUp], ["cookies", Cookie],
] as const;

export default async function OkrsPage({ searchParams }: {
  searchParams: Promise<{ semana?: string; mes?: string; ano?: string }>;
}) {
  const { semana, mes, ano } = await searchParams;
  const referencia = inicioDaSemana(semana) ?? (anoValido(ano) ? ano : mesValido(mes) ? mes : mesAtual());
  const anual = anoValido(referencia);
  const rotulo = rotuloMeta(referencia);
  const { objetivos, meses, resumo, periodo } = await carregarMetas(referencia);
  const atingidas = objetivos.filter(o => o.percentual >= 100).length;
  const financeiro = "/financeiro?" + new URLSearchParams(datasDoPeriodo(periodo));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Metas"
        action={
          <OkrModal referencia={referencia} trigger={
            <Button className="w-full sm:w-auto"><Plus className="size-4" />Nova meta</Button>
          } />
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-1 sm:gap-3">
        <PeriodoMeta referencia={referencia} />
        <Link href={financeiro} className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-rosa hover:underline">
          Ver período no Financeiro <ArrowUpRight className="size-4" />
        </Link>
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">Metas de {rotulo}</h2>
        {objetivos.length > 1 && <span className="text-sm text-neutro-500">{atingidas} de {objetivos.length} atingidas</span>}
      </div>
      {!objetivos.length && (
        <section className="rounded-2xl border border-border bg-white p-4 shadow-sm sm:p-6">
          <h3 className="font-semibold">Qual resultado você quer alcançar?</h3>
          <p className="mb-5 mt-1 text-sm text-neutro-500">
            Escolha um indicador. Os valores abaixo mostram o resultado atual do período.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {indicadores.map(([metrica, Icon]) => (
              <OkrModal key={metrica} referencia={referencia} inicial={metrica} trigger={
                <button className="group flex h-full w-full cursor-pointer items-center gap-3 rounded-xl border border-border p-4 text-left transition motion-safe:hover:-translate-y-0.5 hover:border-rosa/50 hover:shadow-md">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-berinjela-50 text-rosa"><Icon className="size-5" /></span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-sm text-neutro-500">{METRICA_LABEL[metrica]}</span>
                    <span className="text-lg font-semibold wrap-anywhere">{formatarValor(progressoDoResultado({ metrica, progresso_manual: 0 }, resumo), metrica)}</span>
                  </span>
                  <Plus className="size-5 shrink-0 text-rosa" /><span className="sr-only">Criar meta</span>
                </button>
              } />
            ))}
          </div>
        </section>
      )}
      <div className="space-y-4">
        {objetivos.map(okr => (
          <article key={okr.id} className="rounded-2xl border border-border bg-white shadow-sm">
            <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-6">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h3 className="font-semibold wrap-anywhere">{okr.objetivo}</h3>
                {okr.percentual >= 100
                  ? <Badge tone="salvia"><Check className="size-3.5" />Meta atingida</Badge>
                  : okr.okr_resultados.length > 1 && <Badge>{Math.floor(okr.percentual)}% no total</Badge>}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <OkrModal referencia={referencia} okrExistente={{ id: okr.id, objetivo: okr.objetivo, resultados: okr.okr_resultados }}
                  trigger={<IconButton aria-label={"Editar meta " + okr.objetivo} title="Editar meta"><Pencil className="size-4" /></IconButton>} />
                <ConfirmDeleteButton itemName={okr.objetivo} label="meta" onConfirm={excluirOkr.bind(null, okr.id)} />
              </div>
            </header>
            <ul className="divide-y divide-border">
              {okr.okr_resultados.map(r => {
                const nome = METRICA_LABEL[r.metrica];
                const atingiu = r.atual >= r.alvo;
                const valores = anual && r.metrica !== "manual" ? meses.map(m => progressoDoResultado(r, m)) : [];
                const maximo = Math.max(1, ...valores.map(Math.abs));
                return (
                  <li key={r.id} className="p-4 sm:px-6 sm:py-5">
                    {r.descricao !== okr.objetivo && <p className="mb-2 font-medium wrap-anywhere">{r.descricao}</p>}
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 wrap-anywhere">
                        {r.metrica === "manual"
                          ? <ProgressoManual id={r.id} valor={Number(r.progresso_manual)} />
                          : <strong className="text-2xl font-semibold tracking-tight">{formatarValor(r.atual, r.metrica)}</strong>}
                        <span className="text-sm text-neutro-500">de {formatarValor(r.alvo, r.metrica)}</span>
                      </div>
                      <span className={atingiu ? "font-semibold text-salvia-text" : "font-semibold"}>{Math.floor(r.percentual)}%</span>
                    </div>
                    <div role="progressbar" aria-label={r.descricao} aria-valuenow={Math.floor(r.percentual)} className="my-3 h-2.5 overflow-hidden rounded-full bg-berinjela-50">
                      <div className={"barra-meta h-full rounded-full " + (atingiu ? "bg-salvia" : "bg-rosa")} style={{ width: r.percentual + "%" }} />
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 text-sm">
                      <p className="font-medium">{atingiu ? "Alvo alcançado" : "Falta atingir " + formatarValor(r.alvo - r.atual, r.metrica)}</p>
                      <span className="text-neutro-500">{r.metrica === "manual" ? nome : "Vínculo automático · " + nome}</span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-neutro-500">{FONTE[r.metrica]}</p>
                    {valores.length > 0 && (
                      <details className="mt-4 border-t border-border pt-3">
                        <summary className="flex min-h-9 cursor-pointer items-center gap-2 text-sm font-medium text-rosa hover:underline">
                          <ChartNoAxesColumn className="size-4" />Evolução mês a mês
                        </summary>
                        <dl className="mt-2 grid gap-x-8 gap-y-2 sm:grid-cols-2">
                          {meses.map(({ mes }, i) => (
                            <div key={mes} className="flex items-center gap-3 text-xs">
                              <dt className="w-7 capitalize">{rotuloMes(mes).slice(0, 3)}</dt>
                              <dd className="flex flex-1 items-center gap-3">
                                <span className="h-1.5 flex-1 rounded-full bg-neutro-100">
                                  <span className={"block h-full rounded-full " + (valores[i] < 0 ? "bg-erro" : "bg-salvia")} style={{ width: Math.abs(valores[i]) / maximo * 100 + "%" }} />
                                </span>
                                {formatarValor(valores[i], r.metrica)}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          </article>
        ))}
      </div>
    </div>
  );
}
