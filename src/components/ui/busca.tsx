import { Search } from "lucide-react";
import { Input } from "@/components/ui/field";

export function Busca({ label, placeholder = label, valor, onChange }: {
  label: string;
  placeholder?: string;
  valor: string;
  onChange: (valor: string) => void;
}) {
  return (
    <div className="relative w-full sm:max-w-sm">
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-neutro-400" />
      <Input type="search" aria-label={label} placeholder={placeholder} value={valor}
        className="pl-10!" onChange={e => onChange(e.target.value)} />
    </div>
  );
}
