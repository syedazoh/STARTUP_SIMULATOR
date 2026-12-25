import VerifyEmailClient from "./verify-email-client";
import { backendUrl } from "../../lib/native-session";

export const dynamic = "force-dynamic";

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  let status: "pending" | "success" | "expired" | "invalid" =
    params.status === "success" ||
    params.status === "expired" ||
    params.status === "invalid"
      ? params.status
      : "pending";
  let email = typeof params.email === "string" ? params.email : "";

  const token = typeof params.token === "string" ? params.token.trim() : "";
  if (token) {
    try {
      const response = await fetch(`${backendUrl()}/api/auth/verify-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (response.ok) {
        const body = await response.json();
        if (
          body.status === "success" ||
          body.status === "expired" ||
          body.status === "invalid"
        ) {
          status = body.status;
        } else {
          status = "invalid";
        }
        if (typeof body.email === "string" && body.email) {
          email = body.email;
        }
      } else {
        status = "invalid";
      }
    } catch {
      status = "invalid";
    }
  }

  return <VerifyEmailClient status={status} email={email} />;
}
