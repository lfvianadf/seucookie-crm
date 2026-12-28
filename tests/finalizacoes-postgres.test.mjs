import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");

test("finalizações do pedido, checkout, custos e devoluções", async () => {
  const db = new PGlite();
  const scalar = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.user_id',true),'')::uuid $$;
      create function auth.role() returns text language sql as $$ select current_user::text $$;
      grant usage on schema auth to authenticated, anon;
      set app.user_id = '00000000-0000-4000-8000-000000000001';`);
    await db.exec((await readFile("supabase/schema.sql", "utf8")).replace('create extension if not exists "pgcrypto";', ""));
    const dir = "supabase/migrations/";
    for (const file of [
      "2026-07-13_qtd_estoque_produtos", "2026-07-13_estoque_pedido_itens_update_delete", "2026-07-13_buscar_cliente_por_telefone",
      "2026-07-14_tipo_produto_box", "2026-07-14_pedido_item_composicao",
      "2026-08-04_preco_variavel_box", "2026-08-03_categoria_insumo", "2026-08-04_lotes_fifo", "2026-08-04_lotes_fifo_funcoes",
      "2026-08-05_corrige_unidade_custo_medio", "2026-08-06_perdas", "2026-08-10_editar_lote",
      "2026-08-11_seguranca_funcoes", "2026-08-31_tipo_venda_e_canal", "2026-08-31c_encomenda_acerto",
      "2026-09-07_pedido_ifood", "2026-09-07b_pedido_ifood_valor_liquido", "20261105221328_crm_mcp_atomic_writes",
      "2026-08-05_financeiro_okrs", "2026-08-10_custos_parcelados", "20261121184221_maquinario_custos",
      "20261121184233_embalagens_pedido", "20261121184730_inventario_insumos",
      "20261215165030_checkout_site", "20261215165632_uuid_pedido_site", "20261215174755_estorno_cookies_cancelamento",
    ]) {
      await db.exec(await readFile(dir + file + ".sql", "utf8"));
    }
    await db.exec(`create table chat_equipe(usuario_id uuid primary key);
      insert into chat_equipe values (auth.uid());
      grant select on chat_equipe, insumos, produtos, pedidos to authenticated;`);
    const migrar = nome => readFile(dir + nome + ".sql", "utf8").then(sql => db.exec(sql));
    await migrar("20261226044639_caixa_atual");
    await migrar("20261227025513_custo_receita_sem_estoque");
    await migrar("20261227161746_confirmar_embalagens_margem");
    const sku = (nome, categoria) => scalar("insert into insumos(nome,categoria,unidade_base) values($1,$2,'un') returning id",[nome,categoria]);
    const entrada = (id, qtd, valor, dia = 1) => scalar("select registrar_entrada_insumo($1,$2,$3,now() + $4 * interval '1 day')",[id,qtd,valor,dia]);
    const estoque = id => scalar("select estoque_atual::float from insumos where id=$1",[id]);
    const caixa = () => scalar("select count(*)::int from caixa_movimentos");
    const base = await sku("Base","secos");
    const top = await sku("Pacote","topping");
    const outro = await sku("Alternativa","cremes");
    const semPreco = await sku("Sem preço","topping");
    const embalagem = await sku("Caixa","embalagens");
    const lote = await entrada(top,2,2);
    await entrada(top,2,4,2);
    await entrada(base,20,60);
    await entrada(outro,2,5);
    await entrada(semPreco,3,0);
    const uso = (insumo_id, quantidade) => ({insumo_id, quantidade});
    const receita = await scalar("select salvar_receita_crm(null,'Cookie',11,$1)",[JSON.stringify([uso(base,11),uso(top,2.75)])]);
    const produto = await scalar("insert into produtos(nome,preco,receita_id,qtd_estoque) values('Cookie',12,$1,1) returning id",[receita]);
    const cliente = await scalar("insert into clientes(nome,telefone) values('Teste','84988888888') returning id");
    const criar = (tipo, quantidade) => scalar("select criar_pedido_crm($1,$2,null,$3,null,'manual',null)",
      [cliente,JSON.stringify([{produto_id:produto,quantidade,preco_unitario:12}]),tipo]);
    const legado = await criar("varejo",1);
    const custo = id => scalar("select custo_unitario::float from pedido_custos_receita where pedido_id=$1",[id]);
    assert.equal(await custo(legado),3.375);
    // Sete bases com o recheio já baixado. Nenhuma delas recebeu o top.
    const massa = await sku("Massa", "secos");
    const nutella = await scalar("insert into insumos(nome,categoria,unidade_base) values('Nutella','cremes','g') returning id");
    await entrada(massa,11,11);
    await entrada(nutella,0.2,20);
    const ficha = await scalar("select salvar_receita_crm(null,'Nutella (Cobertura)',11,$1)", [JSON.stringify([uso(massa,11),uso(nutella,220)])]);
    const pronto = await scalar("insert into produtos(nome,preco,receita_id,qtd_estoque,updated_at) values('Nutella',12,$1,7,'2026-01-01') returning id",[ficha]);
    const conferir = () => scalar("select jsonb_build_object(id, jsonb_build_array(qtd_estoque, extract(epoch from updated_at))) from produtos where id=$1",[pronto]);
    const declarar = saldos => db.query("select set_config('seucookie.bases_conferidas',$1,true)",[JSON.stringify(saldos)]);
    const verificacao = await conferir();
    await db.query("update produtos set updated_at=now() where id=$1",[pronto]);
    await db.exec("begin");
    await declarar(verificacao);
    await assert.rejects(migrar("20261228164522_etapas_receita_producao"),/saldo antigo/);
    await db.exec("rollback; begin");
    await declarar(await conferir());
    await migrar("20261228164522_etapas_receita_producao");
    await migrar("20261228164547_finalizacoes_pedido");
    await db.exec("commit");

    const confirmar = (id, lista, rev = 0) => db.query("select definir_finalizacoes_pedido($1,$2,$3)",[id,JSON.stringify(lista),rev]);
    const historico = id => scalar("select count(*)::int from pedido_finalizacoes_historico where pedido_id=$1",[id]);
    const usado = id => scalar("select sum(quantidade*preco_unitario)::float from pedido_finalizacoes where pedido_id=$1",[id]);
    const status = (id,s) => db.query("update pedidos set status=$2 where id=$1",[id,s]);
    assert.equal(await estoque(nutella),200);
    assert.equal(await scalar("select qtd_estoque from produtos where id=$1",[pronto]),7);
    const sete = await scalar("select criar_pedido_crm($1,$2,null,'varejo',null,'manual',null)",
      [cliente,JSON.stringify([{produto_id:pronto,quantidade:7,preco_unitario:12}])]);
    assert.equal(await custo(sete),2.5);
    assert.equal(await scalar("select (sugestoes_finalizacao->0->>'quantidade')::float from pedido_custos_receita where pedido_id=$1",[sete]),5);
    assert.equal(await estoque(nutella),200);
    await confirmar(sete,[uso(nutella,35)]);
    await confirmar(sete,[uso(nutella,35)]);
    assert.equal(await usado(sete),3.5);
    assert.equal(await estoque(nutella),165);
    await db.query("select registrar_producao($1,$2,11)",[ficha,pronto]);
    assert.equal(await estoque(nutella),0);
    assert.equal(await custo(legado),3.375);
    await assert.rejects(confirmar(legado,[uso(top,1)]),/não separa/);
    await assert.rejects(db.query("update pedido_itens set quantidade=2 where pedido_id=$1",[legado]),/novo pedido/);
    await assert.rejects(db.query("insert into pedido_itens(pedido_id,produto_id,quantidade,preco_unitario) values($1,$2,1,12)",[legado,produto]),/novo pedido/);
    assert.equal(await custo(legado),3.375);
    await db.query("select registrar_producao($1,$2,20)",[receita,produto]);
    assert.equal(await estoque(top),4);

    await db.exec("set app.user_id=''; set role anon");
    const venda = await scalar("select criar_pedido_site(gen_random_uuid(),'Teste','84988888888',$1)",
      [JSON.stringify([{produto,quantidade:11,preco_unitario:12}])]);
    await assert.rejects(confirmar(venda,[]),/permission denied/);
    await assert.rejects(db.query("select * from pedido_finalizacoes"),/permission denied/);
    await db.exec("reset role; set app.user_id='00000000-0000-4000-8000-000000000001'");
    await status(venda,"entregue");
    assert.equal(await estoque(top),4);
    assert.equal(await historico(venda),0);
    assert.equal(await custo(venda),3);
    await db.query("update receita_insumos set quantidade=8 where insumo_id=$1",[top]);
    assert.equal(await scalar("select (sugestoes_finalizacao->0->>'quantidade')::float from pedido_custos_receita where pedido_id=$1",[venda]),0.25);

    const movimentos = await caixa();
    await db.exec("set role authenticated");
    for (const qtd of [0,-1,0.0001,null,"NaN","Infinity"]) await assert.rejects(confirmar(venda,[uso(top,qtd)]));
    await assert.rejects(confirmar(venda,[uso(top,1),uso(top,1)]),/uma vez/);
    await assert.rejects(confirmar(venda,[uso(embalagem,1)]),/ingrediente ativo/);
    await assert.rejects(confirmar(venda,[],null),/revisão/);
    await assert.rejects(confirmar(venda,[uso(top,3),uso(semPreco,1)]),/Custo pendente/);
    await assert.rejects(confirmar(venda,[uso(top,5)]),/Estoque insuficiente/);
    assert.equal(await historico(venda),0);
    assert.equal(await estoque(top),4);
    await confirmar(venda,[uso(top,2.75)]);
    await confirmar(venda,[uso(top,2.75)]);
    assert.equal(await historico(venda),1);
    assert.equal(await estoque(top),1.25);
    assert.equal(await usado(venda),3.5);
    await assert.rejects(confirmar(venda,[],0),/mudaram/);
    assert.equal(await caixa(),movimentos);
    await db.query("select editar_lote_insumo($1,2,20,null)",[lote]);
    assert.equal(await usado(venda),3.5);
    await confirmar(venda,[uso(top,1.5),uso(outro,0.5)],1);
    assert.equal(await usado(venda),2.75);
    assert.equal(await estoque(top),2.5);
    assert.equal(await estoque(outro),1.5);
    assert.equal(await scalar("select jsonb_array_length(antes) from pedido_finalizacoes_historico where pedido_id=$1 and revisao=2",[venda]),2);
    await confirmar(venda,[uso(outro,1)],2);
    assert.equal(await estoque(top),4);
    assert.equal(await estoque(outro),1);
    await assert.rejects(db.exec("delete from pedido_finalizacoes"),/permission denied/);
    await db.exec("set app.user_id='00000000-0000-4000-8000-000000000002'");
    assert.equal(await historico(venda),0);
    assert.equal(await usado(venda),null);
    await assert.rejects(confirmar(venda,[],3),/equipe/);
    await db.exec("reset role; set app.user_id='00000000-0000-4000-8000-000000000001'");
    await status(venda,"cancelado");
    await assert.rejects(confirmar(venda,[],3),/cancelado/);
    await assert.rejects(db.query("delete from pedidos where id=$1",[venda]),/foreign key/);
    assert.equal(await estoque(outro),1);
    await status(venda,"novo");
    assert.equal(await estoque(outro),1);
    assert.equal(await historico(venda),3);
    assert.equal(await usado(venda),2.5);

    const repasse = await criar("encomenda",4);
    await confirmar(repasse,[]);
    await confirmar(repasse,[]);
    assert.equal(await historico(repasse),1);
    assert.equal(await usado(repasse),null);
    await status(repasse,"entregue");
    const acertar = (id,destino) => scalar("select registrar_acerto_crm($1,36,now(),null,$2)",[id,JSON.stringify([
      {produtoId:produto,qtdEntregue:4,qtdSobra:1,destino,precoUnitario:12},
    ])]);
    await acertar(repasse,"estoque");
    await assert.rejects(confirmar(repasse,[uso(top,1)],1),/acerto fechado/);
    const especial = await criar("encomenda",4);
    await confirmar(especial,[uso(top,1)]);
    await status(especial,"entregue");
    await db.query("update produtos set receita_id=null where id=$1",[produto]);
    const acerto = await acertar(especial,"perda");
    assert.equal(await scalar("select custo_unitario::float from perdas"),3);
    assert.equal(await estoque(top),3);
    await db.query("select desfazer_acerto_crm($1)",[acerto]);
    assert.equal(await estoque(top),3);
    assert.equal(await usado(especial),10);
  } finally {
    await db.close();
  }
});
