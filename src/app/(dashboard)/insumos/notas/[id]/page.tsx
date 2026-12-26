import Image from "next/image";
import { ModalNotas } from "@/components/modal-notas";
import { formatarMoeda } from "@/lib/formatacao";
import { notFound } from "next/navigation";
import { Clock, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { reprocessarNota } from "@/lib/actions/notas";
import { ItemValidacaoForm } from "@/components/item-validacao-form";
import { Badge } from "@/components/ui/badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { NOTA_STATUS_LABEL, NOTA_STATUS_TONE } from "@/lib/nota-status";

export default async function NotaFiscalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: nota } = await supabase
    .from("notas_fiscais")
    .select("*")
    .eq("id", id)
    .maybeSingle().throwOnError();

  if (!nota) notFound();

  const { data: itens } = await supabase.from("nota_itens").select("*").eq("nota_id", id).throwOnError();

  const { data: fotoAssinada } = nota.foto_url
    ? await supabase.storage
        .from("notas-fiscais")
        .createSignedUrl(nota.foto_url, 60 * 60)
    : { data: null };

  const pendentes = itens.filter(i => !i.validado);
  const validados = itens.filter(i => i.validado);
  const total = itens.length;

  return (
    <ModalNotas titulo="Conferir nota fiscal">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-bold tracking-tight text-berinjela">
              {new Date(nota.data_compra).toLocaleDateString("pt-BR", {
                day: "2-digit", timeZone: "UTC",
                month: "long",
                year: "numeric",
              })}
            </h3>
            <Badge tone={NOTA_STATUS_TONE[nota.status]}>
              {nota.status === "confirmada" ? (
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              {NOTA_STATUS_LABEL[nota.status]}
            </Badge>
          </div>
          <p className="text-sm text-neutro-500">
            {formatarMoeda(nota.valor_total)}
            {total > 0 && ` · ${validados.length}/${total} itens validados`}
          </p>
        </div>

        {nota.status === "processando" && (
          <form action={reprocessarNota.bind(null, nota.id)}>
            <SubmitButton variant="secondary" size="sm">
              Reprocessar
            </SubmitButton>
          </form>
        )}
      </div>

      <div className={fotoAssinada?.signedUrl ? "grid gap-5 lg:grid-cols-3" : ""}>
        <div className="min-w-0 lg:col-span-2">
          {nota.status === "processando" && (
            <div className="rounded-xl border border-border bg-white px-6 py-12 text-center">
              <div className="mx-auto mb-3 flex h-11 w-11 animate-pulse items-center justify-center rounded-full bg-atencao-bg text-atencao">
                <Clock className="h-5 w-5" strokeWidth={1.75} />
              </div>
              <p className="text-sm text-neutro-500">
                Processando a nota com IA... atualize a página em alguns
                segundos.
              </p>
            </div>
          )}

          {pendentes.length > 0 && (
            <div className="mb-6 space-y-3">
              <h3 className="text-sm font-semibold text-berinjela">
                Pendentes de validação ({pendentes.length})
              </h3>
              {pendentes.map((item) => (
                <ItemValidacaoForm key={item.id} item={item} />
              ))}
            </div>
          )}

          {validados.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-berinjela">
                Validados ({validados.length})
              </h3>
              {validados.map((item) => (
                <ItemValidacaoForm key={item.id} item={item} />
              ))}
            </div>
          )}

          {nota.status !== "processando" && !total && (
            <div className="rounded-xl border border-border bg-white px-6 py-12 text-center text-sm text-neutro-500">
              A IA não encontrou itens nessa nota. Isso pode acontecer com
              fotos tortas ou cupons apagados.
            </div>
          )}
        </div>

        <div>
          {fotoAssinada?.signedUrl && (
            <div className="sticky top-0 overflow-hidden rounded-xl border border-border bg-white">
              <div className="relative aspect-[3/4] w-full">
                <Image
                  src={fotoAssinada.signedUrl}
                  alt="Foto da nota fiscal"
                  fill
                  sizes="360px"
                  className="object-contain"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </ModalNotas>
  );
}
