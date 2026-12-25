import { authProviders, nativeNotice } from "../../lib/native-session";
import SignupForm from "./signup-form";
import AuthSplitShell from "../../components/auth-split-shell";
import GoogleSignInButton from "../../components/google-signin-button";

export const dynamic = "force-dynamic";

export default async function Signup({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [params, providers] = await Promise.all([
    searchParams,
    authProviders(),
  ]);
  return (
    <AuthSplitShell
      mode="signup"
      title="Create your Startup Simulator account"
      subtitle="Sign up with Google or verify your email to launch your virtual executive boardroom."
    >
      {params.error && (
        <p role="alert" className="error">
          {nativeNotice(params.error)}
        </p>
      )}
      {providers.google_enabled && (
        <GoogleSignInButton label="Sign up with Google" />
      )}
      <SignupForm />
      <p className="auth-switch-note">
        Already have an account? <a href="/login">Return to sign in</a>
      </p>
    </AuthSplitShell>
  );
}
