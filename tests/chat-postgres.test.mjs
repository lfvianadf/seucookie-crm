import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");

test("o chat isola credenciais, contatos, históricos e eventos repetidos", async () => {
  const db = new PGlite();
  const row = async (sql, args = []) => (await db.query(sql, args)).rows[0];
  const conta = crypto.randomUUID(), outra = crypto.randomUUID(), membro = crypto.randomUUID();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key, created_at timestamptz default now(), email_confirmed_at timestamptz, is_anonymous boolean default false, deleted_at timestamptz);
      insert into auth.users (id,email_confirmed_at) values ('${membro}',now());
      create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;
      create schema storage;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int);
      create table storage.objects(bucket_id text);
      alter table storage.objects enable row level security;
      grant usage on schema auth,storage to authenticated;
      grant select on storage.objects to authenticated;
      create table public.clientes(id uuid primary key default gen_random_uuid(), nome text, telefone text unique);
      grant select on public.clientes to authenticated,service_role;
      insert into public.clientes(nome,telefone) values ('Clara','84912345678');
    `);
    await db.exec(await readFile("supabase/migrations/20261226013812_chat_whatsapp.sql","utf8"));
    await db.exec("create schema chat_privado; revoke all on schema chat_privado from public,anon,authenticated;");
    await db.exec(await readFile("supabase/migrations/20261226015520_vinculo_cliente_chat.sql","utf8"));
    assert.equal((await row("select public from storage.buckets")).public,false);
    await db.exec(`insert into storage.objects values ('chat-anexos');
      set role service_role;
      insert into chat_numeros(id,nome,servidor,instancia) values
        ('${conta}','Loja','servidor','a'), ('${outra}','Feira','servidor','b')`);
    const evento = {
      telefone:"5584912345678", externo_id:"wa01", nome:"Clara Silva", estado:"recebida",
      saida:false, texto:"Oi", tipo:"texto", criada_em:"2026-12-25T16:00:00Z",
    };
    const eventoNa = (id, dados, historico=false) =>
      row("select * from chat_receber($1,$2,$3)", [id, JSON.stringify([{...evento,...dados}]),historico]);
    const m = await eventoNa(conta);
    assert.equal(await eventoNa(conta), undefined);
    assert.notEqual((await eventoNa(outra)).conversa_id,m.conversa_id);
    const conversa = () => row("select * from chat_caixa where id=$1",[m.conversa_id]);
    assert.equal((await conversa()).cliente_nome,"Clara");
    assert.equal((await conversa()).cliente_confirmado,true);
    assert.equal((await conversa()).nao_lidas,1);
    assert.equal((await row("select count(*)::int n from chat_contatos")).n,1);
    assert.equal((await row("select count(*)::int n from chat_conversas")).n,2);
    await assert.rejects(db.query("insert into chat_mensagens(numero_id,conversa_id,saida,estado,texto) values($1,$2,true,'enviada','ok')",[outra,m.conversa_id]), /foreign key/);

    await db.exec(`set role authenticated; set app.uid='${crypto.randomUUID()}'`);
    for (const obj of ["chat_caixa","chat_agente","chat_numeros","chat_equipe","chat_mensagens","storage.objects"])
      assert.equal(await row(`select * from ${obj}`),undefined);
    await db.exec(`set app.uid='${membro}'`);
    assert.equal((await row("select * from storage.objects")).bucket_id,"chat-anexos");
    await assert.rejects(db.query("select chat_segredo('openai')"),/permission denied/);
    await assert.rejects(db.query("select chat_abrir($1,$2)",[conta,evento.telefone]),/permission denied/);
    await assert.rejects(db.query("update chat_mensagens set texto='outro'"),/permission denied/);
    await assert.rejects(db.query("update chat_contatos set telefone='5584900000000'"),/permission denied/);
    await db.exec(`update chat_contatos set nome='Clara', apelidos=array['Clarinha','Clá'],cliente_id=null;
      update chat_conversas set nao_lidas=0, arquivada=true;
      set role service_role`);
    await eventoNa(conta,{externo_id:"wa02",texto:"Ontem",criada_em:"2026-12-24T16:00:00Z"},true);
    assert.equal((await conversa()).previa,"Oi");
    assert.equal((await conversa()).arquivada,true);
    assert.equal((await conversa()).nao_lidas,0);
    await eventoNa(conta,{externo_id:"wa03",texto:"Tem caixa?",criada_em:"2026-12-25T16:10:00Z"});
    const atual = await conversa();
    assert.equal(atual.arquivada,false);
    assert.equal(atual.cliente_id,null);
    assert.equal(atual.cliente_confirmado,false);
    assert.equal(atual.nao_lidas,1);
    assert.match(atual.busca,/Clarinha Clá/);
    assert.equal(atual.previa,"Tem caixa?");
    await db.exec(`reset role; insert into clientes(nome,telefone) values ('Fernanda','84987654321');
      set role authenticated;
      insert into chat_contatos(telefone,cliente_id,apelidos)
        select '55'||telefone,id,array['Fê'] from clientes where nome='Fernanda';
      update chat_agente set assinatura='Equipe', ativo=false;
      insert into chat_bases(titulo,conteudo) values ('Entregas','Confirmar bairro.');
      update chat_bases set ativa=false where titulo='Entregas';`);
    assert.equal((await row("select count(*)::int n from chat_bases where ativa")).n,3);
    await assert.rejects(db.query("update chat_contatos set telefone_consultado='5584999998888'"),/permission denied/);
    await assert.rejects(db.query("insert into chat_contatos(telefone,cliente_id) select '5584999998888',id from clientes where nome='Fernanda'"),/row-level security/);
    await db.exec("set role service_role");
    const recebido = (await row("select chat_abrir($1,'558487654321',null,'5584987654321') as id",[conta])).id;
    await db.exec("set role authenticated");
    const ficha = await row("select * from chat_caixa where id=$1",[recebido]);
    assert.equal(ficha.cliente_nome,"Fernanda");
    assert.equal(ficha.cliente_confirmado,true);
    assert.deepEqual(ficha.apelidos,["Fê"]);
    assert.equal((await row("select * from chat_diretorio where cliente_nome='Fernanda'")).contato_id, ficha.contato_id);
    await db.exec("update chat_contatos set cliente_id=(select id from clientes where nome='Clara') where telefone='558487654321'");
    assert.equal((await row("select * from chat_caixa where id=$1",[recebido])).cliente_confirmado,false);
    await db.exec("set role service_role");
    const anterior = await eventoNa(conta,{externo_id:"wa04",telefone:"5584966665555",nome:"Rosa"});
    const semNono = await eventoNa(conta,{externo_id:"wa05",telefone:"558488887777",nome:"Paulo"});
    await db.exec(`reset role;
      insert into clientes(nome,telefone) values ('Rosa Lima','84966665555'), ('Paulo Costa','84988887777');
      set role service_role;`);
    const buscar = (evento) => row("select * from chat_caixa where id=$1",[evento.conversa_id]);
    assert.equal((await buscar(anterior)).cliente_nome,"Rosa Lima");
    assert.equal((await buscar(semNono)).cliente_id,null);
    assert.equal((await row("select chat_abrir($1,'558488887777',null,'5584988887777') as id",[conta])).id,semNono.conversa_id);
    assert.equal((await buscar(semNono)).cliente_nome,"Paulo Costa");
    assert.equal((await buscar(semNono)).cliente_confirmado,true);
    await db.exec(`set role authenticated; update chat_contatos set cliente_id=null where telefone='5584966665555';
      reset role; update clientes set telefone=telefone where nome='Rosa Lima'; set role service_role`);
    assert.equal((await buscar(anterior)).cliente_id,null);
    assert.equal((await conversa()).cliente_id,null);
    await db.exec("set role anon");
    await assert.rejects(db.query("select * from chat_caixa"),/permission denied/);
    await assert.rejects(db.query("select * from chat_mensagens"),/permission denied/);
    await assert.rejects(db.query("select chat_segredo('openai')"),/permission denied/);
  } finally {
    await db.close();
  }
});

test("Kanban cria um disparo por regra e etapa, sem bloquear vendas ou publicar chaves", async () => {
  const db = new PGlite();
  const admin = crypto.randomUUID(), numero = crypto.randomUUID(), cliente = crypto.randomUUID();
  const valor = async (sql, args=[]) => Object.values((await db.query(sql,args)).rows[0])[0];
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create schema storage; create schema net;
      create table auth.users (id uuid primary key,created_at timestamp default now(), email_confirmed_at timestamp, is_anonymous boolean default false, deleted_at timestamp);
      insert into auth.users(id,email_confirmed_at) values ('${admin}',now());
      create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;
      grant usage on schema auth to authenticated;
      create table storage.objects(bucket_id text);
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int);
      create type pedido_status as enum ('novo','em_producao','pronto','saiu_entrega','entregue','cancelado');
      create type pedido_origem as enum ('site','manual','ifood');
      create table clientes(id uuid primary key, nome text, telefone text);
      insert into clientes values ('${cliente}','Ana','84912345678');
      create table pedidos(id uuid primary key default gen_random_uuid(), cliente_id uuid default '${cliente}', tipo_venda text default 'varejo', origem pedido_origem default 'manual', status pedido_status default 'novo');
      create table requisicoes(destino text, dados jsonb);
      create function net.http_post(url text, body jsonb, timeout_milliseconds int) returns bigint language plpgsql as $$
        begin insert into public.requisicoes values (url,body); return 10; end $$;
      grant select,insert,update on pedidos to authenticated;
      set app.uid='${admin}';
    `);
    await db.exec(await readFile("supabase/migrations/20261226013812_chat_whatsapp.sql","utf8"));
    await db.exec((await readFile("supabase/migrations/20261226013934_automacoes_kanban.sql","utf8"))
      .replace("create extension if not exists pg_net with schema extensions;","null;"));
    await db.exec(await readFile("supabase/migrations/20261226014217_aviso_kanban.sql","utf8"));
    await db.exec(await readFile("supabase/migrations/20261226015520_vinculo_cliente_chat.sql","utf8"));
    await db.exec(`insert into chat_numeros(id,nome,servidor,instancia,aviso_url) values ('${numero}','Atendimento','a','a','https://teste.invalid/kanban');
      insert into pedidos(status) values ('entregue'); set role authenticated;`);
    assert.equal(await valor("select count(id)::int from chat_disparos"),0);
    await assert.rejects(db.query("select chave from chat_disparos"), /permission denied/);
    await assert.rejects(db.query("update chat_numeros set aviso_url='outro'"), /permission denied/);
    await assert.rejects(db.query("update chat_automacoes set ativa=true,numero_id=$1",[numero]), /row-level security/);
    await db.exec(`reset role; update chat_numeros set estado='conectado'; set role authenticated;
      update chat_automacoes set ativa=true,numero_id='${numero}';
      insert into pedidos(tipo_venda,status) values('encomenda','entregue');`);
    const pedido = await valor("insert into pedidos default values returning id");
    const status = (s) => db.query("update pedidos set status=$1 where id=$2",[s,pedido]);
    await status("pronto");
    assert.equal(await valor("select count(id)::int from chat_disparos"),0);
    await status("entregue"); await status("entregue"); await status("pronto"); await status("entregue");
    assert.equal(await valor("select count(id)::int from chat_disparos"),1);
    await db.exec(`insert into chat_automacoes(nome,etapa,origem,mensagem,ativa,numero_id)
      values ('Recebimento','novo','site','Oi, {{nome}}',true,'${numero}');
      insert into pedidos(origem) values ('manual'),('site');
      reset role;`);
    assert.equal(await valor("select count(*)::int from requisicoes"),2);
    assert.equal(await valor("select count(*)::int from requisicoes r join chat_disparos d on r.dados->>'id'=d.id::text where r.destino='https://teste.invalid/kanban'"),2);
    assert.deepEqual(Object.keys(await valor("select dados from requisicoes limit 1")),["id"]);
    await db.exec("drop function net.http_post(text,jsonb,int); insert into pedidos(origem) values ('site')");
    assert.equal(await valor("select count(*)::int from chat_disparos where estado='falhou'"),1);
    await db.exec(`set role authenticated; set app.uid='${crypto.randomUUID()}';`);
    assert.equal(await valor("select count(id)::int from chat_disparos"),0);
    assert.equal(await valor("select count(*)::int from chat_automacoes"),0);
    await db.exec("insert into pedidos(status) values ('entregue'); reset role");
    assert.equal(await valor("select count(*)::int from chat_disparos"),3);
    await db.exec("set role anon");
    await assert.rejects(db.query("select * from chat_automacoes"), /permission denied/);
  } finally { await db.close(); }
});
