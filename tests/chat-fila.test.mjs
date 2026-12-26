import { test } from "node:test";
import assert from "node:assert/strict";
import { criarFila, juntarMensagens } from "../src/lib/fila-chat.ts";

test("três mensagens na mesma conversa preservam ordem, mesmo com falha, sem segurar outra conversa", async () => {
  const fila = criarFila();
  const ordem = [];
  const { promise, resolve } = Promise.withResolvers();
  const primeira = fila("ana", async () => { ordem.push("foto"); await promise; });
  const segunda = fila("ana", async () => { ordem.push("valor"); throw new Error("recusado"); });
  const terceira = fila("ana", async () => { ordem.push("entrega"); });
  await fila("rui", async () => { ordem.push("oi"); });
  assert.deepEqual(ordem, ["foto","oi"]);
  resolve();
  await primeira;
  await assert.rejects(segunda,/recusado/);
  await terceira;
  assert.deepEqual(ordem, ["foto","oi","valor","entrega"]);
});

test("a reserva, o recibo e a resposta da função atualizam a mesma bolha", () => {
  const locais = [1,2,3].map(id => ({ id, estado: "enviando", texto: "igual", criada_em: "local" }));
  const salvas = [{id:0,estado:"recebida"},{id:1,estado:"enviando",criada_em:"servidor"}];
  const inicial = juntarMensagens(salvas, locais);
  assert.deepEqual(inicial.map(m=>m.id), [0,1,2,3]);
  assert.equal(inicial[1].criada_em,"servidor");
  locais[0].estado = "enviada";
  assert.equal(juntarMensagens(salvas,locais)[1].estado,"enviada");
  salvas[1].estado = "lida";
  assert.equal(juntarMensagens(salvas,locais)[1].estado,"lida");
  salvas.push({id:2,estado:"falhou"});
  locais[1].erro = "recusado";
  locais[1].anexo = new File(["teste"],"teste.txt");
  const erro = juntarMensagens(salvas,locais);
  assert.equal(erro[2].erro,"recusado");
  assert.equal(erro[2].anexo.name,"teste.txt");
  locais[2].estado = "incerta";
  salvas.push({id:3,estado:"entregue"});
  assert.deepEqual(juntarMensagens(salvas,locais).map(m=>m.estado),["recebida","lida","falhou","entregue"]);
});
