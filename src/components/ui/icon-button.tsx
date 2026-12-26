import Link from "next/link";
import { Loader2 } from "lucide-react";
import type { ButtonHTMLAttributes, ComponentProps } from "react";

const tons = {
  whatsapp: "bg-salvia-bg text-salvia-text hover:bg-salvia/25",
  inverse: "text-white hover:bg-white/15 focus-visible:outline-white",
  neutral: "text-neutro-500 hover:bg-berinjela-50 hover:text-berinjela",
  secondary: "border border-border-strong bg-white text-berinjela hover:bg-berinjela-50 hover:border-neutro-400",
  primary: "bg-rosa text-white hover:bg-rosa-hover shadow-sm",
  destructive: "text-neutro-500 hover:bg-erro-bg hover:text-erro",
};
type Estilo = { tone?: keyof typeof tons; size?: "sm" | "toque"; className?: string };
function estilo({ tone = "neutral", size = "sm", className = "" }: Estilo) {
  return `inline-flex size-11 ${size === "sm" ? "computador:size-9" : ""} shrink-0 cursor-pointer items-center justify-center rounded-xl [-webkit-touch-callout:none] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 [&>svg]:size-[18px] [&>svg]:shrink-0 ${tons[tone]} ${className}`;
}

export function IconButton({
  tone, size, className, children, title, loading, disabled, ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & Estilo & { loading?: boolean }) {
  return (
    <button type="button" data-dica={title || props["aria-label"]} aria-label={title}
      disabled={disabled || loading} aria-busy={loading || undefined}
      className={estilo({tone, size, className})} {...props}>
      {loading ? <Loader2 aria-hidden className="animate-spin" /> : children}
    </button>
  );
}

export function IconLink({ tone, size, className, children, ...props }: ComponentProps<typeof Link> & Estilo & { "aria-label": string }) {
  return <Link data-dica={props["aria-label"]} className={estilo({tone, size, className})} {...props}>{children}</Link>;
}
