import type { OkrMetrica } from "@/lib/types/database";
import type { ResumoFinanceiro } from "@/lib/financeiro";
import { formatarMoeda } from "@/lib/formatacao";

export const METRICA_LABEL: Record<OkrMetrica, string> = {
  vendas: "Vendas",
  pedidos: "Pedidos de varejo",
  encomendas: "Encomendas",
  cookies_encomenda: "Cookies de encomenda",
  lucro: "Lucro",
  cookies: "Cookies produzidos",
  manual: "Atualização manual",
};

export const FONTE: Record<OkrMetrica, string> = {
  vendas: "Soma o varejo pelo valor líquido quando informado e as encomendas pelo valor recebido no acerto. Exclui cancelamentos.",
  pedidos: "Conta apenas pedidos de varejo pela data do pedido. Exclui cancelamentos.",
  encomendas: "Conta cada encomenda na data do pedido, mesmo antes da entrega ou do acerto. Exclui cancelamentos.",
  cookies_encomenda: "Soma os cookies encomendados na data do pedido, incluindo os das caixas. Exclui encomendas canceladas e não desconta sobras.",
  lucro: "Das vendas, desconta o custo dos itens vendidos, embalagens, custos do período e perdas.",
  cookies: "Soma as unidades registradas em Produções pela data de produção.",
  manual: "Você informa o progresso aqui em Metas.",
};

export function emReais(metrica: OkrMetrica) {
  return metrica === "vendas" || metrica === "lucro";
}

type Indicadores = Pick<ResumoFinanceiro, "vendas" | "pedidos" | "lucro" | "cookiesProduzidos"> & {
  encomendas: number;
  cookies_encomenda: number;
};

export function progressoDoResultado(
  resultado: { metrica: OkrMetrica; progresso_manual: number },
  financeiro: Indicadores
) {
  const { metrica } = resultado;
  if (metrica === "manual") return Number(resultado.progresso_manual);
  if (metrica === "cookies") return financeiro.cookiesProduzidos;
  const valor = financeiro[metrica];
  if (valor == null) return null;
  return emReais(metrica) ? Math.round(valor * 100) / 100 : valor;
}

export function formatarValor(valor: number | null, metrica: OkrMetrica) {
  if (valor == null) return "Pendente";
  return emReais(metrica) ? formatarMoeda(valor) : valor.toLocaleString("pt-BR");
}

export function tipoMeta(referencia: string) {
  if (referencia.length === 10) return "semana";
  return referencia.length === 4 ? "ano" : "mes";
}

export function urlMetas(referencia: string) {
  return "/okrs?" + tipoMeta(referencia) + "=" + referencia;
}
