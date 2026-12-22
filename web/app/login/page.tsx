import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ACCESS_COOKIE, nativeUser, nativeNotice } from "../../lib/native-session";
import { safeReturnTo } from "../../lib/login-flow";
import { login } from "../actions";
import { Submit } from "../../components/submit";
import AuthSplitShell from "../../components/auth-split-shell";
import PasswordField from "../../components/password-field";

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams,
    next = safeReturnTo(params.next);
  let signedIn = false;
  try {
    signedIn = !!(await nativeUser((await cookies()).get(ACCESS_COOKIE)?.value));
  } catch {}
  if (signedIn && params.next) redirect(next);

  return (
    <AuthSplitShell
      mode="login"
      title="Sign in to Startup Simulator"
      subtitle="Use your Startup Simulator email and password to open your virtual executive studio."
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
      {params.notice === "created" && (
        <p role="status" className="notice">
          {nativeNotice("created")}
        </p>
      )}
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
        <label htmlFor="password">Password</label>
        <PasswordField id="password" name="password" autoComplete="current-password" />
        <Submit>Sign in</Submit>
      </form>
      <p className="auth-switch-note">
        New user? <a href="/signup">Create an account</a>. Already had a business? Sign in to your original account.
      </p>
    </AuthSplitShell>
  );
}
