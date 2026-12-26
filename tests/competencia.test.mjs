import { test } from "node:test";
import assert from "node:assert/strict";
import {
  datasDoPeriodo, mesDe, mesesInterceptados, parcelaNoPeriodo, periodoDaMeta, periodoDasDatas,
} from "../src/lib/competencia.ts";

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
