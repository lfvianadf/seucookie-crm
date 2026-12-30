"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Archive, ArrowLeft, Bot, Check, ChartNoAxesCombined, ChevronDown, MessagesSquare, Search, Settings, Smartphone, SquarePen, UserPlus, ListFilter, Users, X, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { IconButton, IconLink } from "@/components/ui/icon-button";
import { Label, Select } from "@/components/ui/field";
import { InputTelefone } from "@/components/ui/input-telefone";
import { Modal } from "@/components/modal";
import { ClienteModal } from "@/components/cliente-modal";
import { createClient } from "@/lib/supabase/client";
import { buscaChat, chamarChat, diaChat, erroChat, exibirTelefone, horarioChat, nomeConversa } from "@/lib/chat";
import type { Atalho, ClienteChat, Configuracao, Conversa, Numero } from "@/lib/types/chat";
import { Avatar, BuscarCliente, Perfil } from "./perfil";
import { Janela } from "./janela";
import { CACHE_PERFIL } from "../../../supabase/functions/chat-whatsapp/whatsapp";
import { useEnvios } from "./use-envios";
import { PreferenciasChat } from "./configuracao";
import { GerenciarAtalhos } from "./atalhos";

type Pessoa = Conversa | ClienteChat;
const ajustes = ["Filtros", "Atalhos", "Preferências"] as const;
const filtros = ["Abertas", "Aguardando equipe", "Com a equipe", "Com o agente", "Não lidas", "Arquivadas"] as const;
type Filtro = typeof filtros[number];
const acao = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors";
const conectar = "/configuracoes?aba=whatsapp";
const pagina = 50;

function NovaConversa({ numeros, inicial, fechar, abrir }: {
  numeros: Numero[]; inicial: ClienteChat | null; fechar: () => void; abrir: (id: string) => void;
}) {
  const [linha, setLinha] = useState(numeros[0]?.id ?? "");
  const [telefone, setTelefone] = useState(inicial?.cliente_telefone ?? "");
  const [cliente, setCliente] = useState(inicial);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  return (
    <Modal open onClose={fechar} title="Nova conversa">
      {!numeros.length ? <div className="space-y-4">
        <p className="text-sm text-neutro-500">Conecte um número da loja para enviar e receber mensagens.</p>
        <Link href={conectar} className={`${acao} bg-rosa text-white hover:bg-rosa-hover`}><Smartphone className="size-4" />Conectar WhatsApp</Link>
      </div> :
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault();
          const digitos = String(new FormData(e.currentTarget).get("telefone"));
          if (!/^[1-9]\d{9,10}$/.test(digitos)) return setErro("Informe o telefone com DDD.");
          setOcupado(true);
          setErro("");
          try {
            const { id } = await chamarChat<{ id: string }>({ acao: "abrir", numeroId: linha, telefone: "55" + digitos });
            abrir(id);
          } catch (e) { setErro(erroChat(e)); }
          finally { setOcupado(false); }
        }}>
          <div>
            <Label htmlFor="remetente">Número da loja</Label>
            <Select id="remetente" value={linha} onChange={(e) => setLinha(e.target.value)}>
              {numeros.map((n) => <option key={n.id} value={n.id}>{n.nome} · {n.telefone && exibirTelefone(n.telefone)}</option>)}
            </Select>
          </div>
          {!cliente && <div>
            <p className="mb-1.5 text-xs font-medium">Escolher cliente</p>
            <BuscarCliente escolher={(c) => { setCliente(c); setTelefone(c.cliente_telefone); setErro(""); }} />
          </div>}
          {cliente && <button type="button" className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg bg-berinjela-50 px-3 text-sm" onClick={() => { setCliente(null); setTelefone(""); }}>
            <span className="truncate font-medium">{cliente.cliente_nome}</span><span className="text-xs underline">Trocar</span>
          </button>}
          <div>
            <Label htmlFor="telefone">Telefone com DDD</Label>
            <InputTelefone id="telefone" name="telefone" value={telefone} readOnly={!!cliente} onChange={setTelefone} required />
          </div>
          <p className="text-xs text-neutro-500">A conversa abre sem enviar uma mensagem.</p>
          {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
          <Button loading={ocupado}>Abrir conversa</Button>
        </form>}
    </Modal>
  );
}

function CaixaVazia({ conectado }: { conectado: boolean }) {
  return (
    <div className="hidden min-w-0 flex-1 flex-col items-center justify-center bg-neutro-50/70 p-6 text-center lg:flex">
      <Image src="/logo-mascote.png" alt="" width={84} height={84} className="mb-5 rounded-full" />
      <h2 className="text-xl font-semibold">{conectado ? "Sua caixa de entrada" : "Conecte o WhatsApp da loja"}</h2>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-neutro-500">
        {conectado ? "Selecione uma conversa para responder ou abra a ficha de um cliente." :
          "Pareie um número para receber pedidos por aqui. Enquanto isso, selecione um cliente para ver os pedidos e cadastrar apelidos."}
      </p>
      {!conectado && <Link href={conectar} className={`${acao} mt-5 bg-berinjela text-white hover:bg-berinjela/90`}><Smartphone className="size-4" />Conectar número</Link>}
      <Link href="/configuracoes?aba=agente" className={`${acao} mt-2 text-neutro-700 hover:bg-berinjela-50`}><Bot className="size-4" /> Configurar agente</Link>
    </div>
  );
}

export function Chat({ config, atalhos: atalhosIniciais, numeros: iniciais, conversaInicial, clienteInicial }: {
  config: Configuracao; atalhos: Atalho[]; numeros: Numero[]; conversaInicial?: string; clienteInicial?: string;
}) {
  const [numeros, setNumeros] = useState(iniciais);
  const [atalhos, setAtalhos] = useState(atalhosIniciais);
  const [verClientes, setVerClientes] = useState(!conversaInicial && (!!clienteInicial || !iniciais.length));
  const [selecao, setSelecao] = useState(conversaInicial ?? clienteInicial ?? "");
  const [detalhe, setDetalhe] = useState<Pessoa | null>(null);
  const [lista, setLista] = useState<Pessoa[] | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("Abertas");
  const [opcoes, setOpcoes] = useState<typeof ajustes[number] | null>(null);
  const [fila, setFila] = useState(0);
  const [linha, setLinha] = useState("");
  const [termo, setTermo] = useState("");
  const [limite, setLimite] = useState(pagina);
  const [nova, setNova] = useState<{ cliente: ClienteChat | null } | null>(null);
  const [erro, setErro] = useState("");
  const [revisao, setRevisao] = useState(0);
  const [revisaoPedidos, setRevisaoPedidos] = useState(0);
  const atualizar = useCallback(() => setRevisao((v) => v + 1), []);
  const saida = useEnvios(atualizar);
  const conectados = numeros.filter((n) => n.estado === "conectado");
  const pessoa = detalhe && ("vinculo" in detalhe ? verClientes && detalhe.cliente_id === selecao :
    !verClientes && detalhe.id === selecao) ? detalhe : null;

  useEffect(() => {
    const db = createClient();
    let timer: ReturnType<typeof setTimeout>;
    function recarregar() {
      clearTimeout(timer);
      timer = setTimeout(atualizar, 180);
    }
    async function recarregarNumeros() {
      const { data } = await db.from("chat_numeros").select("id,nome,estado,telefone").order("nome");
      if (data) setNumeros(data);
    }
    async function recarregarAtalhos() {
      const { data } = await db.from("chat_atalhos").select("*").order("codigo");
      if (data) setAtalhos(data);
    }
    const canal = db.channel("caixa-seucookie");
    for (const tabela of ["chat_conversas", "chat_contatos", "chat_mensagens"]) {
      canal.on("postgres_changes", { event: "*", schema: "public", table: tabela }, recarregar);
    }
    canal.on("postgres_changes", { event: "*", schema: "public", table: "pedidos" }, () => {
      setRevisaoPedidos((n) => n + 1);
      recarregar();
    });
    canal.on("postgres_changes", { event: "*", schema: "public", table: "chat_numeros" }, recarregarNumeros)
      .subscribe((estado) => { if (estado === "SUBSCRIBED") recarregar(); });
    const voltar = () => {
      if (!document.hidden) { recarregar(); void recarregarNumeros(); void recarregarAtalhos(); setRevisaoPedidos((n) => n + 1); }
    };
    document.addEventListener("visibilitychange", voltar);
    const intervalo = setInterval(voltar, 30000);
    return () => {
      clearTimeout(timer);
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", voltar);
      void db.removeChannel(canal);
    };
  }, [atualizar]);

  useEffect(() => {
    const db = createClient();
    let ativo = true;
    const timer = setTimeout(async () => {
      const conversas = db.from("chat_caixa").select("*").eq("arquivada", filtro === "Arquivadas")
        .order("atividade", { ascending: false }).order("id");
      if (linha) conversas.eq("numero_id", linha);
      if (filtro === "Não lidas") conversas.gt("nao_lidas", 0);
      if (filtro === "Aguardando equipe") conversas.eq("atendimento", "aguardando");
      if (filtro === "Com a equipe") conversas.eq("atendimento", "equipe");
      if (filtro === "Com o agente") conversas.eq("atendimento", "agente");
      const query = verClientes ?
        db.from("chat_diretorio").select("*").order("cliente_nome").order("cliente_id") : conversas;
      if (termo.trim()) query.regexIMatch("busca", buscaChat(termo));
      const [result, pendentes] = await Promise.all([
        query.limit(limite + 1),
        !verClientes && !termo && !linha && filtro === "Abertas" ?
          db.from("chat_caixa").select("id", { count: "exact", head: true }).eq("atendimento","aguardando").eq("arquivada",false) : null,
      ]);
      if (!ativo) return;
      setFila(pendentes?.count ?? result.data?.filter(c => "atendimento" in c && c.atendimento === "aguardando").length ?? 0);
      setLista(result.data ?? []);
      setErro(result.error ? "Falha ao carregar a lista." : "");
    }, termo ? 220 : 0);
    return () => { ativo = false; clearTimeout(timer); };
  }, [linha, filtro, verClientes, termo, limite, revisao]);

  useEffect(() => {
    if (!selecao) return;
    let ativo = true;
    const db = createClient();
    const query = verClientes ? db.from("chat_diretorio").select("*").eq("cliente_id", selecao) :
      db.from("chat_caixa").select("*").eq("id", selecao);
    query.maybeSingle().then(({ data, error }) => {
      if (!ativo) return;
      if (error || !data) { setErro("Não foi possível abrir o contato."); setSelecao(""); return; }
      setDetalhe(data);
    });
    return () => { ativo = false; };
  }, [selecao, verClientes, revisao]);

  // A lista aparece de imediato. Fotos antigas são renovadas em pequenos lotes, sem bloquear a leitura.
  const consultas = useRef(new Map<string, number>());
  useEffect(() => {
    if (verClientes || document.hidden) return;
    const agora = Date.now();
    const recentes = [pessoa, ...(lista ?? []).slice(0, limite)];
    for (const numero of numeros) {
      if (numero.estado !== "conectado") continue;
      const conversas: string[] = [];
      for (const c of recentes) {
        if (!c || !("numero_id" in c) || c.numero_id !== numero.id ||
            (c.perfil_whatsapp_em && agora - Date.parse(c.perfil_whatsapp_em) < CACHE_PERFIL) ||
            agora - (consultas.current.get(c.id) ?? 0) < 15 * 60_000) continue;
        consultas.current.set(c.id, agora);
        conversas.push(c.id);
        if (conversas.length === 5) break;
      }
      if (conversas.length) void chamarChat<{ atualizados: number }>({ acao: "perfis", numeroId: numero.id, conversas })
        .then(r => { if (r.atualizados) atualizar(); }).catch(() => {});
    }
  }, [pessoa, lista, limite, numeros, verClientes, atualizar]);

  function mudarAba(clientes: boolean) {
    setVerClientes(clientes);
    setLista(null);
    setLimite(pagina);
    setTermo("");
    setSelecao("");
    setDetalhe(null);
  }

  function abrir(id: string) {
    setNova(null);
    mudarAba(false);
    setLinha("");
    setFiltro("Abertas");
    setSelecao(id);
    atualizar();
  }

  const voltar = () => { setSelecao(""); setDetalhe(null); };
  const filtrado = filtro !== "Abertas" || !!linha;
  function filtrar(valor: Filtro, numero = "") {
    if (verClientes) mudarAba(false);
    setFiltro(valor);
    setLinha(numero);
    setLimite(pagina);
    setOpcoes(null);
  }
  return (
    <div className="flex h-full min-h-0 overflow-hidden bg-white"
      data-rascunho={saida.envios.some(m => m.emFila !== undefined || m.erro) ? "" : undefined}>
        <section aria-label="Caixa de entrada" className={`w-full shrink-0 flex-col lg:flex lg:w-[300px] lg:border-r lg:border-border xl:w-[324px] 2xl:w-[356px] ${selecao ? "hidden" : "flex"}`}>
          <header className="flex h-[72px] shrink-0 items-center gap-1 px-4">
            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-semibold tracking-tight">Chat</h1>
              <Link href={conectar} className="flex w-fit max-w-full items-center gap-1.5 text-xs text-neutro-500 hover:underline">
                <span className={`size-2 shrink-0 rounded-full ${conectados.length ? "bg-salvia" : "bg-atencao"}`} />
                <span className="truncate">{conectados.length ? (conectados.length === 1 ? "1 número conectado" : `${conectados.length} números conectados`) : "Conectar WhatsApp"}</span>
              </Link>
            </div>
            <IconLink href="/configuracoes?aba=indicadores" aria-label="Indicadores do agente" prefetch={false}><ChartNoAxesCombined /></IconLink>
            <IconButton aria-label="Configurações do chat" title="Configurações do chat" onClick={() => setOpcoes("Preferências")}><Settings className="size-[18px]" /></IconButton>
            {verClientes ? <ClienteModal aoSalvar={atualizar} trigger={<IconButton aria-label="Novo cliente" tone="primary" aria-haspopup="dialog"><UserPlus /></IconButton>} /> :
              <IconButton tone="primary" aria-haspopup="dialog" aria-label="Nova conversa" onClick={() => setNova({ cliente: null })}><SquarePen /></IconButton>}
          </header>
          <div className="flex border-b border-border px-4">
            {["Conversas","Clientes"].map((titulo,i) => (
              <button key={titulo} type="button" aria-pressed={!!i === verClientes} onClick={() => { if (!!i !== verClientes) mudarAba(!!i); }}
                className={`min-h-11 flex-1 cursor-pointer border-b-2 text-sm font-semibold transition-colors ${!!i === verClientes ? "border-rosa! text-rosa" : "border-transparent! text-neutro-500 hover:text-berinjela"}`}>{titulo}</button>
            ))}
          </div>
          <div className="flex items-center gap-2 px-3.5 py-3">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutro-500" />
              <input aria-label="Buscar por nome, apelido ou telefone" placeholder={verClientes ? "Buscar cliente" : "Buscar conversa"} type="search"
                className="h-11 w-full rounded-xl border border-transparent! bg-neutro-100 pr-2 pl-9 text-sm focus:bg-white sm:h-10"
                value={termo} maxLength={90} onChange={(e) => { setTermo(e.target.value); setLimite(pagina); }} />
            </div>
            {!verClientes && <IconButton aria-label="Filtrar conversas" title="Filtrar conversas" className={filtrado ? "bg-berinjela-50 text-rosa!" : ""} onClick={() => setOpcoes("Filtros")}>
              <ListFilter className="size-[19px]" />
            </IconButton>}
          </div>
          {!verClientes && filtrado && <button type="button" onClick={() => filtrar("Abertas")} aria-label="Limpar filtros"
            className="mx-3.5 mb-2 flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg bg-berinjela-50 px-3 text-left text-xs font-medium hover:bg-berinjela-100">
            <span className="truncate">{[filtro, numeros.find(n=>n.id===linha)?.nome].filter(Boolean).join(" · ")}</span><X className="size-4 shrink-0" />
          </button>}
          {!verClientes && !filtrado && !termo && fila > 0 && <button type="button" onClick={() => filtrar("Aguardando equipe")}
            className="mx-3.5 mb-2 flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-atencao-bg px-3 text-xs font-semibold text-atencao-text hover:bg-atencao/20">
            <Users className="size-4" /> Aguardando equipe <span className="ml-auto">{fila}</span><ChevronRight className="size-3.5" />
          </button>}
          <div className="min-h-0 flex-1 divide-y divide-border/65 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
            {!lista?.length && <div role="status" className="flex flex-col items-center gap-3 px-5 py-10 text-center text-sm text-neutro-500">
              {verClientes ? <Search className="size-6" /> : filtro === "Arquivadas" ? <Archive className="size-6" /> : <MessagesSquare className="size-6" />}
              {erro || (!lista ? "Carregando…" : termo ? "Nenhum resultado para essa busca." :
                verClientes ? "Nenhum cliente cadastrado." : filtro === "Não lidas" ? "Tudo lido." : filtro === "Aguardando equipe" ? "Nenhuma conversa aguardando a equipe." :
                filtro === "Arquivadas" ? "Nenhuma conversa arquivada." : "Nenhuma conversa aberta.")}
              {erro && <Button size="sm" variant="secondary" onClick={atualizar}>Tentar novamente</Button>}
            </div>}
            {lista?.slice(0,limite).map((c) => {
              const conversa = "id" in c ? c : null;
              const id = conversa?.id ?? c.cliente_id!;
              const nome = nomeConversa(c);
              const telefone = exibirTelefone(c.telefone);
              const detalheContato = conversa?.previa || (nome !== telefone ? telefone : "");
              const ativa = selecao === id;
              return (
                <button type="button" key={id} aria-pressed={ativa} onClick={() => { setDetalhe(c); setSelecao(id); }}
                  className={`flex w-full cursor-pointer items-center gap-3 border-l-[3px] px-3.5 py-3.5 text-left transition-colors focus-visible:-outline-offset-2 ${ativa ? "border-l-rosa! bg-rosa/[0.075]" : "border-l-transparent! hover:bg-neutro-50"}`}>
                  <Avatar nome={nome} foto={c.foto_whatsapp} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{nome}</span>
                      {conversa?.ultima_em && <span className="shrink-0 text-[11px] text-neutro-500">{diaChat(conversa.ultima_em) === diaChat(new Date().toISOString()) ? horarioChat(conversa.ultima_em) : diaChat(conversa.ultima_em).slice(0,5)}</span>}
                      {!conversa && ativa && <Check className="size-4 shrink-0 text-rosa" />}
                    </span>
                    {(detalheContato || !!conversa?.nao_lidas) && <span className="mt-1 flex items-center justify-between gap-2">
                      <span className={`truncate text-[13px] ${conversa?.nao_lidas ? "font-medium text-berinjela" : "text-neutro-500"}`}>{detalheContato}</span>
                      {!!conversa?.nao_lidas && <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-rosa px-1 text-[11px] font-semibold text-white">{conversa.nao_lidas}</span>}
                    </span>}
                    {conversa && (numeros.length > 1 || ["agente","aguardando"].includes(conversa.atendimento)) && <span className="mt-1.5 flex items-center gap-2 text-[11px] text-neutro-500">
                      {conversa.atendimento === "aguardando" && <Badge tone="atencao" className="shrink-0 text-[11px]">Na fila</Badge>}
                      {conversa.atendimento === "agente" && <Badge className="shrink-0 text-[11px]"><Bot className="size-3.5" /> {conversa.agente_respondendo ? "Respondendo" : "Com o agente"}</Badge>}
                      {numeros.length > 1 && <span className="truncate">{numeros.find((n) => n.id === conversa.numero_id)?.nome}</span>}
                    </span>}
                    {!conversa && !!c.apelidos.length && <span className="mt-1 block truncate text-xs text-rosa">{c.apelidos.join(" · ")}</span>}
                  </span>
                </button>
              );
            })}
            {lista && lista.length > limite && <Button variant="ghost" className="w-full" onClick={() => setLimite(limite + pagina)}>Ver mais <ChevronDown className="size-4" /></Button>}
          </div>
        </section>
        {!selecao ? <CaixaVazia conectado={!!conectados.length} /> : !pessoa ? <p role="status" className="m-auto text-sm text-neutro-500">Abrindo…</p> :
          "vinculo" in pessoa ? <section className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-2 border-b border-border p-2.5 lg:px-5 lg:py-4">
              <IconButton size="toque" aria-label="Voltar aos clientes" className="lg:hidden" onClick={voltar}><ArrowLeft className="size-5" /></IconButton>
              <h2 className="font-semibold">Ficha do cliente</h2>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6">
              <div className="mx-auto max-w-xl">
                <Perfil key={pessoa.cliente_id} pessoa={pessoa} atualizar={atualizar} revisaoPedidos={revisaoPedidos} iniciar={() => setNova({ cliente: pessoa })} />
              </div>
            </div>
          </section> :
          <Janela saida={saida} atalhos={atalhos} gerenciar={() => setOpcoes("Atalhos")} key={pessoa.id} conversa={pessoa} numero={numeros.find((n) => n.id === pessoa.numero_id)} config={config} voltar={voltar} revisao={revisao} revisaoPedidos={revisaoPedidos} atualizar={atualizar} />}
      <Modal open={!!opcoes} title="Configurações do chat" onClose={() => setOpcoes(null)} maxWidth="max-w-xl">
        <div className="mb-5 flex rounded-xl bg-neutro-100 p-1">
          {ajustes.map(a => <button key={a} type="button" aria-pressed={opcoes === a}
            className={`min-h-11 flex-1 cursor-pointer rounded-lg px-1 text-xs font-semibold sm:text-sm ${opcoes === a ? "bg-white shadow-sm" : "text-neutro-500 hover:text-berinjela"}`}
            onClick={() => setOpcoes(a)}>{a}</button>)}
        </div>
        {opcoes === "Filtros" && <form className="space-y-4" onSubmit={e => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          filtrar(form.get("filtro") as Filtro, String(form.get("linha")));
        }}>
          <div><Label htmlFor="filtro-caixa">Mostrar conversas</Label>
            <Select id="filtro-caixa" name="filtro" defaultValue={filtro}>{filtros.map(f => <option key={f}>{f}</option>)}</Select>
          </div>
          <div><Label htmlFor="filtro-numero">Número da loja</Label>
            <Select id="filtro-numero" name="linha" defaultValue={linha}>
              <option value="">Todos os números</option>
              {numeros.map(n => <option key={n.id} value={n.id}>{n.nome}</option>)}
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => filtrar("Abertas")}>Limpar</Button>
            <Button>Aplicar filtros</Button>
          </div>
        </form>}
        {opcoes === "Atalhos" && <GerenciarAtalhos atalhos={atalhos} aoMudar={setAtalhos} />}
        {opcoes === "Preferências" && <>
          <PreferenciasChat config={config} compacto />
          <div className="mt-5 flex flex-wrap items-center justify-between gap-1 border-t border-border pt-3">
            <Link href={conectar} className={`${acao} hover:bg-berinjela-50`}><Smartphone className="size-4" />WhatsApp</Link>
            <Link href="/configuracoes?aba=agente" className={`${acao} hover:bg-berinjela-50`}><Bot className="size-4" />Configurar agente</Link>
          </div>
        </>}
      </Modal>
      {nova && <NovaConversa numeros={conectados} inicial={nova.cliente} fechar={() => setNova(null)} abrir={abrir} />}
    </div>
  );
}
