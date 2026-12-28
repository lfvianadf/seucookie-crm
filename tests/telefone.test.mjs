import assert from "node:assert/strict";
import { test } from "node:test";
import { formatarTelefone, linkWhatsApp } from "../src/lib/telefone.ts";
import { instrucaoChat, mensagemPedidoWhatsApp } from "../src/lib/formatacao.ts";

test("mensagem de pedido leva itens, sabores e preços e só pede pagamento na chegada", () => {
  const pedido = {
    id: "1a2b3c4d-0000-4000-8000-000000000000", origem: "site", status: "novo", valor_total: 61.7,
    pedido_itens: [
      { quantidade: 2, preco_unitario: 10.9, produtos: { nome: "Nutella" }, pedido_item_composicao: [] },
      { quantidade: 1, preco_unitario: 39.9, produtos: { nome: "Caixa natalina" }, pedido_item_composicao: [
        { quantidade: 4, produtos: { nome: "Kinder" } }, { quantidade: 2, produtos: { nome: "Red Galak" } },
      ] },
    ],
  };
  const texto = mensagemPedidoWhatsApp(pedido, "Ana Silva").replaceAll("\u00a0", " ");
  assert.match(texto, /Oi, Ana!.*pedido #1a2b3c4d/);
  assert.ok(texto.includes("• 2x Nutella — R$ 21,80"));
  assert.ok(texto.includes("• 1x Caixa natalina — R$ 39,90\n   _4x Kinder, 2x Red Galak_"));
  assert.ok(texto.includes("*Total* R$ 61,70"));
  const comDesconto = mensagemPedidoWhatsApp({ ...pedido, desconto: 5, valor_total: 56.7, pagamento_recebido: true }, "Ana").replaceAll("\u00a0", " ");
  assert.ok(comDesconto.includes("Desconto: − R$ 5,00\n*Total* R$ 56,70"));
  assert.doesNotMatch(comDesconto, /combinar o pagamento/);
  assert.ok(texto.includes("pagamento"));
  const combinado = { ...pedido, observacoes: "Site\nWhatsApp · Retirada na loja · Pix" };
  assert.equal(instrucaoChat(combinado), "Retirada na loja · Pix");
  assert.doesNotMatch(mensagemPedidoWhatsApp(combinado,"Ana Silva"), /combinar o pagamento/);
  assert.equal(instrucaoChat({ ...combinado, origem: "manual" }), undefined);
  const cancelado = mensagemPedidoWhatsApp({ ...pedido, status: "cancelado" }, "Ana Silva");
  assert.ok(cancelado.includes("Caixa natalina") && !cancelado.includes("pagamento"));
});

test("WhatsApp preserva o número e o texto com o código do pedido", () => {
  const mensagem = "Oi, João! Aqui é do Seu Cookie. Pedido #1a2b3c4d & retirada?";
  for (const telefone of ["84900000000", "(84) 90000-0000", "+55 (84) 90000-0000"]) {
    const url = new URL(linkWhatsApp(telefone, mensagem));
    assert.equal(url.origin + url.pathname, "https://wa.me/5584900000000");
    assert.equal(url.searchParams.get("text"), mensagem);
    assert.equal(url.hash, "");
    assert.equal(formatarTelefone(telefone), "(84) 90000-0000");
  }
});

test("WhatsApp diferencia DDI e DDD 55 e ignora telefones incompletos", () => {
  for (const telefone of ["(55) 90000-0000", "+55 (55) 90000-0000"]) {
    assert.equal(new URL(linkWhatsApp(telefone, "Oi")).pathname, "/5555900000000");
  }
  assert.equal(new URL(linkWhatsApp("(84) 3000-0000", "Oi")).pathname, "/558430000000");
  for (const telefone of ["", "sem telefone", "1234", "90000-0000", "0084900000000"]) {
    assert.equal(linkWhatsApp(telefone, "Oi"), null);
  }
});

test("Instrução do cartão acompanha o registro do envio e o pagamento", () => {
  const pedido = { origem:"whatsapp", status:"pronto", pagamento_recebido:false,
    observacoes:"WhatsApp · Retirada pelo cliente · Enviar link do cartão\nEmbalar para presente." };
  assert.equal(instrucaoChat(pedido),"Retirada pelo cliente · Enviar link do cartão");
  assert.equal(instrucaoChat({...pedido,link_cartao_enviado_em:"2026-12-26T01:00:00Z"}),"Retirada pelo cliente · Link enviado");
  assert.equal(instrucaoChat({...pedido,pagamento_recebido:true}),"Retirada pelo cliente · Cartão");
  assert.equal(instrucaoChat({...pedido,pagamento_recebido:true,forma_pagamento:"pix"}),"Retirada pelo cliente");
  assert.equal(instrucaoChat({...pedido,status:"cancelado"}),"Retirada pelo cliente · Cartão");
});
