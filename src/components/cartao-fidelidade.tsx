import { Gift } from "lucide-react";
import { carimbosVisiveis, META_FIDELIDADE, type Fidelidade } from "@/lib/fidelidade";
import { cartaoFidelidadeSvg } from "@/lib/cartao-svg";

export function CartaoFidelidade({ nome, fidelidade }: { nome: string; fidelidade: Fidelidade }) {
  const { cortesias, faltam } = fidelidade;
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between gap-2 text-sm font-semibold">
        <h3>Fidelidade</h3>
        <span>{carimbosVisiveis(fidelidade)} de {META_FIDELIDADE}</span>
      </div>
      <div className="overflow-hidden rounded-xl border border-border" aria-hidden
        dangerouslySetInnerHTML={{ __html: cartaoFidelidadeSvg(nome, fidelidade).replace(
          /width="\d+" height="\d+"/, 'width="100%" height="auto"'
        ) }} />
      {cortesias ? (
        <p className="mt-3 flex items-center gap-1.5 text-sm font-medium text-salvia-text">
          <Gift className="size-4" />{cortesias} {cortesias === 1 ? "cortesia" : "cortesias"} a entregar
        </p>
      ) : (
        <p className="mt-3 text-[13px] text-neutro-500">
          {faltam === 1 ? "Falta 1 cookie" : `Faltam ${faltam} cookies`} para ganhar uma cortesia.
        </p>
      )}
    </div>
  );
}
