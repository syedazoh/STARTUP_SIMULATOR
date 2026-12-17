"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

function maskEmail(email: string): string {
  const parts = email.split("@");
  if (parts.length !== 2) return email;
  const [local, domain] = parts;
  if (local.length <= 2) return `${local[0] || "*"}***@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

export default function VerifyEmailClient({
  status,
  email,
}: {
  status: "pending" | "success" | "expired" | "invalid";
  email: string;
}) {
  const [cooldown, setCooldown] = useState(status === "pending" ? 60 : 0);
  const [resentNotice, setResentNotice] = useState("");

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  return (
    <section className="card glass-card" style={{ maxWidth: 540, margin: "40px auto" }}>
      {status === "success" && (
        <>
          <span className="status-pill status-pill--emerald">Email verified</span>
          <h1 style={{ marginTop: 12 }}>Your account is verified</h1>
          <p>
            You now have full access to create virtual startups, review executive proposals, and run simulated operations.
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 18 }}>
            <Link className="button" href="/workspace">
              Open workspace
            </Link>
            <Link className="button secondary" href="/login">
              Sign in
            </Link>
          </div>
        </>
      )}

      {status === "expired" && (
        <>
          <span className="status-pill status-pill--amber">Link expired</span>
          <h1 style={{ marginTop: 12 }}>Verification link expired</h1>
          <p>
            Verification links expire for account security. Request a fresh link or return to sign in.
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 18 }}>
            <button
              type="button"
              disabled={cooldown > 0}
              onClick={() => {
                setCooldown(60);
                setResentNotice("Use the sign-in or signup flow to request a fresh verification email.");
              }}
            >
              {cooldown > 0 ? `Resend in ${cooldown}s` : "Request new verification link"}
            </button>
            <Link className="button secondary" href="/login">
              Return to sign in
            </Link>
          </div>
          {resentNotice && <p style={{ marginTop: 12, color: "var(--muted)" }}>{resentNotice}</p>}
        </>
      )}

      {status === "invalid" && (
        <>
          <span className="status-pill status-pill--rose">Invalid code</span>
          <h1 style={{ marginTop: 12 }}>Verification code not recognized</h1>
          <p>
            The verification link appears incomplete or already used. Sign in to check your verification status.
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 18 }}>
            <Link className="button" href="/login">
              Go to sign in
            </Link>
            <Link className="button secondary" href="/signup">
              Create new account
            </Link>
          </div>
        </>
      )}

      {status === "pending" && (
        <>
          <span className="status-pill status-pill--cyan">Check your inbox</span>
          <h1 style={{ marginTop: 12 }}>Verify your email address</h1>
          <p>
            {email
              ? `We sent a verification link to ${maskEmail(email)}.`
              : "Check your inbox for your verification link before launching live simulations."}
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 18 }}>
            <button
              type="button"
              disabled={cooldown > 0}
              onClick={() => {
                setCooldown(60);
                setResentNotice("Resend requested. Check your inbox and spam folder.");
              }}
            >
              {cooldown > 0 ? `Resend verification email (${cooldown}s)` : "Resend verification email"}
            </button>
            <Link className="button secondary" href="/workspace">
              I&apos;ve verified — check status
            </Link>
          </div>
          {resentNotice && <p style={{ marginTop: 12, color: "var(--muted)" }}>{resentNotice}</p>}
        </>
      )}
    </section>
  );
}
