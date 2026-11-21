import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");

test("embalagens de vários tipos, FIFO, histórico, correção e estorno atômicos", async () => {
  const db = new PGlite();
  const scalar = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql as $$ select '00000000-0000-4000-8000-000000000001'::uuid $$;
      create function auth.role() returns text language sql as $$ select 'authenticated'::text $$;`);
    await db.exec((await readFile("supabase/schema.sql", "utf8")).replace('create extension if not exists "pgcrypto";', ""));
    const dir = "supabase/migrations/";
    const migration = "20261121184233_embalagens_pedido.sql";
    for (const file of [
      "2026-07-13_qtd_estoque_produtos", "2026-07-13_estoque_pedido_itens_update_delete",
      "2026-07-14_tipo_produto_box", "2026-07-14_pedido_item_composicao",
      "2026-08-04_preco_variavel_box", "2026-08-03_categoria_insumo", "2026-08-04_lotes_fifo", "2026-08-04_lotes_fifo_funcoes",
      "2026-08-05_corrige_unidade_custo_medio", "2026-08-06_perdas", "2026-08-10_editar_lote",
      "2026-08-11_seguranca_funcoes", "2026-08-31_tipo_venda_e_canal", "2026-08-31c_encomenda_acerto",
      "2026-09-07_pedido_ifood", "2026-09-07b_pedido_ifood_valor_liquido", "20261105221328_crm_mcp_atomic_writes",
    ]) {
      await db.exec(await readFile(dir + file + ".sql", "utf8"));
    }
    const bag = await scalar("insert into insumos(nome, unidade_base, categoria) values('Sacola','un','embalagens') returning id");
    const box = await scalar("insert into insumos(nome, unidade_base, categoria) values('Caixa','un','embalagens') returning id");
    const entrada = (id, n, rs, dia) => scalar("select registrar_entrada_insumo($1,$2,$3,$4)", [id, n, rs, dia]);
    const lote = await entrada(bag, 2, 1, "2026-11-01");
    await entrada(bag, 4, 4, "2026-11-02");
    await entrada(box, 3, 6, "2026-11-01");
    const receita = await scalar("insert into receitas(nome,rendimento_cookies) values ('Cookie',1) returning id");
    await db.query("insert into receita_insumos(receita_id,insumo_id,quantidade) values ($1,$2,1)", [receita, box]);
    const produto = await scalar("insert into produtos(nome, preco, qtd_estoque, receita_id) values('Cookie',10,30,$1) returning id", [receita]);
    const cliente = await scalar("insert into clientes(nome, telefone) values('Teste','84999999999') returning id");
    const itens = JSON.stringify([{ produto_id: produto, quantidade: 4, preco_unitario: 10 }]);
    const antigo = await scalar("select criar_pedido_crm($1,$2,null,'varejo',null,'manual',null)", [cliente, itens]);
    const estoque = (id) => scalar("select estoque_atual::float8 from insumos where id=$1", [id]);
    await db.exec(await readFile(dir + migration, "utf8"));
    assert.equal(await estoque(box), 3);
    await db.query("delete from receita_insumos where receita_id=$1", [receita]);
    assert.equal(await scalar("select custo_unitario::float8 from pedido_custos_receita where pedido_id=$1", [antigo]), 2);
    assert.equal(await scalar("select count(*)::int from pedido_embalagens where pedido_id=$1", [antigo]), 0);

    const tipos = (b, c) => [{ insumo_id: bag, quantidade: b }, { insumo_id: box, quantidade: c }];
    const criar = (embalagens) => scalar("select criar_pedido_com_embalagens($1,$2,null,'varejo',null,'manual',null,$3)", [cliente,itens,JSON.stringify(embalagens)]);
    await assert.rejects(criar(tipos(3, 99)), /Estoque insuficiente/);
    assert.equal(await scalar("select count(*)::int from pedidos"), 1);
    assert.equal(await scalar("select qtd_estoque from produtos where id=$1",[produto]), 26);
    assert.equal(await estoque(bag), 6);
    const pedido = await criar(tipos(3, 1));
    const ajustar = (tipos) => db.query("select definir_embalagens_pedido($1,$2)", [pedido,JSON.stringify(tipos)]);
    const custo = () => scalar("select sum(quantidade * preco_unitario)::float8 from pedido_embalagens where pedido_id=$1",[pedido]);
    assert.equal(await custo(), 4);
    assert.equal(await estoque(bag), 3);
    assert.equal(await estoque(box), 2);
    assert.equal(await scalar("select valor_total::float8 from pedidos where id=$1",[pedido]), 40);
    await ajustar(tipos(3, 1));
    assert.equal(await estoque(bag), 3);
    await assert.rejects(ajustar(tipos(2, -1)), /inteira positiva/);
    await assert.rejects(ajustar([tipos(1, 1)[0], tipos(2, 1)[0]]), /cada embalagem/);
    await db.query("select editar_lote_insumo($1, 2, 4, null)", [lote]);
    assert.equal(await custo(), 4);
    assert.equal(await estoque(bag), 3);
    await ajustar(tipos(2, 1));
    assert.equal(await custo(), 3);
    const status = (s) => db.query("update pedidos set status=$2 where id=$1", [pedido,s]);
    await status("cancelado"); await status("cancelado");
    assert.equal(await estoque(bag), 6);
    await assert.rejects(ajustar([]), /cancelado/);
    await status("novo");
    assert.equal(await estoque(bag), 4);
    assert.equal(await custo(), 6);
    await db.query("delete from pedidos where id=$1", [pedido]);
    assert.equal(await estoque(bag), 6);
    assert.equal(await estoque(box), 3);
    assert.equal(await scalar("select has_table_privilege('anon','pedido_embalagens','select')"), false);
    assert.equal(await scalar("select has_table_privilege('authenticated','pedido_embalagens','insert')"), false);

    await db.exec(await readFile(dir + "20261121184730_inventario_insumos.sql", "utf8"));
    const inventario = (fisica, anterior, motivo = "Contagem física") => db.query(
      "select ajustar_inventario_insumo($1,$2,$3,$4)", [bag, fisica, motivo, anterior]);
    const compras = () => scalar("select sum(quantidade * preco_unitario)::float8 from insumo_lotes where ajuste_id is null");
    const totalCompras = await compras();
    await inventario(3, 6);
    assert.equal(await estoque(bag), 3);
    assert.equal(await scalar("select quantidade_restante::float8 from insumo_lotes where id=$1", [lote]), 0);
    await assert.rejects(inventario(1, 6), /estoque mudou/);
    await assert.rejects(inventario(2.5, 3), /Quantidade física/);
    await assert.rejects(inventario(4, 3, "  "), /motivo/);
    await inventario(5, 3);
    const loteInventario = await scalar("select id from insumo_lotes where ajuste_id is not null");
    await assert.rejects(db.query("select editar_lote_insumo($1,3,9,null)", [loteInventario]), /ajuste de inventário/);
    await assert.rejects(db.query("select excluir_lote_insumo($1)", [loteInventario]), /ajuste de inventário/);
    const venda = await criar([{ insumo_id: bag, quantidade: 4 }]);
    assert.equal(await estoque(bag), 1);
    assert.equal(await scalar("select quantidade_restante::float8 from insumo_lotes where id=$1", [loteInventario]), 1);
    const margem = () => scalar(`select (p.valor_total - (select sum(e.quantidade*e.preco_unitario)
      from pedido_embalagens e where e.pedido_id=p.id) - (select sum(i.quantidade*c.custo_unitario)
      from pedido_itens i join pedido_custos_receita c using(pedido_id,produto_id) where i.pedido_id=p.id))::float8
      from pedidos p where id=$1`, [venda]);
    assert.equal(await margem(), 36);
    await inventario(0, 1);
    assert.equal(await estoque(bag), 0);
    assert.equal(await scalar("select sum(quantidade_restante)::float8 from insumo_lotes where insumo_id=$1", [bag]), 0);
    await assert.rejects(criar([{ insumo_id: bag, quantidade: 1 }]), /Estoque insuficiente/);
    await inventario(2, 0);
    assert.equal(await scalar("select custo_medio_por_unidade::float8 from insumos where id=$1", [bag]), 1);
    await db.query("update insumos set arquivado=true where id=$1", [bag]);
    await assert.rejects(criar([{ insumo_id: bag, quantidade: 1 }]), /embalagem ativa/);
    assert.equal(await estoque(bag), 2);
    assert.equal(await margem(), 36);
    assert.equal(await compras(), totalCompras);
    assert.deepEqual((await db.query("select quantidade_anterior::int, quantidade_fisica::int, motivo from insumo_ajustes order by data")).rows.map(Object.values),
      [[6,3,"Contagem física"],[3,5,"Contagem física"],[1,0,"Contagem física"],[0,2,"Contagem física"]]);
    assert.equal(await scalar("select count(*)::int from perdas"), 0);
    assert.equal(await scalar("select has_function_privilege('anon','ajustar_inventario_insumo(uuid,numeric,text,numeric)','execute')"), false);
  } finally {
    await db.close();
  }
});
