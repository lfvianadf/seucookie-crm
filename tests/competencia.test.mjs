import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dataLocal, datasDoPeriodo, inicioDaSemana, instanteProducao, mesDe, mesesInterceptados, parcelaNoPeriodo, periodoDaMeta, periodoDasDatas,
  periodoDosPedidos, referenciaMeta, rotuloMeta,
} from "../src/lib/competencia.ts";

test("Pedidos abre o dia de Fortaleza e só usa o mês se solicitado", () => {
  const antes = new Date("2027-01-01T02:59:59.999Z");
  for (const mes of [undefined, "inválido", "2026-13", ["2026-12"]]) {
    const periodo = periodoDosPedidos(mes, antes);
    assert.equal(periodo.mes, undefined);
    assert.equal(periodo.inicio.toISOString(), "2026-12-31T03:00:00.000Z");
    assert.equal(periodo.fim.toISOString(), "2027-01-01T03:00:00.000Z");
  }
  const meiaNoite = new Date("2027-01-01T03:00:00Z");
  assert.deepEqual(periodoDosPedidos(undefined, meiaNoite).inicio, meiaNoite);
  assert.deepEqual(datasDoPeriodo(periodoDosPedidos("2026-12", meiaNoite)), { inicio: "2026-12-01", fim: "2026-12-31" });
});

test("o ano respeita a meia-noite de Fortaleza e inclui fevereiro bissexto", () => {
  const ano = periodoDaMeta("2028");
  assert.equal(ano.inicio.toISOString(), "2028-01-01T03:00:00.000Z");
  assert.equal(ano.fim.toISOString(), "2029-01-01T03:00:00.000Z");
  assert.equal(mesDe("2029-01-01T02:59:59Z"), "2028-12");
  assert.equal(mesDe("2029-01-01T03:00:00Z"), "2029-01");
  assert.equal(mesesInterceptados(ano).length, 12);
  assert.deepEqual(datasDoPeriodo(periodoDaMeta("2028-02")), { inicio: "2028-02-01", fim: "2028-02-29" });
  assert.throws(() => periodoDaMeta("2028-13"));
});

test("a semana vai de domingo a sábado no calendário da loja e rateia os dois meses", () => {
  for (const data of ["2026-12-27", "2026-12-28", "2026-12-31", "2027-01-01", "2027-01-02"]) {
    assert.equal(referenciaMeta({ semana: data }), "2026-12-27");
    assert.equal(rotuloMeta(data), "27/12/2026 a 02/01/2027");
  }
  assert.equal(inicioDaSemana("2026-12-28", 1), "2027-01-03");
  assert.equal(inicioDaSemana("2027-01-03", -1), "2026-12-27");
  assert.equal(rotuloMeta("2027-01-03"), "03/01/2027 a 09/01/2027");
  const semana = periodoDaMeta("2027-01-02");
  assert.equal(semana.inicio.toISOString(), "2026-12-27T03:00:00.000Z");
  assert.equal(semana.fim.toISOString(), "2027-01-03T03:00:00.000Z");
  assert.deepEqual(mesesInterceptados(semana).map(m => m.dias), [5, 2]);
  assert.equal(inicioDaSemana("2027-02-29"), null);
  assert.throws(() => referenciaMeta({ semana: "2027-02-29" }));
  assert.throws(() => referenciaMeta({ semana: "2027-02-01", mes: "2027-02" }));
  assert.throws(() => referenciaMeta({ semana: "2027-02-01", ano: "2027" }));
});

test("datas inclusivas, intervalos inválidos e rateio na virada do ano", () => {
  assert.equal(periodoDasDatas("2026-02-29", "2026-03-01"), null);
  assert.equal(periodoDasDatas("2027-02-28", "2026-01-01"), null);
  assert.equal(periodoDasDatas("abc", "def"), null);
  const periodo = periodoDasDatas("2026-12-31", "2027-01-02");
  assert.deepEqual(datasDoPeriodo(periodo), { inicio: "2026-12-31", fim: "2027-01-02" });
  const custo = { competencia: "2026-11-01", tipo: "parcelado", parcelas: 3 };
  assert.deepEqual(parcelaNoPeriodo(custo, periodo).map(c => [c.mes, c.numero, c.fracaoDias]), [
    ["2026-12", 2, 1 / 31], ["2027-01", 3, 2 / 31],
  ]);
  assert.equal(parcelaNoPeriodo({ ...custo, tipo: "recorrente", encerrado_em: "2026-12-01" }, periodo).length, 1);
  assert.equal(parcelaNoPeriodo({ ...custo, tipo: "unica" }, periodo).length, 0);
});

test("a meta aceita reais com milhar e centavos sem transformar cinco mil em cinco", async () => {
  const { lerMoeda } = await import("../src/lib/formatacao.ts");
  for (const texto of ["5.000", "5000", "R$ 5.000,00", "5000.00", "5000,00"]) {
    assert.equal(lerMoeda(texto), 5000);
  }
  assert.equal(lerMoeda("1.205,75"), 1205.75);
  for (const texto of ["", "-2", "3e5", "15,123", "50.00,01"]) assert.ok(Number.isNaN(lerMoeda(texto)));
});

test("a fornada antiga de domingo não passa para sábado e horários explícitos mantêm o fuso", () => {
  const domingo = instanteProducao("2026-08-09T00:00:00+00:00");
  assert.equal(+domingo, +periodoDaMeta("2026-08-09").inicio);
  assert.equal(+domingo, +periodoDaMeta("2026-08-08").fim);
  assert.equal(dataLocal(instanteProducao("2026-08-10T02:59:59Z")), "2026-08-09");
  assert.equal(dataLocal(instanteProducao("2027-01-04T00:00:00Z")), "2027-01-03");
  assert.equal(dataLocal(instanteProducao("2027-01-04T03:00:00Z")), "2027-01-04");
});
