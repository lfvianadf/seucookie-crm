"use client";

import { useState, useTransition } from "react";
import { Send, Gift, Copy, Check } from "lucide-react";
import { Confirmacao } from "./confirmacao";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { registrarResgate } from "@/lib/actions/fidelidade";
import { calcularFidelidade, mensagemFidelidade } from "@/lib/fidelidade";
import { linkWhatsApp } from "@/lib/telefone";
import { cartaoFidelidadePng } from "@/lib/cartao-png";

export function FidelidadeAcoes({
  clienteId,
  nome,
  telefone,
  saldo,
}: {
  clienteId: string;
  nome: string;
  telefone: string;
  saldo: number;
}) {
  const [isPending, startTransition] = useTransition();
  const [enviando, setEnviando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [copiada, setCopiada] = useState(false);
  const toast = useToast();
  const [erro, setErro] = useState("");

  const fidelidade = calcularFidelidade(saldo);
  const temCortesia = fidelidade.cortesias > 0;
  const mensagem = mensagemFidelidade(nome, fidelidade);

  /**
   * Manda o cartão pro cliente.
   *
   * O wa.me só aceita texto na URL — nenhum link consegue anexar imagem.
   * Então há dois caminhos, nesta ordem:
   *
   * 1. Compartilhamento nativo (celular): abre a folha do sistema com imagem
   *    e texto juntos; você escolhe WhatsApp e o contato. É o mais próximo de
   *    um clique só.
   * 2. Baixar + abrir a conversa (desktop, ou celular sem suporte): o arquivo
   *    cai na pasta de downloads e o WhatsApp abre com o texto pronto pra
   *    você anexar.
   */
  async function enviarCartao() {
    setErro("");
    setEnviando(true);
    try {
      const blob = await cartaoFidelidadePng(nome, fidelidade);
      const primeiroNome = nome.trim().split(/\s+/)[0].toLowerCase();
      const arquivo = new File([blob], `cartao-${primeiroNome}.png`, {
        type: "image/png",
      });

      // canShare com files é o teste que importa: navigator.share existe em
      // navegadores que não aceitam arquivo, e aí o envio falharia calado
      if (navigator.canShare?.({ files: [arquivo] })) {
        // Só o arquivo. Mandar `text` junto fazia o WhatsApp tratar os dois
        // como itens separados e enviar o cartão duas vezes; `title` seria
        // ignorado pela maioria dos apps, e o texto sumiria sem aviso. A
        // mensagem fica na tela pra copiar quando quiser.
        await navigator.share({ files: [arquivo] });
        setEnviando(false);
        return;
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = arquivo.name;
      link.click();
      URL.revokeObjectURL(url);

      const conversa = linkWhatsApp(telefone, mensagem);
      if (!conversa) {
        setErro("Cartão baixado. Confira o telefone com DDD no cadastro do cliente.");
        return;
      }
      window.open(conversa, "_blank", "noopener,noreferrer");
      toast("Cartão baixado — anexe na conversa que abriu");
    } catch (e) {
      // cancelar a folha de compartilhamento cai aqui; não é erro pra avisar
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        setErro("Não foi possível gerar o cartão.");
      }
    } finally {
      setEnviando(false);
    }
  }

  async function copiarMensagem() {
    try {
      await navigator.clipboard.writeText(mensagem);
      setCopiada(true);
      // volta ao normal sozinho: um "copiado!" permanente vira ruído
      setTimeout(() => setCopiada(false), 2000);
    } catch {
      setErro("Não foi possível copiar.");
    }
  }

  function resgatar() {
    setErro("");
    startTransition(async () => {
      try {
        await registrarResgate(clienteId);
        toast("Entrega de uma cortesia registrada");
      } catch (e) {
        setErro(
          e instanceof Error && e.message
            ? e.message
            : "Não foi possível registrar."
        );
      }
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          onClick={enviarCartao}
          loading={enviando}
          className="flex-1 whitespace-nowrap"
        >
          <Send className="h-4 w-4" strokeWidth={1.75} />
          Enviar cartão
        </Button>

        {temCortesia && (
          <Button aria-haspopup="dialog" onClick={() => setConfirmar(true)} loading={isPending} className="flex-1 whitespace-nowrap">
            <Gift className="h-4 w-4" strokeWidth={1.75} />
            Entreguei
          </Button>
        )}
      </div>

      {confirmar && temCortesia && <Confirmacao fechar={() => setConfirmar(false)} acao={{
        titulo: "Registrar cortesia?", botao: "Confirmar entrega", confirmar: resgatar,
        texto: `Uma cortesia será descontada do saldo de ${nome}.`,
      }} />}

      {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}

      {/* sugestão de legenda: o compartilhamento manda só a imagem, então o
          texto fica aqui à mão pra quem quiser mandar junto */}
      <button
        type="button"
        onClick={copiarMensagem}
        className="group flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg border border-border bg-berinjela-50/50 px-3 py-2 text-left transition-colors duration-150 hover:bg-berinjela-50"
      >
        <span className="min-w-0 flex-1 truncate text-xs text-neutro-700">
          {mensagem}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-neutro-500 group-hover:text-berinjela">
          {copiada ? (
            <>
              <Check className="h-3.5 w-3.5" strokeWidth={2} />
              copiado
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
              copiar
            </>
          )}
        </span>
      </button>
    </div>
  );
}
