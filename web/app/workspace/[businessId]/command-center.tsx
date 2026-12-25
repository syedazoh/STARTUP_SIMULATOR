"use client";
import AgentWorkflow from "../../../components/agent-workflow";
import ExecutiveSuggestionsPanel from "../../../components/executive-suggestions-panel";
import Recommendations from "../../../components/recommendations";
import WorkforceEditor from "../../../components/workforce-editor";
import Avatar from "../../../components/agent-avatar";
import Icon from "../../../components/studio/icon";
import OverviewCharts from "./overview-charts";
import { BoardroomShell } from "../../../components/layout/BoardroomShell";
import { GlassCard, SectionHeading } from "../../../components/ui/GlassPrimitives";
import {
  ActivityTimeline,
  CircularHealthDial,
  ExecutiveMetric,
} from "../../../components/ui/ExecutiveWidgets";
import {
  MagneticButton,
  SkeletonHandoff,
  usePillGlide,
} from "../../../../frontend/src/appearance/TactileUI";
import { computeWorkspaceReadiness } from "../../../lib/workspace-readiness";
import "./command-center.css";
import { useEffect, useRef, useState } from "react";
import {
  activatePlan,
  decideTask,
  proposePlan,
  proposeWork,
  readWorkspace,
} from "./actions";
import {
  departments,
  labels,
  decisionAllowed,
  safeActions,
  utcInstant,
  type Business,
  type Department,
  type Operator,
  type Task,
  type Workspace,
} from "../../../lib/workspace-contracts";
const display = (v?: string | null) =>
  typeof v === "string" ? v.replaceAll("_", " ") : "";
const timestamp = (value: string) => {
  const date = utcInstant(value);
  return date
    ? date.toLocaleString("en-GB", { timeZone: "UTC" }) + " UTC"
    : "Not recorded";
};
const numeric = (value: number) =>
  new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(value);
function Evidence({ value }: { value: unknown }) {
  return <pre>{JSON.stringify(value, null, 2)}</pre>;
}
function DepartmentFields({ department }: { department: Operator }) {
  switch (department) {
    case "finance":
      return (
        <>
          <label>
            Requested amount
            <input
              name="amount"
              type="number"
              min="0.01"
              max="1000000000"
              step="0.01"
              defaultValue="250"
              required
            />
          </label>
          <label>
            Receiving department
            <input
              name="department"
              maxLength={100}
              defaultValue="Marketing"
              required
            />
          </label>
        </>
      );
    case "marketing":
      return (
        <>
          <label>
            Campaign name
            <input
              name="campaign_name"
              maxLength={200}
              defaultValue="Product launch"
              required
            />
          </label>
          <label>
            Requested budget
            <input
              name="requested_budget"
              type="number"
              min="0.01"
              max="1000000000"
              step="0.01"
              defaultValue="250"
              required
            />
          </label>
        </>
      );
    case "hr":
      return (
        <>
          <label>
            Role
            <input
              name="role"
              maxLength={200}
              defaultValue="Designer"
              required
            />
          </label>
          <label>
            Headcount
            <input
              name="headcount"
              type="number"
              min="1"
              max="1000"
              step="1"
              defaultValue="1"
              required
            />
          </label>
          <label>
            Monthly salary per person
            <input
              name="monthly_salary"
              type="number"
              min="0"
              max="1000000000"
              step="0.01"
              defaultValue="500"
              required
            />
          </label>
        </>
      );
    case "operations":
      return (
        <>
          <label>
            Resource type
            <input
              name="resource_type"
              maxLength={200}
              defaultValue="Launch supplies"
              required
            />
          </label>
          <label>
            Quantity
            <input
              name="quantity"
              type="number"
              min="1"
              max="1000000000"
              step="1"
              defaultValue="5"
              required
            />
          </label>
          <label>
            Unit cost
            <input
              name="unit_cost"
              type="number"
              min="0"
              max="1000000000"
              step="0.01"
              defaultValue="20"
              required
            />
          </label>
        </>
      );
  }
}
export default function CommandCenter({
  business,
  initial,
  initialDepartment,
  agentTools,
}: {
  business: Business;
  initial: Workspace;
  initialDepartment?: Department;
  agentTools?: React.ReactNode;
}) {
  const [data, setData] = useState(initial),
    [department, setDepartment] = useState<Department | "all">(initialDepartment || "all");
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [error, setError] = useState("");
  const [live, setLive] = useState(false),
    [selected, setSelected] = useState<Task | null>(null),
    [feedback, setFeedback] = useState("");
  const [activation, setActivation] = useState<string | null>(null),
    [lastRead, setLastRead] = useState("");
  const inFlight = useRef(false);
  async function refresh() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      setData(await readWorkspace(business.id));
      setLastRead(new Date().toISOString());
    } catch {
      setError("Could not refresh. Your last loaded records remain visible.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 15000);
    return () => clearInterval(timer);
    // Business pages are keyed by their route; timer never retries writes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, business.id]);
  async function run(
    action: () => Promise<
      { ok: true; data: unknown } | { ok: false; error: string }
    >,
    message: string,
  ) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await action();
      if (result.ok) {
        setNotice(message);
        setSelected(null);
        setActivation(null);
        setFeedback("");
      } else setError(result.error);
      setData(await readWorkspace(business.id));
      setLastRead(new Date().toISOString());
    } catch {
      setError(
        "The request could not finish. Refresh before retrying; the backend may still be processing it.",
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  const tasks = initialDepartment ? data.tasks.data.filter(t=>t.agent===initialDepartment) : data.tasks.data;
  const visible = tasks.filter(
    (t) => department === "all" || t.agent === department,
  );
  const pending = tasks.filter((t) => decisionAllowed(t));
  const active = tasks.filter((t) =>
    ["approved", "executing", "ceo_reviewing", "pending_ceo_review"].includes(
      t.status,
    ),
  );
  const executedCount = tasks.filter((t) => t.status === "executed").length;
  const readiness = computeWorkspaceReadiness(business, data);
  const { containerRef: filterRef, pill: filterPill } = usePillGlide(department);
  const timelineItems = tasks.slice(0, 5).map((t) => ({
    id: t.id,
    actor: labels[t.agent as Department] || t.agent.toUpperCase(),
    message: `${t.objective || display(t.action_type)} · ${display(t.status)}`,
    time: timestamp(t.created_at),
  }));

  const pageTitle = initialDepartment
    ? initialDepartment === "ceo"
      ? "CEO Planning & Review"
      : `${labels[initialDepartment]} Department Operations`
    : business.company_name;

  return (
    <div className="command-layout is-boardroom-shell" style={{ display: "block", padding: 0, maxWidth: "none" }}>
      <BoardroomShell business={business} initialDepartment={initialDepartment}>
      <div className="command-center" aria-busy={busy} id="overview" style={{ padding: 0, maxWidth: "none" }}>
        <section className="hero compact">
          <div className="command-breadcrumb">
            <a href="/workspace">Startups</a> <span>/</span>{" "}
            {initialDepartment ? (
              <>
                <a href={`/workspace/${encodeURIComponent(business.id)}`}>
                  {business.company_name}
                </a>{" "}
                <span>/</span> {labels[initialDepartment]}
              </>
            ) : (
              "Command Center"
            )}
          </div>
          <h1>{pageTitle}</h1>
          <p>
            {initialDepartment
              ? `${business.company_name} · Review proposals, saved conversations, and department execution.`
              : "Review recorded finances, department progress, and pending owner approvals."}
          </p>
          <MagneticButton
            className="command-boardroom-link"
            href={`/workspace/${encodeURIComponent(business.id)}/boardroom`}
          >
            Open 3D Boardroom <Icon name="chevron" size={16} />
          </MagneticButton>
        </section>
        {initialDepartment&&(
          <>
            <div className="agent-workspace-intro">
              <Avatar agent={initialDepartment} caption={`${labels[initialDepartment]} avatar`}/>
              <div>
                <p>{initialDepartment==="ceo"?"Review goals and departmental assignments below. CEO review remains separate from your final owner approval.":"Submit simulated department work below and review saved outputs."} Open Automation for scheduled jobs, deadlines, and knowledge files.</p>
                <a href={`/workspace/${encodeURIComponent(business.id)}/automation`} style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <span>Open automation &amp; knowledge</span>
                  <Icon name="arrow" size={15} />
                </a>
              </div>
            </div>
            <div className="agent-workspace-body">
              <ExecutiveSuggestionsPanel business={business} data={data} role={initialDepartment}/>
              <AgentWorkflow businessId={business.id} role={initialDepartment}/>
              {initialDepartment!=="strategy"&&<details className="agent-saved-recs"><summary>Earlier saved recommendation records</summary><Recommendations businessId={business.id} role={initialDepartment}/></details>}
            </div>
          </>
        )}
        <div className="workspace-toolbar" style={{ marginTop: "20px" }}>
          <button
            className="secondary ux-progress-btn"
            data-pending={busy ? "true" : "false"}
            disabled={busy}
            onClick={() => void refresh()}
          >
            {busy ? (
              <>
                <span className="ux-progress-spinner" aria-hidden="true" />
                <span>Refreshing…</span>
              </>
            ) : (
              <>
                <Icon name="refresh" size={15} />
                <span>Refresh</span>
              </>
            )}
          </button>
          <label className="inline-label">
            <input
              type="checkbox"
              checked={live}
              onChange={(e) => setLive(e.target.checked)}
            />{" "}
            Auto-refresh (15s)
          </label>
          <small>
            {lastRead
              ? `Updated ${timestamp(lastRead)}`
              : "Simulated workspace · no external spending or publishing"}
          </small>
        </div>
        <div aria-live="polite">
          {notice && <p className="notice">{notice}</p>}
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {!data.tasks.error && pending.length > 0 && (
          <div className="pending-approvals-banner" role="region" aria-label="Pending approvals">
            <div>
              <strong>{pending.length} proposal{pending.length === 1 ? "" : "s"} awaiting your approval</strong>
              <p>Review each proposal before authorizing simulated execution.</p>
            </div>
            <MagneticButton className="button" href="#tasks" onClick={() => setDepartment(initialDepartment || "all")}>
              Review approvals ({pending.length})
            </MagneticButton>
          </div>
        )}
        {!initialDepartment && (
        <>
        <SkeletonHandoff loading={busy} rows={4}>
          <section aria-label="Startup operations summary" className="autosim-exec-overview-row">
            <div className="autosim-metrics-grid">
              <ExecutiveMetric
                label="Available simulated funds"
                value={
                  data.finances.error || !data.finances.data
                    ? "Unavailable"
                    : numeric(data.finances.data.available)
                }
              />
              <ExecutiveMetric
                label="Awaiting owner approval"
                value={data.tasks.error ? "Unavailable" : String(pending.length)}
                detail={pending.length ? "Action needed" : undefined}
              />
              <ExecutiveMetric
                label="Recorded executions"
                value={data.tasks.error ? "Unavailable" : String(executedCount)}
              />
              <ExecutiveMetric
                label="In progress"
                value={data.tasks.error ? "Unavailable" : String(active.length)}
              />
            </div>

            <GlassCard className="autosim-dial-card">
              <CircularHealthDial value={readiness.score} label={readiness.label} />
              <small className="autosim-dial-caption">
                {readiness.factors.length
                  ? readiness.factors.join(" · ")
                  : "Workspace readiness"}
              </small>
            </GlassCard>

            <GlassCard>
              <SectionHeading title="Recent activity" />
              <ActivityTimeline items={timelineItems} />
            </GlassCard>
          </section>
        </SkeletonHandoff>

        <section aria-label="Operations and financial charts" style={{ margin: "28px 0" }}>
          <OverviewCharts data={data} businessId={business.id}/>
        </section>

        <ExecutiveSuggestionsPanel business={business} data={data}/>
        </>
        )}
        {!initialDepartment&&<WorkforceEditor business={business}/>}
        {agentTools}
        <section className="card wide" id="departments" style={{ marginTop: "28px" }}>
          <h2>{initialDepartment?`${labels[initialDepartment]} proposals`:"Departments"}</h2>
          <p>
            {initialDepartment?"Submit a new proposal or inspect recorded tasks for this department.":"Filter by department to review tasks or submit a new proposal."}
          </p>
          {!initialDepartment&&<div className="department-nav ux-pill-track" ref={filterRef} aria-label="Department filters">
            {filterPill.visible && (
              <span
                className="ux-pill-indicator"
                aria-hidden="true"
                style={{
                  width: filterPill.width,
                  height: filterPill.height,
                  transform: `translate3d(${filterPill.left}px, ${filterPill.top}px, 0)`,
                }}
              />
            )}
            <button
              aria-pressed={department === "all"}
              className="secondary"
              onClick={() => setDepartment("all")}
            >
              All departments
            </button>
            {departments.map((key) => (
              <button
                key={key}
                aria-pressed={department === key}
                className="secondary"
                onClick={() => setDepartment(key)}
              >
                {labels[key]}{" "}
                {(business.enabled_agents.includes(key)||(key==='strategy'&&business.enabled_agents.includes('ceo'))) ? "" : "· disabled"}
              </button>
            ))}
          </div>}
          {!initialDepartment && (data.agents.error ? (
            <p role="alert" className="error">
              Agent status: {data.agents.error}
            </p>
          ) : (
            <div className="department-grid">
              {departments
                .filter((key) => department === "all" || department === key)
                .map((key) => (
                  <article key={key} className="department-card">
                    <h3>{labels[key]}</h3>
                    <p>
                      {(business.enabled_agents.includes(key)||((key==='strategy'||key==='hr')&&business.enabled_agents.includes('ceo')))
                        ? "Enabled"
                        : "Disabled"}{" "}
                      ·{" "}
                      {data.tasks.error
                        ? "Task count unavailable"
                        : `${tasks.filter((t) => t.agent === key).length} recent tasks`}
                    </p>
                    <div className="department-work-summary"><span>{data.tasks.error?'—':tasks.filter(t=>t.agent===key&&t.status==='pending_approval').length} awaiting owner</span><span>{data.tasks.error?'—':tasks.filter(t=>t.agent===key&&['pending_ceo','approved','queued','running','executing'].includes(t.status)).length} in progress / review</span></div><a href={`/workspace/${encodeURIComponent(business.id)}/agents/${key}`}>Open {labels[key]} workspace →</a>
                    <details>
                      <summary>Recorded agent state</summary>
                      <Evidence
                        value={
                          data.agents.data[key] ?? {
                            status: "No status returned",
                          }
                        }
                      />
                    </details>
                  </article>
                ))}
            </div>
          ))}
          {department !== "all" &&
            department !== "ceo" && department !== "strategy" &&
            (business.enabled_agents.includes(department) || (department === "hr" && business.enabled_agents.includes("ceo"))) && (
              <form
                key={department}
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  void run(
                    () => proposeWork(business.id, department, form),
                    "Proposal processed. Its saved status below shows whether it is awaiting approval or already handled by your existing agent policy.",
                  );
                }}
              >
                <h3>Propose {labels[department]} work</h3>
                <DepartmentFields department={department} />
                <p>
                  <small>
                    Values use the existing simulator ledger units. Your
                    configured agent policy may auto-approve eligible simulated
                    work.
                  </small>
                </p>
                <button className="ux-progress-btn" data-pending={busy ? "true" : "false"} disabled={busy}>
                  {busy ? (<><span className="ux-progress-spinner" aria-hidden="true" /><span>Submitting…</span></>) : "Submit proposal"}
                </button>
              </form>
            )}
        </section>
        {(!initialDepartment||initialDepartment==="ceo")&&<section className="card wide" id="ceo-plans">
          <h2>CEO plans and delegation</h2>
          <p>
            Generate a draft, review every assignment, then activate it.
            Activation creates departmental tasks; existing policies can
            auto-execute eligible simulated assignments.
          </p>
          {business.enabled_agents.includes("ceo") && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                void run(
                  () => proposePlan(business.id, form),
                  "CEO plan saved. Review its assignments before activation.",
                );
              }}
            >
              <label htmlFor="goal">Business goal</label>
              <textarea
                id="goal"
                name="goal"
                minLength={5}
                maxLength={2000}
                rows={3}
                placeholder="Prepare a product launch within our available budget."
                required
              />
              <button className="ux-progress-btn" data-pending={busy ? "true" : "false"} disabled={busy}>
                {busy ? (<><span className="ux-progress-spinner" aria-hidden="true" /><span>Generating…</span></>) : "Generate draft plan"}
              </button>
              <small>
                Uses the configured AI provider. Failure remains visible; no
                fallback plan is presented as an AI result.
              </small>
            </form>
          )}
          {data.plans.error ? (
            <p role="alert" className="error">
              {data.plans.error}
            </p>
          ) : data.plans.data.filter(p=>p.origin!=="agent_recommendation").length ? (
            data.plans.data.filter(p=>p.origin!=="agent_recommendation").map((plan) => (
              <article className="work-item" key={plan.plan_id}>
                <h3>{plan.goal}</h3>
                <span className="status">{display(plan.status)}</span>
                <p>{plan.strategy}</p>
                <details>
                  <summary>
                    Review {plan.assignments.length} assignments
                  </summary>
                  {plan.assignments.map((assignment, i) => (
                    <div className="assignment" key={i}>
                      <h4>
                        {display(assignment.department)} ·{" "}
                        {assignment.objective}
                      </h4>
                      <p>Success criteria: {assignment.success_criteria}</p>
                      <p>Action: {display(assignment.action_type)}</p>
                      <Evidence value={assignment.payload} />
                    </div>
                  ))}
                </details>
                <small>
                  Plan {plan.plan_id} · {timestamp(plan.created_at)}
                </small>
                {plan.status === "draft" &&
                  (activation === plan.plan_id ? (
                    <div className="notice">
                      <p>
                        Activate these assignments? Eligible work may execute
                        under existing automatic policies.
                      </p>
                      <div className="demo-actions">
                        <button
                          disabled={busy}
                          onClick={() =>
                            void run(
                              () => activatePlan(business.id, plan.plan_id),
                              "Plan activation processed. Check individual task statuses for progress and blockers.",
                            )
                          }
                        >
                          Confirm activation
                        </button>
                        <button
                          className="secondary"
                          disabled={busy}
                          onClick={() => setActivation(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p>
                      <button
                        disabled={busy}
                        onClick={() => setActivation(plan.plan_id)}
                      >
                        Review activation
                      </button>
                    </p>
                  ))}
              </article>
            ))
          ) : (
            <p>No CEO plans yet.</p>
          )}
          <small>Latest 100 saved plans.</small>
        </section>}
        <section className="card wide" id="tasks">
          <h2>
            {department === "all"
              ? "Tasks and approvals"
              : `${labels[department]} tasks and approvals`}
          </h2>
          <p>
            Open the exact proposal before deciding. Owner approval can execute
            the action immediately; a new proposal is not proof of completion.
          </p>
          {data.tasks.error ? (
            <p role="alert" className="error">
              {data.tasks.error}
            </p>
          ) : visible.length ? (
            visible.map((task) => (
              <article className="work-item" key={task.id}>
                <div className="work-heading">
                  <h3>{task.objective || display(task.action_type)}</h3>
                  <span className="status">{display(task.status)}</span>
                </div>
                <p>
                  {display(task.agent)} · Requested through{" "}
                  {display(task.source)} ·{" "}
                  {task.mode ||
                    (safeActions.has(task.action_type)
                      ? "Simulated internal action"
                      : "External/media action · dedicated review")}
                </p>
                <dl className="task-meta">
                  <dt>Task</dt>
                  <dd>{task.id}</dd>
                  <dt>CEO review</dt>
                  <dd>
                    {task.ceo_authorized ? "Authorized" : "Not authorized"}
                  </dd>
                  <dt>Created</dt>
                  <dd>{timestamp(task.created_at)}</dd>
                  {task.plan_id && (
                    <>
                      <dt>Parent plan</dt>
                      <dd>{task.plan_id}</dd>
                    </>
                  )}
                  <dt>Success criteria</dt>
                  <dd>{task.success_criteria || "Not recorded"}</dd>
                  <dt>Deadline</dt>
                  <dd>No deadline recorded</dd>
                </dl>
                <details>
                  <summary>Proposal, review and recorded result</summary>
                  <h4>Exact action · {display(task.action_type)}</h4>
                  <Evidence value={task.payload} />
                  {task.revision_error && (
                    <p role="alert" className="error">
                      {task.revision_error}
                    </p>
                  )}
                  {task.previous_payload && (
                    <>
                      <h4>Before the last revision</h4>
                      <Evidence value={task.previous_payload} />
                    </>
                  )}
                  <h4>CEO review</h4>
                  <Evidence
                    value={task.ceo_review ?? { status: "No review recorded" }}
                  />
                  <h4>Execution result</h4>
                  <Evidence
                    value={
                      task.result ?? { status: "No execution result recorded" }
                    }
                  />
                  {task.owner_feedback && (
                    <p>Owner feedback: {task.owner_feedback}</p>
                  )}
                  {task.executed_at && (
                    <p>Execution recorded {timestamp(task.executed_at)}</p>
                  )}
                </details>
                {decisionAllowed(task) &&
                  (selected?.id === task.id ? (
                    <div className="approval-preview">
                      <h4>Owner decision · {display(selected.action_type)}</h4>
                      <Evidence value={selected.payload} />
                      <p>
                        Approve authorizes this exact displayed request through
                        the existing backend pipeline. Refresh first if another
                        session has changed it.
                      </p>
                      <label htmlFor={`feedback-${task.id}`}>
                        Feedback for rejection (optional)
                      </label>
                      <textarea
                        id={`feedback-${task.id}`}
                        value={feedback}
                        maxLength={2000}
                        onChange={(e) => setFeedback(e.target.value)}
                        rows={2}
                      />
                      <div className="demo-actions">
                        <button
                          disabled={busy}
                          onClick={() =>
                            void run(
                              () =>
                                decideTask(
                                  business.id,
                                  task.id,
                                  "approve",
                                  "",
                                  selected.approval_fingerprint || "",
                                ),
                              "Approval processed. Read the saved result; approval does not guarantee a successful outcome.",
                            )
                          }
                        >
                          Approve and execute
                        </button>
                        {[
                          "budget_request",
                          "campaign_launch",
                          "recruitment_request",
                          "resource_request",
                          "dataset_launch",
                        ].includes(task.action_type) && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              void run(
                                () =>
                                  decideTask(
                                    business.id,
                                    task.id,
                                    "approve",
                                    "",
                                    selected.approval_fingerprint || "",
                                    true,
                                  ),
                                "Approved and queued. Follow progress in Jobs, deadlines, knowledge & MCP.",
                              )
                            }
                          >
                            Approve and queue
                          </button>
                        )}

                        <button
                          className="secondary"
                          disabled={busy}
                          onClick={() =>
                            void run(
                              () =>
                                decideTask(
                                  business.id,
                                  task.id,
                                  "reject",
                                  feedback,
                                  selected.approval_fingerprint || "",
                                ),
                              "Rejection recorded.",
                            )
                          }
                        >
                          Reject proposal
                        </button>
                        <button
                          className="secondary"
                          disabled={busy}
                          onClick={() => setSelected(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p>
                      <button
                        disabled={busy}
                        onClick={() => {
                          setSelected(task);
                          setFeedback("");
                        }}
                      >
                        Review owner decision
                      </button>
                    </p>
                  ))}
                {!decisionAllowed(task) &&
                  [
                    "pending_approval",
                    "awaiting_asset",
                    "needs_changes",
                  ].includes(task.status) && (
                    <p className="notice">
                      Resolve requested revisions before approval. External
                      publication and media actions require their dedicated
                      workflow.
                    </p>
                  )}
              </article>
            ))
          ) : (
            <p>
              No tasks in this department yet. Propose work or activate a CEO
              plan.
            </p>
          )}
        </section>
        <section className="card wide" id="reports">
          <h2>Department reports to the CEO</h2>
          <p>
            These are saved execution reports. Failed and denied outcomes remain
            visible alongside successful ones.
          </p>
          {data.reports.error ? (
            <p role="alert" className="error">
              {data.reports.error}
            </p>
          ) : (initialDepartment?data.reports.data.filter(r=>r.department===initialDepartment):data.reports.data).length ? (
            (initialDepartment?data.reports.data.filter(r=>r.department===initialDepartment):data.reports.data).map((report) => (
              <article className="work-item" key={report.report_id}>
                <h3>{report.objective}</h3>
                <p>
                  {display(report.department)} · {display(report.status)} · CEO
                  review {display(report.review_status)}
                </p>
                <small>
                  Task {report.task_id} · {timestamp(report.created_at)}
                </small>
                <details>
                  <summary>Recorded evidence and CEO assessment</summary>
                  <Evidence
                    value={{
                      result: report.result,
                      ceo_review: report.ceo_review,
                    }}
                  />
                </details>
              </article>
            ))
          ) : (
            <p>
              No department reports yet. The dataset laboratory shows its own
              five-department report inside the launch result.
            </p>
          )}
          <small>Latest 100 reports.</small>
        </section>
      </div>
      </BoardroomShell>
    </div>
  );
}
