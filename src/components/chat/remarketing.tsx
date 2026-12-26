"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CircleHelp, History, Megaphone, MessagesSquare, MessageSquarePlus, Pause, Play, RefreshCw, Search, Send, ShoppingBag, SlidersHorizontal, Stamp } from "lucide-react";
import { enviarRemarketing } from "@/lib/actions/remarketing";
import { diaChat, exibirTelefone, horarioChat } from "@/lib/chat";
import { textoParaBusca } from "@/lib/formatacao";
import { mensagemRemarketing, modeloPadrao, nomesMotivos } from "@/lib/remarketing";
import { createClient } from "@/lib/supabase/client";
import { todas } from "@/lib/supabase/todas";
import { normalizarTelefone } from "@/lib/telefone";
import type { Abordagem, Numero, Oportunidade, RegraRemarketing } from "@/lib/types/chat";
import { nomeContato } from "../../../supabase/functions/chat-whatsapp/whatsapp";
import { RegrasRemarketing } from "./regras-remarketing";
import { Confirmacao, type Acao } from "../confirmacao";
import { Modal } from "../modal";
import { Avatar } from "../ui/avatar";
import { Badge } from "../ui/badge";
import { Busca } from "../ui/busca";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Label, Select, Textarea } from "../ui/field";
import { IconButton, IconLink } from "../ui/icon-button";
import { PageHeader } from "../ui/page-header";
import { SkeletonRow } from "../ui/skeleton";
import { useToast } from "../ui/toast";

const motivos = {
  compra: { nome: nomesMotivos.compra, icon: ShoppingBag, tom: "atencao" },
  interesse: { nome: nomesMotivos.interesse, icon: MessagesSquare, tom: "neutral" },
  fidelidade: { nome: nomesMotivos.fidelidade, icon: Stamp, tom: "salvia" },
} as const;

function detalhe(o: Oportunidade) {
  if (o.motivo === "compra") return "Pedido iniciado no Chat, sem compra registrada depois.";
  if (o.motivo === "interesse") return "Interesse identificado no Chat, sem nova compra.";
  return o.faltam === 1 ? "Falta 1 cookie para fechar o cartão." : "Faltam "+o.faltam+" cookies para fechar o cartão.";
}

function Revisar({ alvo, modelo, linhas, fechar, concluir }: {
  alvo: Oportunidade; modelo: string; linhas: Numero[]; fechar: () => void; concluir: (erro: string | null) => void;
}) {
  const [numeroId, selecionar] = useState(linhas.find(n => n.id === alvo.numero_id)?.id ?? (linhas.length === 1 ? linhas[0].id : ""));
  const [texto, editar] = useState(() => mensagemRemarketing(modelo,alvo));
  const [confirmado, confirmar] = useState(false);
  const [ocupado, enviando] = useState(false);
  const bloqueado = useRef(false);
  const valido = confirmado && numeroId && texto.trim() && texto.length <= 1000;
  async function enviar() {
    if (bloqueado.current || !valido) return;
    bloqueado.current = true;
    enviando(true);
    try {
      const { erro } = await enviarRemarketing({
        confirmado:true, numeroId, chave:alvo.chave, referencia:alvo.referencia, revisao:alvo.revisao,
        motivo:alvo.motivo, cliente:alvo.cliente_id, faltam:alvo.faltam, texto,
      });
      concluir(erro);
    } catch { concluir("Envio sem confirmação. Confira o Chat antes de repetir."); }
  }
  return <Modal open title="Revisar mensagem" onClose={() => { if (!ocupado) fechar(); }}>
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Avatar nome={alvo.nome || exibirTelefone(alvo.telefone)} />
        <div className="min-w-0">
          <p className="font-semibold wrap-anywhere">{alvo.nome || exibirTelefone(alvo.telefone)}</p>
          <p className="mt-1 text-[13px] text-neutro-500">{alvo.nome && exibirTelefone(alvo.telefone)+" · "}{motivos[alvo.motivo].nome}</p>
        </div>
      </div>
      {linhas.length ? <div>
        <Label htmlFor="rem-linha">Enviar pela linha</Label>
        <Select id="rem-linha" value={numeroId} disabled={ocupado} onChange={e => { selecionar(e.target.value); confirmar(false); }}>
          <option value="">Escolher WhatsApp</option>
          {linhas.map(n => <option key={n.id} value={n.id}>{n.nome}{n.telefone && " · "+exibirTelefone(n.telefone)}</option>)}
        </Select>
      </div> : <p role="alert" className="text-sm text-atencao-text">Para enviar, <Link className="underline" href="/configuracoes?aba=whatsapp">conecte um WhatsApp</Link> nas configurações.</p>}
      <div>
        <Label htmlFor="rem-texto">Mensagem para o cliente</Label>
        <Textarea id="rem-texto" rows={7} maxLength={1000} value={texto} disabled={ocupado}
          className="leading-relaxed" onChange={e => { editar(e.target.value); confirmar(false); }} />
        <p className="mt-1 text-right text-xs text-neutro-500 tabular-nums">{texto.length} / 1.000</p>
        {texto.length>1000 && <p role="alert" className="text-sm text-erro-text">Encurte a mensagem para até 1.000 caracteres.</p>}
      </div>
      <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed">
        <input className="mt-0.5 size-5 shrink-0 accent-berinjela" type="checkbox" disabled={ocupado || !numeroId || !texto.trim()}
          checked={confirmado} onChange={e => confirmar(e.target.checked)} />
        Conferi o número e tenho autorização para enviar esta mensagem.
      </label>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" disabled={ocupado} variant="ghost" onClick={fechar}>Cancelar</Button>
        <Button type="button" disabled={!valido} loading={ocupado} onClick={enviar}>
          {!ocupado && <Send className="size-4" />}{ocupado ? "Enviando…" : "Enviar pelo WhatsApp"}
        </Button>
      </div>
    </div>
  </Modal>;
}

async function carregar() {
  const db = createClient();
  const [oportunidades, historico, numeros, regras] = await Promise.all([
    todas(db.from("chat_oportunidades").select("*").order("atividade",{ascending:false}).order("chave")),
    todas(db.from("chat_remarketing_historico").select("*").order("abordado_em",{ascending:false,nullsFirst:false}).order("chave")),
    db.from("chat_numeros").select("id,nome,telefone,estado").eq("estado","conectado").order("nome").throwOnError(),
    db.from("chat_remarketing_regras").select("*").order("motivo").throwOnError(),
  ]);
  return { oportunidades, historico, linhas:numeros.data, regras:regras.data };
}

const abas = [
  { id:"sugestoes", nome:"Sugestões", icon:Megaphone },
  { id:"contatos", nome:"Últimos contatos", icon:History },
  { id:"pausados", nome:"Pausados", icon:Pause },
] as const;
const estados = { enviada:"Enviada", lida:"Lida", entregue:"Entregue", falhou:"Falhou", enviando:"Enviando", incerta:"Conferir no Chat", recebida:"Recebida" };
type Registro = Oportunidade | Abordagem;

function procurar(item: Registro, termo: string) {
  if (!termo || textoParaBusca(item.nome ?? "").includes(termo)) return true;
  const numero = normalizarTelefone(termo);
  return !!numero && /^[+\d\s().-]+$/.test(termo) && (item.telefone.includes(numero) || item.chave.includes(numero));
}

export function Remarketing() {
  const toast = useToast();
  const [dados, mostrar] = useState<Awaited<ReturnType<typeof carregar>>>();
  const [falha, falhar] = useState(false);
  const [revisao, atualizar] = useState(0);
  const [aba, abrir] = useState<typeof abas[number]["id"]>("sugestoes");
  const [filtro, filtrar] = useState<Oportunidade["motivo"] | "todos">("todos");
  const [busca, buscar] = useState("");
  const [alvo, escolher] = useState<{ contato: Oportunidade; modelo: string }>();
  const [editar, configurar] = useState<RegraRemarketing>();
  const [acao, avisar] = useState<Acao>();
  const [erro, informar] = useState("");
  const [ajuda, explicar] = useState(false);
  const recarregar = () => atualizar(n => n+1);
  useEffect(() => {
    let atual = true;
    carregar().then(r => {
      if (atual) { mostrar(r); falhar(false); }
    }).catch(() => { if (atual) falhar(true); });
    return () => { atual = false; };
  }, [revisao]);

  function pausar(item: Registro, pausado: boolean) {
    avisar({
      titulo: pausado ? "Pausar sugestões para este número?" : "Permitir sugestões de novo?",
      texto: exibirTelefone(item.telefone) + (pausado ? " ficará fora do remarketing em todas as linhas. O Chat continua disponível." :
        " poderá aparecer nas sugestões quando cumprir os critérios. Nenhuma mensagem será enviada."),
      botao: pausado ? "Pausar sugestões" : "Retomar sugestões",
      confirmar: async () => {
        const { error } = await createClient().from("chat_remarketing").upsert({ telefone:item.chave, pausado },{ onConflict:"telefone" });
        if (error) return toast("Não foi possível atualizar este contato.","error");
        toast(pausado ? "Sugestões pausadas para este número." : "Sugestões permitidas.");
        recarregar();
      },
    });
  }

  const sugestoes = dados?.oportunidades ?? [];
  const contatos = dados?.historico.filter(h => h.abordado_em) ?? [];
  const pausados = dados?.historico.filter(h => h.pausado) ?? [];
  const lista: Registro[] = { sugestoes, contatos, pausados }[aba];
  const termo = textoParaBusca(busca);
  const itens = lista.filter(i => procurar(i,termo) && (aba !== "sugestoes" || filtro === "todos" || i.motivo === filtro));
  const limpar = () => { buscar(""); filtrar("todos"); };
  const regraAtual = dados?.regras.find(r=>r.motivo===filtro) ?? dados?.regras.find(r=>r.motivo==="compra");
  function preparar(contato: Oportunidade) {
    const regra = dados?.regras.find(r=>r.motivo===contato.motivo);
    if (!regra?.ativa || regra.revisao!==contato.revisao) {
      informar("Os critérios mudaram. Atualize a lista antes de continuar.");
      return;
    }
    escolher({ contato, modelo:regra.mensagem ?? modeloPadrao(regra.motivo) });
    informar("");
  }

  return <div className="mx-auto max-w-7xl">
    <PageHeader title="Remarketing" action={<>
      <Button variant="secondary" className="max-[360px]:px-2 max-[360px]:text-xs" aria-haspopup="dialog" disabled={!regraAtual || falha} onClick={() => configurar(regraAtual)}>
        <SlidersHorizontal className="size-4" />Critérios e mensagens
      </Button>
      <IconButton aria-label="Como funcionam as sugestões" tone="secondary" size="toque" onClick={() => explicar(true)}><CircleHelp /></IconButton>
      <IconButton aria-label="Atualizar remarketing" tone="secondary" size="toque" onClick={() => { informar(""); recarregar(); }}><RefreshCw /></IconButton>
    </>} />
    <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-neutro-500">
      <Badge tone="salvia"><Send className="size-3.5" />Envio manual</Badge>
      <p>Escolha um cliente e revise a mensagem. Cada envio precisa da sua confirmação.</p>
    </div>
    <div role="group" aria-label="Listas de remarketing" className="flex gap-4 border-b border-border sm:gap-7">
      {abas.map(({ id, nome, icon:Icon }) => <button key={id} type="button" aria-pressed={aba===id}
        onClick={() => { abrir(id); limpar(); informar(""); }}
        className="-mb-px flex min-h-12 cursor-pointer items-center gap-2 border-b-2 border-transparent text-[13px] font-semibold text-neutro-500 hover:text-berinjela aria-pressed:border-rosa aria-pressed:text-rosa sm:text-sm">
        <Icon className="hidden size-4 sm:block" />{nome}
      </button>)}
    </div>
    <div className="my-5 flex flex-wrap items-center justify-between gap-3">
      <Busca label="Pesquisar contato" placeholder="Nome ou telefone" valor={busca} onChange={buscar} />
      {aba==="sugestoes" && <div className="w-full sm:w-auto">
        <Select aria-label="Filtrar por motivo" value={filtro} onChange={e=>filtrar(e.target.value as typeof filtro)}>
          <option value="todos">Todos os motivos ({sugestoes.length})</option>
          {Object.entries(motivos).map(([id, m]) => <option key={id} value={id}>{m.nome} ({sugestoes.filter(i => i.motivo === id).length}){dados?.regras.some(r => r.motivo===id && !r.ativa) && " · Pausado"}</option>)}
        </Select>
      </div>}
    </div>
    {(falha || erro) && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-erro-bg p-4 text-sm text-erro-text">
      {falha ? "Não foi possível atualizar os contatos." : erro}
      <Button size="sm" variant="secondary" onClick={() => { informar(""); recarregar(); }}>Atualizar lista</Button>
    </div>}
    {!dados && !falha && <div role="status" className="rounded-2xl bg-white">
      <span className="sr-only">Buscando contatos…</span>
      {[1,2,3].map(n => <SkeletonRow key={n} />)}
    </div>}
    {dados && !falha && !itens.length && (lista.length ?
      <EmptyState icon={Search} title="Nenhum contato com esses filtros" action={<Button size="sm" variant="secondary" onClick={limpar}>Limpar filtros</Button>} /> :
      <EmptyState icon={Megaphone} title={aba==="pausados" ? "Nenhum número pausado" : aba==="contatos" ? "Nenhum contato pelo remarketing" : "Nenhuma sugestão por enquanto"}
        action={aba==="sugestoes" && <button type="button" className="cursor-pointer text-sm font-semibold text-rosa hover:underline" disabled={!regraAtual} onClick={() => configurar(regraAtual)}>Ver critérios</button>} />)}
    {!!itens.length && <ul className="divide-y divide-border rounded-2xl border border-border bg-white">
      {itens.map(item => {
        const oportunidade = "referencia" in item;
        const pausado = !oportunidade && item.pausado;
        const telefone = exibirTelefone(item.telefone);
        const nome = nomeContato(item.nome) ?? telefone;
        const motivo = item.motivo && motivos[item.motivo];
        const data = oportunidade ? item.atividade : item.abordado_em;
        const chat = item.conversa_id ? "/chat?conversa="+item.conversa_id : oportunidade && item.cliente_id ? "/chat?cliente="+item.cliente_id : null;
        return <li key={item.chave} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 px-4 py-4 transition-colors hover:bg-berinjela-50/50 md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_auto] md:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_7.5rem_auto]">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar nome={nome} className="size-10 text-sm max-[420px]:hidden" />
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold" title={nome}>{nome}</p>
              <p className="mt-1 text-xs text-neutro-500">{nome===telefone ? "WhatsApp" : telefone}</p>
            </div>
          </div>
          <div className="col-span-2 min-w-0 max-md:row-start-2 md:col-span-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {motivo && <Badge tone={motivo.tom}><motivo.icon className="size-3.5" />{motivo.nome}</Badge>}
              {pausado && <Badge><Pause className="size-3.5" />Pausado</Badge>}
            </div>
            {(oportunidade || data) && <p className="mt-1.5 text-[13px] leading-relaxed text-neutro-500">
              {oportunidade ? detalhe(item) : item.estado ? estados[item.estado] : "Sem confirmação. Confira o Chat."}
            </p>}
          </div>
          <div className="max-md:col-span-2 max-md:row-start-3 md:col-span-2 lg:col-span-1 lg:text-right">
            {data && <time dateTime={data} className="text-xs whitespace-nowrap text-neutro-500 tabular-nums">{diaChat(data)} · {horarioChat(data)}</time>}
          </div>
          <div className="col-start-2 row-start-1 flex items-center justify-end gap-1 md:col-start-3 md:row-start-1 md:row-end-3 lg:col-start-4 lg:row-end-2">
            <IconButton aria-label={(pausado ? "Retomar sugestões para " : "Pausar sugestões para ")+nome} onClick={() => pausar(item,!pausado)}>
              {pausado ? <Play /> : <Pause />}
            </IconButton>
            {chat && <IconLink aria-label={"Abrir chat com "+nome} href={chat} prefetch={false} tone="secondary"><MessagesSquare /></IconLink>}
            {oportunidade && <IconButton aria-label={"Preparar mensagem para "+nome} aria-haspopup="dialog" tone="whatsapp" disabled={falha} onClick={() => preparar(item)}>
              <MessageSquarePlus />
            </IconButton>}
          </div>
        </li>;
      })}
    </ul>}
    {acao && <Confirmacao acao={acao} fechar={() => avisar(undefined)} />}
    {editar && dados && <RegrasRemarketing regras={dados.regras} inicial={editar} fechar={()=>configurar(undefined)} salvo={()=>{
      configurar(undefined); mostrar(undefined); informar(""); recarregar();
      toast("Critérios e mensagem salvos. Nenhum envio realizado.");
    }} />}
    {alvo && dados && <Revisar alvo={alvo.contato} modelo={alvo.modelo} linhas={dados.linhas} fechar={() => escolher(undefined)} concluir={mensagem => {
      escolher(undefined); informar(mensagem ?? ""); recarregar();
      if (!mensagem) toast("Mensagem enviada pelo WhatsApp.");
    }} />}
    {ajuda && <Modal open title="Como surgem as sugestões" onClose={() => explicar(false)}>
      <div className="space-y-4 text-sm leading-relaxed text-neutro-700">
        <p>Em <strong>Critérios e mensagens</strong>, escolha quais sinais entram na busca e o texto sugerido para cada tipo. Um número aparece uma vez, com prioridade para compra sem conclusão, interesse recente e, por último, fidelidade.</p>
        <p>As horas sem atividade contam desde o último contato ou a compra. Os dias de histórico limitam a idade da conversa ou da última compra considerada.</p>
        <p>Após um envio, o número só volta com um sinal novo e depois do intervalo configurado. Pedidos em andamento, pausas e pedidos para parar de receber mensagens impedem sugestões.</p>
        <p>O envio é individual pela UAZAPI. Em Últimos contatos, você pode conferir a última tentativa de cada número e abrir a conversa.</p>
      </div>
    </Modal>}
  </div>;
}
