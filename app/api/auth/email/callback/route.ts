import { NextRequest, NextResponse } from "next/server";
import { exchangeGoogleCodeForTokens } from "@/lib/email/google";
import { exchangeMicrosoftCodeForTokens } from "@/lib/email/microsoft";
import {
  saveConnectedAccount,
  getInitialMockMessages,
} from "@/lib/email/store";
import { ConnectedAccount } from "@/lib/email/types";
import { requireModuleOrgContext } from "@/lib/supabase/org";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const providerParam = searchParams.get("provider");
  const isMock = searchParams.get("mock") === "true";
  const isAddAccount = searchParams.get("addAccount") === "true";

  // Determine provider from state or param
  let provider: "google" | "microsoft" = "google";
  if (state?.includes("microsoft") || providerParam === "microsoft") {
    provider = "microsoft";
  }

  const baseUrl = req.nextUrl.origin;

  if (!code) {
    return NextResponse.redirect(`${baseUrl}/email?error=missing_code`);
  }

  try {
    let emailAddress = "";
    let name: string | undefined = undefined;
    let avatar: string | undefined = undefined;
    let accessToken = "";
    let refreshToken = "";
    let expiresAt = Date.now() + 3600 * 1000;

    if (isMock) {
      const randomSuffix = isAddAccount ? `.${Math.floor(Math.random() * 899 + 100)}` : "";
      emailAddress =
        provider === "google"
          ? `demo${randomSuffix}@gmail.com`
          : `demo${randomSuffix}@outlook.com`;
      name = "Conta Demo";
      accessToken = `mock_access_token_${Date.now()}`;
      refreshToken = `mock_refresh_token_${Date.now()}`;
      getInitialMockMessages(emailAddress, provider);
    } else if (provider === "google") {
      const redirectUri = `${baseUrl}/api/auth/email/callback`;
      const tokens = await exchangeGoogleCodeForTokens(code, redirectUri);
      emailAddress = tokens.emailAddress;
      name = tokens.name;
      avatar = tokens.avatar;
      accessToken = tokens.accessToken;
      refreshToken = tokens.refreshToken;
      expiresAt = tokens.expiresAt;
    } else {
      const tokens = await exchangeMicrosoftCodeForTokens(code);
      emailAddress = tokens.emailAddress;
      name = tokens.name;
      accessToken = tokens.accessToken;
      refreshToken = tokens.refreshToken;
      expiresAt = tokens.expiresAt;
    }

    const account: ConnectedAccount = {
      id: emailAddress,
      email: emailAddress,
      provider,
      name,
      avatar,
      tokens: {
        accessToken,
        refreshToken,
        expiresAt,
      },
      active: true, // newly connected account becomes active
      createdAt: new Date().toISOString(),
    };

    const auth = await requireModuleOrgContext("email");
    if (!auth.ok) {
      return NextResponse.redirect(
        `${baseUrl}/email?error=unauthorized&message=${encodeURIComponent(auth.error)}`
      );
    }
    await saveConnectedAccount(account, auth.ctx.userId);

    return NextResponse.redirect(
      `${baseUrl}/email?connected=true&provider=${provider}&email=${encodeURIComponent(
        emailAddress
      )}`
    );
  } catch (err: any) {
    console.error("Erro no callback OAuth de e-mail:", err);
    return NextResponse.redirect(
      `${baseUrl}/email?error=oauth_failed&message=${encodeURIComponent(
        err?.message || "Falha na autenticação"
      )}`
    );
  }
}
