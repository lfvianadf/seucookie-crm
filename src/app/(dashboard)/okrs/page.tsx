import Link from "next/link";
import { ArrowUpRight, CalendarDays, ChartNoAxesColumn, Check, Cookie, Package, Pencil, Plus, ReceiptText, TrendingUp, Wallet } from "lucide-react";
import { carregarMetas } from "@/lib/metas";
import { anoValido, dataLocal, datasDoPeriodo, inicioDaSemana, mesAtual, mesValido, rotuloMes, rotuloMeta } from "@/lib/competencia";
import { excluirOkr } from "@/lib/actions/okrs";
import { FONTE, formatarValor, METRICA_LABEL, progressoDoResultado } from "@/lib/okr-metrica";
import { PeriodoMeta } from "@/components/periodo-meta";
import { OkrModal } from "@/components/okr-modal";
import { ProgressoManual } from "@/components/progresso-manual";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import { IconButton } from "@/components/ui/icon-button";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";

const indicadores = [
  ["vendas", Wallet],
  ["pedidos", ReceiptText], ["encomendas", Package],
  ["lucro", TrendingUp], ["cookies", Cookie],
] as const;

export default async function OkrsPage({ searchParams }: {
  searchParams: Promise<{ semana?: string; mes?: string; ano?: string }>;
}) {
  const { semana, mes, ano } = await searchParams;
  const referencia = inicioDaSemana(semana) ?? (anoValido(ano) ? ano : mesValido(mes) ? mes : mesAtual());
  const anual = anoValido(referencia);
  const rotulo = rotuloMeta(referencia);
  const { objetivos, meses, resumo, periodo } = await carregarMetas(referencia);
  const atingidas = objetivos.filter(o => o.percentual != null && o.percentual >= 100).length;
  const hoje = new Date(dataLocal(new Date()) + "T00:00:00-03:00");
  const restantes = Math.ceil((+periodo.fim - +hoje) / 86_400_000);
  const prazo = hoje < periodo.inicio ? "Período futuro" : restantes <= 0 ? "Período encerrado"
    : restantes === 1 ? "Último dia" : `${restantes} dias restantes`;
  const financeiro = "/financeiro?" + new URLSearchParams(datasDoPeriodo(periodo));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Metas"
        action={
          <OkrModal referencia={referencia} trigger={
            <IconButton aria-label="Nova meta" tone="primary" size="toque" aria-haspopup="dialog"><Plus /></IconButton>
          } />
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-1 sm:gap-3">
        <PeriodoMeta referencia={referencia} />
        <Link href={financeiro} prefetch={false} className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-rosa hover:underline">
          Ver período no Financeiro <ArrowUpRight className="size-4" />
        </Link>
      </div>
      <div className="mt-6 mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold tracking-[-0.035em]">Metas de {rotulo}</h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-medium text-neutro-500">
          {objetivos.length > 1 && <span>{atingidas} de {objetivos.length} atingidas</span>}
          <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-4" />{prazo}</span>
        </div>
      </div>
      {!objetivos.length && (
        <section className="rounded-[1.25rem] border border-border bg-white p-4 shadow-sm sm:p-6">
          <h3 className="font-semibold">Escolha um indicador para criar a meta</h3>
          <p className="mb-5 mt-1 text-sm text-neutro-500">
            Os valores mostram o resultado atual do período.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 sm:[&>span:first-child]:col-span-2">
            {indicadores.map(([metrica, Icon]) => (
              <OkrModal key={metrica} referencia={referencia} inicial={metrica} trigger={
                <button type="button" aria-haspopup="dialog"
                  className={`group flex h-full w-full items-center gap-3 rounded-2xl border border-border p-4 text-left transition hover:border-rosa/50 hover:shadow-md motion-safe:hover:-translate-y-0.5 sm:p-5 ${metrica === "vendas" ? "bg-berinjela text-white" : "bg-neutro-50"}`}>
                  <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${metrica === "vendas" ? "bg-white/15 text-white" : "bg-rosa/10 text-rosa"}`}><Icon className="size-5" /></span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-[13px] font-medium opacity-80">{METRICA_LABEL[metrica]}</span>
                    <span className="text-xl font-bold tracking-tight wrap-anywhere">{formatarValor(progressoDoResultado({ metrica, progresso_manual: 0 }, resumo), metrica)}</span>
                  </span>
                  <Plus className="size-5 shrink-0" /><span className="sr-only">Criar meta</span>
                </button>
              } />
            ))}
          </div>
        </section>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[repeat(auto-fit,minmax(min(100%,28rem),1fr))]">
        {objetivos.map(okr => (
          <article key={okr.id} className="min-w-0 overflow-hidden rounded-[1.25rem] border border-border bg-white shadow-sm">
            <header className={`flex items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-6 ${okr.percentual != null && okr.percentual >= 100 ? "bg-salvia-bg" : ""}`}>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold tracking-[-0.025em] wrap-anywhere">{okr.objetivo}</h3>
                {okr.percentual == null ? <Badge tone="atencao">Apuração pendente</Badge> : okr.percentual >= 100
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
                const atingiu = r.atual != null && r.atual >= r.alvo;
                const faltaUm = r.atual != null && r.alvo - r.atual === 1;
                const falta = restantes <= 0 ? (faltaUm ? "Faltou" : "Faltaram") : (faltaUm ? "Falta" : "Faltam");
                const valores = anual && r.metrica !== "manual" ? meses.map(m => progressoDoResultado(r, m)) : [];
                const maximo = Math.max(1, ...valores.filter(v => v != null).map(Math.abs));
                return (
                  <li key={r.id} className="p-4 sm:px-6 sm:py-5">
                    {r.descricao !== okr.objetivo && <p className="mb-2 font-medium wrap-anywhere">{r.descricao}</p>}
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 wrap-anywhere">
                        {r.metrica === "manual"
                          ? <ProgressoManual id={r.id} valor={Number(r.progresso_manual)} />
                          : <strong className="text-[28px] font-bold tracking-[-0.04em] sm:text-[32px]">{formatarValor(r.atual, r.metrica, false)}</strong>}
                        <span className="text-sm text-neutro-500">de {formatarValor(r.alvo, r.metrica)}</span>
                      </div>
                      {r.percentual != null && <span className={atingiu ? "font-bold text-salvia-text" : "font-bold text-rosa"}>{Math.floor(r.percentual)}%</span>}
                    </div>
                    {r.percentual != null && <div role="progressbar" aria-label={r.descricao} aria-valuenow={Math.floor(r.percentual)} className="my-4 h-3 overflow-hidden rounded-full bg-berinjela-100">
                      <div className={"barra-meta h-full rounded-full " + (atingiu ? "bg-salvia" : "bg-rosa")} style={{ width: r.percentual + "%" }} />
                    </div>}
                    <div className="flex flex-wrap justify-between gap-2 text-sm">
                      {r.atual == null ? <Link href={financeiro} className="font-semibold text-rosa hover:underline">Conferir pedidos pendentes no Financeiro</Link>
                        : <p className="font-semibold">{atingiu ? "Alvo alcançado" : falta + " " + formatarValor(r.alvo - r.atual, r.metrica)}</p>}
                      <span className="text-neutro-500">{r.metrica === "manual" ? nome : "Vínculo automático · " + nome}</span>
                    </div>
                    <details className="mt-2 text-[13px] leading-relaxed text-neutro-500">
                      <summary className="w-fit py-1.5 font-medium hover:text-berinjela">Como é calculado</summary>
                      <p>{FONTE[r.metrica]}</p>
                    </details>
                    {valores.length > 0 && (
                      <details className="mt-4 border-t border-border pt-3">
                        <summary className="flex min-h-9 cursor-pointer items-center gap-2 text-sm font-medium text-rosa hover:underline">
                          <ChartNoAxesColumn className="size-4" />Evolução mês a mês
                        </summary>
                        <dl className="mt-2 grid gap-x-8 gap-y-2 min-[1150px]:grid-cols-2">
                          {meses.map(({ mes }, i) => (
                            <div key={mes} className="flex items-center gap-3 text-xs">
                              <dt className="w-7 capitalize">{rotuloMes(mes).slice(0, 3)}</dt>
                              <dd className="flex flex-1 items-center gap-3">
                                <span className="h-1.5 flex-1 rounded-full bg-neutro-100">
                                  {valores[i] != null && <span className={"block h-full rounded-full " + (valores[i] < 0 ? "bg-erro" : "bg-salvia")} style={{ width: Math.abs(valores[i]) / maximo * 100 + "%" }} />}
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
