"use client";

import Image from "next/image";
import Link from "next/link";
import { Trash2, UsersRound } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { CAMPOS, CAMPOS_INTERNOS, montarMensagem } from "@/lib/automacoes";
import { exibirTelefone } from "@/lib/chat";
import { cartaoFidelidadeSvg } from "@/lib/cartao-svg";
import { calcularFidelidade } from "@/lib/fidelidade";
import { ORIGEM_LABEL } from "@/lib/pedido-origem";
import { STATUS_LABEL, STATUS_ORDEM } from "@/lib/pedido-status";
import type { DestinoInterno, NoFluxo, Numero, Regra } from "@/lib/types/chat";
import { blocos, campos, evento } from "./quadro";

const cartao = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(cartaoFidelidadeSvg("Ana", calcularFidelidade(7)));
type Props = {
  numeros:Numero[]; destinos:DestinoInterno[]; dados:Regra; no:NoFluxo;
  alterar:(mudancas:Partial<Regra>)=>void; remover:()=>void; gerenciar:()=>void;
};

export function Painel({numeros,destinos,dados,no,alterar,remover,gerenciar}:Props) {
  const {nome,icone:Icon,tom}=blocos[no];
  const campo = no==="gatilho"?null:campos[no];
  const mensagem = campo ? dados[campo] ?? "" : "";
  const previa = montarMensagem({ ...dados, mensagem, pedido:"a27fd8b4",total:39.9,nome:"Ana",saldo:7 });
  const interno = no!=="cliente";
  const numero = numeros.find(n => n.id===dados.numero_id);
  function inserir(chave:string) {
    const el = document.getElementById("mensagem-fluxo");
    if (!campo || !(el instanceof HTMLTextAreaElement)) return;
    const inicio=el.selectionStart,fim=el.selectionEnd,valor=`{{${chave}}}`;
    const nova=mensagem.slice(0,inicio) + valor + mensagem.slice(fim);
    if (nova.length>1000) return;
    alterar({[campo]:nova});
    el.focus();
    requestAnimationFrame(()=>el.setSelectionRange(inicio+valor.length,inicio+valor.length));
  }
  return <section aria-label="Editar bloco" className="min-w-0 overflow-y-auto border-t border-border bg-white lg:border-t-0 lg:border-l">
    <div className="flex min-h-16 items-center gap-2.5 border-b border-border px-4 py-2">
      <span className={`grid size-8 shrink-0 place-items-center rounded-[10px] ${tom}`}><Icon className="size-[17px]" /></span>
      <h2 className="text-[15px] font-semibold">{nome}</h2>
      {campo && <IconButton className="ml-auto" tone="destructive" aria-label="Remover ação" onClick={remover}><Trash2/></IconButton>}
    </div>
    <div className="space-y-4 p-4 sm:p-5">
      {no==="gatilho" ? <>
        <div><Label htmlFor="nome-regra">Nome da automação</Label>
          <Input id="nome-regra" value={dados.nome} maxLength={80} onChange={e=>alterar({nome:e.target.value})} placeholder="Ex. Avisar sobre retirada" />
        </div>
        <div><Label htmlFor="etapa">Quando executar</Label>
          <Select id="etapa" value={dados.ao_criar?"criado":dados.etapa} onChange={e=>alterar(e.target.value==="criado"
            ? {ao_criar:true,etapa:"novo"} : {ao_criar:false,etapa:e.target.value as Regra["etapa"]})}>
            <option value="criado">Cliente fez uma compra</option>
            <optgroup label="Pedido entrou na etapa">
              {STATUS_ORDEM.map(s=><option value={s} key={s}>{STATUS_LABEL[s]}</option>)}
            </optgroup>
          </Select>
        </div>
        <div><Label htmlFor="origem">Origem do pedido</Label>
          <Select id="origem" value={dados.origem??""} onChange={e=>alterar({origem:(e.target.value||null) as Regra["origem"]})}>
            <option value="">Todas as origens</option>
            {Object.entries(ORIGEM_LABEL).map(([id,titulo])=><option key={id} value={id}>{titulo}</option>)}
          </Select>
        </div>
        <div className="border-t border-border pt-4 text-sm leading-relaxed">
          <p className="font-semibold">{evento(dados)}</p>
          <p className="mt-1 text-neutro-500">{dados.ao_criar?"Vale para novas compras de varejo, em qualquer etapa inicial.":"A ação ocorre na primeira entrada do pedido nessa etapa."} A ativação vale para os próximos eventos.</p>
          {(!dados.origem || dados.origem==="site") && <p className="mt-3 text-neutro-500">As compras do site mantêm a origem Site quando o atendimento continua pelo WhatsApp.</p>}
        </div>
      </> : campo && <>
        {no!=="aviso" && <div>
          <Label htmlFor="linha">Enviar pela linha</Label>
          <Select id="linha" value={dados.numero_id??""} onChange={e=>alterar({numero_id:e.target.value||null})}>
            <option value="">Escolher uma linha</option>
            {numeros.map(n=><option key={n.id} value={n.id}>{n.nome} · {n.estado==="conectado" && n.telefone?exibirTelefone(n.telefone):n.estado}</option>)}
          </Select>
          {numero?.estado!=="conectado" ? <Link href="/configuracoes?aba=whatsapp" className="mt-1.5 inline-block text-xs font-medium underline">Conectar WhatsApp</Link>
            : dados.mensagem!=null && dados.mensagem_interna!=null && <p className="mt-1.5 text-xs text-neutro-500">Mesma linha para cliente e equipe.</p>}
        </div>}
        {no==="equipe" && <div><Label htmlFor="destino">Destinatário da equipe</Label>
          <div className="flex gap-1">
            <Select id="destino" value={dados.destino_id??""} onChange={e=>alterar({destino_id:e.target.value||null})}>
              <option value="">Escolher destinatário</option>
              {destinos.map(d=><option key={d.id} value={d.id}>{d.nome} · {exibirTelefone(d.telefone)}</option>)}
            </Select>
            <IconButton size="toque" tone="secondary" aria-label="Gerenciar números da equipe" onClick={gerenciar}><UsersRound/></IconButton>
          </div>
        </div>}
        {no==="aviso" && <p className="text-sm leading-relaxed text-neutro-500">Só a equipe recebe este aviso no sino do CRM, com um atalho para o pedido.</p>}
        <div>
          <Label htmlFor="mensagem-fluxo">{no==="cliente"?"Mensagem ao cliente":no==="aviso"?"Texto do aviso":"Mensagem interna"}</Label>
          <Textarea id="mensagem-fluxo" rows={3} maxLength={1000} value={mensagem} placeholder="Escreva sua mensagem…"
            onChange={e=>alterar({[campo]:e.target.value})}/>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {(interno?CAMPOS_INTERNOS:CAMPOS).map(c=><button key={c} type="button" onClick={()=>inserir(c)}
              className="min-h-8 cursor-pointer rounded-lg bg-berinjela-50 px-2 text-xs font-medium hover:bg-berinjela-100 hover:text-rosa"
              data-dica={c==="fidelidade"?"Inserir agradecimento com o saldo do cartão":"Inserir "+c}>{c==="fidelidade"?"texto de fidelidade":c}</button>)}
          </div>
        </div>
        {no==="cliente" && <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm font-medium">
          <input type="checkbox" className="size-5 shrink-0 accent-berinjela" checked={dados.cartao} onChange={e=>alterar({cartao:e.target.checked})}/>Anexar cartão fidelidade</label>}
        <div className="space-y-3 border-t border-border pt-4">
          <p className="text-xs font-semibold text-neutro-500">Prévia com dados de exemplo</p>
          <div className={`space-y-3 rounded-xl p-3.5 ${interno?"bg-berinjela-50":"bg-salvia-bg"}`}>
            {no==="cliente" && dados.cartao && <Image unoptimized width={180} height={124} alt="Cartão fidelidade com sete carimbos" className="rounded-lg shadow-sm" src={cartao}/>}
            <p className="text-[13px] leading-relaxed whitespace-pre-wrap wrap-anywhere">{previa||"A mensagem aparecerá aqui."}</p>
          </div>
        </div>
      </>}
    </div>
  </section>;
}
