import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { supabaseContext } from "../src/lib/supabase/context.ts";

// Resolve apenas os imports do aplicativo que o Next normalmente trata.
const alias = registerHooks({
  resolve(id, context, next) {
    if (id.startsWith("@/")) return next(new URL("../src/"+id.slice(2)+".ts",import.meta.url).href);
    if (context.parentURL?.includes("/src/lib/") && id.startsWith(".")) return next(id+".ts");
    return next(id === "next/headers" ? "next/headers.js" : id);
  },
});
const { simularFluxo } = await import("../src/lib/automacoes.ts");
const { modeloPadrao, mensagemRemarketing, validarCriterios } = await import("../src/lib/remarketing.ts");
const { enviarRemarketing, salvarRegraRemarketing } = await import("../src/lib/actions/remarketing.ts");
const { buscaChat } = await import("../src/lib/chat.ts");
alias.deregister();

const linha = { id:crypto.randomUUID(), estado:"conectado", telefone:"5584999123333" };
const equipe = { id:crypto.randomUUID(), telefone:"5584999122222" };
const regra = {
  nome:"Após a entrega", ativa:false, numero_id:linha.id, destino_id:equipe.id, ao_criar:false, origem:"site",
  mensagem:"Oi, {{nome}}! Faltam {{faltam}}.", mensagem_interna:"{{pedido}} de {{nome}}",
  aviso_interno:"{{etapa}}", cartao:true, etapa:"entregue",
};
const dados = {
  telefone:"5584999121111", nome:"Clara Silva", pedido:"abcdef1234", total:78.90, saldo:8,
  criacao:false, etapa:"entregue", origem:"site", anteriores:[],
};

test("o seletor de cliente busca por nome, apelido e telefone, com acentos e sinais literais", () => {
  const encontra = (termo,nome) => new RegExp(buscaChat(termo),"i").test(nome);
  assert.ok(encontra("Luis Felipe","Luís Felipe"));
  assert.ok(encontra("  LUÍS   FELIPE ","Luis Felipe"));
  assert.ok(encontra("conCEIcao","Conceição"));
  assert.ok(encontra("São João","SAO JOAO"));
  assert.ok(encontra("+55 (84) 99912-1111","5584999121111"));
  assert.ok(encontra("Cacá [A+B]","Caca [A+B]"));
  assert.ok(!encontra(".*","Qualquer cliente"));
  assert.ok(!encontra("Ana (1)","Ana 1"));
});

test("simulação de fluxo pausado preserva a origem do site e separa mensagens, cartão e aviso", () => {
  const r = simularFluxo(regra,dados,linha,equipe);
  assert.equal(r.gatilho,null);
  assert.deepEqual(r.acoes.map(a => [a.telefone,a.texto,a.cartao,a.bloqueio]),[
    [dados.telefone,"Oi, Clara! Faltam 2.",true,null],
    [equipe.telefone,"#abcdef12 de Clara",false,null],
    [null,"Pedido entregue",false,null],
  ]);
  assert.equal(regra.ativa,false);
  for (const c of [{origem:"whatsapp"},{etapa:"pronto"}])
    assert.ok(simularFluxo(regra,{...dados,...c},linha,equipe).acoes.every(a=>a.bloqueio));
  const criacao = {...regra,ao_criar:true,etapa:"novo"};
  assert.ok(simularFluxo(criacao,dados,linha,equipe).gatilho);
  assert.equal(simularFluxo(criacao,{...dados,criacao:true},linha,equipe).gatilho,null);
});

test("simulador aponta ações repetidas, colisão de telefones, linha ausente e legenda longa", () => {
  const anteriores = [{destino:"aviso",etapa:"entregue"},{destino:"cliente",etapa:"novo"}];
  const r = simularFluxo(regra,{...dados,anteriores},linha,{...equipe,telefone:"558499121111"});
  assert.equal(r.acoes[0].bloqueio,null);
  assert.match(r.acoes[1].bloqueio,/mesmo do cliente/);
  assert.match(r.acoes[2].bloqueio,/registrada/);
  assert.match(simularFluxo(regra,dados).acoes[0].bloqueio,/linha/);
  const longa = {...regra,mensagem:"x".repeat(950)+"{{fidelidade}}"};
  assert.match(simularFluxo(longa,dados,linha,equipe).acoes[0].bloqueio,/limite/);
});

test("remarketing exige revisão, confere o destinatário e só envia uma vez com a reserva do servidor", async () => {
  const alvo = {cliente_id:crypto.randomUUID(),telefone:"558499121111",faltam:4,revisao:crypto.randomUUID()};
  const envio = {chave:dados.telefone,referencia:crypto.randomUUID(),numeroId:linha.id,cliente:alvo.cliente_id,
    confirmado:true, motivo:"fidelidade",faltam:alvo.faltam,revisao:alvo.revisao,texto:" Oi, Clara! "};
  const id = crypto.randomUUID();
  const envios = [];
  let destino = equipe.telefone, reserva;
  const db = {
    from(tabela) {
      return {select(){return this;},eq(){return this;},maybeSingle(){return {data:tabela==="chat_numeros"?linha:alvo};}};
    },
    rpc(nome,args) {
      assert.equal(nome,"chat_registrar_abordagem");
      assert.equal(args.p_conversa,id);
      if (reserva) return {data:false};
      reserva=args.p_id;
      return {data:true};
    },
    functions:{invoke(rota,{body}) {
      assert.equal(rota,"chat-whatsapp");
      if (body.acao==="abrir") return {data:{id,telefone:destino}};
      envios.push(body);
      return {data:{id:body.id,estado:"incerta"}};
    }},
  };
  await supabaseContext.run(db,async()=>{
    for (const alteracao of [{confirmado:false},{texto:" "},{faltam:2},{telefone:alvo.telefone},{}])
      assert.ok((await enviarRemarketing({...envio,...alteracao})).erro);
    assert.equal(reserva,undefined);
    destino=alvo.telefone;
    assert.match((await enviarRemarketing({...envio,revisao:crypto.randomUUID()})).erro,/mudou/);
    assert.equal(reserva,undefined);
    assert.match((await enviarRemarketing(envio)).erro,/sem confirmação/);
    assert.ok((await enviarRemarketing(envio)).erro);
    assert.deepEqual(envios,[{acao:"enviar",numeroId:linha.id,conversaId:id,id:reserva,texto:"Oi, Clara!"}]);
  });
});


const criterios = {
  motivo:"interesse",ativa:true,horas_inativas:2,dias_historico:30,dias_recontato:7,
  max_faltam:null,usar_cliente:true,usar_agente:true,termos:[],mensagem:modeloPadrao("interesse"),revisao:crypto.randomUUID(),
};

test("os modelos personalizam nome, link e saldo e aceitam apenas campos do tipo escolhido", () => {
  for (const nome of [null,"Sem nome","5584999121111","{{cardapio}}"]) {
    assert.equal(mensagemRemarketing("Oi, {{nome}}!",{nome,faltam:null}),"Oi!");
  }
  const modelo = "Oi, {{nome}}! {{progresso}}. {{carimbos}}/10. Faltam {{faltam}}. {{cardapio}}";
  const texto = mensagemRemarketing(modelo,{nome:"Júlia Lima",faltam:3});
  assert.equal(texto,"Oi, Júlia! Faltam só 3 cookies. 7/10. Faltam 3. https://www.sigaseucookie.com.br/#cardapio");
  assert.match(mensagemRemarketing(modeloPadrao("fidelidade"),{nome:"João",faltam:1}),/Falta só 1 cookie para/);
  assert.equal(validarCriterios({...criterios,motivo:"fidelidade",mensagem:modelo,max_faltam:3,dias_historico:null}),undefined);
  for (const mensagem of [modelo,"{{nome}}","  ","Oi {{telefone}}","{{nome}","{{cardapio}}".repeat(25)]) {
    assert.ok(validarCriterios({...criterios,mensagem}));
  }
});

test("salvar altera só o tipo escolhido, detecta edições concorrentes e nunca chama o WhatsApp", async () => {
  const gravacoes = [];
  const db = {
    from(tabela) {
      assert.equal(tabela,"chat_remarketing_regras");
      const filtros = {};
      return {
        update(valores){gravacoes.push({filtros,valores});return this;},
        eq(k,v){filtros[k]=v;return this;},
        select(coluna){assert.equal(coluna,"revisao");return this;},
        maybeSingle(){return {data:gravacoes.length===1 ? {revisao:crypto.randomUUID()} : null};},
      };
    },
  };
  await supabaseContext.run(db,async()=>{
    for (const alteracao of [{horas_inativas:24,dias_historico:1},{horas_inativas:0},{dias_recontato:0},
      {usar_cliente:false,usar_agente:false},{termos:["a"]},{termos:Array(21).fill("Biscoito")},
      {motivo:"fidelidade"},{max_faltam:3},{motivo:"outro"},{automatico:true},{mensagem:"{{faltam}}"}]) {
      assert.ok((await salvarRegraRemarketing({...criterios,...alteracao})).erro);
    }
    assert.equal(gravacoes.length,0);
    const r = {...criterios,ativa:false,usar_cliente:false,usar_agente:false,termos:[" pistache ","pistache"]};
    assert.equal((await salvarRegraRemarketing(r)).erro,null);
    const {filtros,valores} = gravacoes[0];
    assert.deepEqual(filtros,{motivo:"interesse",revisao:r.revisao});
    assert.notEqual(valores.revisao,r.revisao);
    assert.equal(valores.ativa,false);
    assert.deepEqual(valores.termos,["pistache"]);
    assert.equal(valores.mensagem,null);
    assert.match((await salvarRegraRemarketing(r)).erro,/mudaram/);
  });
});
