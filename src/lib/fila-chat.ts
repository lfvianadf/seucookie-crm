import type { Mensagem } from "./types/chat";

export type EnvioLocal = Mensagem & { anexo?: File; emFila?: boolean; erro?: string };

// Os contatos são independentes. Na mesma conversa, um documento grande não pode
// ser ultrapassado pelo texto enviado logo depois.
export function criarFila() {
  const ultimos = new Map<string, Promise<void>>();
  return (conversa: string, tarefa: () => Promise<void>) => {
    const anterior = ultimos.get(conversa) ?? Promise.resolve();
    const proxima = anterior.then(tarefa, tarefa).finally(() => {
      if (ultimos.get(conversa) === proxima) ultimos.delete(conversa);
    });
    ultimos.set(conversa, proxima);
    return proxima;
  };
}

export function juntarMensagens(salvas: Mensagem[], locais: EnvioLocal[]): EnvioLocal[] {
  if (!locais.length) return salvas;
  const pendentes = new Map(locais.map(m => [m.id, m]));
  const mensagens = salvas.map(m => {
    const local = pendentes.get(m.id);
    if (!local) return m;
    pendentes.delete(m.id);
    if (m.estado === "enviando") return { ...local, criada_em: m.criada_em };
    if (m.estado === "falhou" || m.estado === "incerta") return { ...m, anexo: local.anexo, erro: local.erro };
    return m;
  });
  return [...mensagens, ...pendentes.values()];
}
