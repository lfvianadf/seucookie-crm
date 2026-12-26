"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FileText, Loader2, Mic, Paperclip, SendHorizontal, Settings, Sparkles, Square, Stamp, Zap, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { chamarChat, erroChat } from "@/lib/chat";
import { comandoChat, filtrarAtalhos, personalizarAtalho, type OpcaoChat } from "@/lib/atalhos-chat";
import { createClient } from "@/lib/supabase/client";
import { calcularFidelidade, mensagemFidelidade } from "@/lib/fidelidade";
import type { Atalho, Configuracao, Conversa, Mensagem } from "@/lib/types/chat";
import { FORMATOS, MAX_ANEXO, tipoArquivo } from "../../../supabase/functions/chat-whatsapp/whatsapp";

function Previa({ arquivo }: { arquivo: File }) {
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

export function Compositor({ conversa, config, atualizar, ultimaId, atalhos, gerenciar, assumir }: {
  atalhos: Atalho[]; gerenciar: () => void; assumir: () => Promise<void>;
  conversa: Conversa; config: Configuracao; atualizar: () => void; ultimaId?: string;
}) {
  const [texto, setTexto] = useState("");
  const [indice, setIndice] = useState(0);
  const [arquivo, setArquivo] = useState<File>();
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [preparando, setPreparando] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [sugestao, setSugestao] = useState<{ mensagem: string; ultimaId?: string }>();
  const [gravando, setGravando] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const tentativa = useRef("");
  const anexo = useRef<HTMLInputElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const gravador = useRef<MediaRecorder | null>(null);
  const ativo = useRef(true);
  const menu = useRef<HTMLDivElement>(null);
  const assinatura = config.assinatura.trim();
  const mensagem = texto.trim() && assinatura ? `${texto.trim()}\n\n${assinatura}` : texto.trim();
  const max = arquivo ? 1024 : 4096;
  const ocupado = enviando || preparando;
  const comando = comandoChat(texto);
  const bloqueado = ocupado || gravando || !!comando || (!texto.trim() && !arquivo) || mensagem.length > max;
  const podeUsarCartao = conversa.cliente_id && conversa.cliente_confirmado && !arquivo;
  const opcoes: OpcaoChat[] = [];
  if (/^55[1-9]\d{9,10}$/.test(conversa.telefone) && (!conversa.cliente_id || conversa.cliente_confirmado))
    opcoes.push({ codigo: "cadastro", titulo: "Link de cadastro" });
  if (podeUsarCartao) opcoes.push({ codigo: "cartao", titulo: "Cartão fidelidade" });
  if (conversa.atendimento === "aguardando") opcoes.push({ codigo: "assumir", titulo: "Assumir atendimento" });
  if (config.ativo) opcoes.push({ codigo: "sugerir", titulo: "Sugerir resposta com o agente" });
  const itens = comando ? filtrarAtalhos([...opcoes, ...atalhos, { codigo: "atalhos", titulo: "Gerenciar respostas rápidas" }], comando.busca) : [];
  const atual = Math.min(indice, itens.length - 1);

  useEffect(() => {
    menu.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [atual, comando?.busca]);

  function alternarAtalhos() {
    setIndice(0);
    tentativa.current = "";
    setTexto(comando ? comando.antes : texto + (texto && !/\s$/.test(texto) ? " /" : "/"));
    campo.current?.focus();
  }

  async function aplicar(opcao: OpcaoChat) {
    if (!comando || ocupado) return;
    setErro("");
    tentativa.current = "";
    setIndice(0);
    setTexto(comando.antes);
    if (opcao.codigo === "atalhos") return gerenciar();
    if (opcao.codigo === "assumir") await assumir();
    else if (opcao.codigo === "cartao") await prepararCartao();
    else if (opcao.codigo === "sugerir") await sugerir();
    else if (opcao.codigo === "cadastro") {
      setPreparando(true);
      try {
        const { convite } = await chamarChat<{ convite: string }>({ acao: "convite", conversaId: conversa.id });
        const link = `${window.location.origin}/cadastro#${convite}`;
        setTexto(comando.antes + `Você pode confirmar seu cadastro por aqui? O link é individual e vale por 24 horas.\n${link}`);
      } catch (e) { setErro(erroChat(e)); }
      finally { setPreparando(false); }
    } else if (opcao.mensagem) {
      const nome = conversa.nome || (conversa.cliente_confirmado && conversa.cliente_nome) || conversa.nome_whatsapp;
      setTexto(comando.antes + personalizarAtalho(opcao.mensagem, nome));
    }
    requestAnimationFrame(() => campo.current?.focus());
  }

  useEffect(() => {
    ativo.current = true;
    return () => {
      ativo.current = false;
      gravador.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);
  useEffect(() => {
    if (!campo.current) return;
    campo.current.style.height = "auto";
    campo.current.style.height = Math.min(125, campo.current.scrollHeight) + "px";
  }, [texto]);

  function escolher(file?: File) {
    if (!file) return;
    if (file.size < 1 || file.size > MAX_ANEXO) return setErro("Escolha um arquivo de até 10 MB.");
    if (!tipoArquivo(file.type)) return setErro("Formato incompatível. Use uma imagem, MP4, áudio, PDF ou documento do Office.");
    setErro("");
    setArquivo(file);
    tentativa.current = "";
  }

  async function gravar() {
    if (ocupado) return;
    let stream: MediaStream | undefined;
    setErro("");
    setPreparando(true);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!ativo.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      const mimeType = ["audio/mp4","audio/ogg","audio/webm"].find((mime) => MediaRecorder.isTypeSupported(mime));
      if (!mimeType) throw new Error();
      const recorder = new MediaRecorder(stream, { mimeType });
      gravador.current = recorder;
      const partes: Blob[] = [];
      let tamanho = 0;
      recorder.ondataavailable = (e) => {
        tamanho += e.data.size;
        partes.push(e.data);
        if (tamanho > MAX_ANEXO && recorder.state === "recording") recorder.stop();
      };
      recorder.onstop = () => {
        recorder.stream.getTracks().forEach((t) => t.stop());
        if (!ativo.current) return;
        setGravando(false);
        if (gravador.current === recorder) {
          escolher(new File(partes, "audio." + (mimeType === "audio/mp4" ? "m4a" : mimeType.slice(6)), { type: mimeType }));
          gravador.current = null;
        }
      };
      recorder.start(1000);
      setGravando(true);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      setErro("Não foi possível gravar. Confira a permissão do microfone ou anexe um áudio.");
    } finally { setPreparando(false); }
  }

  async function prepararCartao() {
    if (!podeUsarCartao || !conversa.cliente_id || ocupado) return;
    setPreparando(true);
    setErro("");
    try {
      const [{ data }, { cartaoFidelidadePng }] = await Promise.all([
        createClient().from("fidelidade_clientes").select("nome,telefone,cookies_no_cartao")
          .eq("cliente_id", conversa.cliente_id).single().throwOnError(),
        import("@/lib/cartao-png"),
      ]);
      if (!data.nome || data.telefone !== conversa.cliente_telefone) throw new Error();
      const saldo = calcularFidelidade(data.cookies_no_cartao ?? 0);
      const png = await cartaoFidelidadePng(data.nome, saldo);
      escolher(new File([png], "cartao-fidelidade.png", { type: "image/png" }));
      setTexto((rascunho) => rascunho.trim() ? rascunho : mensagemFidelidade(data.nome!, saldo));
    } catch {
      setErro("Não foi possível preparar o cartão. Confira o cadastro e o saldo.");
    } finally { setPreparando(false); }
  }

  async function sugerir() {
    setGerando(true);
    setErro("");
    try {
      const r = await chamarChat<{ sugestao: string }>({ acao: "sugerir", conversaId: conversa.id });
      setSugestao({ mensagem: r.sugestao, ultimaId });
    } catch (e) { setErro(erroChat(e)); }
    finally { setGerando(false); }
  }

  async function enviar() {
    if (bloqueado) return;
    setEnviando(true);
    setErro("");
    const form = new FormData();
    tentativa.current ||= crypto.randomUUID();
    form.set("acao","enviar");
    form.set("id", tentativa.current);
    form.set("numeroId", conversa.numero_id);
    form.set("conversaId", conversa.id);
    form.set("texto", mensagem);
    if (arquivo) form.set("arquivo", arquivo);
    try {
      const { estado, erro } = await chamarChat<{ estado: Mensagem["estado"]; erro?: string }>(form);
      if (estado === "falhou") {
        tentativa.current = "";
        return setErro(erro || "Envio recusado. Confira o número e tente novamente.");
      }
      if (!["enviada","entregue","lida"].includes(estado)) return setErro("Envio sem confirmação. Confira no WhatsApp antes de repetir.");
      setTexto("");
      setArquivo(undefined);
      setSugestao(undefined);
      tentativa.current = "";
      requestAnimationFrame(() => campo.current?.focus());
    } catch (e) {
      setErro(erroChat(e));
    } finally {
      setEnviando(false);
      atualizar();
    }
  }

  return (
    <form className={`relative shrink-0 space-y-1.5 border-t border-border px-2 pt-3 pb-1.5 sm:px-4 ${arrastando ? "bg-salvia-bg" : "bg-white"}`}
      onSubmit={(e) => { e.preventDefault(); void enviar(); }}
      onDragOver={(e) => { e.preventDefault(); if (!ocupado) setArrastando(true); }}
      onDragLeave={() => setArrastando(false)}
      onDrop={(e) => { e.preventDefault(); setArrastando(false); if (!ocupado && !gravando) escolher(e.dataTransfer.files[0]); }}>
      {comando && !gravando && <div className="absolute right-2 bottom-full left-2 z-10 mb-2 overflow-hidden rounded-xl border border-border-strong bg-white shadow-md sm:right-4 sm:left-4">
        <div className="flex min-h-11 items-center justify-between border-b border-border pr-1 pl-4">
          <h3 className="text-sm font-semibold">Atalhos da conversa</h3>
          <div className="flex">
            <IconButton aria-label="Gerenciar respostas rápidas" title="Gerenciar respostas rápidas" onClick={() => { alternarAtalhos(); gerenciar(); }}><Settings className="size-4" /></IconButton>
            <IconButton aria-label="Fechar atalhos" onClick={alternarAtalhos}><X className="size-4" /></IconButton>
          </div>
        </div>
        <div role="listbox" ref={menu} id="opcoes-chat" aria-label="Ações e respostas rápidas"
          className="max-h-[min(35dvh,19rem)] overflow-y-auto overscroll-contain p-1.5 [scrollbar-width:thin]">
          {itens.map((item,i) => <button type="button" role="option" aria-selected={i === atual} key={item.codigo} id={`atalho-${i}`}
            onMouseDown={e => e.preventDefault()} onClick={() => aplicar(item)}
            className={`flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-neutro-100 ${i === atual ? "bg-berinjela-50" : ""}`}>
            <span className="max-w-[40%] shrink-0 truncate text-xs font-semibold text-rosa">/{item.codigo}</span>
            <span className="min-w-0">
              <span className="block truncate font-medium">{item.titulo}</span>
              {item.mensagem && <span className="mt-0.5 block truncate text-xs text-neutro-500">{item.mensagem}</span>}
            </span>
          </button>)}
        </div>
        {!itens.length && <p className="px-4 pb-4 text-sm text-neutro-500" role="status">Nenhum atalho encontrado.</p>}
      </div>}
      {sugestao && <div className="space-y-2 rounded-xl bg-berinjela-50 p-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="truncate text-xs font-semibold">{config.nome} · Sugestão</h3>
          <IconButton aria-label="Descartar sugestão" onClick={() => setSugestao(undefined)}><X className="size-4" /></IconButton>
        </div>
        <p className="max-h-28 overflow-y-auto text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{sugestao.mensagem}</p>
        {sugestao.ultimaId !== ultimaId && <p className="text-xs text-atencao-text">Chegou uma mensagem depois desta sugestão.</p>}
        <Button size="sm" variant="secondary" type="button" disabled={enviando} onClick={() => {
          setTexto((atual) => atual ? atual + "\n" + sugestao.mensagem : sugestao.mensagem);
          tentativa.current = "";
          setSugestao(undefined);
          campo.current?.focus();
        }}>Inserir no texto</Button>
      </div>}
      {arquivo && <div className="flex items-center gap-2 rounded-lg bg-neutro-50 px-3 py-2">
        <Previa arquivo={arquivo} /><IconButton aria-label="Remover anexo" disabled={enviando} onClick={() => { setArquivo(undefined); tentativa.current = ""; }}><X className="size-4" /></IconButton>
      </div>}
      {erro && <p role="alert" className="text-xs leading-relaxed text-erro-text">{erro}{" "}
        {erro.includes("OpenAI") && <Link className="underline" href="/configuracoes?aba=agente">Configurar agente</Link>}</p>}
      {mensagem.length > max && <p role="alert" className="text-xs text-erro-text">Reduza o texto para até {max} caracteres, incluindo a assinatura.</p>}
      {gravando ? <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 text-sm font-semibold text-erro-text">Gravando áudio…</span>
        <IconButton size="toque" aria-label="Cancelar gravação" onClick={() => { gravador.current?.stop(); gravador.current = null; }}><X className="size-5" /></IconButton>
        <Button type="button" size="sm" onClick={() => gravador.current?.stop()}><Square className="size-4" />Parar</Button>
      </div> : <>
        <div className="flex items-end gap-1.5">
          <input type="file" ref={anexo} hidden accept={Object.values(FORMATOS).flat().join(",")}
            onChange={(e) => { escolher(e.target.files?.[0]); e.target.value = ""; }} />
          <IconButton disabled={ocupado} size="toque" onClick={() => anexo.current?.click()} title="Imagem, áudio, vídeo ou documento até 10 MB" aria-label="Anexar arquivo">
            <Paperclip className="size-5" />
          </IconButton>
          <textarea ref={campo} aria-label="Mensagem" rows={1} value={texto} disabled={ocupado}
            aria-autocomplete="list" aria-controls={comando ? "opcoes-chat" : undefined}
            aria-activedescendant={atual >= 0 ? `atalho-${atual}` : undefined}
            className="min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-border-strong bg-white px-3 py-2.5 text-base leading-[22px] focus:border-rosa sm:text-sm"
            placeholder={preparando ? "Preparando…" : arquivo ? "Legenda…" : "Mensagem…"}
            onChange={(e) => { setTexto(e.target.value); setIndice(0); tentativa.current = ""; }}
            onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); escolher(e.clipboardData.files[0]); } }}
            onKeyDown={(e) => {
              if (comando && !e.nativeEvent.isComposing) {
                if (e.key === "Escape") { e.preventDefault(); alternarAtalhos(); }
                if (e.key === "Enter") { e.preventDefault(); if (!e.repeat && itens[atual]) void aplicar(itens[atual]); }
                if ((e.key === "ArrowDown" || e.key === "ArrowUp") && itens.length) {
                  e.preventDefault();
                  setIndice((atual + (e.key === "ArrowDown" ? 1 : -1) + itens.length) % itens.length);
                }
                return;
              }
              if (e.key === "Enter" && !e.nativeEvent.isComposing && !e.shiftKey && !e.repeat && (e.ctrlKey || e.metaKey ||
                (config.enviar_enter && window.matchMedia("(pointer: fine)").matches))) { e.preventDefault(); void enviar(); }
            }} />
          {!texto.trim() && !arquivo && <IconButton size="toque" disabled={ocupado} aria-label="Gravar áudio" onClick={gravar}><Mic className="size-5" /></IconButton>}
          <button type="submit" disabled={bloqueado} aria-label="Enviar mensagem"
            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-rosa text-white transition-colors hover:bg-rosa-hover disabled:cursor-default disabled:bg-neutro-100 disabled:text-neutro-400">
            {enviando ? <Loader2 className="size-5 animate-spin" /> : <SendHorizontal className="size-5" />}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1 text-xs">
          <button type="button" aria-expanded={!!comando} aria-haspopup="listbox" title="Digite / para ver os atalhos" disabled={ocupado} onClick={alternarAtalhos}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-2 font-medium text-neutro-700 hover:bg-berinjela-50 sm:min-h-9">
            <Zap className="size-4" />Atalhos <kbd aria-hidden className="rounded border border-border px-1.5 text-[11px] text-neutro-500">/</kbd>
          </button>
          {config.ativo && <button type="button" aria-label="Sugerir resposta" disabled={gerando || ocupado || !!comando} onClick={sugerir}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-2 font-semibold text-rosa hover:bg-rosa/5 disabled:opacity-60 sm:min-h-9">
            {gerando ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}<span className="sm:hidden">Agente</span><span className="hidden sm:inline">{gerando ? "Gerando…" : "Sugerir resposta"}</span>
          </button>}
          {podeUsarCartao && <button type="button" aria-label="Cartão fidelidade" disabled={ocupado || !!comando} onClick={prepararCartao} title="Preparar cartão para envio"
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-2 font-medium text-salvia-text hover:bg-salvia-bg disabled:opacity-60 sm:min-h-9">
            <Stamp className="size-4" /><span>Cartão<span className="hidden sm:inline"> fidelidade</span></span>
          </button>}
          {assinatura && texto.trim() && <span className="max-w-48 truncate text-neutro-500">Assina como {assinatura}</span>}
        </div>
      </>}
    </form>
  );
}
