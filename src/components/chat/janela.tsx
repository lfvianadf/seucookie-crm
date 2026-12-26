"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Archive, ArchiveRestore, ArrowLeft, CheckCheck, ContactRound, MessagesSquare, X } from "lucide-react";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useToast } from "@/components/ui/toast";
import { createClient } from "@/lib/supabase/client";
import { diaChat, exibirTelefone, nomeConversa } from "@/lib/chat";
import type { Configuracao, Conversa, Mensagem, Numero } from "@/lib/types/chat";
import { Avatar, Perfil } from "./perfil";
import { Bolha } from "./mensagens";
import { Compositor } from "./compositor";

const tamanho = 50;

export function Janela({ conversa, numero, config, voltar, atualizar, revisao, revisaoPedidos }: {
  conversa: Conversa; numero?: Numero; config: Configuracao; voltar: () => void; atualizar: () => void; revisao: number; revisaoPedidos: number;
}) {
  const [mensagens, setMensagens] = useState<Mensagem[] | null>(null);
  const [temMais, setTemMais] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [painel, setPainel] = useState(true);
  const [modal, setModal] = useState(false);
  const rolagem = useRef<HTMLDivElement>(null);
  const altura = useRef(0);
  const noFim = useRef(true);
  const paginou = useRef(false);
  const [nova, setNova] = useState(false);
  const toast = useToast();
  const nome = nomeConversa(conversa);
  const { id, ultima_em, nao_lidas, arquivada } = conversa;
  const ultima = mensagens?.at(-1);

  const marcar = useCallback(async () => {
    if (!nao_lidas || !ultima_em) return;
    const { error } = await createClient().from("chat_conversas").update({ nao_lidas: 0 })
      .eq("id", id).eq("nao_lidas", nao_lidas).eq("ultima_em", ultima_em);
    if (!error) atualizar();
  }, [id, nao_lidas, ultima_em, atualizar]);

  useEffect(() => {
    let ativo = true;
    const db = createClient();
    db.from("chat_mensagens").select("*").eq("conversa_id",id)
      .order("criada_em",{ ascending: false }).order("id",{ ascending: false }).limit(tamanho)
      .then(({ data, error }) => {
        if (!ativo) return;
        if (error) { setErro("Não foi possível carregar as mensagens."); return; }
        setErro("");
        const recentes = data.reverse();
        setMensagens((antes) => {
          if (!antes?.length || !recentes.length) return recentes;
          const indice = antes.findIndex((m) => m.id === recentes[0].id);
          return indice > 0 ? [...antes.slice(0, indice), ...recentes] : recentes;
        });
        if (!paginou.current) setTemMais(data.length === tamanho);
        if (config.marcar_lida && !document.hidden && noFim.current) void marcar();
      });
    return () => { ativo = false; };
  }, [id, revisao, config.marcar_lida, marcar]);

  useLayoutEffect(() => {
    const el = rolagem.current;
    if (!el || !mensagens) return;
    if (altura.current) {
      el.scrollTop += el.scrollHeight - altura.current;
      altura.current = 0;
    } else if (noFim.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [mensagens]);

  useEffect(() => {
    const el = rolagem.current;
    const conteudo = el?.firstElementChild;
    if (!el || !conteudo) return;
    const observador = new ResizeObserver(() => {
      if (noFim.current) el.scrollTop = el.scrollHeight;
    });
    observador.observe(conteudo);
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  async function anteriores() {
    if (carregando || !mensagens?.length) return;
    const primeira = mensagens[0];
    setCarregando(true);
    const { data, error } = await createClient().from("chat_mensagens").select("*").eq("conversa_id", id)
      .or(`criada_em.lt.${primeira.criada_em},and(criada_em.eq.${primeira.criada_em},id.lt.${primeira.id})`)
      .order("criada_em", { ascending: false }).order("id",{ ascending: false }).limit(tamanho);
    setCarregando(false);
    if (error) return toast("Não foi possível carregar o histórico.", "error");
    altura.current = rolagem.current?.scrollHeight ?? 0;
    paginou.current = true;
    const antigas = data.reverse();
    setMensagens((atuais) => [...antigas, ...(atuais ?? [])]);
    setTemMais(data.length === tamanho);
  }

  async function arquivar() {
    const { error } = await createClient().from("chat_conversas").update({ arquivada: !arquivada })
      .eq("id",id).select("id").single();
    if (error) return toast("Não foi possível alterar a conversa.", "error");
    toast(arquivada ? "Conversa reaberta." : "Conversa arquivada.");
    atualizar();
    voltar();
  }

  function mostrarFicha() {
    if (window.matchMedia("(min-width: 1280px)").matches) setPainel(!painel);
    else setModal(true);
  }

  return (
    <>
      <section aria-label={`Conversa com ${nome}`} className="flex min-w-0 flex-1 flex-col bg-white">
        <header className="flex items-center gap-1 border-b border-border px-1.5 py-2 sm:gap-2 sm:px-4 sm:py-3">
          <IconButton size="toque" aria-label="Voltar às conversas" className="lg:hidden" onClick={voltar}><ArrowLeft className="size-5" /></IconButton>
          <button type="button" aria-label={`Ver ficha de ${nome}`} onClick={mostrarFicha} className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left">
            <span className="hidden sm:inline-flex"><Avatar nome={nome} /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold sm:text-base">{nome}</span>
              <span className="block truncate text-xs text-neutro-500">{exibirTelefone(conversa.telefone)} · {numero?.nome}</span>
            </span>
          </button>
          {nao_lidas > 0 && !config.marcar_lida && <IconButton size="toque" title="Marcar como lida" aria-label="Marcar como lida" onClick={marcar}><CheckCheck className="size-4" /></IconButton>}
          <IconButton size="toque" title={arquivada ? "Reabrir" : "Arquivar"} aria-label={arquivada ? "Reabrir conversa" : "Arquivar conversa"} onClick={arquivar}>
            {arquivada ? <ArchiveRestore className="size-[18px]" /> : <Archive className="size-[18px]" />}
          </IconButton>
          <IconButton size="toque" title="Ficha do contato" aria-label="Ficha do contato" onClick={mostrarFicha}><ContactRound className="size-[18px]" /></IconButton>
        </header>
        <div ref={rolagem} role="log" aria-label="Mensagens" aria-live="polite" className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#f7f4f0] px-3 [overflow-anchor:none] sm:px-5"
          onScroll={(e) => {
            const el = e.currentTarget;
            noFim.current = el.scrollHeight - el.clientHeight - el.scrollTop < 48;
            setNova(!noFim.current);
            if (noFim.current && config.marcar_lida && nao_lidas && !document.hidden) void marcar();
          }}>
          <div className="py-3">
            {temMais && <div className="text-center"><Button variant="secondary" size="sm" loading={carregando} onClick={anteriores}>Carregar anteriores</Button></div>}
            {erro && <p role="alert" className="p-3 text-sm text-erro-text">{erro} <button className="cursor-pointer underline" onClick={atualizar}>Tentar de novo</button></p>}
            {!mensagens && !erro && <p className="py-4 text-center text-xs text-neutro-500">Carregando mensagens…</p>}
            {mensagens?.length === 0 && <div className="mt-12 text-center text-sm text-neutro-500">
              <MessagesSquare className="mx-auto mb-3 size-6" />Envie a primeira mensagem para {nome}.
            </div>}
            {mensagens?.map((m,i) => <div key={m.id}>
              <Bolha m={m} mostrarDia={!i || diaChat(m.criada_em) !== diaChat(mensagens[i-1].criada_em)} />
            </div>)}
          </div>
        </div>
        {nova && <button className="min-h-10 cursor-pointer bg-berinjela-50 px-3 text-xs font-semibold" onClick={() => {
          if (rolagem.current) rolagem.current.scrollTop = rolagem.current.scrollHeight;
        }}>Ir ao fim da conversa</button>}
        {numero?.estado === "conectado" ? <Compositor conversa={conversa} config={config} ultimaId={ultima?.id} atualizar={atualizar} /> :
          <Link href="/configuracoes?aba=whatsapp" className="block border-t border-border p-4 text-center text-sm text-atencao-text underline">Reconectar WhatsApp para enviar mensagens</Link>}
      </section>
      {painel && <aside aria-label="Ficha do contato" className="hidden w-[264px] shrink-0 overflow-y-auto border-l border-border p-4 xl:block 2xl:w-[290px] 2xl:p-5 [&_:focus-visible]:outline-rosa!">
        <div className="mb-2 flex items-center justify-between"><h2 className="text-sm font-semibold">Contato</h2>
          <IconButton aria-label="Fechar ficha" onClick={() => setPainel(false)}><X className="size-4" /></IconButton>
        </div>
        <Perfil pessoa={conversa} atualizar={atualizar} revisaoPedidos={revisaoPedidos} />
      </aside>}
      <Modal open={modal} onClose={() => setModal(false)} title="Ficha do contato" maxWidth="max-w-sm">
        <Perfil pessoa={conversa} atualizar={atualizar} revisaoPedidos={revisaoPedidos} />
      </Modal>
    </>
  );
}
