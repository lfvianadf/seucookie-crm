import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");

test("caixa da loja começa zerado e registra somente movimentos efetivos", async (t) => {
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
      grant select,insert,update,delete on all tables in schema public to authenticated;
      grant insert on pedidos to anon;`);
    const insumo = await scalar("insert into insumos(nome,unidade_base) values('Farinha','g') returning id");
    const cliente = await scalar("insert into clientes(nome,telefone) values('Clara','84999999999') returning id");
    const produto = await scalar("insert into produtos(nome,preco,qtd_estoque) values('Cookie',10,100) returning id");
    const pedido = (tipo = "varejo", liquido = null) => scalar(
      "insert into pedidos(cliente_id,valor_total,tipo_venda,origem,valor_liquido_recebido) values ($1,20,$2,$3,$4) returning id",
      [cliente, tipo, liquido == null ? "manual" : "ifood", liquido]);
    const pago = (id, recebeu = true, forma = "pix") => db.query(
      "update pedidos set pagamento_recebido=$2, forma_pagamento=$3 where id=$1", [id,recebeu,recebeu ? forma : null]);
    const status = (id, etapa = "entregue") => db.query("update pedidos set status=$2 where id=$1", [id,etapa]);
    const entregar = (id, forma, desconto = 0) => db.query(
      "update pedidos set status='entregue', pagamento_recebido=true, forma_pagamento=$2, desconto=$3 where id=$1", [id,forma,desconto]);
    const forma = (id) => scalar("select forma_pagamento from pedidos where id=$1",[id]);
    const compra = (valor, dia = null) => scalar("select registrar_entrada_insumo($1,3,$2,$3)",[insumo,valor,dia]);
    const antigo = await pedido();
    await status(antigo);
    const loteAntigo = await compra(90);
    const encomendaAntiga = await pedido("encomenda");
    await status(encomendaAntiga);
    await db.query("insert into encomenda_acertos(pedido_id,valor_recebido) values($1,19)",[encomendaAntiga]);
    await db.exec(await readFile(dir + "20261226044639_caixa_atual.sql", "utf8"));
    await db.exec(await readFile(dir + "20261227161746_confirmar_embalagens_margem.sql", "utf8"));
    const adiantado = await pedido();
    await db.query("update pedidos set pagamento_recebido=true where id=$1",[adiantado]);
    const pendente = await pedido();
    await status(pendente);
    await db.exec("alter table pedidos add column link_cartao_enviado_em timestamptz");
    await db.exec(await readFile(dir + "20261228195143_forma_pagamento_entrega.sql", "utf8"));
    await db.exec("set role authenticated");
    const consulta = (antes = null) => scalar("select resumo_caixa(now()-interval '1 day', now()+interval '1 day',$1)",[antes]);
    const saldo = async (valor) => assert.equal((await consulta()).saldo,valor);
    const ajustar = (valor, revisao) => scalar("select ajustar_saldo_caixa($1,'Conferência',$2)::float8",[valor,revisao]);

    await t.test("histórico não entra, mesmo após edição ou exclusão", async () => {
      assert.equal((await consulta()).quantidade,1);
      assert.equal(await scalar("select pagamento_recebido from pedidos where id=$1",[antigo]),null);
      await status(antigo);
      await db.query("select editar_lote_insumo($1,3,70,null)",[loteAntigo]);
      await db.query("delete from encomenda_acertos where pedido_id=$1",[encomendaAntiga]);
      await db.query("select excluir_lote_insumo($1)",[loteAntigo]);
      await saldo(0);
      assert.equal((await consulta()).quantidade,1);
      assert.equal(await forma(antigo),null);
      assert.equal(await forma(adiantado),null);
      assert.deepEqual((await consulta()).aReceber,{ pedidos:1, valor:20 });
      await assert.rejects(status(adiantado),/forma de pagamento/);
      await entregar(adiantado,"dinheiro"); await saldo(20);
      await status(adiantado,"cancelado"); await saldo(0);
      await pago(pendente); await saldo(20);
      await status(pendente,"cancelado"); await saldo(0);
      await pago(antigo); await saldo(20);
      await status(antigo,"pronto"); await pago(antigo,false); await saldo(0);
      assert.equal(await scalar("select pagamento_recebido from pedidos where id=$1",[antigo]),null);
      assert.equal((await consulta()).aReceber.pedidos,0);
    });

    await t.test("entrega de varejo exige forma e confirmação, sem lançar duas vezes", async () => {
      const base = (await consulta()).quantidade;
      const id = await pedido();
      assert.equal(await scalar("select pagamento_recebido from pedidos where id=$1",[id]),false);
      await assert.rejects(status(id),/Confirme o recebimento/);
      await assert.rejects(db.query("update pedidos set status='entregue',forma_pagamento='pix' where id=$1",[id]),/Confirme o recebimento/);
      await assert.rejects(pago(id,true,null),/forma de pagamento/);
      await assert.rejects(entregar(id,null),/forma de pagamento/);
      await assert.rejects(entregar(id,"na_retirada"),/check constraint/);
      await assert.rejects(entregar(id,"ifood"),/pedidos_repasse_ifood/);
      await assert.rejects(db.query("insert into pedidos(cliente_id,valor_total,status) values ($1,10,'entregue')",[cliente]),/Confirme o recebimento/);
      assert.equal(await scalar("select status from pedidos where id=$1",[id]),"novo");
      assert.equal(await forma(id),null);
      await saldo(0);
      await entregar(id,"pix");
      assert.equal(await forma(id),"pix");
      await pago(id); await pago(id); await status(id); await saldo(20);
      assert.equal((await consulta()).quantidade,base+1);
      assert.equal((await consulta()).aReceber.pedidos,0);
      await assert.rejects(db.query("update pedidos set valor_total=90 where id=$1",[id]),/Desfaça o recebimento/);
      await assert.rejects(pago(id,false),/Reabra o pedido/);
      await assert.rejects(pago(id,true,"credito"),/Desfaça o recebimento/);
      await assert.rejects(db.query("update pedidos set forma_pagamento=null where id=$1",[id]),/Desfaça o recebimento/);
      await status(id,"pronto"); await saldo(0);
      assert.equal(await forma(id),"pix");
      await status(id); await saldo(20);
      await status(id,"pronto");
      await pago(id,false); await saldo(0);
      assert.equal(await forma(id),null);
      await assert.rejects(status(id),/Confirme o recebimento/);
      await entregar(id,"debito"); await status(id,"cancelado"); await saldo(0);
      assert.equal(await forma(id),null);
      await assert.rejects(status(id),/Confirme o recebimento/);
      const ifood = await pedido("varejo",15.91);
      await pago(ifood,true,"ifood"); await saldo(0);
      await status(ifood); await saldo(15.91);
      await db.query("delete from pedidos where id=$1",[ifood]); await saldo(0);
    });

    await t.test("pedido sem cobrança é entregue sem gerar recebimento", async () => {
      const id = await pedido();
      await db.query("update pedidos set valor_total=0 where id=$1",[id]);
      await status(id);
      await assert.rejects(pago(id),/valor positivo/);
      await assert.rejects(db.query("update pedidos set valor_total=20 where id=$1",[id]),/Confirme o recebimento/);
      assert.equal(await forma(id),null);
      await saldo(0);
    });

    await t.test("o desconto na entrega de oito cookies reduz o caixa uma vez e preserva os itens", async () => {
      const id = await pedido();
      await db.query("update pedidos set valor_total=80, link_cartao_enviado_em=now() where id=$1",[id]);
      await db.query("insert into pedido_itens(pedido_id,produto_id,quantidade,preco_unitario) values($1,$2,8,10)",[id,produto]);
      const resumo = () => scalar(`select jsonb_build_array(valor_total,desconto,forma_pagamento,link_cartao_enviado_em)
        from pedidos where id=$1`,[id]);
      for (const desconto of [-1, 80, 81]) await assert.rejects(entregar(id,"pix",desconto),/check constraint|desconto precisa/);
      assert.equal(await scalar("select status from pedidos where id=$1",[id]),"novo");
      await saldo(0);
      await entregar(id,"pix",7.55);
      await entregar(id,"pix",7.55);
      await saldo(72.45);
      assert.deepEqual(await resumo(),[72.45,7.55,"pix",null]);
      assert.equal(await scalar("select sum(preco_unitario*quantidade)::int from pedido_itens where pedido_id=$1",[id]),80);
      assert.equal(await scalar("select qtd_estoque from produtos where id=$1",[produto]),92);
      await assert.rejects(entregar(id,"pix",8),/Desfaça o recebimento/);
      await status(id,"pronto"); await saldo(0);
      assert.deepEqual(await resumo(),[72.45,7.55,"pix",null]);
      await pago(id,false);
      assert.deepEqual(await resumo(),[80,0,null,null]);
      await entregar(id,"credito",3); await saldo(77);
      await status(id,"cancelado"); await saldo(0);
      assert.deepEqual(await resumo(),[80,0,null,null]);
      assert.equal(await scalar("select qtd_estoque from produtos where id=$1",[produto]),100);
    });

    await t.test("desconto antes da entrega preserva a taxa e usa o repasse do iFood", async () => {
      const id = await pedido("varejo",15.91);
      await assert.rejects(entregar(id,"ifood",15.91),/desconto precisa/);
      await db.query("update pedidos set pagamento_recebido=true,forma_pagamento='ifood',desconto=2.35 where id=$1",[id]);
      await saldo(0);
      await status(id); await saldo(13.56);
      assert.deepEqual(await scalar("select jsonb_build_array(valor_total,valor_liquido_recebido,desconto) from pedidos where id=$1",[id]),[17.65,13.56,2.35]);
      await status(id,"cancelado"); await saldo(0);
      assert.equal(await scalar("select valor_liquido_recebido::float8 from pedidos where id=$1",[id]),15.91);
    });

    await t.test("conferência substitui o saldo, preserva movimentos e recusa revisão antiga", async () => {
      const anterior = await consulta();
      await ajustar(100.27,anterior.revisao);
      await assert.rejects(ajustar(800,anterior.revisao), /O caixa mudou/);
      await assert.rejects(ajustar(-150,(await consulta()).revisao),/Confira o saldo/);
      await ajustar(70,(await consulta()).revisao);
      const r = await consulta();
      await ajustar(70,r.revisao);
      assert.equal((await consulta()).quantidade,anterior.quantidade+2);
      assert.equal(r.entradas,anterior.entradas); assert.equal(r.saidas,anterior.saidas);
      assert.equal(r.ajustes,70);
      const passado = await scalar("select resumo_caixa(now()-interval '2 years',now()-interval '1 year')");
      assert.equal(passado.saldo,70); assert.equal(passado.quantidade,0);
      assert.deepEqual(passado.movimentos,[]);
    });

    await t.test("compra, edição e estorno por diferença, sem cobrar estoque e inventário", async () => {
      const antes = await consulta();
      await compra(9,"2019-01-01T12:00:00Z"); await saldo(70);
      const lote = await compra(89.99); await saldo(-19.99);
      await db.query("select editar_lote_insumo($1,3,49.9,null)",[lote]); await saldo(20.1);
      await db.query("select editar_lote_insumo($1,3,49.9,null)",[lote]);
      assert.equal((await consulta()).saidas,antes.saidas+49.9);
      assert.equal((await consulta()).entradas,antes.entradas);
      await db.query("select excluir_lote_insumo($1)",[lote]); await saldo(70);
      const fisico = await scalar("select estoque_atual::float8 from insumos where id=$1",[insumo]);
      await db.query("select ajustar_inventario_insumo($1,$2,'Contagem',$3)",[insumo,fisico+200,fisico]);
      await db.query("select ajustar_inventario_insumo($1,$2,'Contagem',$3)",[insumo,fisico-1,fisico+200]);
      assert.equal((await consulta()).quantidade,antes.quantidade+3);
      const corrigido = await compra(100);
      await db.query("select editar_lote_insumo($1,3,90,null)",[corrigido]);
      assert.equal((await consulta()).saidas,antes.saidas+90);
      assert.equal((await consulta()).entradas,antes.entradas);
      await db.query("select excluir_lote_insumo($1)",[corrigido]);
      await saldo(70);
    });

    await t.test("um item de nota gera uma única compra e preserva a conversão em gramas", async () => {
      const nota = await scalar("insert into notas_fiscais(data_compra,valor_total) values ((now() at time zone 'America/Fortaleza')::date,0) returning id");
      const item = await scalar("insert into nota_itens(nota_id,texto_original,quantidade,valor) values($1,'FARINHA',2000,20) returning id",[nota]);
      const validar = () => scalar("select validar_item_nota_crm($1,$2,$3,2000,22.11)",[nota,item,insumo]);
      const lote = await validar();
      await assert.rejects(validar(),/já foi validado/);
      assert.equal(await scalar("select quantidade::int from insumo_lotes where id=$1",[lote]),2000);
      assert.equal(await scalar("select status from notas_fiscais where id=$1",[nota]),"confirmada");
      await saldo(47.89);
      await db.query("select excluir_lote_insumo($1)",[lote]); await saldo(70);
    });

    await t.test("acerto pela quantia recebida, sem duplicar venda e com reversão de perdas", async () => {
      const id = await pedido("encomenda");
      await db.query("insert into pedido_itens(pedido_id,produto_id,quantidade,preco_unitario) values($1,$2,2,10)",[id,produto]);
      const acertar = (n) => scalar("select registrar_acerto_crm($1,9.4,null,null,$2)",[id,JSON.stringify([{
        produtoId:produto,qtdEntregue:2,precoUnitario:10,qtdSobra:n,destino:"perda",
      }])]);
      await assert.rejects(acertar(1),/Finalize a encomenda/);
      await status(id);
      await assert.rejects(pago(id),/varejo/);
      await assert.rejects(acertar(3),/sobra_nao_maior/);
      await saldo(70);
      const acerto = await acertar(1); await saldo(79.4);
      await assert.rejects(status(id,"novo"),/Desfaça o acerto/);
      await assert.rejects(acertar(1),/unique/);
      assert.equal(await scalar("select count(*)::int from perdas"),1);
      await db.query("select desfazer_acerto_crm($1)",[acerto]); await saldo(70);
      assert.equal(await scalar("select count(*)::int from perdas"),0);
    });

    await t.test("cada parcela só sai do caixa quando paga, pelo valor integral", async () => {
      const custo = await scalar(`insert into custos_mensais(descricao,valor,competencia,tipo,parcelas,unidades_maquinario)
        values ('Forno',35,date_trunc('month',now() at time zone 'America/Fortaleza')::date,'parcelado',2,1) returning id`);
      const pagar = (n,valor = 35) => scalar(`insert into caixa_custos_pagos(custo_id,competencia,valor)
        select id,competencia+make_interval(months=>$2),$3 from custos_mensais where id=$1 returning id`,[custo,n,valor]);
      await saldo(70);
      await assert.rejects(pagar(0,10),/Confira o valor/);
      await assert.rejects(pagar(2),/Confira o valor/);
      const p1 = await pagar(0); await saldo(35);
      assert.equal((await consulta()).pagamentos[0].id,p1);
      await assert.rejects(pagar(0),/unique/);
      await assert.rejects(db.query("delete from custos_mensais where id=$1",[custo]),/foreign key/);
      const p2 = await pagar(1); await saldo(0);
      await assert.rejects(db.query("update custos_mensais set tipo='unica',parcelas=null where id=$1",[custo]),/pagamentos de fora/);
      await db.query("update custos_mensais set valor=45 where id=$1",[custo]);
      assert.equal((await consulta()).pagamentos[0].valor,35);
      await db.query("delete from caixa_custos_pagos where id in ($1,$2)",[p1,p2]); await saldo(70);
    });

    await t.test("extrato paginado, saldos encadeados e totais consistentes", async () => {
      for (let valor=71; valor<=82; valor++) await ajustar(valor,(await consulta()).revisao);
      const f = await consulta();
      assert.equal(f.movimentos.length,30);
      const proxima = await consulta(f.movimentos.at(-1).id);
      const todos = [...f.movimentos,...proxima.movimentos].reverse();
      assert.equal(todos.length,f.quantidade);
      let total = 0;
      for (const m of todos) {
        total += Math.round(m.valor*100);
        assert.equal(m.saldo,total/100);
      }
      assert.equal(f.saldo,82);
      assert.equal(Math.round((f.entradas-f.saidas+f.ajustes)*100),8200);
    });

    await t.test("confirmar e corrigir embalagens não gera novas saídas de caixa", async () => {
      const sacola = await scalar("insert into insumos(nome,unidade_base,categoria) values('Sacola M','un','embalagens') returning id");
      await db.query("select registrar_entrada_insumo($1,10,15,now())",[sacola]);
      const id = await pedido();
      const antes = await consulta();
      const confirmar = (quantidade, revisao) => db.query("select definir_embalagens_pedido($1,$2,$3)",
        [id,JSON.stringify([{ insumo_id: sacola, quantidade }]),revisao]);
      await confirmar(2,0);
      await confirmar(2,0);
      await confirmar(1,1);
      assert.equal(await scalar("select count(*)::int from pedido_embalagens_historico where pedido_id=$1",[id]),2);
      assert.equal(await scalar("select estoque_atual::int from insumos where id=$1",[sacola]),9);
      assert.equal((await consulta()).quantidade,antes.quantidade);
      await saldo(antes.saldo);
      await status(id,"cancelado");
      await saldo(antes.saldo);
      assert.equal(await scalar("select estoque_atual::int from insumos where id=$1",[sacola]),10);
    });

    await t.test("checkout público continua aceitando combos sem informar ou baixar embalagem", async () => {
      const caixa = await scalar("insert into produtos(nome,preco,tipo_produto,qtd_cookies_box,disponivel) values ('Combo',20,'box',2,true) returning id");
      await db.query("insert into produto_box_itens values ($1,$2)", [caixa, produto]);
      const antes = await consulta();
      const chave = crypto.randomUUID();
      const itens = [{ produto: caixa, quantidade: 1, preco_unitario: 20, composicao: [{ produto, quantidade: 2 }] }];
      const enviar = () => scalar("select criar_pedido_site($1,'Clara','84999999999',$2)",[chave,JSON.stringify(itens)]);
      await db.exec("reset app.user_id; set role anon");
      const id = await enviar();
      assert.equal(await enviar(), id);
      await assert.rejects(db.query("select definir_embalagens_pedido($1,'[]',0)",[id]), /permission denied/);
      await db.exec("set app.user_id='00000000-0000-4000-8000-000000000001'; set role authenticated");
      assert.equal(await scalar("select count(*)::int from pedido_embalagens where pedido_id=$1",[id]),0);
      assert.equal(await scalar("select count(*)::int from pedido_embalagens_historico where pedido_id=$1",[id]),0);
      assert.equal(await scalar("select custo_unitario from pedido_custos_receita where pedido_id=$1 and produto_id=$2",[id,produto]),null);
      assert.equal((await consulta()).quantidade,antes.quantidade);
    });

    await t.test("extrato restrito, sem escrita direta nem recebimento pelo site", async () => {
      await assert.rejects(db.exec("update caixa_movimentos set saldo=1"), /permission denied/);
      await assert.rejects(db.exec("select nextval('caixa_movimentos_id_seq')"), /permission denied/);
      await assert.rejects(db.exec("select caixa_interno.lancar('pedido',gen_random_uuid(),'x',500)"),/permission denied/);
      const aberto = await pedido();
      await db.exec("set app.user_id='00000000-0000-4000-8000-000000000099'");
      await assert.rejects(entregar(aberto,"pix",1),/restrito/);
      assert.equal(await consulta(),null);
      await assert.rejects(ajustar(1000,1),/restrito/);
      await assert.rejects(compra(5),/restrito/);
      await db.exec("reset app.user_id; set role anon");
      await assert.rejects(consulta(),/permission denied/);
      await assert.rejects(ajustar(500,1),/permission denied/);
      const site = (pago) => db.query("insert into pedidos(cliente_id,origem,valor_total,pagamento_recebido) values ($1,'site',20,$2)",[cliente,pago]);
      await site(false);
      await assert.rejects(site(true),/restrito/);
    });
  } finally {
    await db.close();
  }
});
