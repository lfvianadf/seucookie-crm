import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");

test("checkout público salva o pedido completo uma vez e protege clientes e estoque", async () => {
  const db = new PGlite();
  const scalar = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
      create function auth.role() returns text language sql as $$ select current_user::text $$;
      grant usage on schema auth to anon, authenticated;`);
    await db.exec((await readFile("supabase/schema.sql", "utf8")).replace('create extension if not exists "pgcrypto";', ""));
    const migrar = async (nome) => db.exec(await readFile("supabase/migrations/" + nome + ".sql", "utf8"));
    for (const nome of [
      "2026-07-13_qtd_estoque_produtos", "2026-07-13_estoque_pedido_itens_update_delete",
      "2026-07-13_buscar_cliente_por_telefone", "2026-07-14_tipo_produto_box",
      "2026-07-14_pedido_item_composicao", "2026-08-04_preco_variavel_box",
      "2026-08-06_perdas", "2026-08-29_telefone_digitos", "2026-08-31_tipo_venda_e_canal",
      "2026-08-31c_encomenda_acerto",
    ]) await migrar(nome);
    await db.exec("grant select, insert on all tables in schema public to anon, authenticated; set role anon");
    await assert.rejects(db.query("insert into clientes(nome,telefone) values ('Teste','84900000000') returning id"), /row-level security/);
    await db.exec("reset role");
    await migrar("20261215165030_checkout_site");
    await migrar("20261215165632_uuid_pedido_site");
    await migrar("20261215170522_catalogo_natal_site");
    await migrar("20261215174755_estorno_cookies_cancelamento");
    await db.exec("grant update, delete on pedidos, pedido_itens, pedido_item_composicao, produtos to authenticated");

    const cookie = await scalar("insert into produtos(nome, preco, acrescimo_box, qtd_estoque) values ('Cookie', 10.90, 1.99, 9) returning id");
    const caixa = await scalar("insert into produtos(nome, preco, tipo_produto, qtd_cookies_box) values ('Combo', 20, 'box', 2) returning id");
    const repasse = await scalar("insert into produtos(nome, preco, canal, qtd_estoque) values ('Repasse', 7, 'encomenda', 9) returning id");
    await db.query("insert into produto_box_itens values ($1,$2)", [caixa, cookie]);

    const avulso = { produto: cookie, quantidade: 2, preco_unitario: 10.9 };
    const combo = { produto: caixa, quantidade: 2, preco_unitario: 23.98, composicao: [{ produto: cookie, quantidade: 2 }] };
    const natal = { produto: "natal-caixa", quantidade: 1, preco_unitario: 39.9,
      composicao: [{ produto: "natal-cookie-0", quantidade: 4 }, { produto: "natal-cookie-2", quantidade: 2 }] };
    const pote = { produto: "natal-pote", quantidade: 1, preco_unitario: 59.9 };
    const enviar = (itens, chave = crypto.randomUUID(), nome = "Cliente", tel = "+55 (84) 90000-0000") =>
      scalar("select criar_pedido_site($1,$2,$3,$4)", [chave, nome, tel, JSON.stringify(itens)]);
    await db.exec("set role anon");
    await assert.rejects(db.query("select * from buscar_cliente_por_telefone('84900000000')"), /permission denied/);
    for (const tabela of ["clientes","pedidos","pedido_itens","pedido_item_composicao"]) {
      assert.equal(await scalar("select has_table_privilege('anon',$1,'insert')", [tabela]), false);
    }
    await assert.rejects(enviar([avulso], undefined, "Cliente", "1234"), /WhatsApp/);
    await assert.rejects(enviar([avulso], undefined, "  "), /nome/);
    for (const itens of [
      [], [{ ...avulso, quantidade: 0 }], [{ ...avulso, quantidade: 1.5 }],
      [avulso, { ...combo, quantidade: 4 }], [avulso, { ...natal, preco_unitario: 1 }],
      [{ ...combo, composicao: [] }], [{ ...combo, composicao: natal.composicao }],
      [{ ...natal, composicao: natal.composicao.slice(0, 1) }],
      [{ ...avulso, produto: repasse }], [{ ...avulso, produto: "natal-cookie-1", preco_unitario: 0 }],
      [{ ...avulso, produto: "natal-inexistente" }], [{ ...avulso, composicao: combo.composicao }],
    ]) await assert.rejects(enviar(itens));

    await db.exec("reset role");
    const estoque = () => scalar("select qtd_estoque from produtos where id=$1", [cookie]);
    assert.equal(await estoque(), 9);
    assert.equal(await scalar("select count(*)::int from pedidos"), 0);
    assert.equal(await scalar("select count(*)::int from clientes"), 0);
    await db.exec("set role anon");
    const chave = crypto.randomUUID();
    const itens = [avulso, combo, natal, pote];
    const pedido = await enviar(itens, chave);
    assert.match(pedido, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(await enviar(itens, chave), pedido);
    assert.equal(await scalar("select count(*)::int from pedidos"), 0);
    assert.equal(await scalar("select count(*)::int from clientes"), 0);
    await enviar([{ produto: "natal-cookietone-G-1", quantidade: 1, preco_unitario: 59.9 },
      { produto: "natal-cartao-0", quantidade: 1, preco_unitario: 9.9 }], undefined, "Outro nome", "84900000000");
    await db.exec("set role authenticated");
    assert.equal(await scalar("select count(*)::int from pedidos where origem='site' and status='novo' and tipo_venda='varejo'"), 2);
    assert.deepEqual((await db.query("select nome, telefone from clientes")).rows, [{ nome: "Cliente", telefone: "84900000000" }]);
    assert.equal(Number(await scalar("select valor_total from pedidos where id=$1", [pedido])), 169.56);
    assert.equal(await scalar("select count(*)::int from pedido_itens where pedido_id=$1", [pedido]), 5);
    assert.equal(await scalar("select sum(quantidade)::int from pedido_item_composicao"), 10);
    assert.equal(await estoque(), 3);
    assert.equal(await scalar("select disponivel from produtos where id=$1", [caixa]), true);
    assert.equal(await scalar("select bool_and(disponivel and qtd_estoque=0) from produtos where codigo_natal is not null"), true);
    const status = (s) => db.query("update pedidos set status=$2 where id=$1", [pedido, s]);
    await status("em_producao");
    assert.equal(await estoque(), 3);
    await status("cancelado");
    await status("cancelado");
    assert.equal(await estoque(), 9);
    assert.equal(await scalar("select sum(qtd_estoque)::int from produtos where codigo_natal is not null"), 0);

    // Somadas, as duas caixas e o avulso precisam de seis unidades do mesmo sabor.
    await db.exec("set role anon");
    const outro = await enviar([{ ...avulso, quantidade: 4 }]);
    await db.exec("set role authenticated");
    await assert.rejects(status("novo"), /Estoque insuficiente/);
    assert.equal(await scalar("select status from pedidos where id=$1", [pedido]), "cancelado");
    assert.equal(await estoque(), 5);
    await db.query("delete from pedidos where id=$1", [outro]);
    assert.equal(await estoque(), 9);
    await status("pronto");
    await status("pronto");
    assert.equal(await estoque(), 3);
    const removerCaixa = () => db.query("delete from pedido_itens where id=(select id from pedido_itens where pedido_id=$1 and produto_id=$2 limit 1)", [pedido, caixa]);
    await removerCaixa();
    assert.equal(await estoque(), 5);
    await status("cancelado");
    await removerCaixa();
    await db.query("update pedido_itens set quantidade=9 where pedido_id=$1 and produto_id=$2", [pedido, cookie]);
    assert.equal(await estoque(), 9);
    await status("novo");
    assert.equal(await estoque(), 0);
    assert.equal(await scalar("select disponivel from produtos where id=$1", [cookie]), false);
    await status("cancelado");
    assert.equal(await scalar("select disponivel from produtos where id=$1", [cookie]), true);
    await db.query("delete from pedidos where id=$1", [pedido]);
    assert.equal(await estoque(), 9);
    assert.equal(await scalar("select sum(qtd_estoque)::int from produtos where codigo_natal is not null"), 0);
  } finally {
    await db.close();
  }
});
