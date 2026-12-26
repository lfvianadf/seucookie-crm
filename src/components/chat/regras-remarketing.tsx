"use client";

import { useState } from "react";
import { MessageSquareText, RotateCcw, Save, SlidersHorizontal } from "lucide-react";
import { salvarRegraRemarketing } from "@/lib/actions/remarketing";
import { mensagemRemarketing, modeloPadrao, nomesMotivos, validarCriterios } from "@/lib/remarketing";
import type { RegraRemarketing } from "@/lib/types/chat";
import { Confirmacao, type Acao } from "../confirmacao";
import { Modal } from "../modal";
import { Button } from "../ui/button";
import { Input, Label, Select, Textarea } from "../ui/field";
import { IconButton } from "../ui/icon-button";

type Props = {
  regras: RegraRemarketing[];
  inicial: RegraRemarketing;
  fechar: () => void;
  salvo: () => void;
};

const campos = [
  ["nome","Primeiro nome"], ["cardapio","Link do cardápio"], ["progresso","Frase da cortesia"],
  ["faltam","Quantos faltam"], ["carimbos","Carimbos"],
] as const;

function editar(regra: RegraRemarketing) {
  return { ...regra, mensagem:regra.mensagem ?? modeloPadrao(regra.motivo) };
}

export function RegrasRemarketing({ regras, inicial, fechar, salvo }: Props) {
  const [original, selecionar] = useState(inicial);
  const [dados, definir] = useState(() => editar(inicial));
  const [pendente, guardar] = useState(false);
  const [erro, avisar] = useState("");
  const [acao, confirmar] = useState<Acao>();
  const cartao = dados.motivo === "fidelidade";
  const compra = dados.motivo === "compra";
  const alterado = JSON.stringify(dados)!==JSON.stringify(editar(original));
  const previa = mensagemRemarketing(dados.mensagem,{ nome:"Ana Silva", faltam:cartao ? dados.max_faltam : null });
  const problema = validarCriterios(dados);

  function mudar(parte: Partial<typeof dados>) {
    definir({ ...dados, ...parte });
    avisar("");
  }
  function sair(proximo: () => void) {
    if (pendente) return;
    if (!alterado) return proximo();
    confirmar({titulo:"Descartar alterações?",texto:"Os critérios e a mensagem deste tipo ainda não foram salvos.",
      botao:"Descartar",destrutiva:true,confirmar:proximo});
  }
  function inserir(campo:string) {
    const el = document.getElementById("rem-modelo");
    if (!(el instanceof HTMLTextAreaElement)) return;
    const valor = "{{"+campo+"}}";
    const tamanho = el.value.length - (el.selectionEnd - el.selectionStart) + valor.length;
    if (tamanho > el.maxLength) return avisar("Retire um trecho para inserir o campo. O limite é de 1.000 caracteres.");
    el.setRangeText(valor,el.selectionStart,el.selectionEnd,"end");
    mudar({mensagem:el.value});
    el.focus();
  }
  async function salvar() {
    if (pendente || !alterado || problema) return;
    guardar(true);
    try {
      const r = await salvarRegraRemarketing({ ...dados, termos:dados.termos.map(t=>t.trim()).filter(Boolean) });
      if (r.erro) avisar(r.erro);
      else salvo();
    } catch { avisar("Não consegui confirmar o salvamento. Confira as configurações antes de tentar novamente."); }
    finally { guardar(false); }
  }

  return <>
    <Modal open title="Critérios e mensagens" maxWidth="max-w-4xl" onClose={() => sair(fechar)}
      description="As alterações valem para toda a equipe. O envio continua manual."
      rodape={<>
        {(erro || problema) && <p role="alert" className="mr-auto basis-full text-[13px] text-erro-text sm:flex-1">{erro || problema}</p>}
        <Button type="button" variant="ghost" className="max-[380px]:px-2" disabled={pendente} onClick={() => sair(fechar)}>Cancelar</Button>
        <Button type="submit" form="regras-remarketing" className="max-[380px]:px-3" loading={pendente} disabled={!alterado || !!problema}>
          {!pendente && <Save className="size-4" />}Salvar alterações
        </Button>
      </>}>
      <form id="regras-remarketing" onSubmit={e=>{ e.preventDefault(); void salvar(); }}>
        <fieldset disabled={pendente} className="min-w-0">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-border pb-4">
            <div className="min-w-0 flex-1 basis-64 sm:max-w-sm">
              <Label htmlFor="rem-tipo">Tipo de oportunidade</Label>
              <Select id="rem-tipo" value={dados.motivo} onChange={e=>{
                const proxima = regras.find(r=>r.motivo===e.target.value);
                if (proxima) sair(()=>{ selecionar(proxima); definir(editar(proxima)); avisar(""); });
              }}>
                {regras.map(r=><option key={r.motivo} value={r.motivo}>{nomesMotivos[r.motivo]}{!r.ativa && " · Pausado"}</option>)}
              </Select>
            </div>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
              <input type="checkbox" role="switch" checked={dados.ativa} onChange={e=>mudar({ativa:e.target.checked})}
                className="h-6 w-10 shrink-0 cursor-pointer appearance-none rounded-full bg-neutro-400 p-1 transition-colors before:block before:size-4 before:rounded-full before:bg-white before:transition-transform checked:bg-salvia-text checked:before:translate-x-4" />
              Mostrar sugestões deste tipo
            </label>
          </div>
          <div className="grid items-start gap-6 md:grid-cols-2 md:gap-8">
            <section className="min-w-0 space-y-4">
              <h3 className="flex min-h-9 items-center gap-2 text-base font-semibold"><SlidersHorizontal className="size-4" />Quando sugerir</h3>
              {cartao ? <div>
                <Label htmlFor="rem-faltam">Quanto falta para a próxima cortesia?</Label>
                <Select id="rem-faltam" value={dados.max_faltam ?? 1} onChange={e=>mudar({max_faltam:Number(e.target.value)})}>
                  {Array.from({length:9},(_,i)=>i+1).map(n=><option key={n} value={n}>{n===1 ? "Só 1 cookie" : "Até "+n+" cookies"}</option>)}
                </Select>
              </div> : <>
                <div>
                  <p className="mb-1 text-[13px] font-semibold">Considere qualquer um destes sinais</p>
                  <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-[13px]">
                    <input type="checkbox" className="size-5 shrink-0 accent-berinjela" checked={dados.usar_cliente} onChange={e=>mudar({usar_cliente:e.target.checked})} />
                    {compra ? "Cliente pede itens e quantidades" : "Cliente pergunta sobre cardápio, preços ou sabores"}
                  </label>
                  <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-[13px]">
                    <input type="checkbox" className="size-5 shrink-0 accent-berinjela" checked={dados.usar_agente} onChange={e=>mudar({usar_agente:e.target.checked})} />
                    {compra ? "Agente envia o resumo do pedido" : "Agente registra o interesse em uma nota"}
                  </label>
                </div>
                <div>
                  <Label htmlFor="rem-termos">Palavras ou frases do cliente</Label>
                  <Input id="rem-termos" value={dados.termos.join(",")} placeholder={compra?"separa pra mim, quero fechar":"pistache, red velvet"}
                    aria-describedby="rem-termos-info" onChange={e=>mudar({termos:e.target.value ? e.target.value.split(",") : []})} />
                  <p id="rem-termos-info" className="mt-1.5 text-xs leading-relaxed text-neutro-500">Separe até 20 termos por vírgula. Cada termo também vale como sinal.</p>
                </div>
              </>}
              <div className="grid grid-cols-2 items-end gap-3">
                <div>
                  <Label htmlFor="rem-horas">Horas sem atividade</Label>
                  <Input id="rem-horas" type="number" inputMode="numeric" min={1} max={720} required value={dados.horas_inativas||""}
                    onChange={e=>mudar({horas_inativas:Number(e.target.value)})} />
                </div>
                <div>
                  <Label htmlFor="rem-historico">{cartao?"Dias desde a última compra":"Dias de histórico"}</Label>
                  <Input id="rem-historico" type="number" inputMode="numeric" min={1} max={365} required={!cartao} value={dados.dias_historico ?? ""}
                    placeholder={cartao?"Sem limite":"1 a 365"} onChange={e=>mudar({dias_historico:e.target.value ? Number(e.target.value) : null})} />
                </div>
              </div>
              <div>
                <Label htmlFor="rem-intervalo">Intervalo entre contatos (dias)</Label>
                <Input id="rem-intervalo" type="number" inputMode="numeric" min={1} max={365} required value={dados.dias_recontato||""}
                  onChange={e=>mudar({dias_recontato:Number(e.target.value)})} />
                <p className="mt-1.5 text-xs leading-relaxed text-neutro-500">Depois de um envio, o número só volta após esse prazo e com um novo sinal.</p>
              </div>
            </section>
            <section className="min-w-0 border-t border-border pt-5 md:border-t-0 md:pt-0">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-base font-semibold"><MessageSquareText className="size-4" />Mensagem sugerida</h3>
                <IconButton aria-label="Restaurar mensagem padrão" disabled={dados.mensagem===modeloPadrao(dados.motivo)}
                  onClick={()=>mudar({mensagem:modeloPadrao(dados.motivo)})}><RotateCcw /></IconButton>
              </div>
              <Textarea id="rem-modelo" aria-label="Mensagem sugerida" rows={7} className="leading-relaxed" required maxLength={1000}
                value={dados.mensagem} onChange={e=>mudar({mensagem:e.target.value})} />
              <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Inserir campo">
                {campos.slice(0,cartao ? campos.length : 2).map(([chave,titulo])=>
                  <button key={chave} type="button" className="min-h-11 cursor-pointer rounded-lg bg-berinjela-50 px-2.5 text-xs font-semibold transition-colors hover:bg-berinjela-100 computador:min-h-8"
                    data-dica={"Inserir {{"+chave+"}}"} onClick={()=>inserir(chave)}>{titulo}</button>)}
              </div>
              <div className="mt-5 mb-2 flex justify-between gap-3 text-xs text-neutro-500">
                <h4 className="font-semibold">Prévia com dados de exemplo</h4>
                <span className="tabular-nums">{previa.length} / 1.000</span>
              </div>
              <p className="rounded-xl bg-salvia-bg p-3.5 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{previa || "Digite a mensagem para ver a prévia."}</p>
            </section>
          </div>
        </fieldset>
      </form>
    </Modal>
    {acao && <Confirmacao acao={acao} fechar={()=>confirmar(undefined)} />}
  </>;
}
