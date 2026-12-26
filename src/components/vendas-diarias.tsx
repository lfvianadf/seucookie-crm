"use client";

import { useState } from "react";
import { formatarMoeda } from "@/lib/formatacao";

export function VendasDiarias({ dias }: { dias: number[] }) {
  const [dia, setDia] = useState<number | null>(null);
  const maior = Math.max(1, ...dias);
  const ultimo = dias.length;
  const valor = dia === null ? null : dias[dia - 1];
  return (
    <div className="mt-5">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 text-[13px] text-white/80">
        <span>Vendas por dia</span>
        {valor != null && <span className="font-semibold text-white">Dia {dia} · {formatarMoeda(valor)}</span>}
      </div>
      <div className="relative rounded-md focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-[#f7b8c9]">
        <div className="flex h-[74px] items-end gap-1" aria-hidden>
          {dias.map((v, i) => (
            <div key={i} style={{ height: v > 0 ? Math.max(5, v / maior * 100) + "%" : "2px" }}
              className={`flex-1 rounded-t transition-colors ${dia === i + 1 ? "bg-white" : v > 0 ? "bg-[#efa7ba]" : "bg-white/25"}`} />
          ))}
        </div>
        <input type="range" aria-label="Consultar vendas por dia" min={1} max={ultimo} value={dia ?? 1}
          aria-valuetext={`Dia ${dia ?? 1}, ${formatarMoeda(valor ?? dias[0])}`}
          onChange={e => setDia(e.currentTarget.valueAsNumber)}
          onPointerMove={e => {
            if (e.pointerType !== "mouse") return;
            const ret = e.currentTarget.getBoundingClientRect();
            setDia(Math.max(1, Math.min(ultimo, Math.floor((e.clientX - ret.left) / ret.width * ultimo) + 1)));
          }}
          onFocus={e => setDia(e.currentTarget.valueAsNumber)} onBlur={() => setDia(null)}
          onPointerLeave={e => { if (e.currentTarget !== document.activeElement) setDia(null); }}
          className="absolute inset-0 h-full w-full cursor-crosshair opacity-0" />
      </div>
      <div aria-hidden className="mt-2 flex justify-between text-xs text-white/70"><span>01</span><span>{Math.ceil(ultimo / 2)}</span><span>{ultimo}</span></div>
    </div>
  );
}
