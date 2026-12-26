import { test } from "node:test";
import assert from "node:assert/strict";
import { diaDoFormulario } from "../src/lib/competencia.ts";
import { situacaoEncomenda, resumirEncomendas } from "../src/lib/encomenda.ts";

test("a data prometida continua válida durante o dia da loja", () => {
  const hoje = "2026-12-10";
  for (const data of ["2026-12-10T00:00:00Z", "2026-12-10T00:00:00-03:00", "2026-12-11T02:59:00Z"]) {
    const pedido = { status: "novo", entrega: diaDoFormulario(data), acerto: null };
    assert.equal(situacaoEncomenda(pedido, hoje), "agendada");
    assert.equal(situacaoEncomenda(pedido, "2026-12-11"), "atrasada");
  }
});

test("separa a entregar, a acertar e o recebido após sobras e ignora cancelamentos", () => {
  const pedidos = [
    ["cancelado", 100, null], ["novo", 210, null], ["entregue", 70, null],
    ["entregue", 280, 196], ["entregue", 7, 0],
  ].map(([status, valor_total, recebido]) => {
    const acerto = recebido == null ? null : { valor_recebido: recebido };
    const situacao = situacaoEncomenda({ status, entrega: "2026-11-01", acerto }, "2026-12-12");
    return { situacao, valor_total, acerto };
  });
  assert.deepEqual(resumirEncomendas(pedidos), {
    quantidades: { agendada: 0, atrasada: 1, entregue_pendente: 1, acertada: 2, cancelada: 1 },
    entregar: 210, receber: 70, recebido: 196,
  });
});
