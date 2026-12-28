"use client";

import { useState, useTransition } from "react";
import { AlertCircle } from "lucide-react";
import { Modal } from "@/components/modal";
import { Label, Input, Textarea, FieldGroup } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { registrarAcerto, type SobraAcerto } from "@/lib/actions/encomendas";
import { formatarMoeda } from "@/lib/formatacao";
import type { EncomendaDestinoSobra } from "@/lib/types/database";

type ItemEncomenda = {
  produto_id: string;
  quantidade: number;
  preco_unitario: number;
  produtos: { nome: string } | null;
};

export function AcertoModal({
  pedidoId,
  clienteNome,
  itens,
  finalizacao,
  trigger,
}: {
  pedidoId: string;
  clienteNome: string;
  itens: ItemEncomenda[];
  finalizacao: "pendente" | "usada" | null;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const toast = useToast();

  // uma linha por item entregue; a sobra nasce em 0 — "vendeu tudo" fecha
  // em dois toques (princípio 1 do doc: cadastro rápido)
  const [sobras, setSobras] = useState<Record<string, string>>({});
  const [destinos, setDestinos] = useState<Record<string, EncomendaDestinoSobra>>(
    {}
  );

  const valorSugerido = itens.reduce((soma, item) => {
    const sobra = Number(sobras[item.produto_id] ?? 0) || 0;
    const vendido = Math.max(item.quantidade - Math.max(0, sobra), 0);
    return soma + vendido * item.preco_unitario;
  }, 0);

  const [valorRecebido, setValorRecebido] = useState<string | null>(null);
  const valorExibido = valorRecebido ?? valorSugerido.toFixed(2);
  const [observacoes, setObservacoes] = useState("");

  function alterarSobra(produtoId: string, valor: string) {
    setSobras((prev) => ({ ...prev, [produtoId]: valor }));
  }

  function alterarDestino(produtoId: string, destino: EncomendaDestinoSobra) {
    setDestinos((prev) => ({ ...prev, [produtoId]: destino }));
  }

  function handleSubmit() {
    setErro(null);

    const payload: SobraAcerto[] = itens.map((item) => {
      const qtdSobra = Number(sobras[item.produto_id] ?? 0) || 0;
      return {
        produtoId: item.produto_id,
        qtdEntregue: item.quantidade,
        qtdSobra,
        destino: destinos[item.produto_id] ?? "estoque",
        precoUnitario: item.preco_unitario,
      };
    });

    if (payload.some(p => !Number.isInteger(p.qtdSobra) || p.qtdSobra < 0 || p.qtdSobra > p.qtdEntregue)) {
      setErro("Informe uma sobra inteira entre zero e a quantidade entregue.");
      return;
    }

    const valor = Number(valorExibido);
    if (!valorExibido.trim() || !Number.isFinite(valor) || valor < 0) {
      setErro("Valor recebido inválido.");
      return;
    }

    startTransition(async () => {
      try {
        await registrarAcerto({
          pedidoId,
          sobras: payload,
          valorRecebido: valor,
          observacoes: observacoes.trim() || undefined,
        });
        setOpen(false);
        toast("Acerto registrado");
      } catch (e) {
        setErro(
          e instanceof Error && e.message
            ? e.message
            : "Não foi possível registrar o acerto."
        );
      }
    });
  }

  return (
    <>
      <span onClick={() => setOpen(true)}>{trigger}</span>

      <Modal
        open={open}
        onClose={() => { if (!isPending) setOpen(false); }}
        title={`Acerto — ${clienteNome}`}
        description="Informe as sobras por sabor. O valor recebido entrará no caixa ao fechar o acerto."
        maxWidth="max-w-lg"
      >
        <FieldGroup className="mb-6">
          {finalizacao && <p className="text-sm text-atencao-text">
            {finalizacao === "pendente"
              ? "Confira as finalizações antes de fechar. O acerto bloqueia a edição e a margem ficará pendente."
              : "A devolução de cookies mantém a baixa das finalizações já usadas."}
          </p>}
          <div className="space-y-3">
            {itens.map((item) => {
              const sobra = Number(sobras[item.produto_id] ?? 0) || 0;
              const destino = destinos[item.produto_id] ?? "estoque";
              return (
                <div
                  key={item.produto_id}
                  className="rounded-2xl border border-border p-3.5"
                >
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                    <p className="text-sm font-bold wrap-anywhere text-berinjela">
                      {item.produtos?.nome ?? "—"}
                    </p>
                    <p className="text-xs text-neutro-500">
                      {item.quantidade} {item.quantidade === 1 ? "entregue" : "entregues"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-0 flex-1 basis-24">
                      <Label htmlFor={`sobra-${item.produto_id}`}>
                        Sobras<span className="sr-only"> de {item.produtos?.nome}</span>
                      </Label>
                      <Input
                        id={`sobra-${item.produto_id}`}
                        type="number"
                        min={0}
                        max={item.quantidade}
                        inputMode="numeric"
                        value={sobras[item.produto_id] ?? ""}
                        onChange={(e) =>
                          alterarSobra(item.produto_id, e.target.value)
                        }
                        placeholder="0"
                      />
                    </div>
                    {sobra > 0 && (
                      <div role="group" aria-label="Destino das sobras" className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          aria-pressed={destino === "estoque"}
                          onClick={() => alterarDestino(item.produto_id, "estoque")}
                          className={`min-h-11 cursor-pointer rounded-xl border px-3 text-[13px] font-medium transition-colors duration-150 ${
                            destino === "estoque"
                              ? "border-salvia bg-salvia-bg text-salvia-text"
                              : "border-border-strong text-neutro-500 hover:bg-berinjela-50"
                          }`}
                        >
                          Voltar ao estoque
                        </button>
                        <button
                          type="button"
                          aria-pressed={destino === "perda"}
                          onClick={() => alterarDestino(item.produto_id, "perda")}
                          className={`min-h-11 cursor-pointer rounded-xl border px-3 text-[13px] font-medium transition-colors duration-150 ${
                            destino === "perda"
                              ? "border-erro bg-erro-bg text-erro-text"
                              : "border-border-strong text-neutro-500 hover:bg-berinjela-50"
                          }`}
                        >
                          Perda
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div>
            <Label htmlFor="acerto-valor">Valor recebido (R$)</Label>
            <Input
              id="acerto-valor"
              type="number"
              step="0.01"
              min={0}
              inputMode="decimal"
              value={valorExibido}
              onChange={(e) => setValorRecebido(e.target.value)}
            />
            <p className="mt-2 flex flex-wrap items-center gap-x-2 text-[13px] text-neutro-500" role="status">
              Pelos itens vendidos, {formatarMoeda(valorSugerido)}
              {valorRecebido !== null && valorRecebido !== valorSugerido.toFixed(2) && (
                <button type="button" className="min-h-9 font-semibold text-rosa hover:underline" onClick={() => setValorRecebido(null)}>
                  Usar valor sugerido
                </button>
              )}
            </p>
          </div>

          <div>
            <Label htmlFor="acerto-obs">Observações (opcional)</Label>
            <Textarea
              id="acerto-obs"
              rows={2}
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
            />
          </div>
        </FieldGroup>

        {erro && (
          <div role="alert" className="mb-4 flex items-center gap-2 rounded-lg bg-erro-bg px-3 py-2.5 text-sm text-erro-text">
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {erro}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-5">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setOpen(false)}
            disabled={isPending}
          >
            Cancelar
          </Button>
          <Button type="button" onClick={handleSubmit} loading={isPending}>
            Fechar acerto
          </Button>
        </div>
      </Modal>
    </>
  );
}
