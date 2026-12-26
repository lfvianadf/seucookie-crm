"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ClipboardList, FlaskConical, History, MessagesSquare, Pause, Pencil, Play, Plus, RefreshCw, Save, Send, Trash2, Undo2 } from "lucide-react";
import { Confirmacao, type Acao } from "./confirmacao";
import { Modal } from "./modal";
import { IconButton, IconLink } from "./ui/icon-button";
import { Select } from "./ui/field";
import { PageHeader } from "./ui/page-header";
import { Badge, BadgeDot, type BadgeTone } from "./ui/badge";
import { useToast } from "./ui/toast";
import { Destinos } from "./automacoes/destinos";
import { Painel } from "./automacoes/painel";
import { Quadro, campos, evento, type AcaoFluxo } from "./automacoes/quadro";
import { ativarAutomacao, excluirAutomacao, repetirDisparo, salvarAutomacao } from "@/lib/actions/automacoes";
import { validarRegra } from "@/lib/automacoes";
import { STATUS_LABEL } from "@/lib/pedido-status";
import { diaChat, horarioChat } from "@/lib/chat";
import type { Automacao, DestinoInterno, Disparo, NoFluxo, Numero, Regra } from "@/lib/types/chat";

const Simulador = dynamic(() => import("./automacoes/simulador"), { ssr:false });

const situacao: Record<Disparo["estado"], [string, BadgeTone]> = {
  pendente: ["Na fila", "atencao"], processando: ["Enviando", "atencao"], enviado: ["Enviado", "salvia"],
  falhou: ["Falhou", "erro"], ignorado: ["Ignorado", "neutral"], incerto: ["Conferir no WhatsApp", "atencao"],
};

type Props = { regras:Automacao[]; numeros:Numero[]; destinos:DestinoInterno[]; gerencia:boolean; disparos:Disparo[] };

function editar(r?:Automacao):Regra {
  return r ? {
    nome:r.nome, etapa:r.etapa, ao_criar:r.ao_criar, origem:r.origem, ativa:r.ativa,
    numero_id:r.numero_id, mensagem:r.mensagem, cartao:r.cartao, aviso_interno:r.aviso_interno,
    mensagem_interna:r.mensagem_interna,destino_id:r.destino_id,posicoes:r.posicoes,
  } : {
    nome:"", etapa:"novo", ao_criar:true, origem:null, ativa:false, numero_id:null,
    mensagem:null, cartao:false, aviso_interno:null, mensagem_interna:null, destino_id:null,
  };
}

export function Automacoes({regras,numeros,destinos,gerencia,disparos}:Props) {
  const router = useRouter();
  const toast = useToast();
  const [acao,pedirConfirmacao]=useState<Acao|null>(null);
  const [original,definir]=useState<Automacao|undefined>(regras[0]);
  const [dados,atualizar]=useState(()=>editar(original));
  const [no,selecionar]=useState<NoFluxo>(original?.mensagem?"cliente":"gatilho");
  const [ocupado,setOcupado]=useState("");
  const [simulando,simular]=useState(false);
  const [historico,setHistorico]=useState(false);
  const [equipe,gerenciar]=useState(false);
  const [erro,avisar]=useState("");
  const painel=useRef<HTMLDivElement>(null);
  const quadro=useRef<HTMLDivElement>(null);
  const linha=numeros.find(n=>n.id===dados.numero_id);
  const destino=destinos.find(d=>d.id===dados.destino_id);
  const alterado=JSON.stringify(dados)!==JSON.stringify(editar(original));
  const conectado=linha?.estado==="conectado";
  const precisaLinha=dados.mensagem!=null || dados.mensagem_interna!=null;
  const pendentes = disparos.some((d) => d.estado === "pendente" || d.estado === "processando");
  useEffect(() => {
    if (!historico || !pendentes) return;
    const timer = setInterval(() => { if (!document.hidden) router.refresh(); }, 10000);
    return () => clearInterval(timer);
  }, [historico, pendentes, router]);

  async function executar(id: string, acao: () => Promise<string>) {
    setOcupado(id);
    try {
      toast(await acao());
    } catch {
      toast("Não foi possível concluir. Atualize a página e confira o histórico.", "error");
    } finally { setOcupado(""); }
  }

  function abrir(regra?:Automacao) {
    definir(regra); atualizar(editar(regra));avisar("");
    selecionar(regra?.mensagem?"cliente":"gatilho");
  }
  function trocar(regra?:Automacao) {
    if (!alterado) return abrir(regra);
    pedirConfirmacao({titulo:"Descartar alterações?",botao:"Descartar",destrutiva:true,
      texto:"As edições deste fluxo ainda não foram salvas.",confirmar:()=>abrir(regra)});
  }
  function editarNo(proximo:NoFluxo) {
    selecionar(proximo);avisar("");
    if (window.innerWidth<1024) requestAnimationFrame(()=>painel.current?.scrollIntoView({block:"start"}));
  }
  function alterar(parcial:Partial<Regra>){
    atualizar(anterior=>({...anterior,...parcial}));avisar("");
  }
  function adicionar(tipo:AcaoFluxo) {
    const padroes = {
      cliente:"Oi, {{nome}}! Temos uma atualização do seu pedido {{pedido}}. {{etapa}}.",
      equipe:"Pedido {{pedido}} de {{nome}} · {{etapa}} · {{total}}",
      aviso:"Conferir pedido {{pedido}} de {{nome}} · {{total}}",
    };
    alterar({[campos[tipo]]:padroes[tipo],posicoes:dados.posicoes?.gatilho?{gatilho:dados.posicoes.gatilho}:{},
      ...(tipo!=="aviso"&&!dados.numero_id && {numero_id:numeros.find(n=>n.estado==="conectado")?.id??null})});
    editarNo(tipo);
  }
  function remover(){
    if (no==="gatilho") return;
    alterar({[campos[no]]:null,posicoes:dados.posicoes?.gatilho?{gatilho:dados.posicoes.gatilho}:{},...(no==="cliente" && {cartao:false}),...(no==="equipe" && {destino_id:null})});
    editarNo("gatilho");
  }
  function salvar() {
    const envio = {...dados,nome:dados.nome.trim(),numero_id:precisaLinha?dados.numero_id:null};
    const falha=validarRegra(envio);
    if (falha || (envio.ativa && precisaLinha && !conectado)) {
      if (!envio.nome) editarNo("gatilho");
      avisar(falha || "Selecione uma linha conectada.");return;
    }
    const confirmar=()=>void executar("salvar",async()=>{
      const salvo=await salvarAutomacao(envio,original?.id);
      definir(salvo);atualizar(editar(salvo));avisar("");
      return salvo.ativa?"Alterações publicadas.":"Automação salva e pausada.";
    });
    if (envio.ativa) pedirConfirmacao({titulo:"Atualizar automação ativa?",texto:descrever(),botao:"Salvar e manter ativa",confirmar});
    else confirmar();
  }
  function descrever(){
    return [evento(dados)+".",
      dados.mensagem!=null && "O cliente receberá uma mensagem pela linha "+linha?.nome+(dados.cartao?" com o cartão fidelidade.":"."),
      dados.mensagem_interna!=null && "A equipe receberá uma mensagem em "+destino?.nome+".",
      dados.aviso_interno!=null && "Um aviso aparecerá no sino do CRM.",
      "Somente em pedidos que entrarem no fluxo a partir de agora."].filter(Boolean).join(" ");
  }
  function alternar() {
    if (!original) return;
    const falha=validarRegra({...dados,ativa:true});
    if (!original.ativa && (falha || (precisaLinha&&!conectado))) {
      editarNo(dados.mensagem_interna!=null && !destino?"equipe":dados.mensagem!=null?"cliente":"equipe");
      avisar(falha||"Selecione uma linha conectada.");return;
    }
    const confirmar=()=>void executar("ativar",async()=>{
      const salvo=await ativarAutomacao(original.id,!original.ativa);
      definir(salvo);alterar({ativa:salvo.ativa});
      return salvo.ativa?"Automação ativada.":"Automação pausada.";
    });
    if (original.ativa) confirmar();
    else pedirConfirmacao({titulo:"Ativar automação?",botao:"Ativar automação",texto:descrever(),confirmar});
  }
  function excluir(){
    if (!original) return;
    pedirConfirmacao({titulo:"Excluir automação?",botao:"Excluir automação",destrutiva:true,
      texto:`A automação “${original.nome}” será excluída. O histórico de envios será preservado.`,
      confirmar:()=>void executar("excluir",async()=>{
        await excluirAutomacao(original.id);
        abrir(regras.find(r=>r.id!==original.id));return "Automação excluída.";
      })});
  }
  return <div className="mx-auto max-w-[100rem]">
    <PageHeader title="Automações" action={<>
      <IconLink aria-label="Ver pedidos" href="/pedidos" tone="secondary" size="toque"><ClipboardList/></IconLink>
      <IconButton tone="secondary" size="toque" aria-label="Histórico de envios" onClick={()=>setHistorico(true)}><History/></IconButton>
      <IconButton tone="primary" size="toque" aria-label="Nova automação" onClick={()=>{ trocar(); if (!alterado) editarNo("gatilho"); }} disabled={!!ocupado}><Plus/></IconButton>
    </>}/>
    <div ref={quadro} className="scroll-mt-20 overflow-hidden rounded-[1.25rem] border border-border-strong bg-white">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-border p-3 sm:px-4">
        <div className="flex min-w-0 flex-1 basis-full items-center gap-1 sm:basis-56 sm:max-w-sm">
          <Select aria-label="Escolher automação" className="truncate font-medium" value={original?.id??""} disabled={!!ocupado}
            onChange={e=>trocar(regras.find(r=>r.id===e.target.value))}>
            {!original && <option value="">{dados.nome || "Nova automação"}</option>}
            {regras.map(r=><option key={r.id} value={r.id}>{r.nome}</option>)}
          </Select>
          <IconButton aria-label="Editar nome e gatilho" onClick={()=>editarNo("gatilho")}><Pencil/></IconButton>
        </div>
        <Badge tone={dados.ativa?"salvia":"neutral"}><BadgeDot tone={dados.ativa?"salvia":"neutral"}/>{dados.ativa?"Ativa":original?"Pausada":"Rascunho"}</Badge>
        <div className="ml-auto flex items-center gap-1">
          {alterado && <><span role="status" className="mr-1 hidden text-xs text-atencao-text sm:block">Alterações não salvas</span>
            <IconButton disabled={!!ocupado} aria-label="Desfazer alterações" onClick={()=>trocar(original)}><Undo2/></IconButton></>}
          <IconButton tone="secondary" size="toque" aria-label="Simular fluxo" aria-haspopup="dialog" disabled={!!ocupado} onClick={()=>simular(true)}><FlaskConical/></IconButton>
          {original && <>
            <IconButton tone="destructive" disabled={!!ocupado||original.ativa} aria-label="Excluir automação" loading={ocupado==="excluir"}
              title={original.ativa?"Pause para excluir":undefined} onClick={excluir}><Trash2/></IconButton>
            <IconButton tone="secondary" size="toque" aria-label={dados.ativa?"Pausar automação":"Ativar automação"} loading={ocupado==="ativar"}
              title={alterado&&!dados.ativa?"Salve antes de ativar":undefined} disabled={!!ocupado||(alterado&&!dados.ativa)} onClick={alternar}>
              {dados.ativa?<Pause/>:<Play/>}
            </IconButton>
          </>}
          <IconButton size="toque" tone="primary" aria-label="Salvar automação" onClick={salvar} loading={ocupado==="salvar"} disabled={!!ocupado||!alterado}><Save/></IconButton>
        </div>
      </div>
      {erro && <p className="bg-erro-bg px-5 py-3 text-sm text-erro-text" role="alert">{erro}</p>}
      <div inert={!!ocupado} className="grid min-w-0 lg:h-[clamp(32rem,calc(100dvh-13rem),58rem)] lg:grid-cols-[minmax(0,1fr)_minmax(20rem,28%)] lg:grid-rows-[minmax(0,1fr)]">
        <Quadro key={original?.id??"nova"} dados={dados} alterar={alterar} selecionar={editarNo} selecionado={no}
          linha={linha?.nome} destino={destino?.nome} adicionar={adicionar}/>
        <div ref={painel} className="grid min-w-0 scroll-mt-[4.5rem] lg:min-h-0 lg:grid-rows-[minmax(0,1fr)]">
          <Painel key={no} dados={dados} no={no} numeros={numeros} destinos={destinos} alterar={alterar} remover={remover} gerenciar={()=>gerenciar(true)}/>
          <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2 lg:hidden">
            <button type="button" onClick={()=>quadro.current?.scrollIntoView()} className="min-h-11 cursor-pointer text-sm font-semibold">Voltar ao fluxo</button>
            {erro && <p className="text-xs text-erro-text">{erro}</p>}
            <IconButton size="toque" tone="primary" aria-label="Salvar edições" onClick={salvar} disabled={!alterado}><Save/></IconButton>
          </div>
        </div>
      </div>
    </div>
    {simulando && <Simulador regra={dados} id={original?.id} linha={linha} destino={destino} fechar={()=>simular(false)}/>}
    {equipe && <Destinos lista={destinos} gerencia={gerencia} fechar={()=>gerenciar(false)} selecionar={id=>alterar({destino_id:id})}/>}
    <Modal open={historico} onClose={()=>setHistorico(false)} title="Histórico de envios" maxWidth="max-w-3xl">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Últimos 50 envios de WhatsApp</h2>
            <IconButton size="toque" aria-label="Atualizar histórico" onClick={() => router.refresh()}><RefreshCw className="size-4" /></IconButton>
          </div>
          <div className="divide-y divide-border rounded-[1.25rem] border border-border bg-white shadow-sm">
            {!disparos.length && <p className="p-8 text-center text-sm text-neutro-500">Nenhum envio automático registrado.</p>}
            {disparos.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 flex-1 basis-52">
                  <p className="text-sm font-semibold [overflow-wrap:anywhere]">{d.nome}</p>
                  <p className="mt-1 text-xs text-neutro-500">{d.destino==="equipe"?"Equipe":"Cliente"} · #{d.pedido_id.slice(0,8)} · {STATUS_LABEL[d.etapa]} · {diaChat(d.criado_em)} às {horarioChat(d.criado_em)}</p>
                  {d.erro && <p className="mt-2 text-xs text-neutro-700">{d.erro}</p>}
                </div>
                <Badge tone={situacao[d.estado][1]}>{situacao[d.estado][0]}</Badge>
                {d.conversa_id && <IconLink href={`/chat?conversa=${d.conversa_id}`} aria-label="Ver conversa"><MessagesSquare/></IconLink>}
                {(d.estado === "falhou" || d.estado === "pendente") && <IconButton aria-label="Tentar envio" tone="secondary" disabled={!!ocupado} loading={ocupado === d.id}
                  onClick={() => pedirConfirmacao({
                    titulo: "Tentar o envio agora?", botao: "Tentar envio",
                    texto: `A mensagem de “${d.nome}” será enviada pelo WhatsApp para o pedido #${d.pedido_id.slice(0, 8)}.`,
                    confirmar: () => void executar(d.id, async () => {
                      const retorno = await repetirDisparo(d.id);
                      if (retorno.erro) throw new Error(retorno.erro);
                      return situacao[retorno.estado][0];
                    }),
                  })}><Send/></IconButton>}
              </div>
            ))}
          </div>

    </Modal>
    {acao && <Confirmacao acao={acao} fechar={()=>pedirConfirmacao(null)}/>}
  </div>;
}
