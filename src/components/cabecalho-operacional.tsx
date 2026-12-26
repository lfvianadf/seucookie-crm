import Link from "next/link";
import { BookOpen, Factory, Package } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";

const abas = [
  { nome: "Insumos", href: "/insumos", icone: Package },
  { nome: "Receitas", href: "/insumos/receitas", icone: BookOpen },
  { nome: "Produções", href: "/insumos/producao", icone: Factory },
] as const;

export function CabecalhoOperacional({ aba, action }: {
  aba: typeof abas[number]["nome"];
  action: React.ReactNode;
}) {
  return (
    <>
      <PageHeader title="Operacional" action={action} />
      <nav aria-label="Operacional" className="mb-6 grid grid-cols-3 gap-1 rounded-xl bg-berinjela-100/60 p-1 sm:w-fit">
        {abas.map(({ nome, href, icone: Icone }) => (
          <Link key={href} href={href} aria-current={aba === nome ? "page" : undefined}
            className="flex min-h-11 items-center justify-center gap-2 rounded-lg text-[13px] font-medium text-neutro-500 transition-colors hover:text-berinjela aria-[current=page]:bg-white aria-[current=page]:text-berinjela aria-[current=page]:shadow-sm sm:px-5 sm:text-sm">
            <Icone aria-hidden className="hidden size-4 sm:block" />{nome}
          </Link>
        ))}
      </nav>
    </>
  );
}
