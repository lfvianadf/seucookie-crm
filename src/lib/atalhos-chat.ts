import type { Atalho } from "./types/chat";

export type OpcaoChat = Pick<Atalho, "codigo" | "titulo"> & { mensagem?: string };

function normalizar(texto: string) {
  return texto.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

export function comandoChat(texto: string) {
  const encontrado = texto.match(/(?:^|\s)\/([\p{L}\p{N}_-]*)$/u);
  if (!encontrado) return null;
  return { busca: normalizar(encontrado[1]), antes: texto.slice(0, -encontrado[1].length - 1) };
}

export function filtrarAtalhos(opcoes: OpcaoChat[], busca: string) {
  return opcoes.filter(o => o.codigo.includes(busca) || normalizar(o.titulo).includes(busca))
    .sort((a,b) => Number(b.codigo.startsWith(busca)) - Number(a.codigo.startsWith(busca)));
}

export function personalizarAtalho(mensagem: string, nome: string | null) {
  const primeiro = nome?.trim().split(/\s+/)[0];
  if (!primeiro || !/\p{L}/u.test(primeiro)) return mensagem.replace(/,? *\{\{nome\}\}/g, "").trim();
  return mensagem.replaceAll("{{nome}}", () => primeiro);
}
