import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularFidelidade, carimbosVisiveis, META_FIDELIDADE } from "../src/lib/fidelidade.ts";
import { textoParaBusca } from "../src/lib/formatacao.ts";

test("cartões completos exibem os dez carimbos até o resgate e preservam o excedente", () => {
  for (const [saldo, carimbos, cortesias] of [[-1, 0, 0], [0, 0, 0], [7, 7, 0], [10, 10, 1], [25, 5, 2], [30, 10, 3]]) {
    const f = calcularFidelidade(saldo);
    assert.equal(carimbosVisiveis(f), carimbos);
    assert.equal(f.cortesias, cortesias);
  }
  assert.equal(carimbosVisiveis(calcularFidelidade(25 - META_FIDELIDADE)), 5);
  assert.equal(carimbosVisiveis(calcularFidelidade(10 - META_FIDELIDADE)), 0);
});

test("busca ignora espaços nas pontas, maiúsculas e acentos", () => {
  assert.equal(textoParaBusca("  João Gonçalves "), "joao goncalves");
  assert.equal(textoParaBusca("AÇÚCAR"), "acucar");
});
