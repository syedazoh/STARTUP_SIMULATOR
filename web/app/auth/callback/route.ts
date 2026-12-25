import { timingSafeEqual } from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import {
  ACCESS_COOKIE,
  accessOptions,
  appUrl,
  backendUrl,
  refreshedCookie,
} from "../../../lib/native-session";
import { safeReturnTo } from "../../../lib/login-flow";

const OAUTH_COOKIE = "oauth_google_ctx";

function clearOAuthCookie(response: NextResponse) {
  response.cookies.set(OAUTH_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}

function constantTimeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export async function GET(request: NextRequest) {
  const origin = appUrl();
  const params = request.nextUrl.searchParams;
  const oauthError = params.get("error");
  if (oauthError) {
    return clearOAuthCookie(
      NextResponse.redirect(`${origin}/login?error=google_cancelled`),
    );
  }

  const code = params.get("code") || "";
  const returnedState = params.get("state") || "";
  const rawCtx = request.cookies.get(OAUTH_COOKIE)?.value;
  if (!code || !returnedState || !rawCtx) {
    return clearOAuthCookie(
      NextResponse.redirect(`${origin}/login?error=google_state`),
    );
  }

  let ctx: {
    state?: string;
    code_verifier?: string;
    redirect_uri?: string;
    next?: string;
  };
  try {
    ctx = JSON.parse(Buffer.from(rawCtx, "base64url").toString("utf8"));
  } catch {
    return clearOAuthCookie(
      NextResponse.redirect(`${origin}/login?error=google_state`),
    );
  }

  if (
    !ctx.state ||
    !ctx.code_verifier ||
    !constantTimeMatch(ctx.state, returnedState)
  ) {
    return clearOAuthCookie(
      NextResponse.redirect(`${origin}/login?error=google_state`),
    );
  }

  let backendResponse: Response;
  try {
    backendResponse = await fetch(`${backendUrl()}/api/auth/google/exchange`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
      },
      body: JSON.stringify({
        code,
        code_verifier: ctx.code_verifier,
        redirect_uri: ctx.redirect_uri || `${origin}/auth/callback`,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return clearOAuthCookie(
      NextResponse.redirect(`${origin}/login?error=unavailable`),
    );
  }

  if (!backendResponse.ok) {
    const body = await backendResponse.json().catch(() => null);
    const detail = typeof body?.detail === "string" ? body.detail : "";
    const errCode =
      backendResponse.status === 409 && detail === "google_account_exists"
        ? "google_exists"
        : backendResponse.status === 503
          ? "google_unavailable"
          : "google_failed";
    return clearOAuthCookie(
      NextResponse.redirect(`${origin}/login?error=${errCode}`),
    );
  }

  const data = await backendResponse.json().catch(() => null);
  const refresh = refreshedCookie(backendResponse);
  if (!data || typeof data.access_token !== "string" || !refresh) {
    return clearOAuthCookie(
      NextResponse.redirect(`${origin}/login?error=google_failed`),
    );
  }

  const destination = safeReturnTo(ctx.next);
  const response = NextResponse.redirect(`${origin}${destination}`);
  clearOAuthCookie(response);
  response.cookies.set(ACCESS_COOKIE, data.access_token, accessOptions());
  response.cookies.set(refresh.name, refresh.value, refresh.options);
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith("sb-")) {
      response.cookies.delete(cookie.name);
    }
  }
  return response;
}
