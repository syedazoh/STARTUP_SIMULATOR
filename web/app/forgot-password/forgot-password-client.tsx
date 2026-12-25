"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { forgotPassword, resetPassword } from "../actions";
import PasswordField from "../../components/password-field";

export default function ForgotPasswordClient({
  initialEmail = "",
}: {
  initialEmail?: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState<"request" | "reset">(initialEmail ? "reset" : "request");
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  async function handleRequestCode(event?: FormEvent) {
    event?.preventDefault();
    if (busy || cooldown > 0) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const result = await forgotPassword(email);
      if (result.ok) {
        setCooldown(60);
        setStep("reset");
        setNotice(result.message);
      } else {
        if (result.retryAfter) setCooldown(result.retryAfter);
        setError(result.message);
      }
    } catch {
      setError("Could not send password reset code right now.");
    } finally {
      setBusy(false);
    }
  }

  async function handleResetSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const result = await resetPassword(email, code, newPassword);
      if (result.status === "success") {
        router.push("/login?notice=password_reset");
        return;
      }
      setError(result.message);
    } catch {
      setError("Could not reset password right now. Retry shortly.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      {step === "request" ? (
        <form onSubmit={(e) => void handleRequestCode(e)}>
          <label htmlFor="reset-email">Account email address</label>
          <input
            id="reset-email"
            type="email"
            autoComplete="email"
            maxLength={254}
            placeholder="founder@startup.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <button type="submit" disabled={busy || !email.trim()}>
            {busy ? "Sending code…" : "Send 6-digit reset code"}
          </button>
        </form>
      ) : (
        <form onSubmit={(e) => void handleResetSubmit(e)}>
          <label htmlFor="reset-email-confirm">Account email</label>
          <input
            id="reset-email-confirm"
            type="email"
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <label htmlFor="reset-code">6-digit reset code</label>
          <input
            id="reset-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            placeholder="000000"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            required
            style={{
              fontFamily: "var(--font-mono-stack, monospace)",
              fontSize: 20,
              letterSpacing: "0.3em",
              textAlign: "center",
              fontWeight: 700,
            }}
          />
          <label htmlFor="new-password">New password</label>
          <PasswordField
            id="new-password"
            name="new_password"
            autoComplete="new-password"
            value={newPassword}
            onChange={setNewPassword}
          />
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
            <button
              type="submit"
              disabled={busy || code.length !== 6 || newPassword.length < 8}
            >
              {busy ? "Updating…" : "Reset password"}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={busy || cooldown > 0 || !email.trim()}
              onClick={() => void handleRequestCode()}
            >
              {cooldown > 0 ? `Resend code (${cooldown}s)` : "Resend code"}
            </button>
          </div>
        </form>
      )}

      <p className="auth-switch-note">
        Remembered your password? <Link href="/login">Return to sign in</Link>
      </p>
    </>
  );
}
