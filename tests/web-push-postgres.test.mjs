import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");

test("Web Push reserva eventos uma vez, isola a equipe e ignora históricos, saídas e sessões encerradas", async () => {
  const db = new PGlite();
  const row = async (sql, args = []) => (await db.query(sql, args)).rows[0];
  const usuario = crypto.randomUUID(), sessao = crypto.randomUUID(), outra = crypto.randomUUID();
  const cliente = crypto.randomUUID(), conversa = crypto.randomUUID();
  const sub = { endpoint: "https://web.push.apple.com/teste", keys: { auth: "auth", p256dh: "chave" } };
  const config = { url: "https://teste.invalid/web-push", publicKey: "publica", privateKey: "segredo" };
  const gerenciar = async (acao, inscricao = sub, chave = null, id = sessao) =>
    (await row("select public.push_dispositivo($1,$2,$3,$4,$5) as estado", [usuario, id, acao, inscricao, chave])).estado;
  const consumir = async id => (await row("select public.push_consumir($1) as carga", [id])).carga;
  const pendentes = async () => (await db.query("select * from net.fila order by id")).rows;
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key, deleted_at timestamptz, is_anonymous boolean default false, banned_until timestamptz);
      create table auth.sessions(id uuid primary key, user_id uuid, not_after timestamptz);
      create table chat_equipe(usuario_id uuid primary key);
      create table clientes(id uuid primary key, nome text);
      create table pedidos(id uuid primary key default gen_random_uuid(), cliente_id uuid, tipo_venda text default 'varejo',
        origem text default 'site', status text default 'novo', data_pedido timestamptz default now());
      create table chat_contatos(id uuid primary key, nome text, nome_whatsapp text, cliente_id uuid, telefone text);
      create table chat_conversas(id uuid primary key, contato_id uuid);
      create table chat_destinos_internos(telefone text);
      create table chat_mensagens(id uuid primary key default gen_random_uuid(), conversa_id uuid, saida boolean default false,
        importada boolean default false, estado text default 'recebida', apagada_em timestamptz, texto text);
      create function chat_telefone_br(text) returns text language sql as $$ select $1 $$;
      create schema vault;
      create table vault.secrets(name text unique, decrypted_secret text);
      create view vault.decrypted_secrets as select * from vault.secrets;
      create function vault.create_secret(text,text) returns void language sql as $$
        insert into vault.secrets(name,decrypted_secret) values($2,$1) $$;
      create schema net;
      create table net.fila(id serial, url text, body jsonb);
      create function net.http_post(url text, body jsonb, timeout_milliseconds int) returns void language sql as $$
        insert into net.fila(url,body) values($1,$2) $$;
      grant select on all tables in schema public, vault to service_role;
      grant usage on schema vault to service_role;
      grant insert on vault.secrets to service_role;
      insert into auth.users(id) values ('${usuario}');
      insert into auth.sessions values ('${sessao}','${usuario}',null), ('${outra}','${usuario}',null);
      insert into clientes values ('${cliente}','Clara Silva');
      insert into chat_contatos values ('${cliente}',null,null,'${cliente}','telefone');
      insert into chat_conversas values ('${conversa}','${cliente}');
    `);
    await db.exec(await readFile("supabase/migrations/20261230192202_notificacoes_web_push.sql", "utf8"));
    await db.exec("insert into pedidos default values");
    assert.deepEqual(await pendentes(), []);
    for (const papel of ["anon", "authenticated"]) {
      await db.exec("set role " + papel);
      await assert.rejects(gerenciar("ativar"), /permission denied/);
      await assert.rejects(consumir(crypto.randomUUID()), /permission denied/);
      await assert.rejects(row("select * from push_privado.dispositivos"), /permission denied/);
      await assert.rejects(row("select push_expirar(gen_random_uuid())"), /permission denied/);
    }
    await db.exec("set role service_role");
    assert.equal(await gerenciar("ativar", sub, config), null);
    await db.exec(`reset role; insert into chat_equipe values ('${usuario}'); set role service_role`);
    assert.deepEqual(await gerenciar("consultar", null), { inicializar: true });
    assert.equal((await gerenciar("consultar", null, config)).publicKey, "publica");
    const anterior = await gerenciar("ativar", sub, { ...config, publicKey: "outra" });
    assert.equal(anterior.publicKey, "publica");
    assert.equal(anterior.privateKey, null);
    assert.equal((await gerenciar("testar")).privateKey, "segredo");
    assert.equal((await gerenciar("testar", sub, null, outra)).privateKey, null);
    await gerenciar("desativar", sub, null, outra);
    assert.equal((await gerenciar("consultar")).id, anterior.id);
    const atual = await gerenciar("ativar");
    await row("select push_expirar($1)", [anterior.id]);
    assert.equal((await gerenciar("consultar")).id, atual.id);

    await db.exec("reset role");
    const pedido = await row("insert into pedidos(cliente_id,data_pedido) values ($1,'2027-01-01T01:30Z') returning id", [cliente]);
    await db.exec(`
      update pedidos set status='em_producao';
      insert into pedidos(tipo_venda) values ('encomenda');
      insert into pedidos(status) values ('entregue');
      insert into chat_mensagens(saida,importada,estado) values (true,false,'enviada'),(false,true,'recebida'),(false,false,'lida');
      insert into chat_mensagens(conversa_id,texto) values ('${conversa}','texto sigiloso');
      update chat_mensagens set texto='editada';
    `);
    const fila = await pendentes();
    assert.equal(fila.length, 2);
    assert.deepEqual(Object.keys(fila[0].body), ["evento"]);
    assert.equal(fila[0].url, config.url);
    await db.exec("set role service_role");
    const compra = await consumir(fila[0].body.evento);
    assert.equal(compra.alvos.length, 1);
    assert.equal(compra.alvos[0].id, atual.id);
    assert.deepEqual(compra.dados, { id: pedido.id, mes: "2026-12", nome: "Clara Silva", origem: "site" });
    assert.equal(await consumir(fila[0].body.evento), null);
    const msg = await consumir(fila[1].body.evento);
    assert.equal(msg.dados.id, conversa);
    assert.equal(msg.dados.cliente, "Clara Silva");
    assert.equal(msg.dados.texto, undefined);

    await db.exec(`reset role; insert into chat_destinos_internos values ('telefone');
      insert into chat_mensagens(conversa_id) values ('${conversa}')`);
    assert.equal(await consumir((await pendentes()).at(-1).body.evento), null);
    await db.exec("begin; insert into pedidos default values; rollback");
    assert.equal((await pendentes()).length, 3);
    await db.exec("insert into pedidos default values; delete from auth.sessions");
    assert.equal(await consumir((await pendentes()).at(-1).body.evento), null);
    assert.equal((await row("select count(*)::int as n from push_privado.dispositivos")).n, 0);
    assert.equal(await gerenciar("ativar"), null);
    await db.exec(`insert into auth.sessions values ('${sessao}','${usuario}',null)`);
    await gerenciar("ativar");
    await db.exec("drop function net.http_post; insert into pedidos default values");
    assert.equal((await row("select count(*)::int as n from push_privado.eventos")).n, 0);
    await db.exec("delete from chat_equipe");
    assert.equal((await row("select count(*)::int as n from push_privado.dispositivos")).n, 0);
  } finally {
    await db.close();
  }
});
