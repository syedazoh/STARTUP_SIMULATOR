import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  ACCESS_COOKIE,
  authProviders,
  nativeUser,
  nativeNotice,
} from "../../lib/native-session";
import { safeReturnTo } from "../../lib/login-flow";
import { login } from "../actions";
import { Submit } from "../../components/submit";
import AuthSplitShell from "../../components/auth-split-shell";
import PasswordField from "../../components/password-field";
import GoogleSignInButton from "../../components/google-signin-button";

export const dynamic = "force-dynamic";

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams,
    next = safeReturnTo(params.next);
  const [providers, signedIn] = await Promise.all([
    authProviders(),
    (async () => {
      try {
        return !!(await nativeUser((await cookies()).get(ACCESS_COOKIE)?.value));
      } catch {
        return false;
      }
    })(),
  ]);
  if (signedIn && params.next) redirect(next);

  return (
    <AuthSplitShell
      mode="login"
      title="Sign in to Startup Simulator"
      subtitle="Use Google or your Startup Simulator email and password to open your virtual executive studio."
    >
      {signedIn && (
        <p role="status" className="notice">
          You are currently signed in. Sign in below to switch accounts, or{" "}
          <a href="/workspace">open your workspaces</a>.
        </p>
      )}
      {params.error && (
        <p role="alert" className="error">
          {nativeNotice(params.error)}
        </p>
      )}
      {(params.notice === "created" ||
        params.notice === "verified" ||
        params.notice === "password_reset") && (
        <p role="status" className="notice">
          {nativeNotice(params.notice)}
        </p>
      )}
      {providers.google_enabled && <GoogleSignInButton next={next} />}
      <form action={login}>
        <input type="hidden" name="next" value={next} />
        <label htmlFor="email">Email address</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          maxLength={254}
          placeholder="founder@startup.com"
          required
        />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
          <label htmlFor="password">Password</label>
          <a href="/forgot-password" style={{ fontSize: 13 }}>
            Forgot password?
          </a>
        </div>
        <PasswordField id="password" name="password" autoComplete="current-password" />
        <Submit>Sign in</Submit>
      </form>
      <p className="auth-switch-note">
        New user? <a href="/signup">Create an account</a>. Already had a business? Sign in to your original account.
      </p>
    </AuthSplitShell>
  );
}
