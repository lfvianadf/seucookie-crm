export function PageHeader({ title, description, action }: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-center justify-between gap-x-5 gap-y-4 lg:mb-8">
      <div className="min-w-0">
        <h1 className="text-[1.75rem] leading-[1.16] font-bold tracking-[-0.045em] text-berinjela sm:text-[2rem] xl:text-[2.25rem]">
          {title}
        </h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-neutro-500">{description}</p>}
      </div>
      {action && (
        <div className="flex max-w-full flex-wrap items-center gap-2 max-sm:has-[>:nth-child(2)]:w-full max-sm:[&>*]:grow">
          {action}
        </div>
      )}
    </header>
  );
}
