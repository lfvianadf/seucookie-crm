import { IconButton } from "@/components/ui/icon-button";
import Link from "next/link";
import { ArrowUpRight, Boxes, Calculator, Pencil, Plus, Wallet, Wrench } from "lucide-react";
import { CustoMensalModal } from "@/components/custo-mensal-modal";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StatTile } from "@/components/ui/stat-tile";
import { mesAtual, parcelaDoMes, rotuloMes } from "@/lib/competencia";
import { formatarMoeda } from "@/lib/formatacao";
import { resumirMaquinario, valorCompraCentavos } from "@/lib/maquinario";
import { createClient } from "@/lib/supabase/server";
import { todas } from "@/lib/supabase/todas";

export default async function MaquinarioPage() {
  const supabase = await createClient();
  const mes = mesAtual();
  const dados = await todas(supabase.from("custos_mensais")
    .select("id, descricao, valor, competencia, tipo, parcelas, unidades_maquinario, encerrado_em")
    .not("unidades_maquinario", "is", null)
    .order("competencia", { ascending: false }).order("id"));
  const compras = dados.flatMap(c => c.unidades_maquinario === null ? [] : [{ ...c, unidades_maquinario: c.unidades_maquinario }]);
  const { total, unidades, media } = resumirMaquinario(compras);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Maquinário"
        action={<CustoMensalModal mes={mes} maquinario trigger={
          <IconButton aria-label="Cadastrar equipamento" tone="primary" size="toque" aria-haspopup="dialog"><Plus /></IconButton>
        } />} />
      <div className="mb-6 grid grid-cols-2 gap-3 max-sm:[&>*:first-child]:col-span-2 sm:grid-cols-3 sm:gap-4">
        <StatTile label="Patrimônio total" value={formatarMoeda(total)} icon={Wallet} tone="destaque" hint="Pelo valor das compras" />
        <StatTile label="Equipamentos" value={String(unidades)} icon={Boxes} hint={compras.length + (compras.length === 1 ? " compra" : " compras")} />
        <StatTile label="Média por unidade" value={unidades ? formatarMoeda(media) : "—"} icon={Calculator} />
      </div>
      {compras.length ? (
        <section className="overflow-hidden rounded-[1.25rem] border border-border bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-border p-4 sm:px-6">
            <div>
              <h2 className="text-lg font-bold tracking-[-0.03em]">Equipamentos</h2>
              <p className="mt-1 text-[13px] text-neutro-500">Cada compra já está incluída nos custos do Financeiro.</p>
            </div>
            <Link href="/financeiro" prefetch={false} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-rosa hover:underline">
              Ver custos <ArrowUpRight className="size-4" />
            </Link>
          </div>
          <ul className="divide-y divide-border">
            {compras.map(compra => {
              const inicio = compra.competencia.slice(0, 7);
              const parcela = compra.parcelas ? parcelaDoMes(compra, mes) : null;
              return (
                <li key={compra.id}>
                  <CustoMensalModal mes={inicio} custoExistente={compra} maquinario trigger={
                    <button type="button" aria-haspopup="dialog"
                      className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 p-4 text-left transition-colors hover:bg-berinjela-50/60 focus-visible:-outline-offset-4 sm:grid-cols-[minmax(0,1fr)_10rem_9rem_1.25rem] sm:px-6 sm:py-5">
                      <span className="flex min-w-0 items-center gap-3 max-sm:col-span-2">
                        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-berinjela-50 text-neutro-500"><Wrench className="size-[18px]" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-bold tracking-tight wrap-anywhere group-hover:text-rosa">
                            <span className="sr-only">Editar </span>{compra.descricao}
                          </span>
                          <span className="mt-0.5 block text-[13px] text-neutro-500">{rotuloMes(inicio)} · {compra.unidades_maquinario} un.</span>
                        </span>
                      </span>
                      <span className="min-w-0 text-[13px] text-neutro-500">
                        {parcela && parcela.total ? (
                          <>
                            Parcela {parcela.numero} de {parcela.total} neste mês
                            <span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-berinjela-100">
                              <span className="barra-meta block h-full rounded-full bg-rosa" style={{ width: 100 * parcela.numero / parcela.total + "%" }} />
                            </span>
                          </>
                        ) : compra.parcelas ? (inicio > mes ? "Parcelas futuras" : "Parcelamento encerrado") : "À vista"}
                      </span>
                      <span className="text-right">
                        <span className="block text-base font-bold tracking-tight">{formatarMoeda(valorCompraCentavos(compra) / 100)}</span>
                        {compra.parcelas && <span className="text-[13px] text-neutro-500">{compra.parcelas} × {formatarMoeda(compra.valor)}</span>}
                      </span>
                      <Pencil className="size-4 text-neutro-400 group-hover:text-rosa max-sm:hidden" />
                    </button>
                  } />
                </li>
              );
            })}
          </ul>
        </section>
      ) : <EmptyState icon={Wrench} title="Nenhum equipamento cadastrado." />}
    </div>
  );
}
