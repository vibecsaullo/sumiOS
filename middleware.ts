import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = [
  "/login",
  "/cadastro",
  "/recuperar-senha",
  "/convite",
  "/api/auth",
  "/api/organizations/invites/accept",
];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isWebhookOrOAuth =
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.startsWith("/api/whatsapp/webhook") ||
    pathname.startsWith("/api/auth/email/google") ||
    pathname.startsWith("/api/auth/email/microsoft") ||
    pathname.startsWith("/api/auth/email/callback");

  if (isWebhookOrOAuth) {
    return NextResponse.next();
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // If Supabase env is not configured yet, allow app to render without crashing
  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request: { headers: request.headers } });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  // Para rotas de página, usa getSession() (leitura local de cookie JWT) para evitar round-trip remoto em toda navegação.
  // Para rotas /api/* protegidas, mantém validação segura via getUser().
  const isProtectedApi =
    pathname.startsWith("/api/email/") ||
    (pathname.startsWith("/api/whatsapp/") && !pathname.startsWith("/api/whatsapp/webhook")) ||
    pathname.startsWith("/api/auth/email/status") ||
    pathname.startsWith("/api/auth/email/accounts/");

  let user: { id: string } | null = null;
  if (isProtectedApi) {
    const { data } = await supabase.auth.getUser();
    user = data.user;
  } else {
    const { data } = await supabase.auth.getSession();
    user = data.session?.user ?? null;
  }

  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));

  if (!user && isProtectedApi) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }

  if (!user && !isPublic && !pathname.startsWith("/api/")) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    return NextResponse.redirect(loginUrl);
  }

  if (user && (pathname === "/login" || pathname === "/cadastro")) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = "/";
    return NextResponse.redirect(homeUrl);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
