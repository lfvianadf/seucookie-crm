import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { calcularCustoReceita } from "../src/lib/receita-custo.ts";

const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");

test("custos de receitas e embalagens, FIFO, histórico, correção e estorno atômicos", async (t) => {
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
      "2026-07-13_qtd_estoque_produtos", "2026-07-13_estoque_pedido_itens_update_delete", "2026-07-13_buscar_cliente_por_telefone",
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
    await db.exec(await readFile(dir + "20261215165030_checkout_site.sql", "utf8"));
    await db.exec(await readFile(dir + "20261215174755_estorno_cookies_cancelamento.sql", "utf8"));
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
    const cookies = () => scalar("select qtd_estoque from produtos where id=$1", [produto]);
    assert.equal(await cookies(), 22);
    await status("cancelado"); await status("cancelado");
    assert.equal(await cookies(), 26);
    assert.equal(await estoque(bag), 6);
    await assert.rejects(ajustar([]), /cancelado/);
    const concorrente = await criar(tipos(5, 1));
    await assert.rejects(status("novo"), /Estoque insuficiente/);
    assert.equal(await cookies(), 22);
    assert.equal(await estoque(bag), 1);
    await db.query("delete from pedidos where id=$1", [concorrente]);
    await status("novo");
    assert.equal(await cookies(), 22);
    assert.equal(await estoque(bag), 4);
    assert.equal(await custo(), 6);
    await db.query("delete from pedidos where id=$1", [pedido]);
    assert.equal(await cookies(), 26);
    assert.equal(await estoque(bag), 6);
    assert.equal(await estoque(box), 3);
    assert.equal(await scalar("select has_table_privilege('anon','pedido_embalagens','select')"), false);
    assert.equal(await scalar("select has_table_privilege('authenticated','pedido_embalagens','insert')"), false);

    const consignado = await scalar("select criar_pedido_crm($1,$2,null,'encomenda',null,'manual',null)", [cliente, itens]);
    const acertar = () => db.query("insert into encomenda_acertos(pedido_id,valor_recebido) values($1,40)", [consignado]);
    const cancelar = () => db.query("update pedidos set status='cancelado' where id=$1", [consignado]);
    await cancelar();
    await assert.rejects(acertar(), /Reabra a encomenda/);
    await db.query("update pedidos set status='entregue' where id=$1", [consignado]);
    await acertar();
    await assert.rejects(cancelar(), /Desfaça o acerto/);
    assert.equal(await cookies(), 22);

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

    await t.test("a receita mantém o custo sem estoque e a produção continua exigindo saldo", async () => {
      const farinha = await scalar("insert into insumos(nome,unidade_base) values('Farinha','g') returning id");
      const ovo = await scalar("insert into insumos(nome,unidade_base) values('Ovo','un') returning id");
      await db.query("update receitas set rendimento_cookies=10 where id=$1", [receita]);
      await db.query("insert into receita_insumos(receita_id,insumo_id,quantidade) values ($1,$2,500),($1,$3,2)", [receita, farinha, ovo]);
      await entrada(farinha, 1, 10, "2026-11-01");
      await entrada(ovo, 24, 12, "2026-11-01");
      const produzir = (n) => scalar("select registrar_producao($1,$2,$3)", [receita, produto, n]);
      const media = (id) => scalar("select custo_medio_por_unidade::float8 from insumos where id=$1", [id]);
      await produzir(20);
      assert.equal(await media(farinha), 0);
      await db.exec(await readFile(dir + "20261227025513_custo_receita_sem_estoque.sql", "utf8"));
      assert.equal(await estoque(farinha), 0);
      assert.equal(await media(farinha), 10);
      assert.equal(await media(ovo), 0.5);
      const ficha = calcularCustoReceita({ id: receita, rendimento_cookies: 10 },
        (await db.query("select * from receita_insumos where receita_id=$1", [receita])).rows,
        (await db.query("select * from insumos")).rows);
      assert.equal(ficha.custoReceita, 6);
      assert.equal(ficha.custoPorCookie, 0.6);
      assert.equal(ficha.cookiesPossiveis, 0);
      assert.equal(ficha.gargaloInsumoId, farinha);
      assert.equal(await scalar("select custo_receita_produto_crm($1)::float8", [produto]), ficha.custoPorCookie);
      await assert.rejects(produzir(10), /Estoque insuficiente de Farinha/);
      assert.equal(await estoque(ovo), 20);

      await entrada(farinha, 1, 20, "2026-11-02");
      assert.equal(await media(farinha), 20);
      await produzir(20);
      assert.equal(await estoque(farinha), 0);
      assert.equal(await media(farinha), 20);
      assert.equal(await scalar("select custo_receita_produto_crm($1)::float8", [produto]), 1.1);

      await entrada(farinha, 1, 10, "2026-11-03");
      await entrada(farinha, 3, 60, "2026-11-04");
      assert.equal(await media(farinha), 17.5);
      await produzir(80);
      assert.equal(await media(farinha), 17.5);
      assert.equal(await estoque(ovo), 0);
      assert.equal(await media(ovo), 0.5);
      await entrada(ovo, 2, 0, "2026-11-05");
      assert.equal(await media(ovo), 0);
      assert.equal(await scalar("select custo_unitario::float8 from pedido_custos_receita where pedido_id=$1", [antigo]), 2);
      assert.equal(await scalar("select has_function_privilege('authenticated','sincronizar_insumo_por_lotes(uuid)','execute')"), false);
    });

    await t.test("confirmação explícita, repetição, correção e custo congelado de cada sabor", async () => {
      await db.exec("create table chat_equipe(usuario_id uuid primary key); insert into chat_equipe values(auth.uid());");
      await db.exec(await readFile(dir + "20261227161746_confirmar_embalagens_margem.sql", "utf8"));
      const historico = async id => (await db.query("select * from pedido_embalagens_historico where pedido_id=$1 order by revisao", [id])).rows;
      assert.deepEqual(await historico(antigo), []);
      assert.equal(await margem(), 36);
      assert.equal(await scalar("select has_table_privilege('anon','pedido_embalagens_historico','select')"), false);
      assert.equal(await scalar("select has_table_privilege('authenticated','pedido_embalagens_historico','insert')"), false);
      assert.equal(await scalar("select has_function_privilege('authenticated','embalagens_interno.definir_embalagens_pedido(uuid,jsonb)','execute')"), false);
      assert.equal(await scalar("select has_function_privilege('anon','definir_embalagens_pedido(uuid,jsonb,integer)','execute')"), false);

      const sabor = await scalar("insert into produtos(nome,preco,qtd_estoque) values('Nutella',12,30) returning id");
      const combo = await scalar("insert into produtos(nome,preco,tipo_produto,qtd_cookies_box) values('Combo',30,'box',3) returning id");
      await db.query("insert into produto_box_itens values ($1,$2)", [combo, sabor]);
      const ingrediente = await scalar("insert into insumos(nome,unidade_base) values('Chocolate','g') returning id");
      const loteMassa = await entrada(ingrediente,1,40,"2026-12-01");
      const massa = await scalar("insert into receitas(nome,rendimento_cookies) values('Nutella',10) returning id");
      await db.query("insert into receita_insumos(receita_id,insumo_id,quantidade) values ($1,$2,500)", [massa, ingrediente]);
      await db.query("update produtos set receita_id=$1 where id=$2", [massa, sabor]);
      const criarCombo = () => scalar("select criar_pedido_crm($1,$2,null,'varejo',null,'manual',null)", [cliente, JSON.stringify([
        { produto_id: combo, quantidade: 1, preco_unitario: 30, composicao: [{ cookieProdutoId: sabor, quantidade: 3 }] },
      ])]);
      const id = await criarCombo();
      const precoCookie = () => scalar("select custo_unitario::float8 from pedido_custos_receita where pedido_id=$1 and produto_id=$2", [id, sabor]);
      assert.equal(await precoCookie(), 2);
      const embalagem = nome => scalar("insert into insumos(nome,unidade_base,categoria) values($1,'un','embalagens') returning id", [nome]);
      const adesivo = await embalagem("Adesivo (Nutella)");
      const generico = await embalagem("Adesivos (Seu Cookie)");
      const semPreco = await embalagem("Sem preço");
      await entrada(adesivo,10,3,"2026-12-01");
      const loteAntigo = await entrada(generico,2,1,"2026-12-01");
      await entrada(generico,8,6,"2026-12-02");
      await entrada(semPreco,2,0,"2026-12-01");
      const item = (insumo_id, quantidade) => ({ insumo_id, quantidade });
      const salvar = (lista, revisao) => db.query("select definir_embalagens_pedido($1,$2,$3)", [id, JSON.stringify(lista), revisao]);
      const retiradas = async () => (await db.query("select id::int, quantidade::int, preco_unitario::float8 from pedido_embalagens where pedido_id=$1 order by id", [id])).rows;
      await db.query("update pedidos set status='cancelado' where id=$1", [id]);
      await assert.rejects(salvar([item(adesivo,3)],0), /cancelado/);
      assert.equal(await estoque(adesivo),10);
      assert.deepEqual(await historico(id), []);
      await db.query("update pedidos set status='entregue' where id=$1", [id]);
      await salvar([item(adesivo,3)],0);
      await salvar([item(adesivo,3)],0);
      assert.equal(await estoque(adesivo),7);
      assert.equal((await historico(id)).length,1);
      await assert.rejects(salvar([item(semPreco,1)],1), /Custo pendente/);
      await assert.rejects(salvar([item(generico,11)],1), /Estoque insuficiente/);
      assert.equal(await estoque(semPreco),2);
      assert.equal(await estoque(adesivo),7);
      await salvar([item(generico,3)],1);
      await assert.rejects(salvar([item(adesivo,3)],0), /mudaram/);
      assert.equal(await estoque(adesivo),10);
      assert.equal(await estoque(generico),7);
      const originais = await retiradas();
      assert.deepEqual(originais.map(r => [r.quantidade, r.preco_unitario]), [[2, 0.5], [1, 0.75]]);
      await db.query("select editar_lote_insumo($1,2,9,null)",[loteAntigo]);
      await db.query("select editar_lote_insumo($1,1,60,null)",[loteMassa]);
      assert.deepEqual(await retiradas(), originais);
      assert.equal(await precoCookie(), 2);
      await salvar([item(generico,2)],2);
      assert.deepEqual(await retiradas(), originais.slice(0,1));
      assert.equal(await estoque(generico),8);
      await salvar([],3);
      await salvar([],3);
      assert.deepEqual(await retiradas(), []);
      assert.equal(await estoque(generico),10);
      const eventos = await historico(id);
      assert.equal(eventos.length,4);
      assert.equal(eventos[1].antes[0].insumo_id,adesivo);
      assert.equal(eventos[1].depois[0].preco_unitario,0.5);
      assert.equal(eventos[2].antes[1].quantidade,1);
      assert.deepEqual(eventos[3].depois,[]);
      assert.equal(eventos[3].usuario_id,"00000000-0000-4000-8000-000000000001");
      const vazio = await criarCombo();
      await db.query("select definir_embalagens_pedido($1,'[]',0)",[vazio]);
      assert.equal((await historico(vazio)).length,1);
      assert.deepEqual(await historico(antigo),[]);
      const manual = await criar([item(generico,1)]);
      assert.equal((await historico(manual)).length,1);
      const semCusto = await scalar("insert into insumos(nome,unidade_base) values('Leite','ml') returning id");
      await db.query("insert into receita_insumos(receita_id,insumo_id,quantidade) values ($1,$2,100)", [massa, semCusto]);
      const incompleto = await criarCombo();
      assert.equal(await scalar("select custo_unitario from pedido_custos_receita where pedido_id=$1 and produto_id=$2", [incompleto, sabor]), null);
      assert.equal(await precoCookie(), 2);
      await db.exec("delete from chat_equipe");
      await assert.rejects(salvar([item(generico,1)],4), /restrito/);
    });
  } finally {
    await db.close();
  }
});
