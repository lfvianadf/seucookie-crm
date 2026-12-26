"use client";

import { IconButton } from "@/components/ui/icon-button";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, ChevronRight, Clock3, History, Scale, Wallet } from "lucide-react";
import { ajustarSaldoCaixa, consultarCaixa, definirPagamentoCusto } from "@/lib/actions/caixa";
import { datasDoPeriodo, rotuloMes, type Periodo } from "@/lib/competencia";
import { formatarMoeda as reais } from "@/lib/formatacao";
import type { CustoPago, ResumoCaixa } from "@/lib/types/database";
import { Modal } from "./modal";
import { Confirmacao } from "./confirmacao";
import { Button } from "./ui/button";
import { Input, Label } from "./ui/field";
import { useToast } from "./ui/toast";

const instante = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Fortaleza", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
});

function assinado(valor: number) {
  return (valor > 0 ? "+" : "") + reais(valor);
}

export function CaixaAtual({ caixa, periodo }: { caixa: ResumoCaixa; periodo: Periodo }) {
  const [tela, abrir] = useState<"extrato" | "ajuste" | null>(null);
  const { inicio, fim } = datasDoPeriodo(periodo);
  const { pedidos, valor } = caixa.aReceber;

  return (
    <section aria-labelledby="titulo-caixa" className="mb-5 overflow-hidden rounded-[1.25rem] border border-border bg-white shadow-sm">
      <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-4 p-4 sm:p-5 lg:grid-cols-[1.1fr_1.4fr_auto] lg:gap-x-6 lg:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="hidden size-12 shrink-0 place-items-center rounded-2xl bg-rosa/10 text-rosa min-[430px]:grid"><Wallet className="size-6" /></span>
          <div className="min-w-0">
            <h2 id="titulo-caixa" className="text-sm font-semibold text-neutro-700">Caixa atual</h2>
            <strong className={`mt-0.5 block text-[1.65rem] leading-tight font-bold tracking-[-0.04em] wrap-anywhere sm:text-3xl ${caixa.saldo < 0 ? "text-erro-text" : ""}`}>{reais(caixa.saldo)}</strong>
          </div>
        </div>
        <dl className="grid min-w-0 grid-cols-2 gap-3 max-lg:col-span-2 max-lg:row-start-2 max-lg:border-t max-lg:border-border max-lg:pt-3 lg:border-l lg:border-border lg:pl-6">
          <div>
            <dt className="flex items-center gap-1.5 text-[13px] font-medium text-neutro-500">
              <ArrowDownLeft className="size-4 shrink-0 text-salvia-text" />Entradas no período
            </dt>
            <dd className="mt-1 text-lg font-bold tracking-tight wrap-anywhere text-salvia-text">{reais(caixa.entradas)}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-[13px] font-medium text-neutro-500">
              <ArrowUpRight className="size-4 shrink-0 text-erro-text" />Saídas no período
            </dt>
            <dd className="mt-1 text-lg font-bold tracking-tight wrap-anywhere text-erro-text">{reais(caixa.saidas)}</dd>
          </div>
        </dl>
        <IconButton aria-label="Extrato do caixa" tone="secondary" size="toque" aria-haspopup="dialog" onClick={() => abrir("extrato")}><History /></IconButton>
      </div>
      {pedidos > 0 && <Link href="/pedidos?etapa=pagamento" prefetch={false}
        className="flex items-center gap-2 border-t border-border bg-atencao-bg/60 px-4 py-3 text-[13px] font-medium text-atencao-text transition-colors hover:bg-atencao-bg sm:px-6">
        <Clock3 className="size-4 shrink-0" />
        <span>{pedidos === 1 ? "1 pedido entregue aguarda" : pedidos + " pedidos entregues aguardam"} pagamento · <strong>{reais(valor)}</strong></span>
        <ChevronRight className="ml-auto size-4 shrink-0" />
      </Link>}
      {tela === "extrato" && (
        <Modal open title="Extrato do caixa" onClose={() => abrir(null)} maxWidth="max-w-xl"
          description={inicio.split("-").reverse().join("/") + " a " + fim.split("-").reverse().join("/")}>
          <Extrato key={caixa.revisao} caixa={caixa} periodo={periodo} conferir={() => abrir("ajuste")} />
        </Modal>
      )}
      {tela === "ajuste" && <Conferencia caixa={caixa} voltar={() => abrir("extrato")} fechar={() => abrir(null)} />}
    </section>
  );
}

function Extrato({ caixa, periodo, conferir }: { caixa: ResumoCaixa; periodo: Periodo; conferir: () => void }) {
  const [itens, mostrar] = useState(caixa.movimentos);
  const [carregando, iniciar] = useTransition();
  const [erro, setErro] = useState("");
  const router = useRouter();

  function mais() {
    iniciar(async () => {
      setErro("");
      try {
        const proxima = await consultarCaixa(periodo, itens.at(-1)?.id);
        if (proxima.revisao !== caixa.revisao) return router.refresh();
        mostrar([...itens, ...proxima.movimentos]);
      } catch {
        setErro("Falha ao carregar os lançamentos. Tente de novo.");
      }
    });
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-berinjela-50 p-4">
        <p className="text-[13px] font-medium text-neutro-700">Caixa atual
          <strong className="block text-2xl font-bold tracking-tight wrap-anywhere text-berinjela">{reais(caixa.saldo)}</strong>
        </p>
        <IconButton aria-label="Conferir saldo" tone="secondary" onClick={conferir}><Scale /></IconButton>
      </div>
      <p className="my-4 text-[13px] leading-relaxed text-neutro-500">
        O saldo reúne todos os períodos. Entradas e saídas já descontam os estornos da mesma operação no período. Ajustes de saldo ficam à parte.
      </p>
      {caixa.ajustes !== 0 && <p className="mb-3 text-[13px] font-medium">Ajustes no período · {assinado(caixa.ajustes)}</p>}
      {!itens.length && <p className="border-t border-border py-6 text-center text-sm text-neutro-500">Nenhum lançamento neste período.</p>}
      <ol className="divide-y divide-border border-t border-border">
        {itens.map(m => {
          const manual = m.origem === "ajuste" || m.origem === "inicio";
          const Icone = manual ? Scale : m.valor > 0 ? ArrowDownLeft : ArrowUpRight;
          const cor = manual ? "text-berinjela" : m.valor > 0 ? "text-salvia-text" : "text-erro-text";
          return (
            <li key={m.id} className="flex items-center gap-3 py-3.5">
              <span className={`hidden size-9 shrink-0 place-items-center rounded-full sm:grid ${cor} ${manual ? "bg-berinjela-50" : m.valor > 0 ? "bg-salvia-bg" : "bg-erro-bg"}`}>
                <Icone className="size-[18px]" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold wrap-anywhere">{m.origem === "ajuste" && "Ajuste · "}{m.descricao}</p>
                <time dateTime={m.criado_em} className="mt-1 block text-xs text-neutro-500">{instante.format(new Date(m.criado_em))}</time>
              </div>
              <div className="max-w-1/2 text-right wrap-anywhere">
                <p className={`text-sm font-bold ${cor}`}>{assinado(m.valor)}</p>
                <p className="mt-1 text-xs text-neutro-500">Saldo {reais(m.saldo)}</p>
              </div>
            </li>
          );
        })}
      </ol>
      {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
      {caixa.quantidade > itens.length && <Button loading={carregando} variant="secondary" className="mt-3 w-full" onClick={mais}>Carregar anteriores</Button>}
    </>
  );
}

function Conferencia({ caixa, voltar, fechar }: { caixa: ResumoCaixa; voltar: () => void; fechar: () => void }) {
  const [base] = useState(caixa);
  const [valor, setValor] = useState("");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, iniciar] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const valido = /^\d{1,12}([,.]\d{1,2})?$/.test(valor);
  const total = Number(valor.replace(",", "."));
  const diferenca = Math.round(total * 100) - Math.round(base.saldo * 100);

  function salvar() {
    if (!valido || !diferenca || motivo.trim().length < 3 || caixa.revisao !== base.revisao) return;
    iniciar(async () => {
      setErro("");
      try {
        const resultado = await ajustarSaldoCaixa(total, motivo, base.revisao);
        if (resultado.erro) {
          setErro(resultado.erro);
          router.refresh();
          return;
        }
        voltar();
        toast("Saldo conferido e ajuste registrado");
      } catch {
        setErro("Confira o extrato antes de tentar de novo.");
      }
    });
  }

  return (
    <Modal open title="Conferir saldo" onClose={() => { if (!salvando) fechar(); }} maxWidth="max-w-md"
      description={"Saldo registrado agora em " + reais(base.saldo)}>
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); salvar(); }}>
        <div>
          <Label htmlFor="saldo-contado">Total disponível agora (R$)</Label>
          <Input id="saldo-contado" required inputMode="decimal" placeholder="0,00" autoComplete="off"
            value={valor} onChange={e => setValor(e.target.value)} disabled={salvando} />
          {valor && !valido && <p className="mt-1 text-xs text-erro-text">Digite o valor sem separador de milhar, como 1250,50.</p>}
        </div>
        <div>
          <Label htmlFor="motivo-conferencia">Motivo do ajuste</Label>
          <Input id="motivo-conferencia" required minLength={3} maxLength={160} placeholder="Ex. Saldo inicial da loja"
            value={motivo} onChange={e => setMotivo(e.target.value)} disabled={salvando} />
        </div>
        <div aria-live="polite" className="rounded-xl bg-berinjela-50 p-3.5 text-[13px] leading-relaxed text-neutro-700">
          {valido && <strong className="mb-1 block text-sm text-berinjela">
            {diferenca ? "Ajuste de " + assinado(diferenca / 100) + " para chegar a " + reais(total) : "O saldo já confere."}
          </strong>}
          Só a diferença vai para o extrato. O ajuste preserva as vendas, as despesas e o lucro.
        </div>
        {caixa.revisao !== base.revisao
          ? <p role="alert" className="text-sm text-erro-text">O caixa mudou para {reais(caixa.saldo)}. Volte ao extrato e confira o novo saldo.</p>
          : erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" disabled={salvando} onClick={voltar}>Voltar</Button>
          <Button type="submit" disabled={!valido || !diferenca || motivo.trim().length < 3 || base.revisao !== caixa.revisao} loading={salvando}>Ajustar saldo</Button>
        </div>
      </form>
    </Modal>
  );
}

export function PagamentoCusto({ id, mes, descricao, valorIntegral, pago }: {
  id: string; mes: string; descricao: string; valorIntegral: number; pago?: CustoPago;
}) {
  const [confirmar, abrir] = useState(false);
  const [pendente, iniciar] = useTransition();
  const toast = useToast();
  const valor = pago?.valor ?? valorIntegral;
  const titulo = pago ? "Desfazer pagamento" : "Confirmar pagamento";
  if (valor <= 0) return null;

  function salvar() {
    iniciar(async () => {
      try {
        const r = await definirPagamentoCusto(id, mes, valor, pago?.id);
        if (r.erro) return toast(r.erro, "error");
        toast(pago ? "Pagamento estornado no caixa" : "Pagamento registrado no caixa");
      } catch {
        toast("Confira o extrato antes de tentar novamente.", "error");
      }
    });
  }

  return (
    <>
      <Button variant="ghost" size="sm" loading={pendente} aria-haspopup="dialog" onClick={() => abrir(true)}
        className={pago ? "text-salvia-text" : "text-rosa"} aria-label={titulo + " de " + descricao + " em " + rotuloMes(mes)}>
        {pago ? <><Check className="size-4" />Pago{pago.valor !== valorIntegral && " · " + reais(pago.valor)}</> : "Marcar como pago"}
      </Button>
      {confirmar && <Confirmacao fechar={() => abrir(false)} acao={{
        titulo: titulo + " de " + reais(valor) + "?",
        texto: descricao + " · " + rotuloMes(mes) + ". " + (pago
          ? "O valor voltará ao caixa e o custo continuará cadastrado."
          : "Confirme apenas se já pagou. O valor integral sai do caixa hoje, uma única vez para este mês."),
        botao: titulo,
        destrutiva: !!pago,
        confirmar: salvar,
      }} />}
    </>
  );
}
