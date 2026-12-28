import assert from "node:assert/strict";
import { test } from "node:test";
import { formatarMoeda } from "../src/lib/formatacao.ts";
import { calcularCustoPrecificacao, calcularCustoReceita } from "../src/lib/receita-custo.ts";

const receita = { id: "cookie", rendimento_cookies: 10 };
const item = insumo_id => ({ receita_id: receita.id, insumo_id, quantidade: 1000 });
const chocolate = { id: "chocolate", unidade_base: "g", custo_medio_por_unidade: 40, estoque_atual: 0 };

function precificacao(itens, insumos) {
  const { custoPorCookie, detalhamento } = calcularCustoReceita(receita, itens, insumos);
  return calcularCustoPrecificacao(custoPorCookie, detalhamento, itens.length);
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
