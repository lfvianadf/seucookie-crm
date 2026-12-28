import assert from "node:assert/strict";
import { test } from "node:test";
import { formatarMoeda } from "../src/lib/formatacao.ts";
import { calcularCustoPrecificacao, calcularCustoReceita } from "../src/lib/receita-custo.ts";

const receita = { id: "cookie", rendimento_cookies: 10 };
const item = insumo_id => ({ receita_id: receita.id, insumo_id, quantidade: 1000 });
const chocolate = { id: "chocolate", unidade_base: "g", custo_medio_por_unidade: 40, estoque_atual: 0 };

function precificacao(itens, insumos) {
  const { custoPorCookie } = calcularCustoReceita(receita, itens, insumos);
  return calcularCustoPrecificacao(custoPorCookie);
}

test("precificação usa o custo por cookie antes do arredondamento, inclusive sem estoque", () => {
  const itens = [item("chocolate")];
  assert.equal(precificacao(itens, [chocolate]), 4.40);
  const fracionado = { ...chocolate, custo_medio_por_unidade: 40.14 };
  assert.equal(formatarMoeda(precificacao(itens, [fracionado])), formatarMoeda(4.42));
});

test("precificação fica pendente sem ingredientes, com insumo ausente ou sem custo", () => {
  const itens = [item("chocolate"), item("farinha")];
  assert.equal(precificacao([], []), null);
  assert.equal(precificacao(itens, [chocolate]), null);
  assert.equal(precificacao(itens, [chocolate, { ...chocolate, id: "farinha", custo_medio_por_unidade: 0 }]), null);
});

test("topping é um padrão por uso. O creme continua na produção e falta de cobertura não limita a fornada", () => {
  const ingredientes = [
    { ...chocolate, id: "creme", nome: "Creme de Kinder", categoria: "cremes", estoque_atual: 330 },
    { ...chocolate, id: "bueno", nome: "Kinder Bueno", categoria: "topping" },
    { ...chocolate, id: "rocks", nome: "Ovomaltine Rocks", categoria: "topping" },
  ];
  const itens = [
    { ...item("creme"), quantidade: 165 },
    { ...item("bueno"), quantidade: 105 },
    { ...item("rocks"), quantidade: 100, etapa: "producao" },
  ];
  const ficha = calcularCustoReceita({ ...receita, rendimento_cookies: 11 }, itens.slice(0, 2), ingredientes);
  assert.equal(ficha.cookiesPossiveis, 22);
  assert.equal(ficha.gargaloInsumoId, "creme");
  assert.equal(ficha.custoPorCookie, 0.6);
  assert.equal(ficha.finalizacao.custoReceita, 4.2);
  assert.equal(ficha.finalizacao.custoPorCookie, 4.2 / 11);
  assert.equal(ficha.total.custoReceita, 10.8);
  const comRocksNaMassa = calcularCustoReceita(receita, itens, ingredientes);
  assert.equal(comRocksNaMassa.cookiesPossiveis, 0);
  assert.equal(comRocksNaMassa.gargaloInsumoId, "rocks");
});

test("o mesmo insumo pode ser recheio e cobertura sem somar a cobertura à baixa da produção", () => {
  const nutella = { ...chocolate, nome: "Nutella", categoria: "cremes", estoque_atual: 1000, custo_medio_por_unidade: 40.14 };
  const base = { ...item("chocolate"), etapa: "producao" };
  const cobertura = { ...item("chocolate"), etapa: "finalizacao", quantidade: 250 };
  const ficha = calcularCustoReceita(receita, [cobertura, base], [nutella]);
  assert.equal(ficha.cookiesPossiveis, 10);
  assert.equal(ficha.detalhamento.find(i => i.etapa === "finalizacao").ehGargalo, false);
  assert.equal(ficha.custoReceita, 40.14);
  assert.equal(ficha.finalizacao.custoReceita, 10.035);
  assert.equal(formatarMoeda(calcularCustoPrecificacao(ficha.custoPorCookie)), formatarMoeda(4.42));
  assert.equal(formatarMoeda(calcularCustoPrecificacao(ficha.finalizacao.custoPorCookie)), formatarMoeda(1.10));
  assert.equal(formatarMoeda(calcularCustoPrecificacao(ficha.total.custoReceita)), formatarMoeda(55.19));
});

test("a base separa os 15 g de recheio dos 5 g de top e soma os usos na produção para o gargalo", () => {
  const nutella = { ...chocolate, nome: "Nutella", categoria: "cremes", estoque_atual: 165 };
  const farinha = { ...chocolate, id: "farinha", custo_medio_por_unidade: 10, estoque_atual: 1100 };
  const itens = [
    { ...item("farinha"), etapa: "producao", quantidade: 550 },
    { ...item("chocolate"), etapa: "recheio", quantidade: 165 },
    { ...item("chocolate"), etapa: "finalizacao", quantidade: 55 },
  ];
  const ficha = (lista, creme = nutella) => calcularCustoReceita({ ...receita, rendimento_cookies: 11 }, lista, [farinha, creme]);
  const custos = ficha(itens);
  assert.equal(custos.cookiesPossiveis, 11);
  assert.equal(custos.massa.custoReceita, 5.5);
  assert.equal(custos.recheio.custoReceita, 6.6);
  assert.equal(custos.recheio.custoPorCookie, 0.6);
  assert.equal(custos.finalizacao.custoReceita, 2.2);
  assert.equal(formatarMoeda(custos.custoPorCookie), formatarMoeda(1.1));
  assert.equal(formatarMoeda(custos.total.custoPorCookie), formatarMoeda(1.3));
  assert.equal(formatarMoeda(calcularCustoPrecificacao(custos.recheio.custoPorCookie)), formatarMoeda(0.66));
  assert.equal(ficha([...itens, { ...item("chocolate"), etapa: "producao", quantidade: 55 }]).cookiesPossiveis, 8);
  const pendente = ficha(itens, { ...nutella, custo_medio_por_unidade: 0 });
  assert.equal(pendente.massa.custoReceita, 5.5);
  assert.equal(pendente.recheio.custoReceita, null);
  assert.equal(pendente.custoReceita, null);
  assert.equal(pendente.total.custoReceita, null);
});

test("finalização ausente, pendente ou fracionada é distinta da base", () => {
  const base = item("chocolate");
  const cobertura = { ...item("pacote"), quantidade: 2.75, etapa: "finalizacao" };
  const pacote = { ...chocolate, id: "pacote", unidade_base: "un", custo_medio_por_unidade: 7 };
  assert.equal(calcularCustoReceita(receita, [base], [chocolate]).finalizacao, null);
  const incompleta = calcularCustoReceita(receita, [base, cobertura], [chocolate]);
  assert.equal(incompleta.custoPorCookie, 4);
  assert.equal(incompleta.finalizacao.custoPorCookie, null);
  assert.equal(incompleta.total.custoReceita, null);
  assert.equal(calcularCustoPrecificacao(incompleta.finalizacao.custoReceita), null);
  const fracionada = calcularCustoReceita({ ...receita, rendimento_cookies: 11 }, [base, cobertura], [chocolate, pacote]);
  assert.equal(fracionada.finalizacao.custoPorCookie, 7 / 4);
  assert.equal(fracionada.finalizacao.custoReceita, 2.75 * 7);
  const semBase = calcularCustoReceita(receita, [cobertura], [pacote]);
  assert.equal(semBase.cookiesPossiveis, 0);
  assert.equal(semBase.custoReceita, null);
  assert.equal(semBase.total.custoPorCookie, null);
});
