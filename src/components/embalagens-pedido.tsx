"use client";

import { Save, X, Package } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { useState, useTransition } from "react";
import { Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { salvarEmbalagensPedido } from "@/lib/actions/pedidos";
import { custoEmbalagens, listaEmbalagens, type ConsumoEmbalagem, type EmbalagemDisponivel } from "@/lib/embalagens";
import { formatarMoeda } from "@/lib/formatacao";

export function SelecionarEmbalagens({ opcoes, quantidades, onChange }: {
  opcoes: EmbalagemDisponivel[];
  quantidades: Record<string, number>;
  onChange: (quantidades: Record<string, number>) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="sr-only">Quantidades por tipo de embalagem</legend>
      {opcoes.length > 0 && <p className="text-xs text-neutro-500">Inclua apenas as embalagens que ainda não foram baixadas na produção.</p>}
      {opcoes.length ? opcoes.map((opcao) => (
        <label key={opcao.id} className="flex items-center justify-between gap-2 text-sm text-berinjela">
          <span>{opcao.nome}<small className="block text-xs text-neutro-500">{opcao.estoque_atual} un. em estoque</small></span>
          <Input type="number" min={0} step={1} inputMode="numeric" placeholder="0"
            className="max-w-20" value={quantidades[opcao.id] || ""}
            onChange={(e) => {
              const qtd = Number(e.target.value);
              if (Number.isSafeInteger(qtd) && qtd >= 0) onChange({ ...quantidades, [opcao.id]: qtd });
            }} />
        </label>
      )) : <p className="text-xs text-neutro-500">Cadastre um insumo na categoria Embalagens com unidade “un”.</p>}
    </fieldset>
  );
}

export function EmbalagensDoPedido({ pedidoId, consumos, opcoes, cookies, cancelado, fechado, aoSalvar }: {
  pedidoId: string;
  consumos: ConsumoEmbalagem[];
  opcoes: EmbalagemDisponivel[];
  cookies: number;
  cancelado: boolean;
  fechado: boolean;
  aoSalvar?: () => void;
}) {
  const [edicao, setEdicao] = useState<Record<string, number> | null>(null);
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  const toast = useToast();
  const porTipo = new Map<string, { nome: string; quantidade: number }>();
  for (const c of consumos) {
    porTipo.set(c.insumo_id, { nome: c.nome, quantidade: (porTipo.get(c.insumo_id)?.quantidade ?? 0) + c.quantidade });
  }
  const custo = custoEmbalagens(consumos);
  const editavel = !cancelado && !fechado;
  const opcoesEdicao = [...opcoes];
  for (const [id, tipo] of porTipo) {
    if (!opcoes.some((opcao) => opcao.id === id)) {
      opcoesEdicao.push({ id, nome: tipo.nome, estoque_atual: 0, custo_medio_por_unidade: 0 });
    }
  }
  if (!editavel && !porTipo.size) return null;
  return (
    <section className="space-y-2 border-t border-border pt-3">
      {edicao && editavel ? (
        <>
          <SelecionarEmbalagens opcoes={opcoesEdicao} quantidades={edicao} onChange={setEdicao} />
          {erro && <p role="alert" className="text-sm text-erro">{erro}</p>}
          <div className="flex flex-wrap gap-2">
            <IconButton aria-label="Salvar embalagens" tone="primary" loading={pendente} onClick={() => iniciar(async () => {
              try {
                const resultado = await salvarEmbalagensPedido(pedidoId, listaEmbalagens(edicao));
                if (resultado.erro) { setErro(resultado.erro); return; }
                setEdicao(null);
                aoSalvar?.();
                toast("Embalagens salvas");
              } catch { setErro("Não foi possível salvar as embalagens."); }
            })}><Save /></IconButton>
            <IconButton aria-label="Cancelar edição" disabled={pendente} onClick={() => setEdicao(null)}><X /></IconButton>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-berinjela">{cancelado ? "Embalagens devolvidas" : "Embalagens usadas"}</h3>
            {editavel && <IconButton aria-label={porTipo.size ? "Ajustar embalagens" : "Registrar embalagens"} tone="secondary" onClick={() => {
              setErro("");
              setEdicao(Object.fromEntries(Array.from(porTipo, ([id, tipo]) => [id, tipo.quantidade])));
            }}><Package /></IconButton>}
          </div>
          {porTipo.size > 0 && <ul className="text-sm text-neutro-700">
            {Array.from(porTipo, ([id, tipo]) => <li key={id}>{tipo.quantidade} × {tipo.nome}</li>)}
          </ul>}
          {!cancelado && porTipo.size > 0 && <p className="text-xs text-neutro-500">
            {formatarMoeda(custo)} em embalagens{cookies > 0 && ` · ${formatarMoeda(custo / cookies)} por cookie`}
          </p>}
        </>
      )}
    </section>
  );
}
