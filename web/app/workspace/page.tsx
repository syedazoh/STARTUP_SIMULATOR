import type { Metadata } from "next";
import { workspaceIssue } from "../../lib/account-link";
import { redirect } from "next/navigation";
import { ACCESS_COOKIE, nativeUser } from "../../lib/native-session";
import { cookies } from "next/headers";
import { backend } from "../../lib/backend";
import { logout } from "../actions";
import CreateBusiness from "./create-business";
import { openSharedDemo } from "./shared-demo-actions";
import { Submit } from "../../components/submit";
import { GlassPanel } from "../../components/ui/GlassPrimitives";
import Icon from "../../components/studio/icon";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your Startups — AutoSim",
  description: "Select a startup workspace, open the 3D Boardroom, or create a new simulation.",
};

type Business = { id: string; company_name: string; industry: string };

export default async function Workspace({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  let user;
  try {
    user = await nativeUser((await cookies()).get(ACCESS_COOKIE)?.value);
  } catch {
    return (
      <section className="card">
        <h1>Account service unavailable</h1>
        <p role="alert">
          Check FastAPI and your original MongoDB connection, then retry.
        </p>
        <a href="/workspace">Retry</a>
      </section>
    );
  }
  if (!user) redirect("/login");
  if (user.email_verified === false) {
    redirect(`/verify-email?status=pending&email=${encodeURIComponent(user.email)}`);
  }
  const params = await searchParams;
  let businesses: Business[] = [];
  let issue = "";
  try {
    await backend("/api/auth/me");
    businesses = await backend("/api/businesses");
  } catch (e) {
    issue = e instanceof Error ? e.message : "Workspace unavailable";
  }

  return (
    <div className="autosim-boardroom-container">
      <GlassPanel className="autosim-viewport-panel">
        <section className="hero compact" style={{ marginBottom: "28px" }}>
          <h1>Your Startups</h1>
          <p style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span>
              Signed in as {user.email}. Open a startup’s command center or jump
              directly into a department workspace.
            </span>
            <span className="status-pill status-pill--emerald">Verified</span>
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center", marginTop: "12px" }}>
            <a className="button secondary" href="/getting-started" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <Icon name="book" size={16} />
              <span>Product guide</span>
            </a>
            <form action={logout}>
              <Submit>Sign out</Submit>
            </form>
          </div>
        </section>

        {params.error && (
          <p role="alert" className="error">
            {workspaceIssue(params.error)}
          </p>
        )}
        {params.linked === "1" && (
          <p className="notice" role="status">
            Existing account linked. Your original businesses should now appear below.
          </p>
        )}

        <section className="card" style={{ marginBottom: "24px" }}>
          <h2>Active workspaces</h2>
          {issue ? (
            <>
              <p role="alert" className="error">
                {issue}
              </p>
              <a href="/workspace">Retry connection</a>
            </>
          ) : businesses.length ? (
            <ul className="workspace-businesses">
              {businesses.map((b) => (
                <li key={b.id}>
                  <a href={`/workspace/${b.id}`}>
                    <strong>{b.company_name}</strong>
                  </a>
                  <small>{b.industry}</small>
                  <a className="button" href={`/workspace/${b.id}`}>
                    Open Command Center
                  </a>
                  <a className="button secondary" href={`/workspace/${b.id}/boardroom`}>
                    3D Boardroom
                  </a>
                  <a href={`/workspace/${b.id}/automation`}>
                    Automation &amp; knowledge
                  </a>
                  <div
                    className="workspace-agent-links"
                    aria-label={`${b.company_name} agent workspaces`}
                  >
                    {["ceo", "finance", "marketing", "operations", "hr"].map(
                      (role) => (
                        <a
                          key={role}
                          href={`/workspace/${encodeURIComponent(b.id)}/agents/${role}`}
                        >
                          {role === "ceo"
                            ? "CEO"
                            : role === "hr"
                              ? "HR"
                              : role.charAt(0).toUpperCase() + role.slice(1)}
                        </a>
                      ),
                    )}
                  </div>
                  <a href={`/workspace/${b.id}/demo`}>Launch demo</a>
                </li>
              ))}
            </ul>
          ) : (
            <p>
              No businesses are attached to this login yet. If you already had a
              company, verify your backend MongoDB connection before creating
              another.
            </p>
          )}
        </section>

        <section className="card" style={{ marginBottom: "24px" }}>
          <h2>Try the five-agent demo</h2>
          <p>
            Open a separate fictional Sprout business with USD 300 simulated
            cash, a brand guide, catalog, and launch deadline. Your existing
            companies stay untouched.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "14px", alignItems: "center", marginTop: "12px" }}>
            <form action={openSharedDemo}>
              <Submit>Open five-agent demo</Submit>
            </form>
            <a href="/datasets/shared-launch-v2.json" download>
              Download demo dataset (JSON)
            </a>
          </div>
        </section>

        {!issue && <CreateBusiness />}
      </GlassPanel>
    </div>
  );
}
