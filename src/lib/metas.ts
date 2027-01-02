import { createClient } from "@/lib/supabase/server";
import { carregarFinanceiro } from "@/lib/financeiro";
import { dataLocal, periodoDaMeta } from "@/lib/competencia";
import { progressoDoResultado, tipoMeta } from "@/lib/okr-metrica";

export async function carregarMetas(referencia: string) {
  const tipo = tipoMeta(referencia);
  const periodo = periodoDaMeta(referencia);
  const client = await createClient();
  const [{ data }, { resumo: financeiro, meses }] = await Promise.all([
    client.from("okrs").select("*, okr_resultados(*)")
      .eq("anual", tipo === "ano")
      .eq("semanal", tipo === "semana")
      .eq("competencia", dataLocal(periodo.inicio))
      .order("created_at")
      .order("created_at", { referencedTable: "okr_resultados" })
      .order("id", { referencedTable: "okr_resultados" })
      .throwOnError(),
    carregarFinanceiro(periodo),
  ]);
  const resumo = {
    vendas: financeiro.vendas,
    lucro: financeiro.lucro,
    cookiesProduzidos: financeiro.cookiesProduzidos,
    pedidos: financeiro.varejo.pedidos,
    encomendas: meses.reduce((s, m) => s + m.encomendas, 0),
    cookies_encomenda: meses.reduce((s, m) => s + m.cookies_encomenda, 0),
  };
  const objetivos = data.map((okr) => {
    const resultados = okr.okr_resultados.map((r) => {
      const atual = progressoDoResultado(r, resumo);
      const percentual = atual == null ? null : Math.max(0, Math.min(100, atual / r.alvo * 100));
      return { ...r, atual, percentual };
    });
    // Um resultado acima do alvo não pode compensar outro incompleto.
    const percentuais = resultados.map(r => r.percentual).filter(v => v != null);
    const percentual = percentuais.length !== resultados.length ? null
      : resultados.length ? percentuais.reduce((s, valor) => s + valor, 0) / resultados.length : 0;
    return { ...okr, okr_resultados: resultados, percentual };
  });
  return { objetivos, meses, resumo, periodo };
}
