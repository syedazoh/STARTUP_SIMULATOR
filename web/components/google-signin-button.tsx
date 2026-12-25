export default function GoogleSignInButton({
  next = "/workspace",
  label = "Continue with Google",
}: {
  next?: string;
  label?: string;
}) {
  const href = `/api/auth/google/start?next=${encodeURIComponent(next)}`;
  return (
    <div style={{ marginBottom: 16 }}>
      <a
        href={href}
        className="button secondary"
        style={{
          width: "100%",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
          minHeight: 44,
          fontWeight: 600,
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24z"
          />
          <path
            fill="#FBBC05"
            d="M5.29 14.3A7.21 7.21 0 0 1 4.91 12c0-.8.14-1.57.38-2.3V6.6H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.4l4-3.1z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.6l4 3.1c.94-2.84 3.59-4.95 6.71-4.95z"
          />
        </svg>
        <span>{label}</span>
      </a>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          marginTop: 14,
          color: "var(--muted)",
          fontSize: 12,
        }}
        aria-hidden="true"
      >
        <span style={{ flex: 1, height: 1, background: "var(--app-line)" }} />
        <span>or continue with email</span>
        <span style={{ flex: 1, height: 1, background: "var(--app-line)" }} />
      </div>
    </div>
  );
}
