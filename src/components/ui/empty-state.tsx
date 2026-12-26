import type { LucideIcon } from "lucide-react";

export function EmptyState({
  icon: Icon,
  title,
  action,
}: {
  icon: LucideIcon;
  title: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-strong bg-white/60 px-6 py-14 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-berinjela-50 text-neutro-500">
        <Icon className="h-5 w-5" strokeWidth={1.75} />
      </div>
      <p className="text-[15px] font-medium text-neutro-700 not-last:mb-4">{title}</p>
      {action}
    </div>
  );
}
