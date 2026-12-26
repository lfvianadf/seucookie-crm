import { consultarAutomacoes } from "@/lib/actions/automacoes";
import { Automacoes } from "@/components/automacoes";

export default async function AutomacoesPage() {
  // A consulta já verifica o acesso à equipe antes de ler regras e disparos.
  const restrito = "Acesso restrito à equipe de atendimento.";
  const dados = await consultarAutomacoes().catch(erro => {
    if (erro instanceof Error && erro.message === restrito) return null;
    throw erro;
  });
  return dados ? <Automacoes {...dados} /> : <p role="alert">{restrito}</p>;
}
