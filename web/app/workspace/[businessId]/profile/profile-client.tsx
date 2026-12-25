"use client";

import { useState } from "react";
import { BoardroomShell } from "../../../../components/layout/BoardroomShell";
import { GlassCard, SectionHeading } from "../../../../components/ui/GlassPrimitives";
import { ExecutiveMetric } from "../../../../components/ui/ExecutiveWidgets";
import WorkforceEditor from "../../../../components/workforce-editor";
import { MagneticButton, SkeletonHandoff } from "../../../../../frontend/src/appearance/TactileUI";
import {
  addProfileNote,
  adjustSimulatedBudget,
  readProfileBundle,
  saveBusinessIdentity,
  saveBusinessProfile,
  type ProfileBundle,
} from "./actions";

const fmt = (n: number) =>
  new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(n);

export default function ProfileClient({ initial }: { initial: ProfileBundle }) {
  const [bundle, setBundle] = useState<ProfileBundle>(initial);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function runAction(
    fn: () => Promise<{ ok: true; data: unknown } | { ok: false; error: string }>,
    successMsg: string,
  ) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fn();
      if (!res.ok) {
        setError(res.error);
      } else {
        setNotice(successMsg);
      }
      setBundle(await readProfileBundle(bundle.business.id));
    } catch {
      setError("Could not refresh business profile. Check backend connectivity.");
    } finally {
      setBusy(false);
    }
  }

  const { business, profile, finances } = bundle;
  const currency = profile.finance.currency || "USD";

  return (
    <div className="command-layout is-boardroom-shell" style={{ display: "block", padding: 0, maxWidth: "none" }}>
      <BoardroomShell business={business}>
        <div className="command-center" aria-busy={busy} style={{ padding: 0, maxWidth: "none" }}>
          <section className="hero compact" style={{ paddingRight: 0 }}>
            <div className="command-breadcrumb">
              <a href="/workspace">Startups</a> <span>/</span>{" "}
              <a href={`/workspace/${encodeURIComponent(business.id)}`}>{business.company_name}</a>{" "}
              <span>/</span> Business Profile
            </div>
            <h1>Business Profile</h1>
            <p>
              Canonical company record shared with all five AI executives. Updates
              here immediately sync to CEO, Finance, Marketing, HR, and Operations—and
              approved agent actions automatically update this profile.
            </p>
          </section>

          <div aria-live="polite" style={{ marginTop: "14px" }}>
            {notice && <p className="notice">{notice}</p>}
          </div>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}

          {/* 1. Live Simulated Budget & Capital Adjustment */}
          <SkeletonHandoff loading={busy} rows={3}>
            <section style={{ margin: "24px 0" }} aria-label="Simulated capital and budget">
              <SectionHeading
                title="Simulated Budget & Ledger"
                subtitle="Adjusting simulated funds writes an audited journal entry and immediately updates every agent's available budget."
              />
              <div className="autosim-metrics-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))", marginBottom: "18px" }}>
                <ExecutiveMetric
                  label={`Available (${currency})`}
                  value={finances ? fmt(finances.available) : "Unavailable"}
                />
                <ExecutiveMetric
                  label={`Reserved (${currency})`}
                  value={finances ? fmt(finances.reserved) : "Unavailable"}
                />
                <ExecutiveMetric
                  label={`Total Expenses (${currency})`}
                  value={finances ? fmt(finances.expenses) : "Unavailable"}
                />
                <ExecutiveMetric
                  label="Recorded Headcount"
                  value={String(business.workforce?.total_headcount ?? business.starting_headcount ?? 0)}
                />
              </div>

              <GlassCard>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const fd = new FormData(e.currentTarget);
                    const formEl = e.currentTarget;
                    void runAction(
                      () => adjustSimulatedBudget(business.id, fd),
                      "Simulated budget updated and synced to all five AI executives.",
                    ).then(() => formEl.reset());
                  }}
                  style={{ display: "grid", gap: "14px" }}
                >
                  <h3 style={{ margin: 0, fontSize: "16px" }}>Adjust simulated budget</h3>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: "12px" }}>
                    <label>
                      Direction
                      <select name="direction" defaultValue="add">
                        <option value="add">Add simulated funds (+)</option>
                        <option value="reduce">Reduce simulated funds (-)</option>
                      </select>
                    </label>
                    <label>
                      Amount ({currency})
                      <input name="amount" type="number" min="1" step="0.01" placeholder="500" required />
                    </label>
                    <label>
                      Reason
                      <input name="reason" maxLength={300} placeholder="Seed top-up for Q2 launch" required />
                    </label>
                  </div>
                  <div>
                    <MagneticButton
                      type="submit"
                      className="ux-progress-btn"
                      data-pending={busy ? "true" : "false"}
                      disabled={busy}
                    >
                      {busy ? (
                        <>
                          <span className="ux-progress-spinner" aria-hidden="true" />
                          <span>Syncing…</span>
                        </>
                      ) : (
                        "Update simulated budget"
                      )}
                    </MagneticButton>
                  </div>
                </form>
              </GlassCard>
            </section>
          </SkeletonHandoff>

          {/* 2. Company Identity */}
          <section className="card wide" style={{ margin: "24px 0" }}>
            <SectionHeading
              title="Company Identity"
              subtitle="Update your startup name or industry; all workspace views and agent prompts refresh immediately."
            />
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                void runAction(
                  () => saveBusinessIdentity(business.id, fd),
                  "Company identity saved and synced to all agents.",
                );
              }}
              style={{ display: "grid", gap: "14px" }}
            >
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: "14px" }}>
                <label>
                  Company name
                  <input name="company_name" defaultValue={business.company_name} required />
                </label>
                <label>
                  Industry
                  <input name="industry" defaultValue={business.industry} required />
                </label>
              </div>
              <div>
                <button type="submit" className="secondary ux-progress-btn" data-pending={busy ? "true" : "false"} disabled={busy}>
                  Save identity
                </button>
              </div>
            </form>
          </section>

          {/* 3. Shared Agent Context (Brand, Product, Marketing, Finance, Operations) */}
          <section className="card wide" style={{ margin: "24px 0" }}>
            <SectionHeading
              title="Executive Context & Operating Parameters"
              subtitle="Injected into every AI executive prompt so plans, campaigns, budgets, and hiring stay aligned with your strategy."
            />
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                void runAction(
                  () => saveBusinessProfile(business.id, fd),
                  "Business profile saved. All five AI executives now use this updated context.",
                );
              }}
              style={{ display: "grid", gap: "18px" }}
            >
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))", gap: "14px" }}>
                <label>
                  Mission statement
                  <textarea name="mission_statement" rows={2} defaultValue={profile.brand.mission_statement} placeholder="What problem does your startup solve?" />
                </label>
                <label>
                  Target audience
                  <textarea name="target_audience" rows={2} defaultValue={profile.brand.target_audience} placeholder="e.g. Remote teams, solo founders, educators" />
                </label>
                <label>
                  Brand voice &amp; tone
                  <input name="voice_tone" defaultValue={profile.brand.voice_tone} placeholder="e.g. Direct, practical, calm" />
                </label>
                <label>
                  Competitors (comma-separated)
                  <input name="competitors" defaultValue={(profile.brand.competitors || []).join(", ")} placeholder="Acme Co, Beta Labs" />
                </label>
                <label>
                  Product description
                  <textarea name="product_description" rows={2} defaultValue={profile.product.description} placeholder="Core offering and differentiator" />
                </label>
                <label>
                  Pricing model
                  <input name="pricing_model" defaultValue={profile.product.pricing_model} placeholder="e.g. Subscription, one-time kit" />
                </label>
                <label>
                  Price points (comma-separated)
                  <input name="price_points" defaultValue={(profile.product.price_points || []).join(", ")} placeholder="29, 79, 199" />
                </label>
                <label>
                  Active marketing channels (comma-separated)
                  <input name="active_channels" defaultValue={(profile.marketing.active_channels || []).join(", ")} placeholder="Newsletter, LinkedIn, Product Hunt" />
                </label>
                <label>
                  Monthly budget cap
                  <input name="monthly_budget_cap" type="number" min="0" step="0.01" defaultValue={profile.finance.monthly_budget_cap || 0} />
                </label>
                <label>
                  Currency
                  <input name="currency" defaultValue={profile.finance.currency || "USD"} maxLength={12} />
                </label>
                <label>
                  Support hours
                  <input name="support_hours" defaultValue={profile.operations.support_hours} placeholder="Mon-Fri 09:00-17:00 UTC" />
                </label>
                <label>
                  Escalation policy
                  <input name="escalation_policy" defaultValue={profile.operations.escalation_policy} placeholder="Owner approves spend above 200" />
                </label>
              </div>
              <div>
                <MagneticButton
                  type="submit"
                  className="ux-progress-btn"
                  data-pending={busy ? "true" : "false"}
                  disabled={busy}
                >
                  Save profile &amp; sync agents
                </MagneticButton>
              </div>
            </form>
          </section>

          {/* 4. Human Team & Approved HR Hires */}
          <WorkforceEditor business={business} />

          {/* 5. Live Agent Sync Log & Custom Context Notes */}
          <section className="card wide" style={{ margin: "24px 0" }}>
            <SectionHeading
              title="Live Profile Updates & Custom Context"
              subtitle="Records both your manual notes and automatic updates from approved HR hires, Finance allocations, Marketing campaigns, and Operations resources."
            />
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const formEl = e.currentTarget;
                void runAction(
                  () => addProfileNote(business.id, fd),
                  "Context note added and synced to all agents.",
                ).then(() => formEl.reset());
              }}
              style={{ display: "grid", gap: "12px", marginBottom: "20px" }}
            >
              <div style={{ display: "grid", gridTemplateColumns: "minmax(180px, 0.45fr) minmax(0, 1fr)", gap: "12px" }}>
                <label>
                  Note label
                  <input name="label" maxLength={80} placeholder="Q2 constraint" required />
                </label>
                <label>
                  Context for all agents
                  <input name="text" maxLength={600} placeholder="Prioritize organic launch channels until runway exceeds 6 months." required />
                </label>
              </div>
              <div>
                <button type="submit" className="secondary" disabled={busy}>
                  Add note for all agents
                </button>
              </div>
            </form>

            {profile.custom_context.length ? (
              <div className="autosim-timeline">
                {[...profile.custom_context].reverse().map((note, idx) => (
                  <div key={`${note.label}-${idx}`} className="autosim-timeline-item">
                    <span className="autosim-timeline-dot" aria-hidden="true" />
                    <p>
                      <span className="autosim-timeline-actor">{note.label}</span>
                      {note.text}
                    </p>
                    <span className="autosim-timeline-time">
                      {new Date(note.uploaded_at).toLocaleString("en-GB", { timeZone: "UTC" })} UTC
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: "14px" }}>
                No profile updates or context notes recorded yet. Add a note above or approve an agent action to see live sync entries here.
              </p>
            )}
          </section>
        </div>
      </BoardroomShell>
    </div>
  );
}
