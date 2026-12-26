import { createClient } from "npm:@supabase/supabase-js@2.110.2";
import { atender } from "./integracao.ts";

declare const EdgeRuntime: { waitUntil(tarefa: Promise<unknown>): void };

const url = Deno.env.get("SUPABASE_URL")!;
const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
const config = {
  url,
  servidor: (Deno.env.get("UAZAPI_SERVER_URL") ?? "").trim().replace(/\/$/, ""),
  admin: Deno.env.get("UAZAPI_ADMIN_TOKEN")?.trim() ?? "",
  openai: Deno.env.get("OPENAI_API_KEY")?.trim() ?? "",
};

Deno.serve((req) => atender(req, db, config, (tarefa) => EdgeRuntime.waitUntil(tarefa)));
