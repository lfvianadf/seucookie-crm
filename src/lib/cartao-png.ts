import { cartaoFidelidadeSvg } from "@/lib/cartao-svg";
import type { Fidelidade } from "@/lib/fidelidade";

export function cartaoFidelidadePng(nome: string, fidelidade: Fidelidade): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      // 2x pra não borrar quando o WhatsApp reamostra
      const canvas = document.createElement("canvas");
      canvas.width = 1800;
      canvas.height = 1240;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("sem canvas"));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("sem blob"))),
        "image/png"
      );
    };
    img.onerror = () => reject(new Error("falha ao carregar svg"));
    img.src =
      "data:image/svg+xml;charset=utf-8," +
      encodeURIComponent(cartaoFidelidadeSvg(nome, fidelidade));
  });
}
