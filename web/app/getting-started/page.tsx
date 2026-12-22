import Walkthrough from "../../components/onboarding/quick-start";

export const metadata = { title: "User Guide | Startup Simulator" };

export default function GettingStarted() {
  return (
    <>
      <nav aria-label="Guide breadcrumb" style={{ display: "flex", gap: 18, flexWrap: "wrap", padding: "12px 0" }}>
        <a href="/">← Home</a>
        <a href="/workspace">Open workspace →</a>
      </nav>
      <Walkthrough />
    </>
  );
}
