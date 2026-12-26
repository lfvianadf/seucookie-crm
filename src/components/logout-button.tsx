"use client";

import { useFormStatus } from "react-dom";
import { Loader2, LogOut } from "lucide-react";

export function LogoutButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-4 text-sm font-medium text-neutro-500 transition-colors hover:bg-berinjela-50 hover:text-berinjela disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? (
        <Loader2 className="size-5 shrink-0 animate-spin" />
      ) : (
        <LogOut className="size-5 shrink-0" strokeWidth={1.75} />
      )}
      <span className="rotulo-menu">{pending ? "Saindo..." : "Sair"}</span>
    </button>
  );
}
