import assert from "node:assert/strict";
import { test } from "node:test";
import { formatarTelefone, linkWhatsApp } from "../src/lib/telefone.ts";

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
