import { Phone } from "lucide-react";

const cores = [
  "bg-[#f7e6ea] text-[#864459]",
  "bg-[#e6eee3] text-salvia-text",
  "bg-[#f8ecda] text-[#795733]",
  "bg-berinjela-50 text-berinjela",
];

export function Avatar({ nome, className = "size-10 text-sm" }: { nome: string; className?: string }) {
  const iniciais = nome.trim().split(/\s+/).slice(0, 2).map(s => Array.from(s)[0]).join("").toUpperCase();
  const cor = cores[(nome.charCodeAt(0) || 0) % cores.length];
  return (
    <span aria-hidden className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${className} ${cor}`}>
      {/^[+(]/.test(nome) ? <Phone className="size-4" /> : iniciais}
    </span>
  );
}
