import type { NextConfig } from "next";

const deploymentId = process.env.VERCEL_DEPLOYMENT_ID || process.env.NEXT_DEPLOYMENT_ID;
const versao = deploymentId || crypto.randomUUID();

const nextConfig: NextConfig = {
  deploymentId,
  env: { NEXT_PUBLIC_CRM_VERSAO: versao },
  async headers() {
    return [{
      source: "/sw.js",
      headers: [
        { key: "Cache-Control", value: "no-store, must-revalidate" },
        { key: "Content-Security-Policy", value: "default-src 'self'" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-CRM-Versao", value: versao },
      ],
    }];
  },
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
