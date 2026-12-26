"use client";

import { ClipboardCheck } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { useState, useTransition } from "react";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui/button";
import { FieldGroup, Input, Label, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { ajustarInventarioInsumo } from "@/lib/actions/insumos";
import type { UnidadeBase } from "@/lib/types/database";

export function AjusteInventarioModal({ insumo }: {
  insumo: { id: string; nome: string; unidade_base: UnidadeBase; estoque_atual: number };
}) {
  const [aberto, abrir] = useState(false);
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  const toast = useToast();
  return (
    <>
      <IconButton aria-label="Ajustar inventário" tone="secondary" size="toque" aria-haspopup="dialog" onClick={() => { setErro(""); abrir(true); }}><ClipboardCheck /></IconButton>
      <Modal open={aberto} onClose={() => { if (!pendente) abrir(false); }}
        title={`Ajustar inventário de ${insumo.nome}`}
        description={`Saldo atual de ${insumo.estoque_atual.toLocaleString("pt-BR")} ${insumo.unidade_base}. Informe a quantidade total contada.`}>
        <form onSubmit={(event) => {
          event.preventDefault();
          const dados = new FormData(event.currentTarget);
          const quantidade = Number(dados.get("quantidade"));
          const motivo = String(dados.get("motivo") ?? "");
          setErro("");
          iniciar(async () => {
            try {
              const resultado = await ajustarInventarioInsumo(insumo.id, insumo.estoque_atual, quantidade, motivo);
              if (resultado.erro) { setErro(resultado.erro); return; }
              abrir(false);
              toast("Ajuste de inventário registrado");
            } catch {
              setErro("Falha ao confirmar o ajuste. Confira o histórico antes de tentar novamente.");
            }
          });
        }}>
          <FieldGroup>
            <div>
              <Label htmlFor="quantidade-fisica">Quantidade física ({insumo.unidade_base})</Label>
              <Input name="quantidade" id="quantidade-fisica" type="number" required min={0}
                step={insumo.unidade_base === "un" ? 1 : 0.001} />
            </div>
            <div>
              <Label htmlFor="motivo-ajuste">Motivo do ajuste</Label>
              <Textarea name="motivo" id="motivo-ajuste" required maxLength={500} rows={2} />
            </div>
            {erro && <p role="alert" className="text-sm text-erro">{erro}</p>}
          </FieldGroup>
          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="ghost" disabled={pendente} onClick={() => abrir(false)}>Cancelar</Button>
            <Button type="submit" loading={pendente}>Registrar ajuste</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
