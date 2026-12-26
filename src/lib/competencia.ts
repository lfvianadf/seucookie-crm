// O CRM segue o calendário de Fortaleza (UTC−3), inclusive em servidores UTC.
const dia = 86_400_000;
const inicioLocal = 3 * 60 * 60 * 1000;

export function dataLocal(data: Date) {
  return new Date(data.getTime() - inicioLocal).toISOString().slice(0, 10);
}

export function mesDe(data: Date | string) {
  if (typeof data === "string" && data.length === 10) return data.slice(0, 7);
  return dataLocal(new Date(data)).slice(0, 7);
}

export function mesAtual() {
  return mesDe(new Date());
}

export function mesValido(mes: unknown): mes is string {
  return typeof mes === "string" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(mes);
}

export function anoValido(ano: unknown): ano is `${number}` {
  return typeof ano === "string" && /^[1-9]\d{3}$/.test(ano);
}

export function competenciaDe(mes: string) {
  return mes + "-01";
}

export type Periodo = { inicio: Date; fim: Date };

export function intervaloDoMes(mes: string): Periodo {
  const [ano, m] = mes.split("-").map(Number);
  return {
    inicio: new Date(Date.UTC(ano, m - 1, 1) + inicioLocal),
    fim: new Date(Date.UTC(ano, m, 1) + inicioLocal),
  };
}

export const periodoDoMes = intervaloDoMes;

export function periodoDaMeta(referencia: string): Periodo {
  if (anoValido(referencia)) {
    return { inicio: periodoDoMes(referencia + "-01").inicio, fim: periodoDoMes(referencia + "-12").fim };
  }
  if (!mesValido(referencia)) throw new Error("Escolha um mês ou ano válido.");
  return periodoDoMes(referencia);
}

export function datasDoPeriodo({ inicio, fim }: Periodo) {
  return { inicio: dataLocal(inicio), fim: dataLocal(new Date(fim.getTime() - 1)) };
}

export function periodoDasDatas(inicio: string, fim: string): Periodo | null {
  if (typeof inicio !== "string" || typeof fim !== "string" || inicio > fim) return null;
  function converter(valor: string) {
    if (!mesValido(valor.slice(0, 7)) || valor.length !== 10) return null;
    const data = new Date(valor + "T00:00:00-03:00");
    return Number.isFinite(+data) && dataLocal(data) === valor ? data : null;
  }
  const primeiro = converter(inicio);
  const ultimo = converter(fim);
  if (!primeiro || !ultimo) return null;
  return { inicio: primeiro, fim: new Date(ultimo.getTime() + dia) };
}

export function diasNoMes(ano: number, mes1a12: number) {
  return new Date(ano, mes1a12, 0).getDate();
}

/**
 * Para cada mês-calendário que o período intercepta, quantos dias desse mês
 * caem dentro do período — a base do rateio proporcional de custo por dia.
 */
export function mesesInterceptados(periodo: Periodo) {
  const resultado: { mes: string; dias: number; diasNoMes: number }[] = [];
  let mes = mesDe(periodo.inicio);
  while (true) {
    const { inicio, fim } = intervaloDoMes(mes);
    const ms = Math.min(+fim, +periodo.fim) - Math.max(+inicio, +periodo.inicio);
    const dias = Math.round(ms / dia);
    if (dias > 0) resultado.push({ mes, dias, diasNoMes: (+fim - +inicio) / dia });
    if (fim >= periodo.fim || !Number.isFinite(+fim)) break;
    mes = mesDe(fim);
  }
  return resultado;
}

export function mesAnterior(mes: string) {
  const [ano, m] = mes.split("-").map(Number);
  return mesDe(new Date(Date.UTC(ano, m - 2, 15)));
}

export function mesSeguinte(mes: string) {
  const [ano, m] = mes.split("-").map(Number);
  return mesDe(new Date(Date.UTC(ano, m, 15)));
}

export function rotuloMes(mes: string) {
  const [ano, m] = mes.split("-").map(Number);
  return new Date(ano, m - 1, 1).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
}

/** Últimos N meses, do mais recente pro mais antigo. */
export function ultimosMeses(quantidade: number) {
  const hoje = periodoDoMes(mesAtual()).inicio;
  return Array.from({ length: quantidade }, (_, i) =>
    mesDe(new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - i, 15)))
  );
}

/** Quantos meses de `origem` até `mes`. Negativo se `mes` for anterior. */
export function distanciaEmMeses(origem: string, mes: string) {
  const [anoO, mO] = origem.split("-").map(Number);
  const [anoM, mM] = mes.split("-").map(Number);
  return (anoM - anoO) * 12 + (mM - mO);
}

type CustoCompetencia = {
  competencia: string;
  tipo: "unica" | "recorrente" | "parcelado";
  parcelas: number | null;
  encerrado_em: string | null;
};

/**
 * Em que mês um custo aparece, e — se parcelado — qual parcela é.
 *
 * A repetição é projetada aqui em vez de gerar linhas futuras no banco:
 * assim corrigir o valor de uma conta em 10x não exige caçar dez cópias, e
 * encerrar uma recorrente não deixa lançamentos órfãos no futuro.
 *
 * Retorna null quando o custo não vale naquele mês.
 */
export function parcelaDoMes(custo: CustoCompetencia, mes: string) {
  const origem = custo.competencia.slice(0, 7);
  const distancia = distanciaEmMeses(origem, mes);

  if (distancia < 0) return null;

  if (custo.tipo === "unica") {
    return distancia === 0 ? { numero: 1, total: 1 } : null;
  }

  if (custo.tipo === "parcelado") {
    const total = custo.parcelas ?? 1;
    return distancia < total ? { numero: distancia + 1, total } : null;
  }

  // recorrente: vai até ser encerrado
  if (custo.encerrado_em && mes > custo.encerrado_em.slice(0, 7)) return null;
  return { numero: distancia + 1, total: null };
}

/**
 * Fração de um custo que cai dentro do período, rateada proporcionalmente
 * aos dias de cada mês-calendário que o período intercepta. Um custo
 * recorrente pode contribuir com pedaços de mais de uma parcela se o
 * período cruzar a virada do mês — cada pedaço vem como uma entrada própria.
 */
export function parcelaNoPeriodo(custo: CustoCompetencia, periodo: Periodo) {
  const resultado: {
    mes: string;
    numero: number;
    total: number | null;
    fracaoDias: number;
  }[] = [];

  for (const { mes, dias, diasNoMes: diasDoMes } of mesesInterceptados(periodo)) {
    const parcela = parcelaDoMes(custo, mes);
    if (!parcela) continue;
    resultado.push({ ...parcela, mes, fracaoDias: dias / diasDoMes });
  }

  return resultado;
}
