import { Check, Plus, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";

export function AcoesConsumo({ tipo, comSugestao, podeConfirmar, pendente, ajustar, confirmar }: {
  tipo: "embalagem" | "finalização";
  comSugestao: boolean;
  podeConfirmar: boolean;
  pendente: boolean;
  ajustar: () => void;
  confirmar: () => void;
}) {
  const plural = tipo === "embalagem" ? "embalagens" : "finalizações";
  const acao = comSugestao ? "Ajustar" : "Adicionar";
  const semUso = "Confirmar sem " + tipo;
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="secondary" className="min-h-12 grow" disabled={pendente}
        aria-label={acao + " " + plural} onClick={ajustar}>
        {comSugestao ? <SlidersHorizontal aria-hidden className="size-4" /> : <Plus aria-hidden className="size-4" />}
        {acao}
      </Button>
      <Button type="button" className="min-h-12 grow-[2]" disabled={!podeConfirmar} loading={pendente}
        aria-label={comSugestao ? "Confirmar " + plural : semUso} onClick={confirmar}>
        {!pendente && <Check aria-hidden className="size-[18px]" />}
        {comSugestao ? "Confirmar" : semUso}
      </Button>
    </div>
  );
}
