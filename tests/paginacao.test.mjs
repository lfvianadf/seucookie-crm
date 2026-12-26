import { test } from "node:test";
import assert from "node:assert/strict";
import { todas } from "../src/lib/supabase/todas.ts";

test("o histórico inclui as páginas seguintes sem repetir ou perder o registro da virada", async () => {
  for (const tamanho of [0, 1, 500, 1001]) {
    const historico = Array.from({ length: tamanho }, (_, i) => i);
    let leituras = 0;
    const resultado = await todas({
      async range(inicio, fim) {
        assert.equal(inicio, leituras++ * 500);
        assert.equal(fim, inicio + 499);
        return { data: historico.slice(inicio, fim + 1), error: null };
      },
    });
    assert.deepEqual(resultado, historico);
    assert.equal(leituras, Math.floor(tamanho / 500) + 1);
  }
});

test("uma página com erro não deixa o relatório mostrar valores parciais", async () => {
  await assert.rejects(todas({
    async range(inicio) {
      return inicio === 0
        ? { data: Array(500).fill(1), error: null }
        : { data: null, error: { message: "Erro de leitura" } };
    },
  }), /Erro de leitura/);
});
