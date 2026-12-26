"use client";

import { useCallback, useEffect, useState } from "react";
import { chamarChat, erroChat } from "@/lib/chat";
import { criarFila, type EnvioLocal } from "@/lib/fila-chat";
import type { Conversa, Mensagem } from "@/lib/types/chat";
import { tipoArquivo } from "../../../supabase/functions/chat-whatsapp/whatsapp";

// A fila vive no Chat para continuar rodando enquanto a equipe troca de conversa.
export function useEnvios(atualizar: () => void) {
  const [enfileirar] = useState(criarFila);
  const [envios, setEnvios] = useState<EnvioLocal[]>([]);
  const enviando = envios.some(m => m.emFila !== undefined);

  useEffect(() => {
    if (!enviando) return;
    function avisar(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [enviando]);

  const reconciliar = useCallback((salvas: Mensagem[]) => {
    setEnvios(antes => {
      if (!antes.length) return antes;
      const confirmadas = new Set(salvas.filter(m => m.saida && ["enviada","entregue","lida"].includes(m.estado)).map(m => m.id));
      const novas = antes.filter(m => !confirmadas.has(m.id));
      return novas.length === antes.length ? antes : novas;
    });
  }, []);

  function enviar(conversa: Conversa, texto: string, anexo?: File, substituir?: string) {
    const id = crypto.randomUUID();
    const nova: EnvioLocal = {
      id, conversa_id: conversa.id, numero_id: conversa.numero_id, saida: true, texto, anexo,
      externo_id: null, editada_em: null, apagada_em: null, pedido_agente_id: null,
      importada: false, resposta_agente_a: null, decisao_agente: null, nota_agente: null, via_kanban: false,
      estado: "enviando", emFila: true, criada_em: new Date().toISOString(),
      tipo: (anexo && tipoArquivo(anexo.type)) || "texto", mime: anexo?.type ?? null,
      arquivo: null, arquivo_nome: anexo?.name ?? null,
    };
    setEnvios(antes => [...antes.filter(m => m.id !== substituir), nova]);
    function mudar(dados: Partial<EnvioLocal>) {
      setEnvios(antes => antes.map(m => m.id === id ? { ...m, ...dados } : m));
    }
    void enfileirar(conversa.id, async () => {
      mudar({ emFila: false });
      try {
        const dados = { acao: "enviar", fila: "sim", id, numeroId: conversa.numero_id, conversaId: conversa.id, texto };
        let corpo: FormData | typeof dados = dados;
        if (anexo) {
          corpo = new FormData();
          for (const [k,v] of Object.entries(dados)) corpo.set(k,v);
          corpo.set("arquivo", anexo);
        }
        const r = await chamarChat<{ estado: Mensagem["estado"]; erro?: string }>(corpo);
        mudar({ estado: r.estado, erro: r.erro, emFila: undefined });
      } catch (e) {
        // Sem confirmação de recebimento, o reenvio automático poderia duplicar o WhatsApp.
        mudar({ estado: "incerta", erro: erroChat(e), emFila: undefined });
      } finally {
        atualizar();
      }
    });
  }

  return { envios, enviar, reconciliar };
}
