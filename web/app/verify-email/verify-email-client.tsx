"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { resendVerification, verifyEmailCode } from "../actions";

function maskEmail(email: string): string {
  const parts = email.split("@");
  if (parts.length !== 2) return email;
  const [local, domain] = parts;
  if (local.length <= 2) return `${local[0] || "*"}***@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

export default function VerifyEmailClient({
  status: initialStatus,
  email,
}: {
  status: "pending" | "success" | "expired" | "invalid";
  email: string;
}) {
  const [status, setStatus] = useState<"pending" | "success" | "expired" | "invalid">(initialStatus);
  const [cooldown, setCooldown] = useState(initialStatus === "pending" ? 60 : 0);
  const [targetEmail, setTargetEmail] = useState(email);
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  async function handleVerifyCode(event: FormEvent) {
    event.preventDefault();
    if (verifying) return;
    setVerifying(true);
    setNotice("");
    setError("");
    try {
      const result = await verifyEmailCode(targetEmail, code);
      if (result.status === "success") {
        setStatus("success");
        setNotice(result.message);
      } else {
        setError(result.message);
      }
    } catch {
      setError("Could not verify code right now. Retry shortly.");
    } finally {
      setVerifying(false);
    }
  }

  async function handleResend() {
    if (sending || cooldown > 0) return;
    setSending(true);
    setNotice("");
    setError("");
    try {
      const result = await resendVerification(targetEmail);
      if (result.ok) {
        setCooldown(60);
        setNotice(result.message);
        if (status === "expired" || status === "invalid") {
          setStatus("pending");
        }
      } else {
        if (result.retryAfter) setCooldown(result.retryAfter);
        setError(result.message);
      }
    } catch {
      setError("Could not resend verification code. Retry shortly.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card glass-card" style={{ maxWidth: 540, margin: "40px auto" }}>
      {status === "success" && (
        <>
          <span className="status-pill status-pill--emerald">
            Email verified
          </span>
          <h1 style={{ marginTop: 12 }}>Your account is verified</h1>
          <p>
            {targetEmail
              ? `${maskEmail(targetEmail)} has been verified. `
              : ""}
            Sign in now to create virtual startups, review executive proposals, and run simulated operations.
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 18 }}>
            <Link className="button" href="/login?notice=verified">
              Continue to sign in
            </Link>
            <Link className="button secondary" href="/workspace">
              Open workspace
            </Link>
          </div>
        </>
      )}

      {status !== "success" && (
        <>
          <span
            className={`status-pill ${
              status === "expired"
                ? "status-pill--amber"
                : status === "invalid"
                  ? "status-pill--rose"
                  : "status-pill--cyan"
            }`}
          >
            {status === "expired"
              ? "Code expired"
              : status === "invalid"
                ? "Invalid link · Enter 6-digit code"
                : "Check your inbox"}
          </span>
          <h1 style={{ marginTop: 12 }}>
            {status === "expired"
              ? "Verification code expired"
              : "Verify your email address"}
          </h1>
          <p>
            {targetEmail
              ? `Enter the 6-digit verification code sent to ${maskEmail(targetEmail)}, or click the link in your email.`
              : "Enter your account email and the 6-digit verification code sent to your inbox."}
          </p>

          <form onSubmit={(e) => void handleVerifyCode(e)} style={{ marginTop: 16 }}>
            {!email && (
              <label style={{ display: "block", marginBottom: 12 }}>
                Account email
                <input
                  type="email"
                  value={targetEmail}
                  onChange={(e) => setTargetEmail(e.target.value)}
                  placeholder="founder@startup.com"
                  maxLength={254}
                  required
                />
              </label>
            )}
            <label htmlFor="verify-code" style={{ display: "block", marginBottom: 6 }}>
              6-digit verification code
            </label>
            <input
              id="verify-code"
              name="code"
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
                fontSize: 22,
                letterSpacing: "0.35em",
                textAlign: "center",
                fontWeight: 700,
              }}
            />
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 16 }}>
              <button
                type="submit"
                disabled={verifying || code.length !== 6 || !targetEmail.trim()}
              >
                {verifying ? "Verifying…" : "Verify & continue to login"}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={sending || cooldown > 0 || !targetEmail.trim()}
                onClick={() => void handleResend()}
              >
                {sending
                  ? "Sending…"
                  : cooldown > 0
                    ? `Resend code (${cooldown}s)`
                    : "Resend verification code"}
              </button>
            </div>
          </form>

          {notice && (
            <p role="status" className="notice" style={{ marginTop: 14 }}>
              {notice}
            </p>
          )}
          {error && (
            <p role="alert" className="error" style={{ marginTop: 14 }}>
              {error}
            </p>
          )}

          <p className="auth-switch-note" style={{ marginTop: 18 }}>
            Already verified? <Link href="/login">Sign in</Link>
          </p>
        </>
      )}
    </section>
  );
}
