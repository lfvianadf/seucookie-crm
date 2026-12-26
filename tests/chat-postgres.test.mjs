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
    await db.exec(await readFile("supabase/migrations/20261226023418_resposta_e_repasse_chat.sql","utf8"));
    await db.exec(await readFile("supabase/migrations/20261226023429_atalhos_e_cadastro_chat.sql","utf8"));
    await db.exec("create schema vault; create table vault.secrets (id uuid, name text,secret text); create table chat_automacoes (ativa boolean, numero_id uuid); alter table chat_numeros add column aviso_url text");
    await db.exec(await readFile("supabase/migrations/20261226024407_protecao_credenciais_chat.sql","utf8"));
    await db.exec("grant insert on public.clientes to service_role");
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
    for (const obj of ["chat_caixa","chat_agente","chat_atalhos","chat_equipe","chat_mensagens","storage.objects"])
      assert.equal(await row(`select * from ${obj}`),undefined);
    assert.equal(await row("select id from chat_numeros"),undefined);
    await db.exec(`set app.uid='${membro}'`);
    assert.equal((await row("select gerencia_integracoes from chat_equipe")).gerencia_integracoes,true);
    await assert.rejects(db.query("update chat_equipe set gerencia_integracoes=true"),/permission denied/);
    await assert.rejects(db.query("select chat_openai_configurada()"),/permission denied/);
    await assert.rejects(db.query("select servidor,instancia from chat_numeros"),/permission denied/);
    assert.equal((await row("select count(id)::int n from chat_numeros")).n,2);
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
    const antiga = await eventoNa(conta,{externo_id:"antiga",telefone:"558477778888"});
    await db.exec("reset role; insert into clientes(nome,telefone) values ('Anterior','84977778888')");
    assert.equal((await row("select cliente_id from chat_caixa where id=$1",[antiga.conversa_id])).cliente_id,null);
    await db.exec(await readFile("supabase/migrations/20261226033806_vinculo_nono_digito_chat.sql","utf8"));
    await db.exec(await readFile("supabase/migrations/20261226040336_alternancia_agente_equipe_chat.sql","utf8"));
    assert.equal((await row("select cliente_confirmado from chat_caixa where id=$1",[antiga.conversa_id])).cliente_confirmado,true);
    assert.equal((await conversa()).cliente_id,null);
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
    assert.equal((await buscar(semNono)).cliente_nome,"Paulo Costa");
    assert.equal((await buscar(semNono)).cliente_confirmado,true);
    await db.exec("set role authenticated");
    const diretorio = await row("select * from chat_diretorio where cliente_nome='Paulo Costa'");
    assert.equal(diretorio.contato_id,(await buscar(semNono)).contato_id);
    assert.equal(diretorio.vinculo,diretorio.cliente_id);
    assert.match(diretorio.busca,/558488887777/);
    await db.exec(`set app.uid='${crypto.randomUUID()}'`);
    assert.equal((await row("select chat_cliente_do_numero('558488887777') id")).id,null);
    await db.exec(`set app.uid='${membro}'; reset role;
      insert into clientes(nome,telefone) values ('Com DDI','5584977779999'),('Fixo','8433338888'),
      ('Máscara','+55 (84) 98888-6543'),('DDD 55','55977776666'),('Antigo','8477774444'),
      ('Duplo A','84966668888'), ('Duplo B','8466668888'); set role service_role`);
    const contato = async telefone => buscar(await eventoNa(conta,{externo_id:crypto.randomUUID(),telefone}));
    assert.equal((await contato("558477779999")).cliente_nome,"Com DDI");
    assert.equal((await contato("558488886543")).cliente_nome,"Máscara");
    assert.equal((await contato("555577776666")).cliente_nome,"DDD 55");
    assert.equal((await contato("5584977774444")).cliente_nome,"Antigo");
    assert.equal((await contato("558433338888")).cliente_nome,"Fixo");
    for(const tel of ["5584933338888","551177778888","558477778889","18477778888","558466668888"]){
      const c = await contato(tel);
      assert.equal(c.cliente_confirmado,false);
      assert.equal(c.cliente_id,null);
    }
    await db.query("update chat_contatos set apelidos=array['Pau'] where id=$1",[diretorio.contato_id]);
    const alternada = await contato("5584988887777");
    assert.equal(alternada.id,semNono.conversa_id);
    assert.deepEqual(alternada.apelidos,["Pau"]);
    assert.equal((await row("select chat_abrir($1,'558488887777',null,'5584988887777') as id",[conta])).id,semNono.conversa_id);
    assert.equal((await buscar(semNono)).cliente_nome,"Paulo Costa");
    assert.equal((await buscar(semNono)).cliente_confirmado,true);
    await db.exec(`set role authenticated; update chat_contatos set cliente_id=null where telefone='5584966665555';
      reset role; update clientes set telefone=telefone where nome='Rosa Lima'; set role service_role`);
    assert.equal((await buscar(anterior)).cliente_id,null);
    assert.equal((await contato("558466665555")).cliente_id,null);
    assert.equal((await conversa()).cliente_id,null);
    await db.exec("set role authenticated; update chat_agente set ativo=true,automatico=true,repasse='A equipe vai continuar.'");
    await assert.rejects(db.query("update chat_conversas set agente_entrada=gen_random_uuid()"),/permission denied/);
    await db.exec("set role service_role; update chat_numeros set estado='conectado'");
    const receber = (externo_id, extras={}, importar=false) => eventoNa(conta,{
      externo_id,telefone:"5584912223333",criada_em:new Date().toISOString(),...extras,
    }, importar);
    const historico = await receber("hist", {criada_em:"2026-12-20T12:00:00Z"},true);
    const situacao = async () => (await buscar(historico)).atendimento;
    const responder = entrada => row(`insert into chat_mensagens
      (numero_id,conversa_id,saida,estado,texto,resposta_agente_a)
      values($1,$2,true,'enviando','Oi, já te passo para a equipe.',$3) returning *`,
      [conta,historico.conversa_id,entrada.id]);
    const arquivar = () => db.exec(`set role authenticated; update chat_conversas set arquivada=true
      where id='${historico.conversa_id}'; set role service_role`);
    assert.equal(await situacao(),"novo");
    const oi = await receber("entrada1");
    assert.equal(await situacao(),"agente");
    const pergunta = await receber("entrada2",{texto:"Qual o valor da caixa?"});
    assert.equal(await receber("entrada2"),undefined);
    await assert.rejects(responder(oi),/não está mais responsável/);
    const resposta = await responder(pergunta);
    assert.equal(resposta.resposta_agente_a,pergunta.id);
    assert.equal(await situacao(),"aguardando");
    assert.match((await buscar(oi)).previa,/^Agente:/);
    assert.equal((await buscar(oi)).nao_lidas,2);
    await assert.rejects(responder(pergunta),/duplicate key|não está mais responsável/);
    await receber("entrada3");
    await db.exec(`set role authenticated; update chat_conversas set nao_lidas=0 where id='${oi.conversa_id}'; set role service_role`);
    assert.equal(await situacao(),"aguardando");
    await db.query(`insert into chat_mensagens (numero_id,conversa_id,saida,estado,texto,via_kanban)
      values($1,$2,true,'enviada','Cartão',true)`,[conta,oi.conversa_id]);
    assert.equal(await situacao(),"aguardando");
    await receber("manual",{saida:true,estado:"enviada"});
    await receber("entrada4");
    assert.equal(await situacao(),"equipe");
    await arquivar();
    assert.equal(await situacao(),"novo");
    const retorno = await receber("retorno");
    assert.equal(await situacao(),"agente");
    await db.exec(`set role authenticated; update chat_conversas set atendimento='equipe' where id='${oi.conversa_id}'; set role service_role`);
    await assert.rejects(responder(retorno),/não está mais responsável/);
    assert.equal(await situacao(),"equipe");
    await arquivar();
    const pausada = await receber("pausa");
    await db.exec("update chat_agente set automatico=false");
    await assert.rejects(responder(pausada),/não está mais responsável/);
    await arquivar();
    await receber("manual2");
    assert.equal(await situacao(),"aguardando");
    await db.exec("update chat_agente set automatico=true");
    await receber("manual3");
    assert.equal(await situacao(),"aguardando");
    await arquivar();
    const expirada = await receber("expira");
    await db.query("update chat_conversas set agente_inicio=now()-interval '3 minutes' where id=$1",[oi.conversa_id]);
    assert.match((await buscar(oi)).aviso_repasse,/não concluiu/);
    assert.equal(await situacao(),"aguardando");
    await assert.rejects(responder(expirada),/não está mais responsável/);
    await arquivar();
    await receber("atrasada",{criada_em:"2026-12-20T12:00:00Z"});
    assert.equal(await situacao(),"aguardando");
    const convite = async (id=oi.conversa_id) => (await row("select chat_criar_convite($1) as token",[id])).token;
    const cadastrar = async (token,tel="84912223333") =>
      (await row("select chat_cadastrar($1,'Teste do Chat',$2) as ok",[token,tel])).ok;
    const viaLink = await contato("558499998833");
    const conviteCelular = await convite(viaLink.id);
    assert.equal(await cadastrar(conviteCelular,"85999998833"),false);
    assert.equal(await cadastrar(conviteCelular,"84999998833"),true);
    assert.equal((await row("select cliente_confirmado from chat_caixa where id=$1",[viaLink.id])).cliente_confirmado,true);
    const duplo = await contato("558466668888");
    assert.equal(await cadastrar(await convite(duplo.id),"84966668888"),false);
    assert.equal(await cadastrar(await convite(semNono.conversa_id),"84988887777"),true);
    assert.equal((await buscar(semNono)).cliente_nome,"Paulo Costa");
    const token = await convite();
    assert.ok(token);
    assert.equal(await convite(),token);
    assert.equal(await cadastrar(token,"84912223334"),false);
    assert.equal(await cadastrar(crypto.randomUUID()),false);
    assert.equal(await cadastrar(token),true);
    assert.equal(await cadastrar(token),false);
    assert.equal((await buscar(oi)).cliente_nome,"Teste do Chat");
    await db.exec("reset role; update clientes set nome='Nome já cadastrado' where telefone='84912223333'; set role service_role");
    assert.equal(await cadastrar(await convite()),true);
    assert.equal((await buscar(oi)).cliente_nome,"Nome já cadastrado");
    const vencido = await convite();
    await db.exec("update chat_convites set expira_em=now()-interval '1 day'");
    assert.equal(await cadastrar(vencido),false);
    const antesDeDesvincular = await convite();
    assert.notEqual(antesDeDesvincular,vencido);
    await db.query("update chat_contatos set cliente_id=null where id=$1",[(await buscar(oi)).contato_id]);
    assert.equal(await cadastrar(antesDeDesvincular),false);
    assert.equal((await buscar(oi)).cliente_id,null);
    const novoConvite = await convite();
    assert.notEqual(novoConvite,antesDeDesvincular);
    assert.equal(await cadastrar(novoConvite),true);
    assert.equal((await buscar(oi)).cliente_nome,"Nome já cadastrado");
    assert.equal(await convite(recebido),null);
    // Uma conversa transferida manualmente pode continuar mesmo em modo de sugestões.
    const falar = (externo_id, extras={}) => receber(externo_id,{telefone:"5584990019911",...extras});
    const transferir = async (m, estado="aguardando", numero=conta) => (await row(
      "select chat_passar_agente($1,$2,$3,$4) as id",[numero,m.conversa_id,m.id,estado])).id;
    const responderNoAgente = (m, decisao="continuar") => row(`insert into chat_mensagens
      (numero_id,conversa_id,saida,estado,texto,resposta_agente_a,decisao_agente,nota_agente)
      values($1,$2,true,'enviada','Veja os sabores.',$3,$4,'{"interesse":"Caixa para presente"}') returning *`,
      [conta,m.conversa_id,m.id,decisao]);
    await db.exec("set role authenticated; update chat_agente set automatico=false; set role service_role");
    const entrada = await falar("transferir");
    const turno = () => buscar(entrada);
    assert.equal((await turno()).atendimento,"aguardando");
    await assert.rejects(transferir(entrada,"aguardando",outra),/indisponível/);
    await assert.rejects(transferir(entrada,"equipe"),/indisponível/);
    await assert.rejects(transferir({...entrada,id:crypto.randomUUID()}),/última mensagem/);
    assert.equal(await transferir(entrada),entrada.id);
    assert.equal((await turno()).agente_respondendo,true);
    await assert.rejects(transferir(entrada),/indisponível/);
    const aceita = await responderNoAgente(entrada);
    assert.equal((await turno()).atendimento,"agente");
    assert.equal((await turno()).agente_respondendo,false);
    assert.doesNotMatch((await turno()).previa,/presente/);
    const mesmoSegundo = new Date(Math.floor(Date.parse(aceita.criada_em)/1000)*1000).toISOString();
    const seguida = await falar("continua",{criada_em:mesmoSegundo});
    assert.equal((await turno()).agente_respondendo,true);
    const assumida = await falar("humana",{criada_em:mesmoSegundo});
    await assert.rejects(responderNoAgente(seguida),/não está mais responsável/);
    const entregue = await responderNoAgente(assumida,"humano");
    assert.equal((await turno()).atendimento,"aguardando");
    assert.equal(await transferir(entregue),null);
    assert.equal((await turno()).atendimento,"agente");
    await assert.rejects(transferir(entregue),/indisponível/);
    const novaEntrada = await falar("interromper");
    const assumir = () => db.exec(`set role authenticated; update chat_conversas set atendimento='equipe'
      where id='${entrada.conversa_id}'; set role service_role`);
    await assumir();
    assert.equal((await turno()).atendimento,"equipe");
    await assert.rejects(responderNoAgente(novaEntrada),/não está mais responsável/);
    assert.equal(await transferir(novaEntrada,"equipe"),novaEntrada.id);
    const incerta = await responderNoAgente(novaEntrada);
    await db.query("update chat_mensagens set estado='incerta' where id=$1",[incerta.id]);
    assert.equal((await turno()).atendimento,"aguardando");
    assert.match((await turno()).aviso_repasse,/entrega/);
    await assert.rejects(transferir(incerta),/última mensagem/);
    await db.exec(`set role authenticated; update chat_agente set automatico=true,continuo=true;
      update chat_conversas set arquivada=true where id='${entrada.conversa_id}'; set role service_role`);
    await assert.rejects(transferir(incerta,"novo"),/indisponível/);
    const automatica = await falar("automatica");
    assert.equal((await turno()).agente_respondendo,true);
    const enviada = await responderNoAgente(automatica);
    await db.query("update chat_numeros set estado='desconectado' where id=$1",[outra]);
    assert.equal((await turno()).atendimento,"agente");
    await db.query("update chat_numeros set estado='desconectado' where id=$1",[conta]);
    assert.equal((await turno()).atendimento,"aguardando");
    await assert.rejects(transferir(enviada),/indisponível/);
    await db.query("update chat_numeros set estado='conectado' where id=$1",[conta]);
    assert.equal(await transferir(enviada),null);
    await db.exec("set role authenticated; update chat_agente set ativo=false");
    assert.equal((await turno()).atendimento,"aguardando");
    assert.match((await turno()).aviso_repasse,/pausado/);
    await assert.rejects(transferir(automatica),/permission denied/);
    await assert.rejects(db.query("update chat_conversas set agente_desde=now()"),/permission denied/);
    await assert.rejects(db.query("update chat_mensagens set nota_agente=null"),/permission denied/);
    const lerNota = () => row("select nota_agente from chat_mensagens where id=$1",[aceita.id]);
    assert.equal((await lerNota()).nota_agente.interesse,"Caixa para presente");
    await db.exec(`set app.uid='${crypto.randomUUID()}'`);
    assert.equal(await lerNota(),undefined);
    await db.exec(`set app.uid='${membro}'`);
    await db.exec("set role authenticated");
    await assert.rejects(convite(),/permission denied/);
    await assert.rejects(cadastrar(token),/permission denied/);
    await assert.rejects(db.query("select * from chat_convites"),/permission denied/);
    assert.equal((await row("select count(*)::int n from chat_atalhos where agente")).n,3);
    const atalho = "insert into chat_atalhos(codigo,titulo,mensagem) values ($1,'Retirada','Qual dia?')";
    await assert.rejects(db.query(atalho,["cadastro"]),/check constraint/);
    await assert.rejects(db.query(atalho,["agente"]),/check constraint/);
    await assert.rejects(db.query(atalho,["/retirada"]),/check constraint/);
    await db.query(atalho,["retirada"]);
    assert.equal((await row("select agente from chat_atalhos where codigo='retirada'")).agente,false);
    await assert.rejects(db.query(atalho,["retirada"]),/duplicate key/);
    await db.exec("update chat_atalhos set agente=true where codigo='retirada'; delete from chat_atalhos where codigo='retirada'");
    await db.exec("set role anon");
    await assert.rejects(db.query("select chat_cliente_do_numero('558488887777')"),/permission denied/);
    await assert.rejects(db.query("select * from chat_atalhos"),/permission denied/);
    await assert.rejects(cadastrar(token),/permission denied/);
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
      create type pedido_origem as enum ('site','manual','ifood','whatsapp');
      create table clientes(id uuid primary key, nome text, telefone text);
      insert into clientes values ('${cliente}','Ana','84912345678');
      create table pedidos(id uuid primary key default gen_random_uuid(), cliente_id uuid default '${cliente}', tipo_venda text default 'varejo', data_pedido timestamptz default now(), valor_total numeric(10,2) default 0, origem pedido_origem default 'manual', status pedido_status default 'novo');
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
    await db.exec(`
      alter table public.chat_equipe add column gerencia_integracoes boolean not null default false;
      alter table public.chat_mensagens add column pedido_agente_id uuid;
      alter table public.chat_conversas add column agente_entrada uuid, add column agente_inicio timestamptz, add column agente_desde timestamptz;
      create table public.chat_avisos(pedido_id uuid, titulo text, texto text, data_pedido timestamptz, conversa_id uuid);
    `);
    const nono = await readFile("supabase/migrations/20261226033806_vinculo_nono_digito_chat.sql","utf8");
    await db.exec(nono.slice(0,nono.indexOf("create index")));
    await db.exec(await readFile("supabase/migrations/20261226154620_fluxos_de_comunicacao_kanban.sql","utf8"));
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
    await db.exec("set role authenticated");
    await assert.rejects(db.query("insert into chat_destinos_internos(nome,telefone) values ('Cozinha','5584999001122')"),/row-level security/);
    await db.exec(`reset role; set app.uid='${admin}'; update chat_equipe set gerencia_integracoes=true; set role authenticated;`);
    const destino=await valor("insert into chat_destinos_internos(nome,telefone) values ('Cozinha','5584999001122') returning id");
    await assert.rejects(db.query("insert into chat_automacoes(nome,etapa) values ('Vazia','novo')"),/fluxo_acoes/);
    await db.exec(`insert into chat_automacoes(nome,etapa,ao_criar,aviso_interno,ativa,origem)
      values ('Aviso sem linha','novo',true,'{{nome}} · {{etapa}} · {{total}} · {{pedido}}',true,'whatsapp');
      insert into chat_automacoes(nome,etapa,numero_id,destino_id,mensagem,mensagem_interna,ativa,origem)
      values ('Duas saídas','pronto','${numero}','${destino}','Oi, {{nome}}','Separar {{pedido}}',true,'whatsapp');`);
    await db.exec("begin");
    const compra=await valor("insert into pedidos(origem,status) values ('whatsapp','em_producao') returning id");
    await db.query("update pedidos set valor_total=21.80 where id=$1",[compra]);
    await db.exec("commit;reset role");
    assert.equal(await valor("select texto from chat_avisos where pedido_id=$1",[compra]),"Ana · Em produção · R$ 21,80 · #"+compra.slice(0,8));
    await db.query("update pedidos set status='pronto' where id=$1",[compra]);
    await db.query("update pedidos set status='em_producao' where id=$1",[compra]);
    await db.query("update pedidos set status='pronto' where id=$1",[compra]);
    assert.deepEqual((await db.query("select destino,telefone,mensagem from chat_disparos where pedido_id=$1 order by destino",[compra])).rows,
      [{destino:"cliente",telefone:"84912345678",mensagem:"Oi, {{nome}}"},{destino:"equipe",telefone:"5584999001122",mensagem:"Separar {{pedido}}"}]);
    assert.equal(await valor("select count(*)::int from chat_avisos where pedido_id=$1",[compra]),1);
    await db.exec("set role anon");
    await assert.rejects(db.query("select * from chat_destinos_internos"),/permission denied/);
    await assert.rejects(db.query("select * from chat_automacoes"), /permission denied/);
  } finally { await db.close(); }
});
