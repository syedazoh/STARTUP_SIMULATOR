import { createHash, randomBytes } from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { appUrl, authProviders } from "../../../../../lib/native-session";
import { safeReturnTo } from "../../../../../lib/login-flow";

export const OAUTH_COOKIE = "oauth_google_ctx";

export async function GET(request: NextRequest) {
  const origin = appUrl();
  const next = safeReturnTo(request.nextUrl.searchParams.get("next"));
  const providers = await authProviders();

  if (!providers.google_enabled || !providers.google_client_id) {
    return NextResponse.redirect(`${origin}/login?error=google_unavailable`);
  }

  const redirectUri = providers.google_redirect_uri || `${origin}/auth/callback`;
  const state = randomBytes(24).toString("base64url");
  const codeVerifier = randomBytes(48).toString("base64url");
  const codeChallenge = createHash("sha256")
    .update(codeVerifier, "ascii")
    .digest("base64url");

  const authorize = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorize.searchParams.set("client_id", providers.google_client_id);
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", "openid email profile");
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("code_challenge", codeChallenge);
  authorize.searchParams.set("code_challenge_method", "S256");
  authorize.searchParams.set("prompt", "select_account");

  const payload = Buffer.from(
    JSON.stringify({
      state,
      code_verifier: codeVerifier,
      redirect_uri: redirectUri,
      next,
    }),
    "utf8",
  ).toString("base64url");

  const response = NextResponse.redirect(authorize.toString());
  response.cookies.set(OAUTH_COOKIE, payload, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return response;
}
