// O PostgREST limita as linhas por resposta. Ordene a consulta também por id para desempatar datas.
export async function todas<T>(consulta: {
  range(inicio: number, fim: number): PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
}) {
  const data: T[] = [];
  const tamanho = 500;
  while (true) {
    const pagina = await consulta.range(data.length, data.length + tamanho - 1);
    if (pagina.error) throw new Error(pagina.error.message);
    data.push(...(pagina.data ?? []));
    if (pagina.data?.length !== tamanho) return data;
  }
}
