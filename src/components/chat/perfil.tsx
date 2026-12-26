"use client";

import { IconButton, IconLink } from "@/components/ui/icon-button";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Save, MessagesSquare, ArrowUpRight, Check, Link2, Pencil, Plus, Search, Stamp, Unlink, UserPlus, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { type buscarPedidosDoCliente, criarCliente } from "@/lib/actions/clientes";
import { mesDe } from "@/lib/competencia";
import { calcularFidelidade, META_FIDELIDADE } from "@/lib/fidelidade";
import { formatarMoeda } from "@/lib/formatacao";
import { STATUS_LABEL } from "@/lib/pedido-status";
import { buscaChat, diaChat, exibirTelefone, nomeConversa } from "@/lib/chat";
import { Modal } from "@/components/modal";
import { Avatar as Iniciais } from "@/components/ui/avatar";
import { fotoWhatsApp, nomeContato } from "../../../supabase/functions/chat-whatsapp/whatsapp";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import type { ClienteChat, Conversa } from "@/lib/types/chat";

type Pessoa = ClienteChat | Conversa;

export function Avatar({ nome, foto, className = "size-10 text-sm" }: { nome: string; foto: string | null; className?: string }) {
  const [falhou, setFalhou] = useState("");
  const url = fotoWhatsApp(foto);
  if (!url || url === falhou) return <Iniciais nome={nome} className={className} />;
  return <Image src={url} alt="" width={96} height={96} unoptimized referrerPolicy="no-referrer"
    onError={() => setFalhou(url)} className={`shrink-0 rounded-full bg-neutro-100 object-cover ${className}`} />;
}

export function BuscarCliente({ escolher, inicial = "" }: { escolher: (cliente: ClienteChat) => void; inicial?: string }) {
  const [busca, setBusca] = useState(inicial);
  const [lista, setLista] = useState<ClienteChat[] | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    let ativo = true;
    const timer = setTimeout(async () => {
      const { data, error } = await createClient().from("chat_diretorio").select("*")
        .ilike("busca", buscaChat(busca)).order("cliente_nome").limit(12);
      if (ativo) { setLista(data); setErro(!!error); }
    }, 200);
    return () => { ativo = false; clearTimeout(timer); };
  }, [busca]);
  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-3 left-3 size-4 text-neutro-400" />
        <Input className="pl-10!" type="search" placeholder="Nome, apelido ou telefone" aria-label="Buscar cliente" value={busca}
          onChange={(e) => { setBusca(e.target.value); setLista(null); }} />
      </div>
      <div className="mt-2 max-h-52 overflow-y-auto">
        {!lista?.length && <p role="status" className="py-3 text-sm text-neutro-500">{erro ? "Não foi possível buscar clientes." : lista ? "Nenhum cliente encontrado." : "Buscando…"}</p>}
        {lista?.map((c) => (
          <button type="button" key={c.cliente_id} onClick={() => escolher(c)} className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-berinjela-50">
            <span className="truncate font-medium">{c.cliente_nome}</span>
            <span className="shrink-0 text-xs text-neutro-500">{exibirTelefone(c.telefone)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function EditarContato({ pessoa, fechar, atualizar }: { pessoa: Pessoa; fechar: () => void; atualizar: () => void }) {
  const [nome, setNome] = useState(pessoa.nome ?? "");
  const [apelido, setApelido] = useState("");
  const [apelidos, setApelidos] = useState(pessoa.apelidos);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const toast = useToast();
  function incluir() {
    const novo = apelido.trim();
    return !novo || apelidos.some((a) => a.toLowerCase() === novo.toLowerCase()) ? apelidos : [...apelidos, novo];
  }
  function adicionar() {
    setApelidos(incluir());
    setApelido("");
  }
  return (
    <Modal open title="Editar contato" onClose={fechar}>
      <form className="space-y-5" onSubmit={async (e) => {
        e.preventDefault();
        setOcupado(true);
        const dados = { nome: nome.trim() || null, apelidos: incluir() };
        const tabela = createClient().from("chat_contatos");
        const query = pessoa.contato_id ? tabela.update(dados).eq("id", pessoa.contato_id) :
          tabela.insert({ ...dados, telefone: pessoa.telefone, cliente_id: pessoa.cliente_id });
        const { error } = await query.select("id").single();
        setOcupado(false);
        if (error) return setErro("Não foi possível salvar. Confira os dados e tente novamente.");
        atualizar();
        toast("Contato atualizado.");
        fechar();
      }}>
        <div>
          <Label htmlFor="nome-contato">Nome no Chat</Label>
          <Input id="nome-contato" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={100}
            placeholder={nomeConversa({ ...pessoa, nome: null })} />
          <p className="mt-2 text-xs text-neutro-500">O nome original do cadastro do cliente fica preservado.</p>
        </div>
        <div>
          <Label htmlFor="apelido">Apelidos para busca</Label>
          <div className="flex gap-2">
            <Input id="apelido" placeholder="Digite um apelido" value={apelido} maxLength={48} disabled={apelidos.length >= 12}
              onChange={(e) => setApelido(e.target.value)} onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); adicionar(); }
              }} />
            <IconButton tone="secondary" size="toque" type="button" aria-label="Adicionar apelido" onClick={adicionar} disabled={!apelido.trim()}><Plus /></IconButton>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {apelidos.map((a) => <button key={a} type="button" aria-label={`Remover apelido ${a}`}
              className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg bg-berinjela-50 px-3 text-sm [overflow-wrap:anywhere] hover:bg-berinjela-100"
              onClick={() => setApelidos(apelidos.filter((valor) => valor !== a))}>{a}<X className="size-3.5 shrink-0" /></button>)}
          </div>
        </div>
        {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
        <IconButton aria-label="Salvar contato" tone="primary" size="toque" type="submit" loading={ocupado}><Save /></IconButton>
      </form>
    </Modal>
  );
}

function Vinculo({ pessoa, atualizar }: { pessoa: Pessoa; atualizar: () => void }) {
  const [modo, setModo] = useState<"buscar" | "criar" | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [nome, setNome] = useState(nomeContato(pessoa.nome, pessoa.nome_whatsapp) || "");
  const toast = useToast();
  const nacional = /^55[1-9]\d{9,10}$/.test(pessoa.telefone);
  async function vincular(cliente: ClienteChat | null, criar = false) {
    if (!pessoa.contato_id || ocupado) return;
    if (cliente && cliente.contato_id !== pessoa.contato_id && cliente.telefone !== pessoa.telefone &&
      !confirm(`O telefone de ${cliente.cliente_nome} é diferente. Vincular mesmo assim? O agente não consultará pedidos desse cadastro.`)) return;
    if (!cliente && !criar && !confirm("Desvincular este cliente sem apagar as conversas?")) return;
    setOcupado(true);
    setErro("");
    try {
      let id = cliente?.cliente_id ?? null;
      if (criar) {
        const { data } = await createClient().from("chat_diretorio").select("cliente_id")
          .eq("contato_id", pessoa.contato_id).limit(2).throwOnError();
        if (data.length > 1) return setErro("Há mais de uma ficha para este número. Use Vincular cliente e escolha a ficha correta.");
        if (data.length) id = data[0].cliente_id;
        else {
          const form = new FormData();
          form.set("nome", nome.trim());
          form.set("telefone", pessoa.telefone.slice(2));
          const novo = await criarCliente(form);
          if (!novo) throw new Error();
          id = novo.id;
        }
      }
      await createClient().from("chat_contatos").update({ cliente_id: id })
        .eq("id", pessoa.contato_id).select("id").single().throwOnError();
      setModo(null);
      atualizar();
      toast(id ? "Cliente vinculado." : "Cliente desvinculado.");
    } catch { setErro("Não foi possível atualizar o vínculo."); }
    finally { setOcupado(false); }
  }
  return (
    <>
      {pessoa.cliente_id ?
        <IconButton aria-label="Desvincular cliente" tone="destructive" type="button" disabled={ocupado} onClick={() => { if (confirm("Desvincular este cliente da conversa? O histórico será mantido.")) void vincular(null); }}><Unlink /></IconButton> :
        <div className="flex items-center gap-2">
          <IconButton aria-label="Vincular cliente" tone="primary" aria-haspopup="dialog" onClick={() => setModo("buscar")}><Link2 /></IconButton>
          {nacional && <IconButton aria-label="Cadastrar cliente" tone="secondary" aria-haspopup="dialog" onClick={() => setModo("criar")}><UserPlus /></IconButton>}
        </div>}
      {erro && !modo && <p role="alert" className="text-xs text-erro-text">{erro}</p>}
      <Modal open={!!modo} onClose={() => setModo(null)} title={modo === "criar" ? "Cadastrar cliente" : "Vincular cliente"}>
        {modo === "buscar" ? <BuscarCliente escolher={(c) => vincular(c)} /> :
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void vincular(null,true); }}>
            <div><Label htmlFor="nome-cliente">Nome do cliente</Label><Input id="nome-cliente" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={100} required /></div>
            <p className="text-sm text-neutro-500">Se {exibirTelefone(pessoa.telefone)} já estiver cadastrado, o vínculo usará o cliente existente.</p>
            <Button loading={ocupado} disabled={!nome.trim()}>Cadastrar e vincular</Button>
          </form>}
        {erro && <p role="alert" className="mt-3 text-xs text-erro-text">{erro}</p>}
      </Modal>
    </>
  );
}

type Pedido = Omit<Awaited<ReturnType<typeof buscarPedidosDoCliente>>[number], "tipo_venda">;

export function Perfil({ pessoa, atualizar, iniciar, revisaoPedidos, notas }: {
  pessoa: Pessoa; atualizar: () => void; iniciar?: () => void; revisaoPedidos: number; notas?: React.ReactNode;
}) {
  const [editar, setEditar] = useState(false);
  const [historico, setHistorico] = useState<{ id: string; pedidos: Pedido[]; saldo: number }>();
  const [falha, setFalha] = useState("");
  const cliente = pessoa.cliente_id;
  useEffect(() => {
    if (!cliente) return;
    let ativo = true;
    const db = createClient();
    Promise.all([
      db.from("pedidos").select("id,status,valor_total,data_pedido,pedido_itens(quantidade,produtos(nome))")
        .eq("cliente_id", cliente).eq("tipo_venda", "varejo").order("data_pedido",{ ascending: false }).order("id",{ ascending: false }).limit(5).throwOnError(),
      db.from("fidelidade_clientes").select("cookies_no_cartao").eq("cliente_id", cliente).maybeSingle().throwOnError(),
    ]).then(([vendas, saldo]) => {
      if (ativo) setHistorico({ id: cliente, pedidos: vendas.data, saldo: saldo.data?.cookies_no_cartao ?? 0 });
    }).catch(() => { if (ativo) setFalha(cliente); });
    return () => { ativo = false; };
  }, [cliente, revisaoPedidos]);
  const nome = nomeConversa(pessoa);
  const whatsapp = nomeContato(pessoa.nome_whatsapp);
  const telefone = exibirTelefone(pessoa.telefone);
  const dados = historico?.id === cliente ? historico : null;
  const fidelidade = calcularFidelidade(dados?.saldo ?? 0);
  return (
    <div className="space-y-5">
      <div className="flex flex-col items-center gap-1.5 text-center">
        <Avatar nome={nome} foto={pessoa.foto_whatsapp} className="size-16 text-lg" />
        <h2 className="mt-2 text-base font-semibold [overflow-wrap:anywhere]">{nome}</h2>
        {nome !== telefone && <p className="text-sm text-neutro-500">{telefone}</p>}
        {whatsapp && whatsapp !== nome && <p className="text-xs text-neutro-500 [overflow-wrap:anywhere]">WhatsApp · {whatsapp}</p>}
        {pessoa.apelidos.length > 0 && <div className="my-1 flex flex-wrap justify-center gap-1">
          {pessoa.apelidos.map((a) => <span className="rounded-md bg-berinjela-50 px-2 py-1 text-xs [overflow-wrap:anywhere]" key={a}>{a}</span>)}
        </div>}
        <div className="mt-1 flex items-center gap-2">
          <IconButton aria-label="Editar nome e apelidos" tone="secondary" aria-haspopup="dialog" onClick={() => setEditar(true)}><Pencil /></IconButton>
          {iniciar && <IconButton aria-label="Iniciar conversa" tone="primary" onClick={iniciar}><MessagesSquare /></IconButton>}
        </div>
      </div>
      {notas}
      <div className="space-y-2 border-t border-border pt-4">
        <h3 className="text-xs font-semibold tracking-wide text-neutro-500 uppercase">Cliente no CRM</h3>
        {cliente && <>
          <p className="flex items-start gap-1.5 text-sm font-medium [overflow-wrap:anywhere]"><Check className="mt-0.5 size-4 shrink-0 text-salvia-text" /> {pessoa.cliente_nome}</p>
          {"cliente_confirmado" in pessoa && !pessoa.cliente_confirmado &&
            <p className="text-xs text-atencao-text">Não foi possível confirmar uma única ficha pelo telefone. O agente não consulta estes pedidos.</p>}
        </>}
        <div className="flex flex-wrap items-center gap-2">
          {cliente && <IconLink aria-label="Novo pedido" tone="primary" href={`/pedidos?novo=${cliente}`}><Plus /></IconLink>}
          {!("vinculo" in pessoa) && <Vinculo pessoa={pessoa} atualizar={atualizar} />}
        </div>
      </div>
      {cliente && !dados && <p role="status" className="text-sm text-neutro-500">{falha === cliente ? "Não foi possível carregar o histórico." : "Carregando pedidos…"}</p>}
      {dados && <>
        <div className="space-y-2 border-t border-border pt-4">
          <h3 className="text-xs font-semibold tracking-wide text-neutro-500 uppercase">Últimos pedidos</h3>
          {!dados.pedidos.length && <p className="text-sm text-neutro-500">Sem pedidos de varejo.</p>}
          {dados.pedidos.map((p) => (
            <Link key={p.id} prefetch={false} href={`/pedidos?mes=${mesDe(p.data_pedido)}&pedido=${p.id}`}
              className="group block rounded-lg border border-border px-3 py-2.5 transition-colors hover:bg-berinjela-50">
              <div className="flex items-center justify-between gap-2 text-xs"><span>#{p.id.slice(0,8)}</span><span className="font-semibold">{formatarMoeda(p.valor_total)}</span></div>
              <p className="my-1.5 line-clamp-2 text-xs leading-relaxed">{p.pedido_itens.map((i) => `${i.quantidade}× ${i.produtos?.nome}`).join(" · ")}</p>
              <p className="flex items-center gap-1 text-xs text-neutro-500">{diaChat(p.data_pedido).slice(0,5)} · {STATUS_LABEL[p.status]}<ArrowUpRight className="ml-auto size-3.5 shrink-0" /></p>
            </Link>
          ))}
        </div>
        <Link href={`/clientes?cliente=${cliente}`} className="block rounded-xl bg-salvia-bg p-3 text-salvia-text hover:bg-salvia/20">
          <p className="flex items-center gap-2 text-sm font-semibold"><Stamp className="size-4" />Fidelidade</p>
          <p className="mt-1 text-xs">{fidelidade.cortesias ? `${fidelidade.cortesias} cortesia(s) a entregar` : `${fidelidade.carimbos} de ${META_FIDELIDADE} carimbos`}</p>
        </Link>
      </>}
      {editar && <EditarContato pessoa={pessoa} atualizar={atualizar} fechar={() => setEditar(false)} />}
    </div>
  );
}
