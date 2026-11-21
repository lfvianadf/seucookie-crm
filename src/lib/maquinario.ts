type Compra = {
  valor: number;
  parcelas: number | null;
  unidades_maquinario: number;
};

export function valorCompraCentavos(compra: Pick<Compra, "valor" | "parcelas">) {
  return Math.round(compra.valor * 100) * (compra.parcelas ?? 1);
}

export function resumirMaquinario(compras: Compra[]) {
  const centavos = compras.reduce((soma, compra) => soma + valorCompraCentavos(compra), 0);
  const unidades = compras.reduce((soma, compra) => soma + compra.unidades_maquinario, 0);
  return { total: centavos / 100, unidades, media: unidades ? centavos / 100 / unidades : 0 };
}
