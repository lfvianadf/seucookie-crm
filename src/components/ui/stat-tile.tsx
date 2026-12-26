import Link from "next/link";
import type { LucideIcon } from "lucide-react";

type Tone = "neutral" | "atencao" | "erro" | "destaque";

const VALUE_CLASSES: Record<Tone, string> = {
  destaque: "text-white",
  neutral: "text-berinjela",
  atencao: "text-atencao-text",
  erro: "text-erro-text",
};

const ICON_CLASSES: Record<Tone, string> = {
  destaque: "bg-white/15 text-white",
  neutral: "bg-berinjela-50 text-neutro-500",
  atencao: "bg-atencao-bg text-atencao-text",
  erro: "bg-erro-bg text-erro-text",
};

export function StatTile({
  label,
  value,
  icon: Icon,
  hint,
  tone = "neutral",
  href,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  hint?: string;
  tone?: Tone;
  href?: string;
}) {
  const destaque = tone === "destaque";
  const conteudo = (
    <>
      <div className="mb-4 flex min-h-9 items-center justify-between gap-2">
        <p className="text-[13px] leading-snug font-medium sm:text-sm">{label}</p>
        <div
          className={`hidden size-9 shrink-0 items-center justify-center rounded-xl min-[400px]:flex ${ICON_CLASSES[tone]}`}
        >
          <Icon className="size-[18px]" strokeWidth={1.75} />
        </div>
      </div>
      <p className={`text-xl font-bold tracking-[-0.035em] wrap-anywhere min-[400px]:text-2xl xl:text-[28px] ${VALUE_CLASSES[tone]}`}>{value}</p>
      {hint && <p className="mt-1.5 text-xs sm:text-[13px]">{hint}</p>}
    </>
  );

  const classes = "min-w-0 rounded-[1.2rem] border p-3.5 shadow-sm sm:p-5 " +
    (destaque ? "border-berinjela bg-berinjela text-white/85" : "border-border bg-white text-neutro-500");

  if (!href) return <div className={classes}>{conteudo}</div>;

  return (
    <Link
      href={href}
      className={`${classes} block transition duration-150 motion-safe:hover:-translate-y-0.5 hover:border-rosa/40 hover:shadow-md`}
    >
      {conteudo}
    </Link>
  );
}
