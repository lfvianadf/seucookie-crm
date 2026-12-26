"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Archive, ArchiveRestore, ArrowLeft, Bot, CheckCheck, ClipboardList, ContactRound, MessagesSquare, UserRoundCheck, Users, X } from "lucide-react";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useToast } from "@/components/ui/toast";
import { createClient } from "@/lib/supabase/client";
import { chamarChat, diaChat, erroChat, exibirTelefone, nomeConversa } from "@/lib/chat";
import type { Atalho, Configuracao, Conversa, Mensagem, Numero } from "@/lib/types/chat";
import { Avatar, Perfil } from "./perfil";
import { PedidosCliente, PedidoAtendimento } from "./pedidos-cliente";
import { Bolha, type Escolha, RevisarMensagem } from "./mensagens";
import { NotasInternas } from "./notas";
import { Compositor } from "./compositor";
import type { useEnvios } from "./use-envios";
import { juntarMensagens } from "@/lib/fila-chat";

const tamanho = 50;
const telaLarga = "(min-width: 80rem)";
const motivos = {
  humano: "O cliente pediu atendimento humano.",
  pedido: "A equipe precisa verificar o pedido ou o pagamento.",
  conferir: "A equipe precisa confirmar uma informação.",
  anexo: "Confira o anexo enviado pelo cliente.",
  continuar: "",
};

export function Janela({ saida, conversa, numero, config, atalhos, gerenciar, voltar, atualizar, revisao, revisaoPedidos }: {
  saida: ReturnType<typeof useEnvios>;
  atalhos: Atalho[]; gerenciar: () => void;
  conversa: Conversa; numero?: Numero; config: Configuracao; voltar: () => void; atualizar: () => void; revisao: number; revisaoPedidos: number;
}) {
  const [salvas, setMensagens] = useState<Mensagem[] | null>(null);
  const [temMais, setTemMais] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [escolha, escolher] = useState<Escolha>();
  const [alterando, setAlterando] = useState(false);
  const [passagem, setPassagem] = useState<{ mensagemId: string | null; atendimento: string }>();
  const [passando, setPassando] = useState(false);
  const [falhaPassagem, setFalhaPassagem] = useState("");
  const [erro, setErro] = useState("");
  const [painel, setPainel] = useState(() => typeof window !== "undefined" && window.matchMedia(telaLarga).matches);
  const [modal, setModal] = useState(false);
  const [pedido, abrirPedido] = useState("");
  const [alteracoes, revisar] = useState(0);
  const aoAlterar = () => revisar(n => n+1);
  const rolagem = useRef<HTMLDivElement>(null);
  const altura = useRef(0);
  const noFim = useRef(true);
  const paginou = useRef(false);
  const [nova, setNova] = useState(false);
  const toast = useToast();
  const nome = nomeConversa(conversa);
  const telefone = exibirTelefone(conversa.telefone);
  const subtitulo = [nome !== telefone && telefone, numero?.nome].filter(Boolean).join(" · ");
  const { id, ultima_em, nao_lidas, arquivada, atendimento } = conversa;
  const { envios, reconciliar } = saida;
  const locais = useMemo(() => envios.filter(m => m.conversa_id === id), [envios, id]);
  const mensagens = useMemo(() => salvas || locais.length ? juntarMensagens(salvas ?? [], locais) : null, [salvas, locais]);
  const ultima = mensagens?.at(-1);
  const enviando = locais.some(m => m.emFila !== undefined);
  const responderAgora = ultima && !ultima.apagada_em && !ultima.saida && !ultima.importada && ultima.estado === "recebida";
  const acaoAgente = atendimento === "equipe" || mensagens?.some(m => m.resposta_agente_a)
    ? "Voltar para o agente" : "Passar para o agente";
  const aviso = conversa.aviso_repasse || (atendimento === "aguardando" && ultima?.decisao_agente && motivos[ultima.decisao_agente]);
  const mudou = passagem && (passagem.mensagemId !== (ultima?.id ?? null) || passagem.atendimento !== atendimento);
  const semConfirmacao = ultima && ["enviando", "incerta", "falhou"].includes(ultima.estado);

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
        reconciliar(recentes);
        setMensagens((antes) => {
          if (!antes?.length || !recentes.length) return recentes;
          const indice = antes.findIndex((m) => m.id === recentes[0].id);
          return indice > 0 ? [...antes.slice(0, indice), ...recentes] : recentes;
        });
        if (!paginou.current) setTemMais(data.length === tamanho);
        if (config.marcar_lida && !document.hidden && noFim.current) void marcar();
      });
    return () => { ativo = false; };
  }, [id, revisao, config.marcar_lida, marcar, reconciliar]);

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
    if (carregando || !salvas?.length) return;
    const primeira = salvas[0];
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
      .eq("id",id).eq("arquivada",false).eq("atendimento", atendimento === "novo" ? "novo" : "aguardando").select("id").single();
    setAlterando(false);
    atualizar();
    if (error) return toast("A conversa mudou. Confira quem está atendendo.", "error");
    setFalhaPassagem("");
  }

  function abrirPassagem() {
    if (!salvas || passando || enviando) return toast("Aguarde a atualização das mensagens.", "error");
    setFalhaPassagem("");
    setPassagem({ mensagemId: ultima?.id ?? null, atendimento });
  }

  async function passarAgente() {
    if (!passagem || passando || mudou || semConfirmacao || enviando) return;
    setPassando(true);
    setPassagem(undefined);
    try {
      const r = await chamarChat<{ respondeu?: boolean }>({
        acao: "passarAgente", numeroId: conversa.numero_id, conversaId: id, ...passagem,
      });
      if (r.respondeu) toast("Conversa com o agente.");
    } catch (e) {
      setFalhaPassagem(erroChat(e));
    } finally {
      setPassando(false);
      atualizar();
    }
  }

  function enviarMensagem(texto: string, anexo?: File, substituir?: string) {
    noFim.current = true;
    setNova(false);
    setFalhaPassagem("");
    saida.enviar(conversa, texto, anexo, substituir);
  }

  useEffect(() => {
    const tela = window.matchMedia(telaLarga);
    function ajustar() {
      setPainel(tela.matches);
      setModal(false);
    }
    tela.addEventListener("change", ajustar);
    return () => tela.removeEventListener("change", ajustar);
  }, []);

  function mostrarFicha() {
    if (window.matchMedia(telaLarga).matches) setPainel(!painel);
    else setModal(true);
  }

  const ficha = <Perfil pessoa={conversa} atualizar={atualizar} revisaoPedidos={revisaoPedidos + alteracoes}
    notas={<NotasInternas mensagens={salvas ?? []} habilitado={config.ativo && config.notas_internas} atualizar={atualizar} />} />;

  return (
    <>
      <section aria-label={`Conversa com ${nome}`} className="flex min-w-0 flex-1 flex-col bg-white">
        <header className="flex min-h-16 shrink-0 items-center gap-1 border-b border-border px-1.5 sm:min-h-[72px] sm:gap-2 sm:px-5">
          <IconButton size="toque" aria-label="Voltar às conversas" className="lg:hidden" onClick={voltar}><ArrowLeft className="size-5" /></IconButton>
          <button type="button" aria-label={`Ver ficha de ${nome}`} onClick={mostrarFicha} className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left">
            <Avatar nome={nome} foto={conversa.foto_whatsapp} className="size-8 text-xs sm:size-10 sm:text-sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold sm:text-base">{nome}</span>
              {subtitulo && <span className="block truncate text-xs text-neutro-500">{subtitulo}</span>}
            </span>
          </button>
          {nao_lidas > 0 && !config.marcar_lida && <IconButton size="toque" title="Marcar como lida" aria-label="Marcar como lida" onClick={marcar}><CheckCheck className="size-4" /></IconButton>}
          {atendimento !== "equipe" && <IconButton size="toque" title={arquivada ? "Reabrir" : "Encerrar e arquivar"} disabled={alterando || enviando}
            aria-label={arquivada ? "Reabrir conversa" : "Arquivar conversa"} onClick={arquivar}>
            {arquivada ? <ArchiveRestore className="size-[18px]" /> : <Archive className="size-[18px]" />}
          </IconButton>}
          {conversa.cliente_id && !painel && <IconButton aria-label="Pedidos do cliente" size="toque" aria-haspopup="dialog"
            onClick={() => abrirPedido("lista")}><ClipboardList /></IconButton>}
          <IconButton size="toque" title="Ficha do contato" aria-label="Ficha do contato" onClick={mostrarFicha}><ContactRound className="size-[18px]" /></IconButton>
        </header>
        {!arquivada && <div className={`flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-border px-3 py-1.5 sm:px-4 ${
          atendimento === "agente" ? "bg-berinjela-50" : atendimento === "aguardando" ? "bg-atencao-bg text-atencao-text" :
          atendimento === "equipe" ? "bg-salvia-bg text-salvia-text" : "bg-neutro-50"}`}>
          <div role="status" className="min-w-0 grow text-xs leading-relaxed">
            <span className="flex items-center gap-1.5 font-semibold">
              {atendimento === "agente" ? <Bot className="size-4 shrink-0" /> : <Users className="size-4 shrink-0" />}
              {atendimento === "agente" ? (conversa.agente_respondendo ? "Agente preparando a resposta" : "Com o agente") :
                atendimento === "aguardando" ? "Aguardando equipe" : atendimento === "equipe" ? "Com a equipe" : "Nova conversa"}
            </span>
            {aviso && <span className="mt-0.5 block">{aviso}</span>}
            {atendimento === "agente" && !conversa.agente_respondendo &&
              <span className="mt-0.5 block">Aguardando a próxima mensagem do cliente.</span>}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {atendimento !== "agente" && numero?.estado === "conectado" &&
              <IconButton aria-label={acaoAgente} disabled={!salvas || enviando || alterando} loading={passando} onClick={abrirPassagem}><Bot /></IconButton>}
            {atendimento === "equipe" ?
              <IconButton tone="secondary" aria-label="Encerrar e arquivar a conversa" disabled={enviando} loading={alterando} onClick={arquivar}><Archive /></IconButton> :
              <IconButton tone="secondary" loading={alterando} aria-label="Assumir conversa" onClick={assumir}><UserRoundCheck /></IconButton>}
          </div>
          {falhaPassagem && !(falhaPassagem.startsWith("Envio sem confirmação") && ultima?.resposta_agente_a && ["enviada","entregue","lida"].includes(ultima.estado)) && <p role="alert" className="w-full pb-1 text-xs leading-relaxed text-erro-text">{falhaPassagem}{" "}
            {/OpenAI|pausado/.test(falhaPassagem) && <Link href="/configuracoes?aba=agente" className="underline">Configurar agente</Link>}
          </p>}
        </div>}
        <div ref={rolagem} role="log" aria-label="Mensagens" aria-live="polite" className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#f7f4f0] px-3 [overflow-anchor:none] sm:px-5"
          onScroll={(e) => {
            const el = e.currentTarget;
            if ("hidePopover" in el) el.querySelector<HTMLElement>("[popover]:popover-open")?.hidePopover();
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
              <Bolha m={m} abrirPedido={conversa.cliente_id ? abrirPedido : undefined} escolher={numero?.estado === "conectado" ? escolher : undefined} mostrarDia={!i || diaChat(m.criada_em) !== diaChat(mensagens[i-1].criada_em)}
                repetir={m.estado === "falhou" && atendimento !== "agente" && !arquivada && numero?.estado === "conectado" &&
                  locais.some(l => l.id === m.id) ? () => enviarMensagem(m.texto, m.anexo, m.id) : undefined} />
            </div>)}
          </div>
        </div>
        {nova && <button className="min-h-10 cursor-pointer bg-berinjela-50 px-3 text-xs font-semibold" onClick={() => {
          if (rolagem.current) rolagem.current.scrollTop = rolagem.current.scrollHeight;
        }}>Ir ao fim da conversa</button>}
        {atendimento === "agente" && <p className="border-t border-border p-4 text-center text-xs leading-relaxed text-neutro-500">Assuma para responder no lugar do agente.</p>}
        {numero?.estado === "conectado" ? <div className={atendimento === "agente" ? "hidden" : "contents"}>
          <Compositor conversa={conversa} config={config} ultimaId={ultima?.id} enviarMensagem={enviarMensagem} passar={abrirPassagem}
            atalhos={atalhos} gerenciar={gerenciar} assumir={assumir} />
        </div> :
          <Link href="/configuracoes?aba=whatsapp" className="block border-t border-border p-4 text-center text-sm text-atencao-text underline">Reconectar WhatsApp para enviar mensagens</Link>}
      </section>
      {painel && <aside aria-label="Ficha do contato" className="hidden w-[272px] shrink-0 overflow-y-auto overscroll-contain border-l border-border px-5 pb-5 [scrollbar-width:thin] xl:block 2xl:w-[300px] [&_:focus-visible]:outline-rosa!">
        <div className="mb-3 flex h-[72px] items-center justify-between"><h2 className="text-sm font-semibold">Contato</h2>
          <IconButton aria-label="Fechar ficha" onClick={() => setPainel(false)}><X className="size-4" /></IconButton>
        </div>
        {ficha}
      </aside>}
      {escolha && <RevisarMensagem escolha={escolha} nome={nome} fechar={() => escolher(undefined)}
        aplicar={(id, dados) => {
          setMensagens(antes => antes?.map(m => m.id !== id ? m : {
            ...m, ...dados, nota_agente: m.pedido_agente_id ? m.nota_agente : null,
          }) ?? null);
          atualizar();
        }} />}
      <Modal open={!!passagem} onClose={() => setPassagem(undefined)} title={acaoAgente} maxWidth="max-w-md">
        <div className="space-y-4 text-sm leading-relaxed">
          {!config.ativo ? <p>O agente está pausado. Ative o agente para passar esta conversa.</p> :
            mudou ? <p role="alert">A conversa mudou. Confira a última mensagem antes de continuar.</p> :
            semConfirmacao || enviando ? <p>O último envio está pendente ou falhou. Confira a entrega antes de passar a conversa.</p> :
            <>
              <p className="font-medium [overflow-wrap:anywhere]">{responderAgora
                ? `A última mensagem de ${nome} está sem resposta. O agente vai responder agora pelo WhatsApp.`
                : `O agente vai aguardar a próxima mensagem de ${nome}. Nenhuma mensagem será enviada agora.`}</p>
              <p className="text-neutro-700">Ele continua o atendimento até precisar da equipe. Você pode assumir a conversa a qualquer momento.</p>
            </>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => setPassagem(undefined)}>Cancelar</Button>
            {!config.ativo ? <Link href="/configuracoes?aba=agente" className="inline-flex min-h-11 items-center px-2 font-semibold text-rosa underline">Configurar agente</Link> :
              !mudou && !semConfirmacao && !enviando &&
              <Button onClick={() => passarAgente()}><Bot className="size-4" />{responderAgora ? "Passar e responder" : "Passar e aguardar"}</Button>}
          </div>
        </div>
      </Modal>
      {conversa.cliente_id && (pedido === "lista" ?
        <Modal open onClose={() => abrirPedido("")} title={`Pedidos de ${conversa.cliente_nome || nome}`}>
          <PedidosCliente key={conversa.cliente_id} cliente={conversa.cliente_id} revisao={revisaoPedidos + alteracoes} aoAlterar={aoAlterar} />
        </Modal> : pedido && <PedidoAtendimento key={pedido} cliente={conversa.cliente_id} id={pedido}
          abrir={abrirPedido} fechar={() => abrirPedido("")} aoAlterar={aoAlterar} />)}
      <Modal open={modal} onClose={() => setModal(false)} title="Ficha do contato" maxWidth="max-w-sm">
        {ficha}
      </Modal>
    </>
  );
}
