import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");

test("checkout público salva o pedido completo uma vez e protege clientes e estoque", async t => {
  const db = new PGlite();
  const scalar = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.usuario',true),'')::uuid $$;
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
    const usuario = crypto.randomUUID();
    await db.exec(`create table chat_equipe(usuario_id uuid primary key);
      insert into chat_equipe values ('${usuario}');
      grant select on chat_equipe to authenticated;`);
    await migrar("20261227032454_arquivamento_cardapio");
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
    await t.test("seleção do cardápio é atômica e preserva pedidos, estoque e composição", async () => {
      const alterar = (ids, acao, arquivados = false) =>
        db.query("select gerenciar_cardapio($1, $2, $3)", [ids, acao, arquivados]);
      const ler = id => scalar("select json_build_array(arquivado,disponivel) from produtos where id=$1", [id]);
      const sabor = await scalar("select id from produtos where codigo_natal='natal-cookie-0'");

      await db.exec("set role anon");
      await assert.rejects(alterar([cookie], "arquivar"), { code: "42501" });
      await db.exec(`set role authenticated; set app.usuario = '${crypto.randomUUID()}'`);
      await assert.rejects(alterar([cookie], "arquivar"), { code: "42501" });
      await db.exec(`set app.usuario = '${usuario}'`);
      await assert.rejects(alterar([], "excluir"), { code: "22023" });
      await assert.rejects(alterar([cookie], "outra"), { code: "22023" });
      await assert.rejects(alterar([repasse, cookie], "excluir"), { code: "23503" });
      assert.equal(await scalar("select count(*)::int from produtos where id=$1", [repasse]), 1);
      await assert.rejects(alterar([cookie, crypto.randomUUID()], "arquivar"), { code: "P0002" });
      assert.deepEqual(await ler(cookie), [false, true]);

      const visivel = () => scalar("select exists(select from produtos where id=$1)", [cookie]);
      await db.query("update produtos set disponivel=false where id=$1", [cookie]);
      await db.exec("set role anon; set app.usuario = ''");
      assert.equal(await visivel(), false);
      await assert.rejects(enviar([avulso]));
      await db.exec("set role authenticated");
      await db.query("update produtos set disponivel=true where id=$1", [cookie]);
      await db.exec("set role anon");
      assert.equal(await visivel(), true);
      await db.exec(`set role authenticated; set app.usuario = '${usuario}'`);

      await alterar([cookie, sabor], "arquivar");
      assert.deepEqual(await ler(cookie), [true, false]);
      assert.deepEqual(await ler(caixa), [false, false]);
      assert.deepEqual(await ler(sabor), [true, false]);
      assert.equal(await estoque(), 9);
      await assert.rejects(alterar([cookie, repasse], "excluir"), { code: "P0002" });
      await assert.rejects(db.query("insert into pedido_itens(pedido_id,produto_id,quantidade,preco_unitario) values ($1,$2,1,10)", [pedido, cookie]), /saiu do cardápio/);
      await status("novo");
      await status("cancelado");
      assert.equal(await estoque(), 9);
      assert.deepEqual(await ler(cookie), [true, false]);
      await db.exec("set role anon; set app.usuario = ''");
      assert.equal(await visivel(), false);
      await assert.rejects(enviar([avulso]));
      await assert.rejects(enviar([natal]));

      await db.exec(`set role authenticated; set app.usuario = '${usuario}'`);
      await alterar([cookie, sabor], "restaurar", true);
      assert.deepEqual(await ler(cookie), [false, false]);
      assert.deepEqual(await ler(caixa), [false, true]);
      await assert.rejects(db.query("insert into pedido_itens(pedido_id,produto_id,quantidade,preco_unitario) values ($1,$2,1,0)", [pedido, sabor]), /saiu do cardápio/);
      await alterar([caixa], "arquivar");
      assert.deepEqual(await ler(caixa), [true, false]);
      await alterar([caixa], "restaurar", true);
      assert.deepEqual(await ler(caixa), [false, true]);
      assert.equal(await scalar("select count(*)::int from produto_box_itens where box_id=$1", [caixa]), 1);
      await alterar([caixa, repasse], "excluir");
      assert.equal(await scalar("select count(*)::int from produtos where id in ($1,$2)", [caixa, repasse]), 0);
      assert.equal(await scalar("select count(*)::int from pedidos where id=$1", [pedido]), 1);
    });
    await db.query("delete from pedidos where id=$1", [pedido]);
    assert.equal(await estoque(), 9);
    assert.equal(await scalar("select sum(qtd_estoque)::int from produtos where codigo_natal is not null"), 0);

    await t.test("métricas só da equipe, com deduplicação, abandono, atribuição e cancelamento", async () => {
      await db.exec("reset role; set app.usuario = ''");
      await migrar("20261227051445_metricas_site");
      await db.query("update produtos set disponivel=true where id=$1", [cookie]);
      const hoje = "(now() at time zone 'America/Fortaleza')::date";
      const resumo = (campanha = null) => scalar(`select metricas_site(${hoje}-1,${hoje},$1)`, [campanha]);
      const loja = (campanha = "natal") => ({
        id: crypto.randomUUID(), visitante: crypto.randomUUID(), campanha, origem: "instagram", meio: "paid_social", conteudo: "stories",
      });
      const visita = loja();
      const evento = (tipo, alvo, produto) => ({ id: crypto.randomUUID(), tipo, alvo, produto });
      const pagina = () => evento("pagina", "loja");
      const adicionar = () => evento("adicao", undefined, cookie);
      const gravar = (v, ...ev) => scalar("select registrar_eventos_site($1,$2)", [v, JSON.stringify(ev)]);
      const chave = crypto.randomUUID();
      const pedidoMedido = (v, id = chave, item = avulso) => scalar(
        "select criar_pedido_site_medido($1,'Cliente','84900000000',$2,$3)", [id, JSON.stringify([item]), v],
      );
      await db.exec("set role anon");
      await assert.rejects(resumo(), { code: "42501" });
      await assert.rejects(db.query("select * from metricas.visitas"), { code: "42501" });
      await assert.rejects(db.query("select * from metricas.eventos"), { code: "42501" });
      await gravar(loja(), evento("pedido"));
      await gravar(loja(), evento("clique","texto livre"));
      await gravar(loja(), ...Array.from({ length: 21 }, pagina));
      await gravar(loja(), evento("adicao", undefined, "84900000000"));
      const lote = [pagina(), evento("clique","adicionar"), adicionar(), evento("checkout")];
      await gravar(visita, ...lote);
      await gravar(visita, ...lote);
      await gravar({ ...visita, visitante: crypto.randomUUID() }, pagina());
      await gravar({ ...visita, id: crypto.randomUUID() }, evento("pagina", "conheca"));
      const inativa = loja();
      await gravar(inativa, pagina(), adicionar());
      await gravar(loja("nova"), pagina(), evento("rolagem"), adicionar(), adicionar());
      await gravar(loja("84900000000"), pagina());
      await assert.rejects(pedidoMedido(visita, crypto.randomUUID(), { ...avulso, preco_unitario: 0 }));
      const confirmado = await pedidoMedido(visita);
      assert.equal(await pedidoMedido(loja("outra")), confirmado);
      assert.ok(await pedidoMedido({ id: "inválido" }, crypto.randomUUID()));
      await db.exec("reset role");
      await db.query("update metricas.visitas set ultima=now()-interval '32 minutes' where id=$1", [inativa.id]);
      await db.exec("set role anon");
      await gravar(inativa, pagina());
      await db.exec(`set role authenticated; set app.usuario = '${crypto.randomUUID()}'`);
      await assert.rejects(resumo(), { code: "42501" });
      await db.exec(`set app.usuario = '${usuario}'`);
      await assert.rejects(gravar(loja(),pagina()), { code: "42501" });
      await assert.rejects(db.query("select * from metricas.eventos"), { code: "42501" });
      await assert.rejects(db.query("select metricas_site(current_date-366,current_date)"), { code: "22023" });
      const r = await resumo();
      assert.equal(r.visitantes, 4);
      assert.equal(r.visitas, 5);
      assert.equal(r.paginas, 5);
      assert.equal(r.interacoes, 3);
      assert.equal(r.carrinhos, 3);
      assert.equal(r.abandonos, 1);
      assert.equal(r.ativos, 1);
      assert.equal(r.checkout, 1);
      assert.equal(r.compradores, 1);
      assert.equal(r.pedidos, 1);
      assert.equal(r.valor, 21.8);
      assert.ok(r.loja.pedidos > r.pedidos);
      assert.deepEqual(r.campanhas, ["natal","nova"]);
      assert.deepEqual(r.produtos, [{ nome: "Cookie", adicoes: 4, visitantes: 3 }]);
      assert.deepEqual(r.acoes, [{ alvo: "adicionar", cliques: 1, visitantes: 1 }]);
      assert.equal(JSON.stringify(r).includes(visita.visitante), false);
      assert.equal(JSON.stringify(r).includes("84900000000"), false);
      const filtrado = await resumo("natal");
      assert.equal(filtrado.visitantes, 2);
      assert.equal(filtrado.ativos, 0);
      assert.equal(filtrado.canais[0].pedidos, 1);
      assert.equal(filtrado.canais[0].origem, "instagram");
      assert.equal(filtrado.canais[0].conteudo, "stories");
      assert.equal((await resumo("outra")).visitantes, 0);
      await db.query("update pedidos set status='cancelado' where id=$1", [confirmado]);
      const depois = await resumo();
      assert.equal(depois.compradores, 0);
      assert.equal(depois.cancelados, 1);
      assert.equal(depois.pedidos, 0);
      assert.equal(depois.abandonos, 1);
      assert.equal(depois.valor, 0);
    });
  } finally {
    await db.close();
  }
});
