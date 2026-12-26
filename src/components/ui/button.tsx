import { Loader2 } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost" | "destructive";
type Size = "sm" | "md";

const VARIANT_CLASSES: Record<Variant, string> = {
  primary:
    "bg-rosa text-white hover:bg-rosa-hover active:bg-rosa-hover shadow-[inset_0_1px_0_#fff2,0_2px_5px_#94365022]",
  secondary:
    "bg-white text-berinjela border border-border-strong hover:bg-berinjela-50",
  ghost: "bg-transparent text-berinjela hover:bg-berinjela-50",
  destructive:
    "bg-white text-erro border border-erro/25 hover:bg-erro-bg",
};

const SIZE_CLASSES: Record<Size, string> = {
  sm: "min-h-11 sm:min-h-9 px-3 text-xs gap-1.5",
  md: "min-h-11 px-4 text-sm gap-2 sm:px-[18px]",
};

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  className = "",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={`inline-flex cursor-pointer items-center justify-center rounded-xl font-semibold transition duration-150 ease-out motion-safe:hover:-translate-y-px motion-safe:active:translate-y-0 motion-safe:active:scale-[.98] disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-40 disabled:shadow-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}
      {children}
    </button>
  );
}
