"use client";

import { useContext, useId, useState, useTransition } from "react";
import { CheckCircle2, AlertCircle } from "lucide-react";
import {
  validarItemNota,
  criarInsumoRapido,
  excluirItemNota,
} from "@/lib/actions/notas";
import { Input, Label, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import { useToast } from "@/components/ui/toast";
import { agruparPorCategoria } from "@/lib/categoria-insumo";
import type { UnidadeBase } from "@/lib/types/database";
import { formatarMoeda } from "@/lib/formatacao";
import { ContextoNotas } from "./modal-notas";

type Item = {
  id: string;
  nota_id: string;
  texto_original: string;
  insumo_id: string | null;
  quantidade: number;
  valor: number;
  validado: boolean;
};

export function ItemValidacaoForm({ item }: { item: Item }) {
  const id = useId();
  const { insumos } = useContext(ContextoNotas);
  const [insumoId, setInsumoId] = useState(item.insumo_id ?? "");
  const [quantidade, setQuantidade] = useState(String(item.quantidade));
  const [valor, setValor] = useState(String(item.valor));
  const [criandoInsumo, setCriandoInsumo] = useState(false);
  const [novoNome, setNovoNome] = useState("");
  const [novaUnidade, setNovaUnidade] = useState<UnidadeBase>("g");
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [criandoPending, startCriarTransition] = useTransition();
  const toast = useToast();

  const insumoSelecionado = insumos.find((i) => i.id === insumoId);

  function handleCriarInsumo() {
    if (!novoNome.trim()) return;
    startCriarTransition(async () => {
      setErro(null);
      try {
        const insumo = await criarInsumoRapido(novoNome.trim(), novaUnidade);
        setInsumoId(insumo.id);
        setCriandoInsumo(false);
        setNovoNome("");
      } catch {
        setErro("Não foi possível criar o insumo. Confira o nome e tente novamente.");
      }
    });
  }

  function handleConfirmar() {
    setErro(null);
    const qtd = Number(quantidade);
    const val = Number(valor);

    if (!insumoId) {
      setErro("Selecione ou crie um insumo.");
      return;
    }
    if (!Number.isFinite(qtd) || qtd <= 0) {
      setErro("Quantidade inválida.");
      return;
    }
    if (!valor.trim() || !Number.isFinite(val) || val < 0) {
      setErro("Valor inválido.");
      return;
    }

    startTransition(async () => {
      try {
        await validarItemNota({
          itemId: item.id,
          notaId: item.nota_id,
          insumoId,
          quantidade: qtd,
          valor: val,
          textoOriginal: item.texto_original,
        });
        toast("Item validado, estoque atualizado");
      } catch {
        setErro("Não foi possível confirmar. Tente novamente.");
      }
    });
  }

  if (item.validado) {
    const insumoValidado = insumos.find((i) => i.id === item.insumo_id);
    return (
      <div className="flex items-center gap-3 rounded-xl bg-salvia-bg px-4 py-3">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-salvia" strokeWidth={1.75} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-berinjela">
            {item.texto_original}
            {insumoValidado && (
              <span className="font-normal text-neutro-500">
                {" "}
                ({insumoValidado.nome}, {item.quantidade} {insumoValidado.unidade_base})
              </span>
            )}
          </p>
          <p className="text-xs text-salvia-text">Validado</p>
        </div>
        <span className="shrink-0 text-sm font-medium text-berinjela">
          {formatarMoeda(item.valor)}
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-start justify-between gap-2">
        <p className="text-sm font-semibold wrap-anywhere text-berinjela">
          {item.texto_original}
        </p>
        <ConfirmDeleteButton
          itemName={item.texto_original}
          onConfirm={excluirItemNota.bind(null, item.id, item.nota_id)}
        />
      </div>

      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="col-span-2">
          <Label htmlFor={id}>{criandoInsumo ? "Novo insumo" : "Insumo"}</Label>
          {!criandoInsumo ? (
            <Select
              id={id}
              aria-label="Insumo da nota"
              value={insumoId}
              onChange={(e) => {
                if (e.target.value === "__novo__") {
                  setCriandoInsumo(true);
                } else {
                  setInsumoId(e.target.value);
                }
              }}
            >
              <option value="">Selecione o insumo</option>
              {agruparPorCategoria(insumos).map((grupo) => (
                <optgroup key={grupo.categoria} label={grupo.label}>
                  {grupo.itens.map((insumo) => (
                    <option key={insumo.id} value={insumo.id}>
                      {insumo.nome} ({insumo.unidade_base})
                    </option>
                  ))}
                </optgroup>
              ))}
              <option value="__novo__">+ Criar novo insumo</option>
            </Select>
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <Input
                id={id}
                className="col-span-2"
                aria-label="Nome do insumo"
                value={novoNome}
                onChange={(e) => setNovoNome(e.target.value)}
                placeholder="Nome do insumo"
                autoFocus
              />
              <Select
                aria-label="Unidade do insumo"
                value={novaUnidade}
                onChange={(e) => setNovaUnidade(e.target.value as UnidadeBase)}
              >
                <option value="g">g</option>
                <option value="ml">ml</option>
                <option value="un">un</option>
              </Select>
              <Button
                type="button"
                variant="secondary"
                onClick={handleCriarInsumo}
                disabled={!novoNome.trim()}
                loading={criandoPending}
              >
                Criar
              </Button>
              <Button type="button" variant="ghost" className="col-span-2" disabled={criandoPending} onClick={() => { setCriandoInsumo(false); setErro(null); }}>Voltar à lista</Button>
            </div>
          )}
        </div>
        <div>
          <Label htmlFor={`${id}-qtd`}>Quantidade{insumoSelecionado && ` (${insumoSelecionado.unidade_base})`}</Label>
          <Input
            id={`${id}-qtd`}
            type="number"
            inputMode="decimal"
            step="0.001"
            value={quantidade}
            onChange={e => setQuantidade(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor={`${id}-valor`}>Total (R$)</Label>
          <Input
            id={`${id}-valor`}
            type="number"
            inputMode="decimal"
            step="0.01"
            value={valor}
            onChange={e => setValor(e.target.value)}
          />
        </div>
      </div>

      {erro && (
        <div role="alert" className="mb-3 flex items-center gap-2 rounded-lg bg-erro-bg px-3 py-2 text-xs text-erro-text">
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          {erro}
        </div>
      )}

      <Button onClick={handleConfirmar} disabled={criandoInsumo} loading={isPending} className="max-sm:w-full">
        Confirmar item
      </Button>
    </div>
  );
}
