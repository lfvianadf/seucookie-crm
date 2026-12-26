"use client";

import Image from "next/image";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { Ban, Bot, Check, ClipboardList, Ellipsis, Pencil, Trash2, CheckCheck, Clock, Download, FileText, Loader2, Workflow } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { chamarChat, diaChat, erroChat, horarioChat } from "@/lib/chat";
import type { Mensagem } from "@/lib/types/chat";
import type { EnvioLocal } from "@/lib/fila-chat";
import { Modal } from "@/components/modal";
import { IconButton } from "@/components/ui/icon-button";
import { Button } from "@/components/ui/button";
import { Label, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { PRAZO_EDICAO, tipoArquivo } from "../../../supabase/functions/chat-whatsapp/whatsapp";

export function Previa({ arquivo }: { arquivo: File }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(arquivo);
    const quadro = requestAnimationFrame(() => setSrc(url));
    return () => { cancelAnimationFrame(quadro); URL.revokeObjectURL(url); };
  }, [arquivo]);
  const tipo = tipoArquivo(arquivo.type);
  if (tipo === "audio" && src) return <audio controls className="h-11 min-w-0 flex-1" aria-label="Prévia do áudio" src={src} />;
  return <>
    {tipo === "imagem" && src ? <Image unoptimized src={src} alt="Prévia da imagem" height={60} width={60} className="size-14 rounded-lg object-contain" /> :
      tipo === "video" && src ? <video controls src={src} aria-label="Prévia do vídeo" className="h-20 max-w-36 rounded-lg" /> : <FileText className="size-6 shrink-0" />}
    <p className="min-w-0 flex-1 truncate text-sm">{arquivo.name}</p>
  </>;
}

function Texto({ texto }: { texto: string }) {
  return <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
    {texto.split(/(https?:\/\/[^\s<>"']+)/gi).map((parte, i) => {
      if (i % 2 === 0) return parte;
      const url = parte.replace(/[.,!?;:)]+$/, "");
      return <Fragment key={i}><a href={url} target="_blank" rel="noopener noreferrer"
        className="font-medium text-[#255b70] underline underline-offset-2 hover:text-berinjela">{url}</a>{parte.slice(url.length)}</Fragment>;
    })}
  </p>;
}

function Anexo({ m }: { m: Mensagem }) {
  const [url, setUrl] = useState("");
  const [falha, setFalha] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [caminho, setCaminho] = useState("");
  const arquivo = m.arquivo || caminho;
  const nome = m.arquivo_nome ?? "Anexo";
  useEffect(() => {
    if (!arquivo) return;
    let ativo = true;
    async function assinar() {
      const { data, error } = await createClient().storage.from("chat-anexos")
        .createSignedUrl(arquivo, 3600, m.tipo === "documento" ? { download: nome } : {});
      if (ativo && data) setUrl(data.signedUrl);
      if (ativo && error) setFalha("Não foi possível acessar o anexo.");
    }
    void assinar();
    const timer = setInterval(assinar, 3300000);
    return () => { ativo = false; clearInterval(timer); };
  }, [arquivo, m.tipo, nome]);

  if (!url) return <div className="text-xs">
    {arquivo && !falha ? <span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" />Abrindo anexo…</span> :
      <button disabled={ocupado || m.estado === "enviando" || m.estado === "falhou"}
        className="flex min-h-10 max-w-full cursor-pointer items-center gap-2 rounded-md border border-border px-2 hover:bg-white/50"
        onClick={async () => {
          setOcupado(true);
          setFalha("");
          try {
            const r = await chamarChat<{ arquivo: string }>({ acao: "baixar", id: m.id, numeroId: m.numero_id });
            setCaminho(r.arquivo);
          } catch (e) { setFalha(erroChat(e)); }
          finally { setOcupado(false); }
        }}>
        {ocupado ? <Loader2 className="size-4 shrink-0 animate-spin" /> : <Download className="size-4 shrink-0" />}
        <span className="truncate">{m.estado === "falhou" ? nome : `Carregar ${nome}`}</span>
      </button>}
    {falha && <p role="alert" className="mt-1 text-erro-text">{falha}</p>}
  </div>;
  if (m.tipo === "imagem") return <a href={url} rel="noopener noreferrer" target="_blank" className="block w-fit max-w-full overflow-hidden rounded-lg">
    <Image src={url} alt={nome} unoptimized width={320} height={300} className="max-h-72 w-auto max-w-full object-contain" />
  </a>;
  if (m.tipo === "video") return <video controls playsInline preload="metadata" aria-label={nome} className="max-h-72 max-w-full rounded-lg" src={url} />;
  if (m.tipo === "audio") return <audio controls preload="metadata" aria-label={nome} className="h-11 w-64 max-w-full" src={url} />;
  return <a href={url} download={nome} target="_blank" rel="noopener noreferrer"
    className="flex min-h-12 max-w-full items-center gap-2 rounded-lg border border-border bg-white/60 px-3 py-2 hover:bg-white">
    <FileText className="size-5 shrink-0 text-rosa" /><span className="min-w-0 flex-1 truncate text-xs font-medium">{nome}</span><Download className="size-4 shrink-0" />
  </a>;
}

type Acao = "editar" | "apagar";
export type Escolha = { mensagem: Mensagem; acao: Acao };
type Revisao = Pick<Mensagem, "texto" | "editada_em" | "apagada_em">;

function Acoes({ m, escolher }: { m: Mensagem; escolher: (item: Escolha) => void }) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const [expirou, setExpirou] = useState(false);
  function abrir(acao: Acao) {
    menu.current?.hidePopover();
    escolher({ mensagem: m, acao });
  }
  return <>
    <IconButton aria-label={`Ações da mensagem das ${horarioChat(m.criada_em)}`} title="Ações da mensagem"
      popoverTarget={id} className="mr-1 self-end rounded-full! computador:opacity-0 computador:group-hover:opacity-100 computador:group-focus-within:opacity-100"
      onClick={e => {
        const el = menu.current;
        if (!el) return;
        setExpirou(Date.now() - Date.parse(m.criada_em) >= PRAZO_EDICAO);
        const r = e.currentTarget.getBoundingClientRect();
        el.style.left = Math.max(8, Math.min(r.right - 200, window.innerWidth - 208)) + "px";
        el.style.top = (r.top > 136 ? r.top - 6 : r.bottom + 6) + "px";
        el.style.transform = r.top > 136 ? "translateY(-100%)" : "";
      }}><Ellipsis /></IconButton>
    <div id={id} ref={menu} popover="auto" role="group" aria-label="Ações da mensagem"
      className="fixed inset-auto m-0 w-[200px] rounded-2xl border border-border bg-white p-1.5 text-sm font-medium text-berinjela shadow-modal">
      {m.tipo === "texto" && !m.pedido_agente_id && <button type="button" disabled={expirou} onClick={() => abrir("editar")}
        className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-neutro-50 disabled:cursor-default disabled:text-neutro-500">
        <Pencil className="size-4 shrink-0" />
        <span>Editar mensagem{expirou && <span className="block text-xs font-normal">Prazo de 15 min encerrado</span>}</span>
      </button>}
      <button type="button" onClick={() => abrir("apagar")}
        className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-erro-text hover:bg-erro-bg">
        <Trash2 className="size-4" />Apagar para todos
      </button>
    </div>
  </>;
}

export function RevisarMensagem({ escolha: { mensagem: m, acao }, nome, fechar, aplicar }: {
  escolha: Escolha; nome: string; fechar: () => void; aplicar: (id: string, dados: Revisao) => void;
}) {
  const editar = acao === "editar";
  const [texto, escrever] = useState(m.texto);
  const [salvando, salvar] = useState(false);
  const [erro, avisar] = useState("");
  const toast = useToast();
  const semAlteracao = editar && (!texto.trim() || texto.trim() === m.texto);
  const descricao = editar ? `A correção aparecerá no WhatsApp de ${nome}.` :
    `A mensagem será apagada aqui e no WhatsApp de ${nome}. O conteúdo pode já ter sido visto ou salvo.`;

  async function confirmar() {
    if (salvando || semAlteracao) return;
    salvar(true);
    avisar("");
    try {
      const revisao = await chamarChat<Revisao>({ acao, id: m.id, numeroId: m.numero_id, conversaId: m.conversa_id,
        editadaEm: m.editada_em, ...(editar && { texto: texto.trim() }) });
      aplicar(m.id, revisao);
      toast(editar ? "Mensagem editada." : "Mensagem apagada para todos.");
      fechar();
    } catch (e) { avisar(erroChat(e)); }
    finally { salvar(false); }
  }

  return <Modal open title={editar ? "Editar mensagem" : "Apagar para todos?"} description={descricao}
    onClose={() => { if (!salvando) fechar(); }} maxWidth="max-w-md">
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); void confirmar(); }}>
      {editar ? <div className="space-y-2">
        <Label htmlFor="editar-mensagem">Mensagem</Label>
        <Textarea id="editar-mensagem" value={texto} rows={4} maxLength={4096} disabled={salvando}
          onChange={e => { escrever(e.target.value); avisar(""); }} />
      </div> : <div className="rounded-2xl rounded-br-sm bg-[#e3eddf] px-3.5 py-2.5 text-sm">
        {m.tipo !== "texto" && <p className="truncate font-semibold">{m.arquivo_nome || m.tipo}</p>}
        <p className="line-clamp-4 whitespace-pre-wrap [overflow-wrap:anywhere]">{m.texto}</p>
        <p className="mt-1 text-right text-xs text-neutro-500">{diaChat(m.criada_em)} · {horarioChat(m.criada_em)}</p>
      </div>}
      {m.pedido_agente_id && <p className="text-sm">O pedido continua registrado no CRM.</p>}
      {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" disabled={salvando} onClick={fechar}>Cancelar</Button>
        <Button type="submit" variant={editar ? "primary" : "destructive"} loading={salvando} disabled={semAlteracao}>
          {editar ? "Salvar alteração" : "Apagar para todos"}
        </Button>
      </div>
    </form>
  </Modal>;
}

export function Bolha({ m, mostrarDia, repetir, escolher, abrirPedido }: {
  abrirPedido?: (id: string) => void;
  m: EnvioLocal; mostrarDia: boolean; repetir?: () => void; escolher?: (item: Escolha) => void;
}) {
  const dia = diaChat(m.criada_em);
  const alerta = m.estado === "falhou" || m.estado === "incerta";
  return (
    <>
      {mostrarDia && <div className="my-4 text-center">
        <span className="inline-block rounded-full border border-border bg-white px-3 py-1 text-xs font-medium text-neutro-500">
          {dia === diaChat(new Date().toISOString()) ? "Hoje" : dia}
        </span>
      </div>}
      <div className={`group mb-2 flex ${m.saida ? "justify-end" : "justify-start"}`}>
        {escolher && m.saida && m.externo_id && !m.apagada_em && !alerta && m.estado !== "enviando" && <Acoes m={m} escolher={escolher} />}
        {m.apagada_em ? <div className="flex items-center gap-2 rounded-2xl border border-border bg-white/70 px-3.5 py-2.5 text-sm text-neutro-500">
          <Ban aria-hidden className="size-4 shrink-0" /><span className="italic">Mensagem apagada</span>
          <time className="text-[11px]" dateTime={m.criada_em}>{horarioChat(m.criada_em)}</time>
        </div> : <div className={`min-w-0 max-w-[88%] space-y-1.5 rounded-2xl border border-border px-3.5 pt-2.5 pb-2 text-sm leading-relaxed shadow-sm sm:max-w-[80%] ${m.saida ? "rounded-br-sm bg-[#e3eddf]" : "rounded-bl-sm bg-white"}`}>
          {m.resposta_agente_a && <span className="flex items-center gap-1 text-xs font-semibold text-salvia-text"><Bot className="size-4" /> Agente virtual</span>}
          {m.via_kanban && <span className="flex items-center gap-1 text-xs font-semibold text-salvia-text"><Workflow className="size-3.5" /> Automação do Kanban</span>}
          {m.anexo ? <div className="flex items-center gap-2"><Previa arquivo={m.anexo} /></div> : m.tipo !== "texto" && <Anexo m={m} />}
          {m.texto && <Texto texto={m.texto} />}
          {m.pedido_agente_id && abrirPedido && <button type="button" aria-haspopup="dialog"
            onClick={() => abrirPedido(m.pedido_agente_id!)}
            className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-white/70 px-3 text-sm font-semibold text-salvia-text hover:bg-white">
            <ClipboardList className="size-4" /> Abrir pedido #{m.pedido_agente_id.slice(0,8)}
          </button>}
          <div className={`flex flex-wrap items-center justify-end gap-1 text-[11px] leading-none ${alerta ? "text-erro-text" : "text-neutro-500"}`}>
            <span className="sr-only">{m.saida ? "Loja" : "Cliente"}</span>
            {m.estado === "enviando" && <span>{m.emFila ? "Na fila" : "Enviando…"}</span>}
            {alerta && <span>{m.estado === "falhou" ? "Falha no envio" : "Sem confirmação"}</span>}
            {m.editada_em && <span>editada ·</span>}
            <time dateTime={m.criada_em}>{horarioChat(m.criada_em)}</time>
            {m.saida && !alerta && <span title={m.estado} aria-label={m.estado} role="img">
              {m.estado === "enviando" ? <Clock className="size-3.5" /> : m.estado === "enviada" ?
                <Check className="size-3.5" /> : <CheckCheck className={`size-4 ${m.estado === "lida" ? "text-sky-700" : ""}`} />}
            </span>}
          </div>
          {alerta && <div role="alert" className="border-t border-erro/15 pt-1.5 text-xs leading-relaxed text-erro-text">
            {m.estado === "incerta" ? <>{m.erro && !m.erro.includes("antes de repetir") && m.erro + " "}Confira no WhatsApp antes de repetir.</>
              : m.erro || "O WhatsApp não recebeu esta mensagem."}
            {repetir && m.estado === "falhou" &&
              <button type="button" className="block min-h-10 cursor-pointer font-semibold underline underline-offset-2" onClick={repetir}>Tentar novamente</button>}
          </div>}
        </div>}
      </div>
    </>
  );
}
