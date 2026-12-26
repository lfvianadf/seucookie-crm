import { createClient } from "@/lib/supabase/server";
import { carregarFinanceiro } from "@/lib/financeiro";
import { anoValido, competenciaDe, periodoDaMeta } from "@/lib/competencia";
import { progressoDoResultado } from "@/lib/okr-metrica";

export async function carregarMetas(referencia: string) {
  const anual = anoValido(referencia);
  const periodo = periodoDaMeta(referencia);
  const client = await createClient();
  const [{ data }, { resumo, meses }] = await Promise.all([
    client.from("okrs").select("*, okr_resultados(*)")
      .eq("anual", anual)
      .eq("competencia", anual ? referencia + "-01-01" : competenciaDe(referencia))
      .order("created_at")
      .order("created_at", { referencedTable: "okr_resultados" })
      .order("id", { referencedTable: "okr_resultados" })
      .throwOnError(),
    carregarFinanceiro(periodo),
  ]);
  const objetivos = data.map((okr) => {
    const resultados = okr.okr_resultados.map((r) => {
      const atual = progressoDoResultado(r, resumo);
      const percentual = Math.max(0, Math.min(100, atual / r.alvo * 100));
      return { ...r, atual, percentual };
    });
    // Um resultado acima do alvo não pode compensar outro incompleto.
    const percentual = resultados.length
      ? resultados.reduce((s, r) => s + r.percentual, 0) / resultados.length
      : 0;
    return { ...okr, okr_resultados: resultados, percentual };
  });
  return { objetivos, meses, resumo, periodo };
}
