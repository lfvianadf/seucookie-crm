import Image from "next/image";
import { AlertCircle } from "lucide-react";
import { login } from "@/lib/actions/auth";
import { destinoNotificacao } from "@/lib/pwa";
import { Label, Input, FieldGroup } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; authorization_id?: string; voltar?: string }>;
}) {
  const { erro, authorization_id, voltar } = await searchParams;
  const destino = destinoNotificacao(voltar);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-neutro-50 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center">
          <Image
            src="/logo-completa.png"
            alt="Seu Cookie"
            width={136}
            height={136}
            preload
            className="mb-3 rounded-3xl shadow-sm"
          />
          <h1 className="text-lg font-semibold tracking-tight">Entrar no Seu Cookie</h1>
        </div>

        <form
          action={login}
          className="rounded-2xl border border-border bg-white p-6 shadow-md sm:p-7"
        >
          {authorization_id && <input type="hidden" name="authorization_id" value={authorization_id} />}
          {destino && <input type="hidden" name="voltar" value={destino} />}
          {erro && (
            <div className="mb-5 flex items-center gap-2 rounded-lg bg-erro-bg px-3 py-2.5 text-sm text-erro-text">
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              {erro}
            </div>
          )}

          <FieldGroup className="mb-6">
            <div>
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                autoFocus
              />
            </div>

            <div>
              <Label htmlFor="password">Senha</Label>
              <Input
                id="password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
              />
            </div>
          </FieldGroup>

          <SubmitButton className="w-full">Entrar</SubmitButton>
        </form>
      </div>
    </div>
  );
}
