import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { destinoNotificacao } from "@/lib/pwa";

const PUBLIC_PATHS = ["/login"];

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname === "/api/mcp" || pathname === "/api/automacoes" || pathname === "/.well-known/oauth-protected-resource") {
    return NextResponse.next({ request });
  }

  // A navegação entre telas do CRM mantém a política do documento inicial.
  const cadastro = pathname === "/cadastro";
  const supabaseUrl = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin;
  const politica = [
    "base-uri 'self'", "object-src 'none'", "frame-ancestors 'none'",
    "worker-src 'self'",
    ...(!pathname.startsWith("/oauth/") ? ["form-action 'self'"] : []),
    `connect-src 'self' ${supabaseUrl} ${supabaseUrl.replace(/^http/, "ws")}`,
    `img-src 'self' data: blob: ${supabaseUrl}${cadastro ? "" : " https://*.whatsapp.net https://*.fbcdn.net"}`,
    `media-src 'self' blob: ${supabaseUrl}`,
    "frame-src 'none'",
  ];
  // O Next injeta o nonce nos scripts das páginas dinâmicas. O cadastro é estático.
  if (!cadastro && process.env.NODE_ENV === "production") {
    const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
    politica.push(`script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`);
  }
  function continuar() {
    const headers = new Headers(request.headers);
    const csp = politica.join("; ");
    headers.set("Content-Security-Policy", csp);
    const res = NextResponse.next({ request: { headers } });
    res.headers.set("Content-Security-Policy", csp);
    res.headers.set("Referrer-Policy", "no-referrer");
    res.headers.set("X-Content-Type-Options", "nosniff");
    if (!cadastro) res.headers.set("Cache-Control", "private, no-store");
    return res;
  }
  let response = continuar();
  if (cadastro) return response;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = continuar();
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isPublicPath = PUBLIC_PATHS.some((path) =>
    request.nextUrl.pathname.startsWith(path)
  );

  if (!user && !isPublicPath) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const voltar = destinoNotificacao(pathname + request.nextUrl.search);
    if (voltar) url.searchParams.set("voltar", voltar);
    if (pathname === "/oauth/consent") {
      url.searchParams.set("authorization_id", request.nextUrl.searchParams.get("authorization_id") ?? "");
    }
    return NextResponse.redirect(url);
  }

  if (user && request.nextUrl.pathname === "/login") {
    const voltar = destinoNotificacao(request.nextUrl.searchParams.get("voltar"));
    if (voltar && !request.nextUrl.searchParams.has("authorization_id"))
      return NextResponse.redirect(new URL(voltar, request.url));
    const url = request.nextUrl.clone();
    url.pathname = request.nextUrl.searchParams.has("authorization_id") ? "/oauth/consent" : "/";
    return NextResponse.redirect(url);
  }

  return response;
}
