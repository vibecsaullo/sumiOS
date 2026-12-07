import { NextRequest, NextResponse } from "next/server";
import { generateGoogleAuthUrl } from "@/lib/email/google";
import { generateMicrosoftAuthUrl } from "@/lib/email/microsoft";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const provider = searchParams.get("provider");
  const isAddAccount = searchParams.get("addAccount") === "true";

  if (!provider || (provider !== "google" && provider !== "microsoft")) {
    return NextResponse.json(
      { error: "Provedor inválido. Use ?provider=google ou ?provider=microsoft" },
      { status: 400 }
    );
  }

  try {
    const promptParam = isAddAccount ? "select_account consent" : "consent";

    if (provider === "google") {
      const redirectUri = `${req.nextUrl.origin}/api/auth/email/callback`;
      const authUrl = generateGoogleAuthUrl("google", "select_account consent", redirectUri);
      if (authUrl) {
        return NextResponse.redirect(authUrl);
      }
      // Fallback to demo mode if GOOGLE_CLIENT_ID not set
      const baseUrl = req.nextUrl.origin;
      return NextResponse.redirect(
        `${baseUrl}/api/auth/email/callback?provider=google&code=demo_google_token_${Date.now()}&mock=true&addAccount=${isAddAccount}`
      );
    } else {
      const authUrl = await generateMicrosoftAuthUrl("microsoft", "select_account");
      if (authUrl) {
        return NextResponse.redirect(authUrl);
      }
      // Fallback to demo mode if AZURE_CLIENT_ID not set
      const baseUrl = req.nextUrl.origin;
      return NextResponse.redirect(
        `${baseUrl}/api/auth/email/callback?provider=microsoft&code=demo_ms_token_${Date.now()}&mock=true&addAccount=${isAddAccount}`
      );
    }
  } catch (err: any) {
    console.error("Erro ao iniciar fluxo OAuth:", err);
    return NextResponse.json(
      { error: "Erro ao gerar URL de autorização", details: err?.message },
      { status: 500 }
    );
  }
}
