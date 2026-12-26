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
const { enviarRemarketing } = await import("../src/lib/actions/remarketing.ts");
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
  const alvo = {cliente_id:crypto.randomUUID(),telefone:"558499121111",faltam:1};
  const envio = {chave:dados.telefone,referencia:crypto.randomUUID(),numeroId:linha.id,cliente:alvo.cliente_id,
    confirmado:true, motivo:"fidelidade",faltam:1,texto:" Oi, Clara! "};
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
    assert.match((await enviarRemarketing(envio)).erro,/sem confirmação/);
    assert.ok((await enviarRemarketing(envio)).erro);
    assert.deepEqual(envios,[{acao:"enviar",numeroId:linha.id,conversaId:id,id:reserva,texto:"Oi, Clara!"}]);
  });
});
