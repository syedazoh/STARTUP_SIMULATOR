import { nativeNotice } from "../../lib/native-session";
import SignupForm from "./signup-form";
import AuthSplitShell from "../../components/auth-split-shell";

export default async function Signup({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  return (
    <AuthSplitShell
      mode="signup"
      title="Create your Startup Simulator account"
      subtitle="Input your details to launch your virtual startup workspace and executive boardroom."
    >
      {params.error && (
        <p role="alert" className="error">
          {nativeNotice(params.error)}
        </p>
      )}
      <SignupForm />
      <p className="auth-switch-note">
        Already have an account? <a href="/login">Return to sign in</a>
      </p>
    </AuthSplitShell>
  );
}
