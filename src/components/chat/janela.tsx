"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Archive, ArchiveRestore, ArrowLeft, Bot, CheckCheck, ContactRound, MessagesSquare, Users, X } from "lucide-react";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useToast } from "@/components/ui/toast";
import { createClient } from "@/lib/supabase/client";
import { chamarChat, diaChat, erroChat, exibirTelefone, nomeConversa } from "@/lib/chat";
import type { Atalho, Configuracao, Conversa, Mensagem, Numero } from "@/lib/types/chat";
import { Avatar, Perfil } from "./perfil";
import { Bolha } from "./mensagens";
import { Compositor } from "./compositor";

const tamanho = 50;

export function Janela({ conversa, numero, config, atalhos, gerenciar, voltar, atualizar, revisao, revisaoPedidos }: {
  atalhos: Atalho[]; gerenciar: () => void;
  conversa: Conversa; numero?: Numero; config: Configuracao; voltar: () => void; atualizar: () => void; revisao: number; revisaoPedidos: number;
}) {
  const [mensagens, setMensagens] = useState<Mensagem[] | null>(null);
  const [temMais, setTemMais] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [alterando, setAlterando] = useState(false);
  const [retomando, setRetomando] = useState(false);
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
  const { id, ultima_em, nao_lidas, arquivada, atendimento } = conversa;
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
    setAlterando(true);
    const consulta = createClient().from("chat_conversas").update(arquivada ?
      { arquivada: false, atendimento: "equipe" } : { arquivada: true })
      .eq("id",id).eq("arquivada",arquivada);
    if (ultima_em) consulta.eq("ultima_em",ultima_em);
    else consulta.is("ultima_em",null);
    const { error } = await consulta.select("id").single();
    setAlterando(false);
    atualizar();
    if (error) return toast("Confira as últimas mensagens antes de tentar de novo.", "error");
    toast(arquivada ? "Conversa reaberta com a equipe." : "Atendimento encerrado e conversa arquivada.");
    voltar();
  }

  async function assumir() {
    setAlterando(true);
    const { error } = await createClient().from("chat_conversas").update({ atendimento: "equipe" })
      .eq("id",id).eq("arquivada",false).eq("atendimento","aguardando").select("id").single();
    setAlterando(false);
    atualizar();
    if (error) return toast("A conversa mudou. Confira quem está atendendo.", "error");
    toast("A equipe assumiu o atendimento.");
  }

  async function retomarAgente() {
    if (!ultima || retomando || !confirm("Enviar uma resposta do agente pelo WhatsApp e repassar a conversa para a equipe?")) return;
    setRetomando(true);
    try {
      await chamarChat({ acao: "retomarAgente", numeroId: conversa.numero_id, conversaId: id, mensagemId: ultima.id });
      toast("Resposta do agente enviada. A conversa ficou na fila da equipe.");
    } catch (e) {
      toast(erroChat(e), "error");
    } finally {
      setRetomando(false);
      atualizar();
    }
  }

  function mostrarFicha() {
    if (window.matchMedia("(min-width: 1280px)").matches) setPainel(!painel);
    else setModal(true);
  }

  return (
    <>
      <section aria-label={`Conversa com ${nome}`} className="flex min-w-0 flex-1 flex-col bg-white">
        <header className="flex min-h-16 shrink-0 items-center gap-1 border-b border-border px-1.5 sm:min-h-[72px] sm:gap-2 sm:px-5">
          <IconButton size="toque" aria-label="Voltar às conversas" className="lg:hidden" onClick={voltar}><ArrowLeft className="size-5" /></IconButton>
          <button type="button" aria-label={`Ver ficha de ${nome}`} onClick={mostrarFicha} className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left">
            <span className="hidden sm:inline-flex"><Avatar nome={nome} /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold sm:text-base">{nome}</span>
              <span className="block truncate text-xs text-neutro-500">{exibirTelefone(conversa.telefone)} · {numero?.nome}</span>
            </span>
          </button>
          {nao_lidas > 0 && !config.marcar_lida && <IconButton size="toque" title="Marcar como lida" aria-label="Marcar como lida" onClick={marcar}><CheckCheck className="size-4" /></IconButton>}
          {atendimento !== "equipe" && <IconButton size="toque" title={arquivada ? "Reabrir" : "Encerrar e arquivar"} disabled={alterando}
            aria-label={arquivada ? "Reabrir conversa" : "Arquivar conversa"} onClick={arquivar}>
            {arquivada ? <ArchiveRestore className="size-[18px]" /> : <Archive className="size-[18px]" />}
          </IconButton>}
          <IconButton size="toque" title="Ficha do contato" aria-label="Ficha do contato" onClick={mostrarFicha}><ContactRound className="size-[18px]" /></IconButton>
        </header>
        {!arquivada && atendimento && atendimento !== "novo" && <div className={`flex items-center justify-between gap-2 border-b border-border px-3 py-1.5 sm:px-4 ${
          atendimento === "agente" ? "bg-berinjela-50" : atendimento === "aguardando" ? "bg-atencao-bg text-atencao-text" : "bg-salvia-bg text-salvia-text"}`}>
          <div role="status" className="min-w-0 text-xs leading-relaxed">
            <span className="flex items-center gap-1.5 font-semibold">
              {atendimento === "agente" ? <Bot className="size-4 shrink-0" /> : <Users className="size-4 shrink-0" />}
              {atendimento === "agente" ? "Agente preparando a resposta" : atendimento === "aguardando" ? "Aguardando equipe" : "Com a equipe"}
            </span>
            {conversa.aviso_repasse && <span className="mt-0.5 block">{conversa.aviso_repasse}</span>}
            {conversa.aviso_repasse && atendimento === "aguardando" && ultima && !ultima.saida &&
              numero?.estado === "conectado" && config.ativo && config.automatico &&
              <button type="button" disabled={retomando || alterando} onClick={retomarAgente}
                className="flex min-h-10 cursor-pointer items-center gap-1.5 font-semibold underline underline-offset-2 disabled:opacity-60">
                <Bot className="size-4 shrink-0" />{retomando ? "Preparando resposta…" : "Responder com o agente"}
              </button>}
          </div>
          {atendimento === "equipe" ?
            <Button variant="ghost" size="sm" loading={alterando} title="Encerrar e arquivar a conversa" onClick={arquivar}><Archive className="size-4" /> Encerrar</Button> :
            <Button variant="secondary" size="sm" loading={alterando} onClick={assumir}>Assumir</Button>}
        </div>}
        <div ref={rolagem} role="log" aria-label="Mensagens" aria-live="polite" className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#f7f4f0] px-3 [overflow-anchor:none] sm:px-5"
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
        {atendimento === "agente" && <p className="border-t border-border p-4 text-center text-xs leading-relaxed text-neutro-500">Assuma para responder no lugar do agente.</p>}
        {numero?.estado === "conectado" ? <div className={atendimento === "agente" ? "hidden" : "contents"}>
          <Compositor conversa={conversa} config={config} ultimaId={ultima?.id} atualizar={atualizar}
            atalhos={atalhos} gerenciar={gerenciar} assumir={assumir} />
        </div> :
          <Link href="/configuracoes?aba=whatsapp" className="block border-t border-border p-4 text-center text-sm text-atencao-text underline">Reconectar WhatsApp para enviar mensagens</Link>}
      </section>
      {painel && <aside aria-label="Ficha do contato" className="hidden w-[272px] shrink-0 overflow-y-auto overscroll-contain border-l border-border px-5 pb-5 [scrollbar-width:thin] xl:block 2xl:w-[300px] [&_:focus-visible]:outline-rosa!">
        <div className="mb-3 flex h-[72px] items-center justify-between"><h2 className="text-sm font-semibold">Contato</h2>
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
