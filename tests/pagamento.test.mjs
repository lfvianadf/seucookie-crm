import assert from "node:assert/strict";
import { test } from "node:test";
import { precisaConfirmarEntrega, totalComDesconto } from "../src/lib/pagamento.ts";

test("a entrega só dispensa a confirmação quando não há cobrança ou já há pagamento e forma", () => {
  const pago = { valor_total: 80, valor_liquido_recebido: null, pagamento_recebido: true, forma_pagamento: "pix" };
  assert.equal(precisaConfirmarEntrega(pago), false);
  assert.equal(precisaConfirmarEntrega({ ...pago, forma_pagamento: null }), true);
  assert.equal(precisaConfirmarEntrega({ ...pago, pagamento_recebido: false }), true);
  assert.equal(precisaConfirmarEntrega({ ...pago, pagamento_recebido: null }), true);
  assert.equal(precisaConfirmarEntrega({ ...pago, valor_total: 0, pagamento_recebido: false }), false);
  assert.equal(precisaConfirmarEntrega({ ...pago, valor_liquido_recebido: 0, pagamento_recebido: false }), false);
});

test("o desconto em reais é subtraído em centavos do total conferido", () => {
  assert.equal(totalComDesconto(80, 7.55), 72.45);
  assert.equal(totalComDesconto(0.3, 0.1), 0.2);
  assert.equal(totalComDesconto(8 * 10.9, 0), 87.2);
});
