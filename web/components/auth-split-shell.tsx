"use client";
import { useAppearance } from "../../frontend/src/appearance/Appearance";

const PHASES = [
  { number: 1, text: "Create your founder account" },
  { number: 2, text: "Configure your virtual startup" },
  { number: 3, text: "Command your 5 AI executives" },
];

export default function AuthSplitShell({
  mode = "signup",
  title,
  subtitle,
  children,
}: {
  mode?: "signup" | "login";
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const { theme } = useAppearance();
  const backdrop =
    theme === "light"
      ? "/backgrounds/boardroom-day.jpg"
      : "/backgrounds/boardroom-night.jpg";

  return (
    <section className="auth-split-shell" aria-label={title}>
      <aside className="auth-split-hero" aria-hidden="true">
        <img
          src={backdrop}
          alt=""
          className="auth-split-media"
        />
        <div className="auth-split-scrim" />
        <div className="auth-split-hero-content">
          <div className="auth-split-brand">
            <span className="auth-brand-dot" />
            <strong>AutoSim</strong>
            <span>Executive Studio</span>
          </div>
          <h2>{mode === "signup" ? "Join AutoSim" : "Welcome Back"}</h2>
          <p>
            Follow these 3 quick phases to activate your virtual startup
            boardroom.
          </p>
          <ol className="auth-step-list">
            {PHASES.map((phase) => {
              const active = phase.number === 1;
              return (
                <li
                  key={phase.number}
                  className={`auth-step-item ${active ? "is-active" : ""}`}
                >
                  <span className="auth-step-num">{phase.number}</span>
                  <span>{phase.text}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </aside>
      <div className="auth-split-form-col">
        <div className="auth-split-card">
          <header className="auth-split-header">
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </header>
          {children}
        </div>
      </div>
    </section>
  );
}
