"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { destinoNotificacao } from "@/lib/pwa";

export async function login(formData: FormData) {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const authorizationId = String(formData.get("authorization_id") ?? "");
  const consentQuery = authorizationId ? `&authorization_id=${encodeURIComponent(authorizationId)}` : "";
  const voltar = destinoNotificacao(formData.get("voltar"));

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    redirect(`/login?erro=${encodeURIComponent("E-mail ou senha inválidos")}${consentQuery}${voltar ? "&voltar=" + encodeURIComponent(voltar) : ""}`);
  }

  redirect(authorizationId ? `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}` : voltar ?? "/pedidos");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
