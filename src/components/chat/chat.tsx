"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Archive, ArrowLeft, Bot, Check, ChevronDown, MessageSquarePlus, MessagesSquare, Search, Settings, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Label, Select } from "@/components/ui/field";
import { InputTelefone } from "@/components/ui/input-telefone";
import { Modal } from "@/components/modal";
import { ClienteModal } from "@/components/cliente-modal";
import { createClient } from "@/lib/supabase/client";
import { buscaChat, chamarChat, diaChat, erroChat, exibirTelefone, horarioChat, nomeConversa } from "@/lib/chat";
import type { ClienteChat, Configuracao, Conversa, Numero } from "@/lib/types/chat";
import { Avatar, BuscarCliente, Perfil } from "./perfil";
import { Janela } from "./janela";

type Pessoa = Conversa | ClienteChat;
type Filtro = "Abertas" | "Não lidas" | "Arquivadas";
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

export function Chat({ config, numeros: iniciais, conversaInicial, clienteInicial }: {
  config: Configuracao; numeros: Numero[]; conversaInicial?: string; clienteInicial?: string;
}) {
  const [numeros, setNumeros] = useState(iniciais);
  const [verClientes, setVerClientes] = useState(!conversaInicial && (!!clienteInicial || !iniciais.length));
  const [selecao, setSelecao] = useState(conversaInicial ?? clienteInicial ?? "");
  const [detalhe, setDetalhe] = useState<Pessoa | null>(null);
  const [lista, setLista] = useState<Pessoa[] | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("Abertas");
  const [linha, setLinha] = useState("");
  const [termo, setTermo] = useState("");
  const [limite, setLimite] = useState(pagina);
  const [nova, setNova] = useState<{ cliente: ClienteChat | null } | null>(null);
  const [erro, setErro] = useState("");
  const [revisao, setRevisao] = useState(0);
  const [revisaoPedidos, setRevisaoPedidos] = useState(0);
  const atualizar = useCallback(() => setRevisao((v) => v + 1), []);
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
      if (!document.hidden) { recarregar(); void recarregarNumeros(); setRevisaoPedidos((n) => n + 1); }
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
      const query = verClientes ?
        db.from("chat_diretorio").select("*").order("cliente_nome").order("cliente_id") : conversas;
      if (termo.trim()) query.ilike("busca", buscaChat(termo));
      const result = await query.limit(limite + 1);
      if (!ativo) return;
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
  return (
    <div className="flex h-[calc(100dvh-101px)] min-h-0 flex-col md:h-[calc(100dvh-3rem)] xl:h-[calc(100dvh-4rem)]">
      <div className={`mb-4 items-center justify-between gap-2 ${selecao ? "hidden lg:flex" : "flex"}`}>
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="text-xl font-semibold sm:text-2xl">Chat</h1>
          <Link href={conectar} className="hidden items-center gap-2 text-xs font-medium text-neutro-500 hover:underline sm:flex">
            <span className={`size-2 rounded-full ${conectados.length ? "bg-salvia" : "bg-atencao"}`} />
            {conectados.length ? (conectados.length === 1 ? "1 número conectado" : `${conectados.length} números conectados`) : "WhatsApp desconectado"}
          </Link>
        </div>
        <div className="flex items-center gap-1.5">
          <Link href="/configuracoes?aba=chat" aria-label="Configurações do chat" className={`${acao} text-neutro-700 hover:bg-berinjela-50`}><Settings className="size-[18px]" /></Link>
          <Link href={conectar} className={`${acao} border border-border-strong bg-white hover:bg-berinjela-50 max-lg:hidden`}><Smartphone className="size-4" />WhatsApp</Link>
          {conectados.length ? <Button onClick={() => setNova({ cliente: null })}>
            <MessageSquarePlus className="size-4" />Nova conversa
          </Button> : <Link href={conectar} className={`${acao} bg-rosa text-white hover:bg-rosa-hover lg:hidden`}><Smartphone className="size-4" />Conectar</Link>}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 overflow-hidden rounded-2xl border border-border bg-white shadow-sm">
        <section aria-label="Caixa de entrada" className={`w-full shrink-0 flex-col lg:flex lg:w-72 lg:border-r lg:border-border xl:w-[306px] 2xl:w-[340px] ${selecao ? "hidden" : "flex"}`}>
          <div className="space-y-3 border-b border-border p-3.5">
            <div className="flex gap-1 rounded-lg bg-neutro-100 p-1">
              {["Conversas","Clientes"].map((titulo,i) => (
                <button key={titulo} type="button" aria-pressed={!!i === verClientes} onClick={() => mudarAba(!!i)}
                  className={`min-h-10 flex-1 cursor-pointer rounded-md text-sm font-medium transition-colors ${!!i === verClientes ? "bg-white shadow-sm" : "text-neutro-500 hover:text-berinjela"}`}>{titulo}</button>
              ))}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute top-3.5 left-3 size-4 text-neutro-500" />
              <input aria-label="Buscar por nome, apelido ou telefone" placeholder="Nome, apelido ou telefone" type="search"
                className="min-h-11 w-full rounded-lg border border-border bg-white pr-2 pl-9 text-sm focus:border-rosa"
                value={termo} maxLength={90} onChange={(e) => { setTermo(e.target.value); setLimite(pagina); }} />
            </div>
            {!verClientes && numeros.length > 1 && <Select aria-label="Filtrar por número da loja" value={linha} onChange={(e) => { setLinha(e.target.value); setLimite(pagina); }}>
              <option value="">Todos os números</option>
              {numeros.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
            </Select>}
            {!verClientes && <div className="flex items-center justify-between gap-1">
              {(["Abertas", "Não lidas", "Arquivadas"] as const).map((f) => <button type="button" key={f} aria-pressed={filtro === f}
                className={`min-h-10 cursor-pointer rounded-lg px-2 text-xs font-medium transition-colors ${filtro === f ? "bg-berinjela text-white" : "text-neutro-500 hover:bg-berinjela-50"}`}
                onClick={() => { setFiltro(f); setLimite(pagina); }}>{f}</button>)}
            </div>}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {!lista?.length && <div role="status" className="flex flex-col items-center gap-3 px-5 py-10 text-center text-sm text-neutro-500">
              {verClientes ? <Search className="size-6" /> : filtro === "Arquivadas" ? <Archive className="size-6" /> : <MessagesSquare className="size-6" />}
              {erro || (!lista ? "Carregando…" : termo ? "Nenhum resultado para essa busca." :
                verClientes ? "Nenhum cliente cadastrado." : filtro === "Não lidas" ? "Tudo lido." : filtro === "Arquivadas" ? "Nenhuma conversa arquivada." : "Nenhuma conversa aberta.")}
              {erro && <Button size="sm" variant="secondary" onClick={atualizar}>Tentar novamente</Button>}
            </div>}
            {lista?.slice(0,limite).map((c) => {
              const conversa = "id" in c ? c : null;
              const id = conversa?.id ?? c.cliente_id!;
              const nome = nomeConversa(c);
              const ativa = selecao === id;
              return (
                <button type="button" key={id} aria-pressed={ativa} onClick={() => { setDetalhe(c); setSelecao(id); }}
                  className={`flex w-full cursor-pointer items-center gap-3 border-l-[3px] px-3.5 py-4 text-left transition-colors focus-visible:ring-inset ${ativa ? "border-l-rosa! bg-rosa/[0.075]" : "border-l-transparent! hover:bg-neutro-50"}`}>
                  <Avatar nome={nome} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{nome}</span>
                      {conversa?.ultima_em && <span className="shrink-0 text-[11px] text-neutro-500">{diaChat(conversa.ultima_em) === diaChat(new Date().toISOString()) ? horarioChat(conversa.ultima_em) : diaChat(conversa.ultima_em).slice(0,5)}</span>}
                      {!conversa && ativa && <Check className="size-4 shrink-0 text-rosa" />}
                    </span>
                    <span className="mt-1 flex items-center justify-between gap-2">
                      <span className={`truncate text-[13px] ${conversa?.nao_lidas ? "font-medium text-berinjela" : "text-neutro-500"}`}>{conversa?.previa || exibirTelefone(c.telefone)}</span>
                      {!!conversa?.nao_lidas && <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-rosa px-1 text-[11px] font-semibold text-white">{conversa.nao_lidas}</span>}
                    </span>
                    {conversa && numeros.length > 1 && <span className="mt-1 block truncate text-[11px] text-neutro-500">{numeros.find((n) => n.id === conversa.numero_id)?.nome}</span>}
                    {!conversa && !!c.apelidos.length && <span className="mt-1 block truncate text-xs text-rosa">{c.apelidos.join(" · ")}</span>}
                  </span>
                </button>
              );
            })}
            {lista && lista.length > limite && <Button variant="ghost" className="w-full" onClick={() => setLimite(limite + pagina)}>Ver mais <ChevronDown className="size-4" /></Button>}
          </div>
          {verClientes && <div className="border-t border-border p-3"><ClienteModal aoSalvar={atualizar} trigger={<Button variant="secondary" className="w-full"><MessageSquarePlus className="size-4" />Novo cliente</Button>} /></div>}
        </section>
        {!selecao ? <CaixaVazia conectado={!!conectados.length} /> : !pessoa ? <p role="status" className="m-auto text-sm text-neutro-500">Abrindo…</p> :
          "vinculo" in pessoa ? <section className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-2 border-b border-border p-2.5 lg:px-5 lg:py-4">
              <IconButton size="toque" aria-label="Voltar aos clientes" className="lg:hidden" onClick={voltar}><ArrowLeft className="size-5" /></IconButton>
              <h2 className="font-semibold">Ficha do cliente</h2>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto bg-neutro-50/70 px-4 py-5">
              <div className="mx-auto max-w-md rounded-xl border border-border bg-white p-4 sm:p-6">
                <Perfil key={pessoa.cliente_id} pessoa={pessoa} atualizar={atualizar} revisaoPedidos={revisaoPedidos} iniciar={() => setNova({ cliente: pessoa })} />
              </div>
            </div>
          </section> :
          <Janela key={pessoa.id} conversa={pessoa} numero={numeros.find((n) => n.id === pessoa.numero_id)} config={config} voltar={voltar} revisao={revisao} revisaoPedidos={revisaoPedidos} atualizar={atualizar} />}
      </div>
      {nova && <NovaConversa numeros={conectados} inicial={nova.cliente} fechar={() => setNova(null)} abrir={abrir} />}
    </div>
  );
}
