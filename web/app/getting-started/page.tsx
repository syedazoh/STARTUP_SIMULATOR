import Walkthrough from "../../components/onboarding/quick-start";

export const metadata = {
  title: "User Guide — AutoSim",
  description: "Learn how to create a startup, review AI executive proposals, and operate the 3D Boardroom.",
};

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
