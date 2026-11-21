import assert from "node:assert/strict";
import { test } from "node:test";
import { resumirMaquinario } from "../src/lib/maquinario.ts";

test("patrimônio soma a compra integral e divide pela quantidade de equipamentos", () => {
  const compras = [
    { valor: 20.10, parcelas: 3, unidades_maquinario: 2 },
    { valor: 39.69, parcelas: null, unidades_maquinario: 1 },
  ];
  assert.deepEqual(resumirMaquinario(compras), { total: 99.99, unidades: 3, media: 33.33 });
  assert.deepEqual(resumirMaquinario([]), { total: 0, unidades: 0, media: 0 });
});
