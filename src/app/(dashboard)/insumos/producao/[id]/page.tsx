import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { instanteProducao } from "@/lib/competencia";
import { formatarMoeda } from "@/lib/formatacao";
import { PageHeader } from "@/components/ui/page-header";
import { createClient } from "@/lib/supabase/server";

export default async function ProducaoDetalhePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: producao } = await supabase
    .from("producoes")
    .select("*, receitas(nome, rendimento_cookies), produtos(nome)")
    .eq("id", id)
    .maybeSingle().throwOnError();

  if (!producao) notFound();

  const { data: receitaInsumos } = await supabase
    .from("receita_insumos")
    .select("quantidade, insumos(id, nome, unidade_base, custo_medio_por_unidade)")
    .eq("receita_id", producao.receita_id).throwOnError();

  const rendimento = producao.receitas?.rendimento_cookies ?? 0;
  const fator = rendimento > 0 ? producao.quantidade_produzida / rendimento : 0;

  const itensConsumidos = (receitaInsumos ?? []).map((ri) => {
    const quantidadeConsumida = ri.quantidade * fator;
    const fatorCusto = ri.insumos?.unidade_base === "un" ? 1 : 1000;
    const custoPorGramaOuMl = ri.insumos
      ? Number(ri.insumos.custo_medio_por_unidade) / fatorCusto
      : 0;
    return {
      ...ri,
      quantidadeConsumida,
      custoConsumido: quantidadeConsumida * custoPorGramaOuMl,
    };
  });

  const custoTotal = itensConsumidos.reduce((s, i) => s + i.custoConsumido, 0);

  const dia = instanteProducao(producao.data).toLocaleDateString("pt-BR", {
    timeZone: "America/Fortaleza", day: "numeric", month: "long", year: "numeric",
  });

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/insumos/producao" className="mb-3 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-neutro-500 hover:text-berinjela">
        <ChevronLeft className="size-4" />Produções
      </Link>
      <PageHeader title={producao.produtos?.nome ?? "Fornada"}
        description={`${dia} · ${producao.quantidade_produzida} cookies produzidos`} />
      <section className="rounded-[1.25rem] border border-border bg-white p-4 shadow-sm sm:p-6">
        <h2 className="text-lg font-bold tracking-tight">Insumos da fornada</h2>
        <p className="mt-1 text-sm text-neutro-500">
          Estimativa com a ficha atual de {producao.receitas?.nome ?? "produção"} e os custos médios de hoje.
        </p>
        {itensConsumidos.length ? (
          <>
            <ul className="mt-4 divide-y divide-border">
              {itensConsumidos.map((item, i) => (
                <li key={item.insumos?.id ?? i} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    {item.insumos ? (
                      <Link href={`/insumos/${item.insumos.id}`} className="font-semibold wrap-anywhere hover:underline">
                        {item.insumos.nome}
                      </Link>
                    ) : "—"}
                    <span className="text-[13px] text-neutro-500">
                      {item.quantidadeConsumida.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} {item.insumos?.unidade_base}
                    </span>
                  </div>
                  <span className="shrink-0 text-right font-medium sm:w-28">{formatarMoeda(item.custoConsumido)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-berinjela-50 px-4 py-3">
              <span className="text-sm font-semibold">Custo estimado</span>
              <strong className="text-lg tracking-tight">{formatarMoeda(custoTotal)}</strong>
            </div>
          </>
        ) : <p className="mt-5 text-sm text-neutro-500">Essa receita ainda não tem insumos cadastrados.</p>}
      </section>
    </div>
  );
}
