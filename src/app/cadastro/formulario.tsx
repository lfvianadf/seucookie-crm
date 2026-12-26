"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { InputTelefone } from "@/components/ui/input-telefone";
import { createClient } from "@/lib/supabase/client";

export function FormularioCadastro() {
  const [salvando, setSalvando] = useState(false);
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState("");

  if (pronto) return <div role="status" className="space-y-3 text-center">
    <CheckCircle2 className="mx-auto size-9 text-salvia-text" />
    <h1 className="text-xl font-semibold">Cadastro confirmado</h1>
    <p className="text-sm leading-relaxed text-neutro-500">Pode voltar à conversa no WhatsApp. Já temos seus dados para continuar o atendimento.</p>
  </div>;

  return <form method="post" className="space-y-5" onSubmit={async e => {
    e.preventDefault();
    if (salvando) return;
    const form = new FormData(e.currentTarget);
    const nome = String(form.get("nome")).trim();
    const telefone = String(form.get("telefone"));
    if (nome.length < 2 || !/^[1-9]\d{9,10}$/.test(telefone)) return setErro("Confira seu nome e o WhatsApp com DDD.");
    const convite = window.location.hash.slice(1);
    if (!convite) return setErro("Abra o link completo que você recebeu da loja no WhatsApp.");
    setSalvando(true);
    setErro("");
    try {
      const { data, error } = await createClient().functions.invoke("chat-whatsapp/cadastro", {
        body: { convite, nome, telefone },
      });
      if (error) throw error;
      if (!data?.ok) return setErro("Confira se o número é o mesmo que recebeu o link. Se o link já foi usado ou venceu, peça outro à equipe.");
      window.history.replaceState(null, "", "/cadastro");
      setPronto(true);
    } catch {
      setErro("Não conseguimos confirmar o cadastro. Confira sua conexão e tente de novo.");
    } finally { setSalvando(false); }
  }}>
    <div>
      <h1 className="text-xl font-semibold">Seu cadastro</h1>
      <p className="mt-2 text-sm leading-relaxed text-neutro-500">Use o WhatsApp que recebeu este link. Assim podemos identificar seus pedidos e acompanhar seu cartão fidelidade.</p>
    </div>
    <div><Label htmlFor="nome">Seu nome</Label><Input id="nome" name="nome" autoComplete="name" minLength={2} maxLength={100} required /></div>
    <div><Label htmlFor="telefone">WhatsApp com DDD</Label><InputTelefone id="telefone" name="telefone" required /></div>
    {erro && <p role="alert" className="text-sm leading-relaxed text-erro-text">{erro}</p>}
    <Button className="w-full" loading={salvando}>Confirmar cadastro</Button>
    <p className="text-center text-xs text-neutro-500">Este link vale por 24 horas e só pode ser usado uma vez.</p>
  </form>;
}
