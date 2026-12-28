import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");

test("a produção consome apenas a base, inclusive em correções, e conserva o custo FIFO", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const scalar = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
  const migracao = nome => readFile("supabase/migrations/" + nome + ".sql", "utf8");
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql as $$ select current_setting('app.uid')::uuid $$;
    create function auth.role() returns text language sql as $$ select 'authenticated'::text $$;
    set app.uid = '00000000-0000-4000-8000-000000000001';
    create table chat_equipe(usuario_id uuid primary key);
    insert into chat_equipe values(auth.uid());
    grant usage on schema auth to authenticated;`);
  await db.exec((await readFile("supabase/schema.sql", "utf8")).replace('create extension if not exists "pgcrypto";', ""));
  for (const nome of [
    "2026-07-13_qtd_estoque_produtos", "2026-07-14_tipo_produto_box", "2026-08-02_estornar_producao",
    "2026-08-03_categoria_insumo", "2026-08-04_lotes_fifo", "2026-08-04_lotes_fifo_funcoes",
    "2026-08-05_corrige_unidade_custo_medio", "2026-08-10_editar_lote", "2026-08-11_seguranca_funcoes",
    "2026-08-31_tipo_venda_e_canal", "20261105221328_crm_mcp_atomic_writes",
    "20261121184730_inventario_insumos", "20261227025513_custo_receita_sem_estoque",
  ]) await db.exec(await migracao(nome));
  await db.exec(`grant all on producoes, producao_consumos, insumo_lotes, receitas, receita_insumos to authenticated;
    grant select on insumos, chat_equipe, produtos to authenticated;`);

  const insumo = (nome, categoria) => scalar("insert into insumos(nome,unidade_base,categoria) values($1,'g',$2) returning id", [nome, categoria]);
  const massa = await insumo("Farinha", "secos");
  const creme = await insumo("Nutella", "cremes");
  const kinder = await insumo("Kinder Bueno", "topping");
  const rocks = await insumo("Rocks", "topping");
  const papel = await insumo("Papel", "embalagens");
  const item = (insumo_id, quantidade, etapa) => ({ insumo_id, quantidade, etapa });
  const salvar = (id, nome, itens) => scalar("select salvar_receita_crm($1,$2,11,$3)", [id, nome, JSON.stringify(itens)]);
  const base = item(massa, 550);
  const cobertura = await salvar(null, "Nutella (Cobertura)", [base, item(creme, 220)]);
  const encomenda = await salvar(null, "Nutella (Encomenda)", [base, item(creme, 165)]);
  const doce = await insumo("Doce de leite", "cremes");
  const churros = await salvar(null, "Churros", [base, item(doce, 220)]);
  const outras = [];
  for (const [nome, ingrediente] of [
    ["Kinder Bueno", "Creme de Kinder - Caribe"], ["Red Galak", "Creme de Galak"], ["Ovomaltine", "Creme de ovomaltine"],
  ]) {
    const id = await insumo(ingrediente, "cremes");
    outras.push([await salvar(null, nome, [base, item(id, 165)]), id]);
  }
  const receita = await salvar(null, "Cookie", [base, item(kinder, 105), item(rocks, 11)]);
  const produto = await scalar("insert into produtos(nome, preco, receita_id) values ('Cookie',12,$1) returning id", [receita]);
  const comprar = (id, kg, reais, data) => scalar("select registrar_entrada_insumo($1,$2,$3,$4)", [id, kg, reais, data]);
  const produzir = n => scalar("select registrar_producao($1,$2,$3)", [receita, produto, n]);
  const editar = (id, n) => db.query("select atualizar_producao($1,$2,$3,$4,'2026-12-15')", [id, receita, produto, n]);
  const estornar = id => db.query("select estornar_producao($1)", [id]);
  const saldo = id => scalar("select estoque_atual::float8 from insumos where id=$1", [id]);
  const cookies = () => scalar("select qtd_estoque from produtos where id=$1", [produto]);
  const custo = id => scalar("select sum(quantidade * preco_unitario)::float8 from producao_consumos where producao_id=$1", [id]);
  const etapa = (id, sku) => scalar("select etapa from receita_insumos where receita_id=$1 and insumo_id=$2", [id, sku]);

  await comprar(massa, 0.55, 5.5, "2026-12-01");
  await comprar(kinder, 0.105, 5, "2026-12-01");
  await comprar(rocks, 0.011, 2, "2026-12-01");
  const legado = await produzir(11);
  const sql = await migracao("20261228164522_etapas_receita_producao");
  await assert.rejects(db.exec("begin;\n" + sql), /saldo antigo/);
  await db.exec("rollback;");
  assert.equal(await cookies(), 11);
  await db.exec("update produtos set qtd_estoque=0");
  await db.exec("begin; update insumos set nome = 'Nutella 3 kg' where nome = 'Nutella'");
  await assert.rejects(db.exec(sql), /Confira o ingrediente Nutella/);
  await db.exec("rollback; begin");
  await db.query("insert into receita_insumos(receita_id, insumo_id, quantidade) values ($1,$2,220)", [churros, doce]);
  await assert.rejects(db.exec(sql), /Confira o ingrediente Doce de leite/);
  await db.exec("rollback; begin");
  await db.query("update receita_insumos set quantidade=200 where receita_id=$1 and insumo_id=$2", [cobertura, creme]);
  await assert.rejects(db.exec(sql), /Confira as quantidades/);
  await db.exec("rollback");
  await db.exec(sql);
  await db.exec("set role authenticated");
  assert.equal(await custo(legado), null);
  for (const [id, sku] of [[cobertura, creme], [churros, doce]]) {
    const { rows } = await db.query("select etapa, quantidade::int from receita_insumos where receita_id=$1 and insumo_id=$2 order by etapa", [id, sku]);
    assert.deepEqual(rows, [{ etapa: "finalizacao", quantidade: 55 }, { etapa: "recheio", quantidade: 165 }]);
  }
  for (const [id, sku] of [[encomenda, creme], ...outras]) {
    assert.equal(await etapa(id, sku), "recheio");
    assert.equal(await scalar("select sum(quantidade)::int from receita_insumos where receita_id=$1 and insumo_id=$2", [id, sku]), 165);
  }
  assert.equal(await etapa(receita, kinder), "finalizacao");
  assert.equal(await etapa(receita, rocks), "finalizacao");
  assert.equal(await scalar("select quantidade::float8 from receita_insumos where insumo_id=$1", [kinder]), 105);
  await assert.rejects(editar(legado, 12), /Produção anterior/);
  await assert.rejects(estornar(legado), /Produção anterior/);

  await assert.rejects(salvar(cobertura, "Nutella", [base, item(creme, 210)]), /etapa de cada uso/);
  await salvar(encomenda, "Nutella", [base, item(creme, 165)]);
  assert.equal(await etapa(encomenda, creme), "recheio");
  await assert.rejects(salvar(receita, "Arredondada", [base, item(kinder, 0.0009)]), /três casas/);
  await assert.rejects(salvar(receita, "Fase inválida", [base, item(kinder, 1, "top")]), /check constraint/);
  await assert.rejects(salvar(receita, "Recheio inválido", [base, item(papel, 165, "recheio")]), /ingrediente ativo para o recheio/);
  await assert.rejects(salvar(receita, "Sem base", [item(rocks, 4)]), /ingrediente na produção/);
  await assert.rejects(salvar(receita, "Duplicada", [base, base]), /uma vez por etapa/);
  const ficha = [base, item(creme, 110, "producao"), item(creme, 220, "finalizacao"), item(kinder, 105)];
  await salvar(receita, "Mista", ficha);
  await assert.rejects(salvar(receita, "Ambígua", [base, item(creme, 110)]), /etapa de cada uso/);
  assert.equal(await etapa(receita, kinder), "finalizacao");
  assert.equal(await saldo(kinder), 0);
  const lote = await comprar(massa, 0.25, 2.5, "2026-12-02");
  await comprar(massa, 0.75, 15, "2026-12-03");
  await comprar(creme, 0.11, 11, "2026-12-02");
  await assert.rejects(db.query("select producao_interno.retirar_fifo($1,1)", [massa]), /permission denied/);
  await assert.rejects(db.query("select registrar_producao($1,$2,1)", [cobertura, produto]), /vinculado/);
  await assert.rejects(produzir(12), /Estoque insuficiente de Nutella/);
  assert.equal(await saldo(massa), 1000);
  const nova = await produzir(11);
  assert.equal(await saldo(massa), 450);
  assert.equal(await saldo(creme), 0);
  assert.equal(await saldo(kinder), 0);
  assert.equal(await custo(nova), 19.5);
  await db.query("select editar_lote_insumo($1,0.25,5,null)", [lote]);
  await editar(nova, 11);
  assert.equal(await custo(nova), 19.5);
  await comprar(creme, 0.02, 0, "2026-12-03");
  await assert.rejects(editar(nova, 12), /Custo pendente/);
  assert.equal(await custo(nova), 19.5);
  assert.equal(await cookies(), 11);
  await editar(nova, 8);
  assert.equal(await cookies(), 8);
  assert.equal(await custo(nova), 16);
  assert.equal(await saldo(creme), 50);
  assert.equal(await saldo(massa), 600);
  await db.exec("reset role; update produtos set qtd_estoque=7; set role authenticated");
  await assert.rejects(estornar(nova), /Cookies insuficientes/);
  assert.equal(await saldo(massa), 600);
  await db.exec("reset role; update produtos set qtd_estoque=8; set role authenticated");
  await estornar(nova);
  assert.equal(await cookies(), 0);
  assert.equal(await saldo(massa), 1000);
  assert.equal(await saldo(creme), 130);
  assert.equal(await saldo(kinder), 0);

  await db.exec("set app.uid = '00000000-0000-4000-8000-000000000002'");
  await assert.rejects(salvar(null, "Invasão", [base]), /equipe/);
  await assert.rejects(db.exec("insert into receitas(nome, rendimento_cookies) values ('Indevida', 1)"), /row-level security/);
  await assert.rejects(db.query("insert into receita_insumos(receita_id, insumo_id, quantidade) values ($1,$2,2)", [receita, rocks]), /row-level security/);
  await db.exec("delete from receita_insumos; update receitas set nome = 'Indevida'");
  assert.equal(await etapa(receita, kinder), "finalizacao");
  assert.equal(await scalar("select nome from receitas where id=$1", [receita]), "Mista");
  await assert.rejects(produzir(1), /equipe/);
  await assert.rejects(editar(legado, 1), /equipe/);
  await assert.rejects(estornar(legado), /equipe/);
  await assert.rejects(db.exec("delete from producao_consumos"), /permission denied/);
  await assert.rejects(db.exec("update insumo_lotes set quantidade_restante=0"), /permission denied/);
  assert.equal(await scalar("select has_function_privilege('anon','registrar_producao(uuid,uuid,int,timestamptz)','execute')"), false);
});
