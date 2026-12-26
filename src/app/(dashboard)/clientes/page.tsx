import { createClient } from "@/lib/supabase/server";
import { ClienteModal } from "@/components/cliente-modal";
import { ClientesLista } from "@/components/clientes-lista";
import { PageHeader } from "@/components/ui/page-header";

export default async function ClientesPage() {
  const supabase = await createClient();
  const [{ data: clientes }, { data: cartoes }] = await Promise.all([
    supabase.from("clientes").select("id, nome, telefone, endereco, pedidos(count)").order("nome").throwOnError(),
    supabase.from("fidelidade_clientes").select("cliente_id, cookies_no_cartao").throwOnError(),
  ]);
  const saldos = new Map(cartoes.map(c => [c.cliente_id, Number(c.cookies_no_cartao)]));

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Clientes" action={<ClienteModal />} />
      <ClientesLista clientes={clientes.map(({ pedidos, ...cliente }) => ({
        ...cliente, pedidos: pedidos[0]?.count ?? 0, saldo: saldos.get(cliente.id) ?? 0,
      }))} />
    </div>
  );
}
