"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useTransition } from "react";
import { ImagePlus } from "lucide-react";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import { Modal } from "@/components/modal";
import { Label, Input, Select, Textarea, FieldGroup } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { criarProduto, atualizarProduto, excluirProduto } from "@/lib/actions/produtos";
import { CANAL_ORDEM, CANAL_LABEL, CANAL_HINT } from "@/lib/encomenda";
import type { TipoProduto, ProdutoCanal } from "@/lib/types/database";

function FotoProduto({ atual }: { atual?: string | null }) {
  const [previa, setPrevia] = useState<string>();
  const foto = previa || atual;
  useEffect(() => () => { if (previa) URL.revokeObjectURL(previa); }, [previa]);

  return (
    <label className="relative flex min-h-20 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-border-strong p-2.5 transition-colors hover:border-rosa focus-within:outline-2 focus-within:outline-rosa">
      {foto ? (
        <Image src={foto} alt="" width={64} height={64} unoptimized={!!previa} className="size-14 shrink-0 rounded-lg object-cover" />
      ) : (
        <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-rosa/10 text-rosa"><ImagePlus className="size-5" /></span>
      )}
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{foto ? "Trocar foto" : "Adicionar foto"}</span>
        <span className="block text-xs text-neutro-500">{previa ? "A nova foto será enviada ao salvar." : "Escolha uma imagem ou arraste o arquivo aqui."}</span>
      </span>
      <input
        name="foto"
        type="file"
        accept="image/*"
        aria-label="Foto do produto"
        onChange={({ currentTarget }) => {
          const arquivo = currentTarget.files?.[0];
          const invalido = arquivo && !arquivo.type.startsWith("image/");
          currentTarget.setCustomValidity(invalido ? "Escolha um arquivo de imagem." : "");
          currentTarget.reportValidity();
          setPrevia(arquivo && !invalido ? URL.createObjectURL(arquivo) : undefined);
        }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </label>
  );
}

type Receita = { id: string; nome: string };
type CookieOpcao = { id: string; nome: string };

type ProdutoExistente = {
  id: string;
  codigo_natal: string | null;
  nome: string;
  numero_receita: number | null;
  preco: number;
  capitulo: string | null;
  descricao: string | null;
  disponivel: boolean;
  qtd_estoque: number;
  tipo_produto: TipoProduto;
  qtd_cookies_box: number | null;
  acrescimo_box: number;
  canal: ProdutoCanal;
  foto_url: string | null;
  receita_id: string | null;
};

export function ProdutoModal({
  receitas,
  cookiesDisponiveis,
  produtoExistente,
  boxCookieIdsExistentes,
  trigger,
}: {
  receitas: Receita[];
  cookiesDisponiveis: CookieOpcao[];
  produtoExistente?: ProdutoExistente;
  boxCookieIdsExistentes?: string[];
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [erro, setErro] = useState("");
  const [isPending, startTransition] = useTransition();
  const [tipoProduto, setTipoProduto] = useState<TipoProduto>(
    produtoExistente?.tipo_produto ?? "cookie"
  );
  const [canal, setCanal] = useState<ProdutoCanal>(
    produtoExistente?.canal ?? "varejo"
  );
  const [cookiesSelecionados, setCookiesSelecionados] = useState<Set<string>>(
    new Set(boxCookieIdsExistentes ?? [])
  );
  const formRef = useRef<HTMLFormElement>(null);
  const toast = useToast();

  function alternarCookie(id: string) {
    setCookiesSelecionados((prev) => {
      const novo = new Set(prev);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    setErro("");
    startTransition(async () => {
      try {
        if (produtoExistente) {
          await atualizarProduto(produtoExistente.id, formData);
        } else {
          await criarProduto(formData);
          formRef.current?.reset();
        }
        setOpen(false);
        toast(produtoExistente ? "Produto salvo" : "Produto criado");
      } catch {
        setErro("Não foi possível salvar. Confira os dados do produto e tente novamente.");
      }
    });
  }

  function abrir() {
    setErro("");
    setTipoProduto(produtoExistente?.tipo_produto ?? "cookie");
    setCanal(produtoExistente?.canal ?? "varejo");
    setCookiesSelecionados(new Set(boxCookieIdsExistentes ?? []));
    setOpen(true);
  }

  const ehBox = tipoProduto === "box";
  const sobDemanda = Boolean(produtoExistente?.codigo_natal);
  const soNaCaixa = produtoExistente?.codigo_natal?.startsWith("natal-cookie-");

  return (
    <>
      <span className={produtoExistente ? "flex flex-1" : undefined} onClick={abrir}>{trigger}</span>

      <Modal
        open={open}
        onClose={() => { if (!isPending) setOpen(false); }}
        maxWidth="max-w-2xl"
        title={produtoExistente ? "Editar produto" : "Novo produto"}
      >
        <form ref={formRef} onSubmit={handleSubmit}>
          <FieldGroup className="mb-5 sm:grid sm:grid-cols-2 sm:items-start sm:gap-4 sm:space-y-0!">
            <div>
              <FotoProduto atual={produtoExistente?.foto_url} />
              {ehBox && !sobDemanda && canal !== "encomenda" && produtoExistente?.qtd_cookies_box === 4 && (
                <p className="mt-1.5 text-xs text-neutro-500">
                  A foto mostra os sabores disponíveis. Ao montar o combo no site, o cliente vê a animação da embalagem.
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="nome">Nome</Label>
              <Input
                id="nome"
                name="nome"
                defaultValue={produtoExistente?.nome}
                required
                autoFocus
              />
            </div>

            <div>
              <Label htmlFor="tipo_produto">Tipo</Label>
              <Select
                id="tipo_produto"
                name="tipo_produto"
                value={tipoProduto}
                onChange={(e) => setTipoProduto(e.target.value as TipoProduto)}
              >
                <option value="cookie" disabled={sobDemanda && ehBox}>Cookie</option>
                <option value="box" disabled={sobDemanda && !ehBox}>Box (caixa sortida)</option>
              </Select>
            </div>

            <div>
              <Label htmlFor="canal">Canal de venda</Label>
              <Select
                id="canal"
                name="canal"
                value={canal}
                onChange={(e) => setCanal(e.target.value as ProdutoCanal)}
              >
                {CANAL_ORDEM.map((valor) => (
                  <option key={valor} value={valor}>
                    {CANAL_LABEL[valor]}
                  </option>
                ))}
              </Select>
              <p className="mt-1 text-xs text-neutro-500">{CANAL_HINT[canal]}</p>
            </div>

            <div className="grid items-end gap-4 min-[390px]:grid-cols-2 sm:col-span-2">
              <div>
                <Label htmlFor="numero_receita">Nº receita</Label>
                <Input
                  id="numero_receita"
                  name="numero_receita"
                  type="number"
                  defaultValue={produtoExistente?.numero_receita ?? ""}
                />
              </div>
              <div>
                <Label htmlFor="preco">{ehBox ? "Preço base" : "Preço"}</Label>
                <Input
                  id="preco"
                  name="preco"
                  type="number"
                  min={0}
                  inputMode="decimal"
                  step="0.01"
                  defaultValue={produtoExistente?.preco}
                  required
                />
              </div>
            </div>

            {ehBox ? (
              <div>
                <Label htmlFor="qtd_cookies_box">Cookies por caixa</Label>
                <Input
                  id="qtd_cookies_box"
                  readOnly={sobDemanda}
                  name="qtd_cookies_box"
                  type="number"
                  min={1}
                  defaultValue={produtoExistente?.qtd_cookies_box ?? ""}
                  placeholder="ex: 4"
                />
                <p className="mt-1 text-xs text-neutro-500">
                  Deixe em branco para aceitar qualquer quantidade.
                </p>
              </div>
            ) : (
              <div>
                <Label htmlFor="acrescimo_box">Acréscimo em box (R$)</Label>
                <Input
                  id="acrescimo_box"
                  readOnly={sobDemanda}
                  name="acrescimo_box"
                  type="number"
                  step="0.01"
                  min={0}
                  defaultValue={produtoExistente?.acrescimo_box ?? 0}
                />
                <p className="mt-1 text-xs text-neutro-500">
                  Valor extra por unidade deste sabor na caixa.
                </p>
              </div>
            )}

            <div>
              <Label htmlFor="receita_id">Receita (ficha técnica)</Label>
              <Select
                id="receita_id"
                name="receita_id"
                defaultValue={produtoExistente?.receita_id ?? ""}
              >
                <option value="">Nenhuma</option>
                {receitas.map((receita) => (
                  <option key={receita.id} value={receita.id}>
                    {receita.nome}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid items-end gap-4 min-[390px]:grid-cols-2 sm:col-span-2">
              <div className={ehBox || sobDemanda ? "min-[390px]:col-span-2" : ""}>
                <Label htmlFor="capitulo">Seção do cardápio</Label>
                <Input
                  id="capitulo"
                  name="capitulo"
                  defaultValue={produtoExistente?.capitulo ?? ""}
                />
              </div>
              {!ehBox && !sobDemanda && (
                <div>
                  <Label htmlFor="qtd_estoque">Estoque (cookies)</Label>
                  <Input
                    id="qtd_estoque"
                    name="qtd_estoque"
                    type="number"
                    min={0}
                    defaultValue={produtoExistente?.qtd_estoque ?? 0}
                  />
                </div>
              )}
            </div>

            {ehBox && !sobDemanda && (
              <div className="sm:col-span-2">
                <Label>Cookies que podem ir dentro dessa box</Label>
                {/* Editar a caixa não deve apagar vínculos de sabores arquivados. */}
                {boxCookieIdsExistentes?.filter(id => !cookiesDisponiveis.some(c => c.id === id)).map(id =>
                  <input key={id} type="hidden" name="box_cookies" value={id} />
                )}
                <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-border-strong p-2">
                  {cookiesDisponiveis.length === 0 && (
                    <p className="px-1 py-1 text-xs text-neutro-500">
                      Nenhum cookie cadastrado ainda.
                    </p>
                  )}
                  {cookiesDisponiveis.map((cookie) => (
                    <label
                      key={cookie.id}
                      className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-sm text-berinjela hover:bg-berinjela-50"
                    >
                      <input
                        type="checkbox"
                        name="box_cookies"
                        value={cookie.id}
                        checked={cookiesSelecionados.has(cookie.id)}
                        onChange={() => alternarCookie(cookie.id)}
                        className="h-4 w-4 accent-rosa"
                      />
                      {cookie.nome}
                    </label>
                  ))}
                </div>
                <p className="mt-1 text-xs text-neutro-500">
                  Os sabores selecionados determinam o estoque e a disponibilidade da caixa.
                </p>
              </div>
            )}

            <div className="sm:col-span-2">
              <Label htmlFor="descricao">Descrição</Label>
              <Textarea
                id="descricao"
                name="descricao"
                defaultValue={produtoExistente?.descricao ?? ""}
                rows={2}
              />
            </div>

            {canal !== "encomenda" && (
              <div className="sm:col-span-2">
                <label className="flex items-center gap-2 text-sm text-berinjela">
                  <input
                    type="checkbox"
                    name="disponivel"
                    defaultChecked={produtoExistente?.disponivel ?? true}
                    className="h-4 w-4 accent-rosa"
                    disabled={ehBox && !sobDemanda}
                  />
                  {soNaCaixa ? "Disponível na caixa natalina" : "Disponível no site"}
                </label>
                <p className="mt-1 text-xs text-neutro-500">
                  {soNaCaixa
                    ? "Este sabor de 50 g faz parte da caixa natalina e não é vendido avulso."
                    : sobDemanda
                    ? "O cardápio de Natal é feito sob demanda e não desconta o estoque de pronta entrega."
                    : ehBox
                    ? "A box fica disponível enquanto houver estoque de algum sabor selecionado."
                    : "O produto sai do site quando o estoque acaba."}
                </p>
              </div>
            )}
          </FieldGroup>

          {erro && <p role="alert" className="mb-3 rounded-xl bg-erro-bg p-3 text-sm text-erro-text">{erro}</p>}
          <div className="sticky -bottom-4 -mx-4 -mb-4 flex flex-wrap items-center justify-end gap-2 border-t border-border bg-white px-4 py-3 sm:-bottom-6 sm:-mx-7 sm:-mb-6 sm:px-7 sm:py-4">
            {produtoExistente && (
              <div className="mr-auto">
                <ConfirmDeleteButton label="produto" itemName={produtoExistente.nome} size="toque"
                  onConfirm={async () => { await excluirProduto(produtoExistente.id); setOpen(false); }} />
              </div>
            )}
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" loading={isPending}>
              Salvar
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
