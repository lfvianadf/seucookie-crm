import Image from "next/image";
import { FormularioCadastro } from "./formulario";

export const metadata = {
  title: "Cadastro · Seu Cookie",
  description: "Complete seu cadastro com o WhatsApp em que recebeu o convite.",
  robots: { index: false, follow: false },
};

export default function CadastroPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-5 py-10">
      <Image src="/logo-completa.png" width={104} height={104} alt="Seu Cookie" className="mx-auto rounded-3xl" preload />
      <div className="rounded-2xl border border-border bg-white p-5 shadow-sm sm:p-7">
        <FormularioCadastro />
      </div>
    </main>
  );
}
