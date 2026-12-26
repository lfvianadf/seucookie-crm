"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ArrowDown, Bell, GripVertical, Maximize, MessageCircle, Minus, Plus, ShoppingBag, Stamp, UsersRound, Workflow } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { ORIGEM_LABEL } from "@/lib/pedido-origem";
import { STATUS_LABEL } from "@/lib/pedido-status";
import type { NoFluxo, Regra } from "@/lib/types/chat";

export const blocos = {
  gatilho: { nome:"Quando acontecer", icone:ShoppingBag, tom:"bg-rosa/10 text-rosa" },
  cliente: { nome:"WhatsApp do cliente", icone:MessageCircle, tom:"bg-salvia-bg text-salvia-text" },
  equipe: { nome:"WhatsApp da equipe", icone:UsersRound, tom:"bg-berinjela-100 text-berinjela" },
  aviso: { nome:"Aviso no CRM", icone:Bell, tom:"bg-atencao-bg text-atencao-text" },
};

type Ponto = {x:number; y:number};
const largura = 244, altura = 146, margem = 24;
const limitar = (n:number, max:number) => Math.max(0,Math.min(max,Math.round(n)));
const acoes = ["cliente","equipe","aviso"] as const;
export type AcaoFluxo = typeof acoes[number];
export const campos = { cliente:"mensagem", equipe:"mensagem_interna", aviso:"aviso_interno" } as const;
export const evento = (regra:Regra) => regra.ao_criar ? "Pedido criado" : STATUS_LABEL[regra.etapa];

type Props = {
  dados:Regra; selecionar:(no:NoFluxo)=>void; selecionado:NoFluxo; adicionar:(acao:AcaoFluxo)=>void;
  alterar:(parcial:Partial<Regra>)=>void; linha?:string; destino?:string;
};

export function Quadro({dados,selecionar,selecionado,adicionar,alterar,linha,destino}:Props) {
  const area = useRef<HTMLDivElement>(null);
  const [tamanho,medir] = useState({x:810,y:580});
  const [zoom,ampliar] = useState(1);
  const arraste = useRef<{inicio:Ponto; origem:Ponto; no?:NoFluxo} | null>(null);
  const ativos = acoes.filter(a=>dados[campos[a]] != null);
  const opcoes = acoes.filter(a=>!ativos.includes(a));
  const nos:NoFluxo[] = ["gatilho",...ativos];
  const w = Math.max(606,tamanho.x), h = Math.max(tamanho.y,ativos.length*180+56);
  function posicao(no:NoFluxo):Ponto {
    const ponto = dados.posicoes?.[no];
    if (ponto && Number.isFinite(ponto.x) && Number.isFinite(ponto.y))
      return {x:limitar(ponto.x,1800),y:limitar(ponto.y,1400)};
    const meio = h/2-altura/2;
    return no === "gatilho" ? { x:Math.max(margem,w/2-largura-64), y:meio } :
      { x:Math.min(w-largura-margem,w/2+64), y:meio+(ativos.indexOf(no)-(ativos.length-1)/2)*180 };
  }
  const totalX = Math.max(w,...nos.map(no=>posicao(no).x+largura+margem));
  const totalY = Math.max(h,...nos.map(no=>posicao(no).y+altura+margem));
  const inicio = posicao("gatilho");
  useEffect(()=>{
    const el = area.current!;
    // As barras de rolagem mudam a área interna e faziam o quadro se redimensionar em ciclo.
    const observer = new ResizeObserver(([entrada])=>{
      const {inlineSize:x,blockSize:y} = entrada.borderBoxSize[0];
      if (x && y) medir({x:Math.floor(x),y:Math.floor(y)});
    });
    observer.observe(el,{box:"border-box"});
    return ()=>observer.disconnect();
  },[]);
  function mover(no:NoFluxo,x:number,y:number){
    alterar({posicoes:{...dados.posicoes,[no]:{x:limitar(x,1800),y:limitar(y,1400)}}});
  }
  function iniciar(e:PointerEvent<HTMLElement>,no?:NoFluxo){
    if (e.button!==0 || !area.current || (!no && (e.pointerType==="touch" || (e.target as HTMLElement).closest("button")))) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    arraste.current = {no, inicio:{x:e.clientX,y:e.clientY}, origem:no?posicao(no):{x:area.current.scrollLeft,y:area.current.scrollTop}};
  }
  function moverPonteiro(e:PointerEvent){
    const a=arraste.current;
    if (!a) return;
    const dx=e.clientX-a.inicio.x, dy=e.clientY-a.inicio.y;
    if (a.no) mover(a.no,a.origem.x+dx/zoom,a.origem.y+dy/zoom);
    else area.current?.scrollTo(a.origem.x-dx,a.origem.y-dy);
  }
  function cartao(no:NoFluxo,movel=false){
    const {icone:Icon,nome,tom}=blocos[no];
    const foco = no===selecionado;
    const rotulo = no==="gatilho" ? evento(dados) : no==="aviso" ? "Sino da equipe" : no==="equipe" ? destino || "Escolher destinatário" : linha || "Escolher linha";
    const detalhe = no==="gatilho" ? dados.origem ? "Origem · "+ORIGEM_LABEL[dados.origem] : "Todos os canais de venda"
      : no==="cliente" && dados.mensagem==="{{fidelidade}}" ? "Agradecimento e saldo atualizado" : dados[campos[no]] || "Escrever mensagem";
    return <div className={`relative rounded-2xl border bg-white shadow-[0_3px_12px_#3c243408] transition-[box-shadow,border-color] ${foco?"border-rosa ring-[3px] ring-rosa/10":"border-border-strong hover:border-neutro-400"}`}>
      <button type="button" aria-pressed={foco} onClick={()=>selecionar(no)} aria-label={"Editar " + nome}
        className="flex h-full w-full min-w-0 cursor-pointer flex-col items-start rounded-2xl p-4 text-left" style={{height:altura-2}}>
        <span className="flex items-center gap-2 text-[12px] font-semibold text-neutro-700">
          <span className={`grid size-8 shrink-0 place-items-center rounded-[10px] ${tom}`}><Icon className="size-4" /></span>{nome}
        </span>
        <strong className="mt-3 block w-full truncate text-base font-semibold tracking-tight">{rotulo}</strong>
        <span className={`mt-1 w-full text-[13px] leading-[1.15rem] wrap-anywhere text-neutro-500 ${no==="cliente" && dados.cartao?"truncate":"line-clamp-2"}`}>{detalhe}</span>
        {no==="cliente" && dados.cartao && <span className="mt-auto inline-flex items-center gap-1.5 text-xs font-medium text-salvia-text">
          <Stamp className="size-3.5"/> Cartão fidelidade</span>}
      </button>
      {!movel && <>
        <button type="button" data-dica="Arraste ou use as setas" aria-label={"Mover " + nome} onPointerDown={e=>iniciar(e,no)}
          onKeyDown={e=>{
            const s=e.shiftKey?30:8,p=posicao(no);
            const d:Record<string,number[]>={ArrowUp:[0,-s],ArrowDown:[0,s],ArrowLeft:[-s,0],ArrowRight:[s,0]};
            if (!d[e.key]) return;
            e.preventDefault();mover(no,p.x+d[e.key][0],p.y+d[e.key][1]);
          }} className="absolute top-3 right-1 grid size-9 touch-none cursor-grab place-items-center rounded-lg text-neutro-400 hover:text-berinjela active:cursor-grabbing">
          <GripVertical className="size-4" />
        </button>
        <span aria-hidden className={`absolute top-1/2 size-3 -translate-y-1/2 rounded-full border-2 border-white ${no==="gatilho"?"-right-1.5 bg-rosa":"-left-1.5 bg-neutro-400"}`}/>
      </>}
    </div>;
  }
  return <section aria-label="Quadro da automação" className="flex min-w-0 flex-col bg-neutro-50">
    <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border bg-white px-4 py-2">
      <span className="inline-flex items-center gap-2 text-sm font-semibold"><Workflow className="size-[17px]"/> Fluxo</span>
      <div className="hidden items-center gap-0.5 lg:flex">
        <IconButton aria-label="Diminuir zoom" onClick={()=>ampliar(n=>+(n-.1).toFixed(1))} disabled={zoom<=.6}><Minus/></IconButton>
        <span className="w-12 text-center text-xs font-medium tabular-nums">{Math.round(zoom*100)}%</span>
        <IconButton aria-label="Aumentar zoom" onClick={()=>ampliar(n=>+(n+.1).toFixed(1))} disabled={zoom>=1.6}><Plus/></IconButton>
        <span className="mx-1 h-5 w-px bg-border-strong"/>
        <IconButton aria-label="Organizar blocos" onClick={()=>{
          if (Object.keys(dados.posicoes ?? {}).length) alterar({posicoes:{}});
          ampliar(1);area.current?.scrollTo(0,0);
        }}><Maximize/></IconButton>
      </div>
      <span className="text-xs text-neutro-500 lg:hidden">Toque em um bloco para editar</span>
    </div>
    <div className="relative flex flex-1 flex-col bg-[radial-gradient(var(--neutro-300)_0.9px,transparent_1px)] bg-size-[19px_19px]">
      <div ref={area} onPointerDown={e=>iniciar(e)} onPointerMove={moverPonteiro}
        onLostPointerCapture={()=>{arraste.current=null;}} onPointerCancel={()=>{arraste.current=null;}}
        className="absolute inset-0 hidden cursor-grab overflow-auto overscroll-contain select-none active:cursor-grabbing lg:block">
        <div className="relative mx-auto overflow-hidden" style={{
          width:zoom===1 && totalX===tamanho.x ? "100%" : totalX*zoom,
          height:zoom===1 && totalY===tamanho.y ? "100%" : totalY*zoom,
          marginTop:Math.max(0,(tamanho.y-totalY*zoom)/2),
        }}>
          <div style={{width:totalX,height:totalY,transform:`scale(${zoom})`,transformOrigin:"top left"}}>
            <svg aria-hidden width={totalX} height={totalY} className="pointer-events-none absolute inset-0">
              {ativos.map(no=>{
                const p=posicao(no),x=inicio.x+largura,y=inicio.y+altura/2,fim=p.y+altura/2;
                const curva=Math.max(42,Math.abs(p.x-x)/2);
                return <path key={no} d={`M ${x} ${y} C ${x+curva} ${y} ${p.x-curva} ${fim} ${p.x} ${fim}`}
                  stroke={selecionado===no?"var(--rosa)":"var(--neutro-400)"} fill="none" strokeWidth={1.8}/>;
              })}
            </svg>
            {nos.map(no=><div key={no} className="absolute" style={{left:posicao(no).x,top:posicao(no).y,width:largura}}>{cartao(no)}</div>)}
          </div>
        </div>
      </div>
      <div className="grid gap-1 p-4 sm:mx-auto sm:w-full sm:max-w-md lg:hidden">
        {nos.map(no=><div key={no}>{no!=="gatilho" && <ArrowDown aria-hidden className="mx-auto mb-1 size-5 text-neutro-400" />}{cartao(no,true)}</div>)}
      </div>
    </div>
    <div className="flex min-h-16 flex-wrap items-center gap-2 border-t border-border bg-white px-4 py-2.5">
      {opcoes.length ? <>
        <span className="mr-1 text-xs font-medium text-neutro-500">Adicionar</span>
        {opcoes.map(no=><button key={no} type="button" onClick={()=>adicionar(no)} className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-neutro-300 px-2.5 text-xs font-semibold transition-colors hover:border-rosa hover:text-rosa">
          <Plus className="size-3.5"/> {blocos[no].nome}</button>)}
      </> : <span className="text-xs text-neutro-500">As três ações usam o mesmo gatilho. Cada uma é executada uma vez por pedido e etapa.</span>}
    </div>
  </section>;
}
