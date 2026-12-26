/**
 * Cabeçalho padrão de todas as telas.
 *
 * No desktop é título à esquerda e ação à direita, como sempre foi. No
 * celular a ação desce pra baixo e ocupa a largura toda — antes ela era
 * espremida na mesma linha do título e virava um alvo de toque ruim, que é
 * justamente onde os fluxos de cadastro rápido acontecem.
 */
export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className={`mb-5 flex gap-3 lg:mb-7 lg:flex-row lg:items-center lg:justify-between ${description ? "flex-col" : "flex-wrap items-center justify-between"}`}>
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-berinjela sm:text-[1.75rem] sm:leading-tight">
          {title}
        </h1>
        {description && (
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-neutro-500">{description}</p>
        )}
      </div>
      {action && (
        <div className={`flex flex-wrap gap-2 max-sm:[&>span]:grow lg:w-auto lg:justify-end ${description ? "w-full" : "max-sm:justify-end"}`}>
          {action}
        </div>
      )}
    </div>
  );
}
