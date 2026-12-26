"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Check, FlaskConical, RefreshCw, UserRoundSearch } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { simularFluxo, type CenarioFluxo } from "@/lib/automacoes";
import { diaChat, exibirTelefone } from "@/lib/chat";
import { calcularFidelidade } from "@/lib/fidelidade";
import { formatarMoeda, lerMoeda } from "@/lib/formatacao";
import { ORIGEM_LABEL } from "@/lib/pedido-origem";
import { STATUS_LABEL, STATUS_ORDEM } from "@/lib/pedido-status";
import type { ClienteChat, DestinoInterno, Numero, Regra } from "@/lib/types/chat";
import type { PedidoOrigem, PedidoStatus } from "@/lib/types/database";
import { Modal } from "../modal";
import { CartaoFidelidade } from "../cartao-fidelidade";
import { BuscarCliente } from "../chat/perfil";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { IconButton } from "../ui/icon-button";
import { Input, Label, Select } from "../ui/field";
import { blocos, evento } from "./quadro";

type Props = { regra: Regra; id?: string; linha?: Numero; destino?: DestinoInterno; fechar: () => void };

async function carregar(cliente: string, regra?: string) {
  const db = createClient();
  const [ficha, vendas] = await Promise.all([
    db.from("fidelidade_clientes").select("nome,telefone,cookies_no_cartao").eq("cliente_id",cliente).single().throwOnError(),
    db.from("pedidos").select("id,data_pedido,valor_total,origem,status,pedido_itens(quantidade,pedido_item_composicao(quantidade))").eq("cliente_id",cliente)
      .eq("tipo_venda","varejo").neq("status","cancelado").order("data_pedido",{ascending:false}).order("id").limit(10).throwOnError(),
  ]);
  const ids = vendas.data.map(p => p.id);
  const anteriores: (CenarioFluxo["anteriores"][number] & { pedido_id: string })[] = [];
  if (regra && ids.length) {
    const [envios, avisos] = await Promise.all([
      db.from("chat_disparos").select("pedido_id,destino,etapa").eq("automacao_id",regra).in("pedido_id",ids).throwOnError(),
      db.from("chat_avisos").select("pedido_id,etapa").eq("automacao_id",regra).in("pedido_id",ids).throwOnError(),
    ]);
    anteriores.push(...envios.data);
    for (const aviso of avisos.data) if (aviso.etapa) anteriores.push({ pedido_id:aviso.pedido_id, etapa:aviso.etapa, destino:"aviso" });
  }
  return { ...ficha.data, pedidos:vendas.data, anteriores };
}

function Cenario({ cliente, id, regra, linha, destino, trocar, fechar }: Props & { cliente:ClienteChat; trocar:()=>void }) {
  const [teste, resultado] = useState<ReturnType<typeof simularFluxo>>();
  const [dados, mostrar] = useState<Awaited<ReturnType<typeof carregar>> | null>();
  const [tentativa, tentar] = useState(0);
  const [pedidoId, selecionar] = useState("");
  const [preco, definirPreco] = useState("39,90");
  const [cookies, quantidade] = useState("1");
  const [origem, canal] = useState<PedidoOrigem>(regra.origem ?? "whatsapp");
  const [inicial, definirInicial] = useState<PedidoStatus>("novo");
  const [etapa, acionar] = useState<PedidoStatus | "criado">(regra.ao_criar ? "criado" : regra.etapa);
  useEffect(() => {
    let atual = true;
    carregar(cliente.cliente_id,id).then(r => {
      if (!atual) return;
      mostrar(r);
      selecionar(r.pedidos[0]?.id ?? "");
    }).catch(() => { if (atual) mostrar(null); });
    return () => { atual = false; };
  }, [cliente.cliente_id,id,tentativa]);

  const venda = dados?.pedidos.find(p => p.id === pedidoId);
  const total = venda?.valor_total ?? lerMoeda(preco);
  const quantidadeValida = !!venda || (Number.isInteger(+cookies) && +cookies >= 1 && +cookies <= 999);
  const status = etapa === "criado" ? inicial : etapa;
  const cancelado = status === "cancelado";
  // O cartão já conta as vendas abertas e os cookies dentro das caixas.
  const estorno = venda && cancelado ? venda.pedido_itens.reduce((n,item) => n + item.quantidade *
    (item.pedido_item_composicao.reduce((q,c) => q + c.quantidade,0) || 1),0) : 0;
  const saldo = (dados?.cookies_no_cartao ?? 0) - estorno + (venda || cancelado ? 0 : +cookies);
  const telefone = "55" + (dados?.telefone ?? cliente.cliente_telefone).replace(/^55(?=\d{10,11}$)/,"");
  const valido = Number.isFinite(total) && total >= 0 && total < 1e9 && quantidadeValida;
  function simular() {
    if (!dados || !valido) return;
    resultado(simularFluxo(regra, {
      nome:dados.nome, telefone, saldo, total, origem:venda?.origem ?? origem,
      pedido:venda?.id ?? "simulado", criacao:etapa === "criado", etapa:status,
      anteriores:dados.anteriores.filter(a => a.pedido_id === pedidoId),
    },linha,destino));
  }

  if (teste && dados) {
    const validas = teste.acoes.filter(a=>!a.bloqueio).length;
    return <Modal key="resultado" open title="Resultado da simulação" onClose={fechar} maxWidth="max-w-xl"
      description="Apenas uma prévia. Nenhuma mensagem foi enviada."
      rodape={<>
        <Button variant="secondary" className="mr-auto" onClick={() => resultado(undefined)}><ArrowLeft className="size-4" />Editar cenário</Button>
        <Button onClick={fechar}>Concluir</Button>
      </>}>
      <div className="space-y-4">
        <div className="rounded-xl bg-berinjela-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold wrap-anywhere">{dados.nome}</h3>
            <Badge tone={teste.gatilho || !validas ? "atencao" : "salvia"}>{teste.gatilho || "Gatilho atendido"}</Badge>
          </div>
          <p className="mt-1 text-[13px] text-neutro-700">
            {venda ? "#"+venda.id.slice(0,8) : "Pedido fictício"} · {ORIGEM_LABEL[venda?.origem ?? origem]} · {formatarMoeda(total)}
          </p>
          <p className="mt-2 text-sm font-semibold">Evento simulado · {etapa==="criado" ? "Criação do pedido · " : ""}{STATUS_LABEL[status]}</p>
          <p className="mt-1 text-[13px] text-neutro-700">Gatilho do fluxo · {evento(regra)}</p>
          <p className="mt-2 text-sm font-semibold">{!validas ? "Nenhuma ação seria executada" :
            validas===1 ? "1 ação seria executada" : validas+" ações seriam executadas"}</p>
        </div>
        {teste.problema && <p role="alert" className="text-sm text-erro-text">{teste.problema}</p>}
        {teste.acoes.map(a=>{
          const {icone:Icon, nome}=blocos[a.destino];
          return <section key={a.destino} className="rounded-xl border border-border p-4">
            <h4 className="flex items-center gap-2 text-sm font-semibold"><Icon className="size-4" />{nome}
              {!a.bloqueio && <Check aria-label="Ação válida" className="ml-auto size-4 text-salvia-text" />}
            </h4>
            <p className="mt-1.5 text-xs leading-relaxed text-neutro-500 wrap-anywhere">
              {a.destino === "aviso" ? regra.nome || "Aviso no CRM" :
                [linha?.nome, a.destino==="cliente"?dados.nome:destino?.nome, a.telefone && exibirTelefone(a.telefone)].filter(Boolean).join(" · ")}
            </p>
            {a.bloqueio && <p className="mt-2 text-xs font-semibold text-atencao-text">Não executaria. {a.bloqueio}</p>}
            <p className="mt-3 rounded-xl bg-neutro-50 p-3 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{a.texto || "Mensagem vazia"}</p>
            {a.cartao && !cancelado && <div className="mt-4"><CartaoFidelidade nome={dados.nome} fidelidade={calcularFidelidade(saldo)} /></div>}
          </section>;
        })}
      </div>
    </Modal>;
  }

  return <Modal key="cenario" open title="Simular fluxo" onClose={fechar}
    description="Escolha o pedido e o evento. O teste não salva alterações nem envia mensagens."
    rodape={<>
      <Button variant="ghost" onClick={fechar}>Cancelar</Button>
      <Button type="submit" form="simular-cenario" disabled={!dados || !valido} loading={dados===undefined}>
        {dados!==undefined && <FlaskConical className="size-4" />}Simular fluxo
      </Button>
    </>}>
    <form id="simular-cenario" className="space-y-4" onSubmit={e => { e.preventDefault(); simular(); }}>
      <div className="flex items-center justify-between gap-2 rounded-xl bg-berinjela-50 p-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold wrap-anywhere">{dados?.nome ?? cliente.cliente_nome}</p>
          <p className="mt-1 text-xs text-neutro-500">{exibirTelefone(telefone)}</p>
        </div>
        <IconButton aria-label="Trocar cliente" onClick={trocar}><UserRoundSearch /></IconButton>
      </div>
      {dados && <>
        <div>
          <Label htmlFor="sim-pedido">Pedido de referência</Label>
          <Select id="sim-pedido" value={pedidoId} onChange={e => selecionar(e.target.value)}>
            <option value="">Criar cenário fictício</option>
            {dados.pedidos.map(p => <option key={p.id} value={p.id}>
              {diaChat(p.data_pedido)} · #{p.id.slice(0,8)} · {formatarMoeda(p.valor_total)}
            </option>)}
          </Select>
          {venda && <p className="mt-2 text-xs text-neutro-500">{ORIGEM_LABEL[venda.origem]} · {STATUS_LABEL[venda.status]} · {formatarMoeda(venda.valor_total)}</p>}
        </div>
        {!venda && <>
          <div>
            <Label htmlFor="sim-origem">Canal da venda</Label>
            <Select id="sim-origem" value={origem} onChange={e=>canal(e.target.value as PedidoOrigem)}>
              {Object.entries(ORIGEM_LABEL).map(([id,nome]) => <option key={id} value={id}>{nome}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label htmlFor="sim-valor">Valor (R$)</Label>
              <Input id="sim-valor" inputMode="decimal" value={preco} onChange={e => definirPreco(e.target.value)} /></div>
            <div><Label htmlFor="sim-itens">Cookies</Label>
              <Input id="sim-itens" type="number" min={1} max={999} value={cookies} onChange={e => quantidade(e.target.value)} /></div>
          </div>
        </>}
        <div>
          <Label htmlFor="sim-evento">Evento a testar</Label>
          <Select id="sim-evento" value={etapa} onChange={e=>acionar(e.target.value as typeof etapa)}>
            <option value="criado">Criação do pedido</option>
            {STATUS_ORDEM.map(e => <option value={e} key={e}>{STATUS_LABEL[e]}</option>)}
          </Select>
          {etapa==="criado" && <div className="mt-4">
            <Label htmlFor="sim-inicial">Etapa inicial</Label>
            <Select id="sim-inicial" value={inicial} onChange={e=>definirInicial(e.target.value as PedidoStatus)}>
              {STATUS_ORDEM.map(e => <option value={e} key={e}>{STATUS_LABEL[e]}</option>)}
            </Select>
          </div>}
          <p className="mt-2 text-xs leading-relaxed text-neutro-500">
            {estorno ? "O saldo simulado desconta os cookies deste pedido." :
              venda ? "Usamos o saldo atual de fidelidade. Este pedido já entrou na contagem." :
              "O saldo simulado inclui os cookies do exemplo, exceto em cancelamentos."}
          </p>
        </div>
      </>}
      {dados === undefined ? <p role="status">Buscando pedidos e fidelidade…</p> :
        !dados ? <div role="alert" className="flex items-center gap-2 text-sm text-erro-text">
          Não foi possível carregar o cliente.
          <IconButton aria-label="Tentar novamente" onClick={() => { mostrar(undefined); tentar(n=>n+1); }}><RefreshCw /></IconButton>
        </div> : !valido && <p role="alert" className="text-sm text-erro-text">Confira o valor e a quantidade de cookies do exemplo.</p>}
    </form>
  </Modal>;
}

export default function Simulador(props: Props) {
  const [cliente, escolher] = useState<ClienteChat>();
  if (cliente) return <Cenario cliente={cliente} {...props} trocar={() => escolher(undefined)} />;
  return <Modal open title="Simular fluxo" onClose={props.fechar}
    description="Teste as alterações do quadro antes de ativar o fluxo.">
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">Escolha um cliente para testar</h3>
      <BuscarCliente escolher={escolher} />
    </div>
  </Modal>;
}
