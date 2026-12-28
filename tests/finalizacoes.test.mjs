import assert from "node:assert/strict";
import { test } from "node:test";
import { lerQuantidadeFinalizacao, sugerirFinalizacoes } from "../src/lib/finalizacoes.ts";

const uso = (insumo_id, quantidade) => ({ insumo_id, nome: insumo_id, unidade_base: "un", quantidade });
const custos = [
  { produto_id: "kinder", sugestoes_finalizacao: [uso("Kinder Bueno", 0.25)] },
  { produto_id: "rocks", sugestoes_finalizacao: [uso("Rocks", 0.5)] },
  { produto_id: "combo", sugestoes_finalizacao: [uso("Não duplicar a caixa", 3)] },
];
const avulso = { quantidade: 3, produto_id: "kinder", pedido_item_composicao: [], produtos: { nome: "Kinder" } };

test("sugestão soma os sabores já multiplicados das caixas e os avulsos sem arredondar pacotes", () => {
  const combo = { quantidade: 2, produto_id: "combo", produtos: { nome: "Combo" }, pedido_item_composicao: [
    { cookie_produto_id: "kinder", quantidade: 8 }, { cookie_produto_id: "rocks", quantidade: 2 },
  ] };
  assert.deepEqual(sugerirFinalizacoes([combo, avulso], custos), [
    { ...uso("Kinder Bueno", 2.75), cookies: 11, porCookie: 0.25 },
    { ...uso("Rocks", 1), cookies: 2, porCookie: 0.5 },
  ]);
  assert.equal(custos[0].sugestoes_finalizacao[0].quantidade, 0.25);
});

test("o padrão mostra a dose da Nutella e soma as fichas diferentes sem inventar uma dose única", () => {
  const nutella = { ...uso("Nutella", 5), unidade_base: "g" };
  const fichas = [
    { produto_id: "normal", sugestoes_finalizacao: [nutella] },
    { produto_id: "mini", sugestoes_finalizacao: [{ ...nutella, quantidade: 2 }] },
  ];
  const sete = { ...avulso, produto_id: "normal", quantidade: 7 };
  assert.deepEqual(sugerirFinalizacoes([sete], fichas), [{ ...nutella, quantidade: 35, cookies: 7, porCookie: 5 }]);
  assert.deepEqual(sugerirFinalizacoes([sete, { ...avulso, produto_id: "mini" }], fichas),
    [{ ...nutella, quantidade: 41, cookies: 10, porCookie: null }]);
});

test("uma fração é arredondada apenas após somar o pedido", () => {
  const ficha = [{ produto_id: "kinder", sugestoes_finalizacao: [{ ...uso("Kinder Bueno", 105 / 11), unidade_base: "g" }] }];
  assert.equal(sugerirFinalizacoes([avulso], ficha)[0].quantidade, 28.636);
  assert.equal(sugerirFinalizacoes([{ ...avulso, quantidade: 11 }], ficha)[0].quantidade, 105);
  const fracao = [{ produto_id: "kinder", sugestoes_finalizacao: [uso("Top", 2.469 / 2)] }];
  assert.equal(sugerirFinalizacoes([{ ...avulso, quantidade: 1 }], fracao)[0].quantidade, 1.235);
});

test("repasse e fichas antigas não sugerem consumo", () => {
  assert.deepEqual(sugerirFinalizacoes([
    { ...avulso, produtos: { nome: "Kinder – Repasse" } },
    { ...avulso, produtos: { nome: "Kinder", canal: "encomenda" } },
  ], custos), []);
  assert.deepEqual(sugerirFinalizacoes([avulso], [{ produto_id: "kinder", sugestoes_finalizacao: null }]), []);
});

test("quantidade aceita vírgula e ponto até três decimais sem arredondar a correção", () => {
  assert.equal(lerQuantidadeFinalizacao("2,75"), 2.75);
  assert.equal(lerQuantidadeFinalizacao(",25"), 0.25);
  assert.equal(lerQuantidadeFinalizacao("0.001"), 0.001);
  for (const valor of ["", "0", "-1", "1.0001", "1000000000", "1e2", "1,2,3", "NaN"]) {
    assert.equal(lerQuantidadeFinalizacao(valor), null);
  }
});
