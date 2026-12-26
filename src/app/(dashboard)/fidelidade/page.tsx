import { redirect } from "next/navigation";

export default function FidelidadePage() {
  redirect("/clientes?filtro=fidelidade");
}
