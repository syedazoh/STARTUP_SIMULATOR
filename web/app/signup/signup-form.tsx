"use client";
import { useMemo, useState } from "react";
import { signup } from "../actions";
import { Submit } from "../../components/submit";
import PasswordField from "../../components/password-field";

function scorePassword(value: string): { score: number; label: string; tone: string } {
  if (!value) return { score: 0, label: "Enter at least 8 characters", tone: "muted" };
  let score = 0;
  if (value.length >= 8) score += 1;
  if (value.length >= 12) score += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score += 1;
  if (/\d/.test(value) && /[^A-Za-z0-9]/.test(value)) score += 1;
  if (score <= 1) return { score: 1, label: "Weak — add mixed case & numbers", tone: "rose" };
  if (score === 2) return { score: 2, label: "Fair — add a symbol or extra length", tone: "amber" };
  if (score === 3) return { score: 3, label: "Good", tone: "cyan" };
  return { score: 4, label: "Strong", tone: "emerald" };
}

export default function SignupForm() {
  const [password, setPassword] = useState("");
  const strength = useMemo(() => scorePassword(password), [password]);
  const barColors: Record<string, string> = {
    muted: "var(--app-line)",
    rose: "var(--app-danger-ink)",
    amber: "var(--app-warn-ink)",
    cyan: "var(--app-info-ink)",
    emerald: "var(--app-ok-ink)",
  };

  return (
    <form action={signup}>
      <label htmlFor="email">Email address</label>
      <input
        id="email"
        name="email"
        type="email"
        maxLength={254}
        autoComplete="email"
        required
      />
      <label htmlFor="password">Password</label>
      <PasswordField
        id="password"
        name="password"
        autoComplete="new-password"
        value={password}
        onChange={setPassword}
      />
      <div aria-live="polite" style={{ marginTop: 6, marginBottom: 12 }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: 6,
            marginBottom: 6,
          }}
        >
          {[1, 2, 3, 4].map((step) => (
            <span
              key={step}
              style={{
                height: 5,
                borderRadius: 999,
                border: "1px solid var(--app-line)",
                background:
                  strength.score >= step
                    ? barColors[strength.tone]
                    : "rgba(120, 100, 145, 0.22)",
                transition: "background 180ms ease",
              }}
            />
          ))}
        </div>
        <small style={{ color: "var(--muted)" }}>
          Password strength: <strong>{strength.label}</strong>
        </small>
      </div>
      <Submit>Create account</Submit>
    </form>
  );
}
