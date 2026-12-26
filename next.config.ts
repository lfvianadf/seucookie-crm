import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Resolva os links antigos antes que o layout faça as consultas do Operacional.
  async redirects() {
    return [
      { source: "/insumos/receitas", destination: "/insumos?aba=receitas", permanent: false },
      { source: "/insumos/producao", destination: "/insumos?aba=producoes", permanent: false },
      { source: "/insumos/producao/:id", destination: "/insumos?aba=producoes&fornada=:id", permanent: false },
      { source: "/insumos/:id([0-9a-fA-F-]{36})", destination: "/insumos?insumo=:id", permanent: false },
      { source: "/entregas", destination: "/pedidos?etapa=saiu_entrega", permanent: false },
      { source: "/fidelidade", destination: "/clientes?filtro=fidelidade", permanent: false },
    ];
  },
  experimental: {
    serverActions: {
      // fotos de nota fiscal / produto vindas do celular passam fácil de 1MB (padrão)
      bodySizeLimit: "10mb",
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "syomsglwyummyclilbzv.supabase.co",
        pathname: "/storage/v1/object/**",
      },
    ],
  },
};

export default nextConfig;
