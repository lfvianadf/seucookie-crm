import { ModalNotas } from "@/components/modal-notas";
import { dataLocal } from "@/lib/competencia";
import { criarNotaFiscal } from "@/lib/actions/notas";
import { NotaUploadField } from "@/components/nota-upload-field";
import { Label, Input, FieldGroup } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

export default function NovaNotaFiscalPage() {
  return (
    <ModalNotas titulo="Nova nota fiscal" nova>
      <p className="mb-5 text-sm leading-relaxed text-neutro-500">Envie a foto do cupom. Os itens só entram no estoque depois da sua confirmação.</p>
      <form action={criarNotaFiscal}>
        <FieldGroup className="mb-6">
          <NotaUploadField />

          <div>
            <Label htmlFor="data_compra">Data da compra</Label>
            <Input
              id="data_compra"
              type="date"
              name="data_compra"
              required
              defaultValue={dataLocal(new Date())}
            />
          </div>
        </FieldGroup>

        <SubmitButton className="w-full">Enviar e processar</SubmitButton>
      </form>
    </ModalNotas>
  );
}
