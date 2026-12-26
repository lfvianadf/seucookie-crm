import { Input } from "@/components/ui/field";

// Sem atributo name, o navegador não inclui o segredo no envio nativo do formulário.
export function Credencial({ id, ajuda, required, placeholder }: {
  id: string; ajuda: string; required?: boolean; placeholder?: string;
}) {
  return <Input id={id} aria-describedby={ajuda} type="password" required={required} placeholder={placeholder}
    autoComplete="new-password" spellCheck={false} maxLength={512} data-1p-ignore="true" data-lpignore="true"
    onInput={e => {
      const campo = e.currentTarget;
      const tipo = (e.nativeEvent as InputEvent).inputType;
      if (!campo.value || !e.isTrusted || !campo.matches(":focus") || !tipo || campo.matches(":autofill"))
        delete campo.dataset.manual;
      else if (["insertText", "insertFromPaste", "insertFromDrop", "insertCompositionText"].includes(tipo))
        campo.dataset.manual = "sim";
    }} />;
}

export function lerCredencial(form: HTMLFormElement) {
  const campo = form.querySelector<HTMLInputElement>('input[type="password"]');
  if (!campo) return "";
  const manual = campo.dataset.manual === "sim" && !campo.matches(":autofill");
  const valor = campo.value.trim();
  campo.value = "";
  delete campo.dataset.manual;
  return valor && !manual ? null : valor;
}
