import AuthSplitShell from "../../components/auth-split-shell";
import ForgotPasswordClient from "./forgot-password-client";

export const dynamic = "force-dynamic";

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const email = typeof params.email === "string" ? params.email : "";
  return (
    <AuthSplitShell
      mode="login"
      title="Reset your password"
      subtitle="Request a 6-digit reset code via email, then set a new password."
    >
      <ForgotPasswordClient initialEmail={email} />
    </AuthSplitShell>
  );
}
