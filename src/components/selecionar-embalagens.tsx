"use client";

import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Minus, Package, Plus } from "lucide-react";
import { Modal } from "@/components/modal";
import { Busca } from "@/components/ui/busca";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { preverEmbalagens, type EmbalagemDisponivel, type LinhaEmbalagem } from "@/lib/embalagens";
import { formatarMoeda, textoParaBusca } from "@/lib/formatacao";

export function SelecionarEmbalagens({ opcoes, usadas, onChange, disabled }: {
  opcoes: EmbalagemDisponivel[];
  usadas: LinhaEmbalagem[];
  onChange: (linhas: LinhaEmbalagem[]) => void;
  disabled: boolean;
}) {
  const botao = useRef<HTMLButtonElement>(null);
  const [etapa, setEtapa] = useState<"selecao" | "quantidades" | null>(null);
  const [linhas, setLinhas] = useState<LinhaEmbalagem[]>([]);
  const [busca, setBusca] = useState("");
  const ajustar = etapa === "quantidades";
  const editando = usadas.length > 0;
  const termo = textoParaBusca(busca);
  const filtradas = opcoes.filter(o => textoParaBusca(o.nome).includes(termo));
  const disponiveis = filtradas.filter(o => o.estoque_atual >= 1 || linhas.some(l => l.insumo_id === o.id));
  const esgotadas = filtradas.filter(o => !disponiveis.includes(o));
  const { previsoes, custo, pendencia } = preverEmbalagens(linhas, opcoes);

  function abrir() {
    setLinhas(usadas);
    setBusca("");
    setEtapa("selecao");
  }

  function fechar() {
    setEtapa(null);
    requestAnimationFrame(() => botao.current?.focus({ preventScroll: true }));
  }

  function aplicar() {
    onChange(linhas);
    fechar();
  }

  function remover(id: string) {
    setLinhas(linhas.filter(l => l.insumo_id !== id));
  }

  function ajustarQuantidade(id: string, valor: number) {
    setLinhas(linhas.map(l => l.insumo_id === id ? { ...l, quantidade: valor } : l));
  }

  return (
    <>
      <button ref={botao} type="button" aria-haspopup="dialog" disabled={disabled} onClick={abrir}
        aria-label={editando ? "Editar embalagens" : "Selecionar embalagens"}
        className="flex min-h-11 w-full flex-wrap items-center justify-between gap-x-2 rounded-lg text-sm font-semibold hover:text-rosa disabled:opacity-50">
        <span className="flex items-center gap-1.5"><Package aria-hidden className="size-4" />Embalagens</span>
        <span className="text-rosa">{editando ? "Editar" : "Selecionar"}</span>
      </button>
      <Modal key={etapa} open={etapa !== null} onClose={fechar}
        title={ajustar ? "Ajustar quantidades" : "Escolher embalagens"}
        description={ajustar ? "A baixa será feita ao criar o pedido." : undefined}
        rodape={<>
          <Button type="button" variant="ghost" className="mr-auto" onClick={ajustar ? () => setEtapa("selecao") : fechar}>
            {ajustar ? <><ArrowLeft aria-hidden className="size-4" />Voltar</> : "Cancelar"}
          </Button>
          {ajustar ? (
            <Button type="button" className="min-w-28" disabled={!!pendencia || custo == null} onClick={aplicar}>
              <Check aria-hidden className="size-4" />OK
            </Button>
          ) : editando && !linhas.length ? (
            <Button type="button" variant="destructive" onClick={aplicar}>Remover todas</Button>
          ) : (
            <Button type="button" disabled={!linhas.length} onClick={() => { setBusca(""); setEtapa("quantidades"); }}>
              Avançar{linhas.length > 0 && ` (${linhas.length})`} <ArrowRight aria-hidden className="size-4" />
            </Button>
          )}
        </>}>
        {!ajustar ? (
          <div className="space-y-3 text-sm [&>div]:max-w-none">
            {opcoes.length > 6 && <Busca label="Buscar embalagem" valor={busca} onChange={setBusca} />}
            {linhas.filter(l => !opcoes.some(o => o.id === l.insumo_id)).map(l => (
              <Button key={l.insumo_id} type="button" variant="destructive" onClick={() => remover(l.insumo_id)}>
                Remover embalagem inativa ({l.quantidade}×)
              </Button>
            ))}
            {!opcoes.length ? <p>Cadastre uma embalagem por unidade em Insumos.</p>
              : !filtradas.length && <p role="status">Nenhuma embalagem encontrada.</p>}
            {disponiveis.length > 0 && <div className="divide-y divide-border rounded-xl border border-border">
              {disponiveis.map(o => {
                const marcada = linhas.some(l => l.insumo_id === o.id);
                return <label key={o.id} className="flex min-h-14 cursor-pointer items-center gap-3 px-3 py-2.5 first:rounded-t-xl last:rounded-b-xl hover:bg-berinjela-50 has-checked:bg-rosa/5">
                  <input type="checkbox" className="size-5 shrink-0 accent-rosa" checked={marcada}
                    onChange={e => e.target.checked
                      ? setLinhas([...linhas, { insumo_id: o.id, quantidade: 1 }])
                      : remover(o.id)} />
                  <span className="font-medium wrap-anywhere">{o.nome}
                    <span className="mt-0.5 block text-xs font-normal text-neutro-500">{o.estoque_atual} em estoque</span>
                  </span>
                </label>;
              })}
            </div>}
            {esgotadas.length > 0 && <details open={!!termo || !disponiveis.length} className="text-neutro-500">
              <summary className="min-h-11 py-3 font-medium">Sem estoque ({esgotadas.length})</summary>
              <ul className="space-y-2 px-3 pb-2">{esgotadas.map(o => <li key={o.id} className="wrap-anywhere">{o.nome}</li>)}</ul>
            </details>}
          </div>
        ) : (
          <>
            <ul className="divide-y divide-border">
              {linhas.map(({ insumo_id, quantidade: qtd }, i) => {
                const { nome, aviso, custo } = previsoes[i];
                const saldo = opcoes.find(o => o.id === insumo_id)?.estoque_atual ?? 0;
                return <li key={insumo_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 py-3 first:pt-0">
                  <p className="text-sm font-semibold wrap-anywhere max-[420px]:col-span-2">{nome}</p>
                  <p className="col-start-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-neutro-500">
                    <span>{saldo} em estoque</span>
                    {!aviso && custo != null && <span className="font-medium text-berinjela">{formatarMoeda(custo)}</span>}
                  </p>
                  <div className="col-start-2 row-start-2 flex items-center gap-1 min-[420px]:row-span-2 min-[420px]:row-start-1">
                    <IconButton size="toque" aria-label={"Diminuir " + nome} disabled={qtd <= 1}
                      onClick={() => ajustarQuantidade(insumo_id, qtd - 1)}><Minus /></IconButton>
                    <Input type="number" min={1} max={saldo} step={1} inputMode="numeric" value={qtd || ""}
                      className="w-14! shrink-0 px-1! text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                      aria-label={"Quantidade de " + nome} aria-invalid={!!aviso}
                      aria-describedby={aviso ? "aviso-" + insumo_id : undefined}
                      onFocus={e => e.currentTarget.select()}
                      onChange={e => ajustarQuantidade(insumo_id, Number(e.target.value))} />
                    <IconButton size="toque" aria-label={"Aumentar " + nome} disabled={qtd >= saldo}
                      onClick={() => ajustarQuantidade(insumo_id, qtd + 1)}><Plus /></IconButton>
                  </div>
                  {aviso && <p role="alert" id={"aviso-" + insumo_id} className="col-span-2 text-sm text-atencao-text">{aviso}</p>}
                </li>;
              })}
            </ul>
            <div aria-live="polite" className="flex flex-wrap justify-between gap-2 border-t border-border pt-4 text-sm">
              Custo estimado <strong>{pendencia || custo == null ? "Pendente" : formatarMoeda(custo)}</strong>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}
