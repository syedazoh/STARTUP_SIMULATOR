"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AGENTS,
  humanize,
  isPending,
  taskPhase,
  observedChanges,
  previewTransfers,
  agentId,
} from "../../../frontend/src/studio/model.mjs";
import { decisionAllowed } from "../../lib/workspace-contracts";
import {
  resolveMessage,
  observedMessages,
  decisionEvents,
} from "../../../frontend/src/components/boardroom/eventRoutes";
import {
  loadStudio,
  decideStudioTask,
} from "../../app/workspace/[businessId]/boardroom/actions";
import Recommendations from "../recommendations";
import AgentConversation from "../agent-conversation";
import Scene from "./scene";
import Icon from "./icon";
import {
  HoldToConfirmButton,
  MagneticButton,
  OriginMenu,
  SearchExpand,
  SkeletonHandoff,
  usePillGlide,
} from "../../../frontend/src/appearance/TactileUI";
import type { Snapshot, Task, Transfer } from "./types";

const time = (value?: string) => {
  if (!value || Number.isNaN(Date.parse(value))) return "Recorded";
  return (
    new Date(value).toLocaleTimeString("en-GB", {
      timeZone: "UTC",
      hour: "2-digit",
      minute: "2-digit",
    }) + " UTC"
  );
};
const initials: Record<string, string> = {
  ceo: "CX",
  finance: "FN",
  marketing: "MK",
  hr: "HR",
  strategy: "ST",
  operations: "OP",
};
export default function Studio({
  businessId,
  name,
  initial,
}: {
  businessId: string;
  name: string;
  initial: Snapshot;
}) {
  const [snapshot, setSnapshot] = useState(initial),
    [selected, setSelected] = useState("ceo"),
    [preview, setPreview] = useState(false),
    [transfer, setTransfer] = useState<Transfer | null>(null),
    [previewTransfer, setPreviewTransfer] = useState<Transfer | null>(null);
  const [busy, setBusy] = useState(""),
    [feedback, setFeedback] = useState(""),
    [refreshing, setRefreshing] = useState(false);
  const previous = useRef<Map<string, Task> | null>(
    initial.tasksReady ? new Map(initial.tasks.map((t) => [t.id, t])) : null,
  );
  const seenEvents = useRef(new Set(initial.events.map((e) => e.event_id))),
    eventsInitialized = useRef(
      !initial.errors.some((e) => e.startsWith("Activity")),
    );
  const [soloMode, setSoloMode] = useState(false);
  const [viewMode, setViewMode] = useState<"3d" | "timeline">("3d");
  const [activityQuery, setActivityQuery] = useState("");
  const { containerRef: viewToggleRef, pill: viewPill } = usePillGlide(viewMode);
  const focusAgent = soloMode ? selected : null;
  const previousDecisions = useRef<Set<string> | null>(initial.decisionsReady ? new Set(decisionEvents(initial.decisions || []).map((e: {event_id: string})=>e.event_id)) : null);
  const previewing = useRef(preview);
  previewing.current = preview;
  const queue = useRef<Transfer[]>([]),
    mounted = useRef(true),
    requesting = useRef(false),
    latest = useRef(initial);
  const refresh = useCallback(async () => {
    if (requesting.current) return;
    requesting.current = true;
    setRefreshing(true);
    try {
      const next = await loadStudio(businessId);
      if (!mounted.current) return;
      if (next.tasksReady) {
        // CEO assignments come from durable directed events; don't animate twice.
        queue.current.push(
          ...observedChanges(previous.current, next.tasks).filter(
            (change: Transfer) => change.label !== "Task assigned",
          ),
        );
        previous.current = new Map(next.tasks.map((t) => [t.id, t]));
      }
      if (!next.errors.some((e) => e.startsWith("Activity"))) {
        if (eventsInitialized.current) {
          queue.current.push(
            ...observedMessages(seenEvents.current, next.events),
          );
        }
        seenEvents.current = new Set(next.events.map((e) => e.event_id));
        eventsInitialized.current = true;
      }
      if (next.decisionsReady) {
        const rows = decisionEvents(next.decisions || []);
        queue.current.push(...observedMessages(previousDecisions.current, rows));
        previousDecisions.current = new Set(rows.map((e: {event_id: string}) => e.event_id));
      }
      queue.current = queue.current.slice(-32);
      const merged = {
        ...next,
        decisions: next.decisionsReady ? next.decisions : latest.current.decisions,
        tasks: next.tasksReady ? next.tasks : latest.current.tasks,
        statuses: next.errors.some((e) => e.startsWith("Agent"))
          ? latest.current.statuses
          : next.statuses,
        events: next.errors.some((e) => e.startsWith("Activity"))
          ? latest.current.events
          : next.events,
      };
      latest.current = merged;
      setSnapshot(merged);
    } catch {
      if (mounted.current)
        setSnapshot({
          ...latest.current,
          errors: [
            "The workspace could not refresh. Check your connection and retry.",
          ],
        });
    } finally {
      requesting.current = false;
      if (mounted.current) setRefreshing(false);
    }
  }, [businessId]);
  useEffect(() => {
    mounted.current = true;
    const interval = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 5000);
    return () => {
      mounted.current = false;
      clearInterval(interval);
    };
  }, [refresh]);
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.hidden || previewing.current) return;
      const next = queue.current.shift();
      if (next) setTransfer(next);
    }, 4200);
    return () => clearInterval(interval);
  }, []);
  useEffect(() => {
    if (!preview) {
      setPreviewTransfer(null);
      return;
    }
    let index = 0;
    const transfers = previewTransfers();
    setPreviewTransfer(transfers[index] as Transfer);
    const interval = setInterval(() => {
      if (document.hidden) return;
      index = (index + 1) % transfers.length;
      setPreviewTransfer(transfers[index] as Transfer);
    }, 4200);
    return () => clearInterval(interval);
  }, [preview]);
  async function decide(task: Task, decision: "approve" | "reject") {
    setBusy(task.id);
    setFeedback("");
    try {
      const result = await decideStudioTask(
        businessId,
        task.id,
        decision,
        task.approval_fingerprint || "",
      );
      if (!result.ok) {
        setFeedback(result.error);
        return;
      }
      setFeedback(
        decision === "approve"
          ? "Decision saved. The backend result is shown below."
          : "Task rejected.",
      );
      await refresh();
    } finally {
      setBusy("");
    }
  }
  const agent = AGENTS.find((a) => a.id === selected) || AGENTS[0];
  const approvals = snapshot.tasks.filter(
      (task) => isPending(task) && decisionAllowed(task),
    ),
    working = snapshot.tasks.filter((t) =>
      ["queued", "executing", "approved"].includes(t.status),
    );
  const completed = snapshot.tasks.filter((t) =>
    ["executed", "verified_complete"].includes(t.status),
  );
  const selectedTasks = snapshot.tasks.filter(
    (t) => agentId(t.agent) === selected,
  );
  const activeTransfer = preview ? previewTransfer : transfer;
  const activity = preview
    ? previewTransfers()
        .slice(0, 3)
        .map((t) => ({
          id: t.id,
          title: t.title,
          route: `${humanize(t.sender)} → ${humanize(t.receiver)}`,
          time: "Visual preview",
        }))
    : [...snapshot.events, ...decisionEvents(snapshot.decisions || []), ...snapshot.tasks.map(t => ({event_id:`task:${t.id}:${t.status}`,event_type:t.status,source:t.agent,timestamp:t.updated_at || t.created_at,data:{message:`${t.objective || t.action_type} · ${taskPhase(t)}`}}))]
        .filter(e => { const route = resolveMessage(e); return !focusAgent || route?.sender === focusAgent || route?.receiver === focusAgent || agentId(e.source) === focusAgent; })
        .sort((a,b)=>(Date.parse(a.timestamp || "")||0)-(Date.parse(b.timestamp || "")||0))
        .slice(-20)
        .reverse()
        .map((e) => {
          const route = resolveMessage(e);
          return {
            id: e.event_id,
            title: typeof e.data?.message === "string" ? e.data.message : typeof e.data?.title === "string" ? e.data.title : humanize(e.event_type),
            route: route
              ? `${humanize(route.sender)} → ${humanize(route.receiver)}`
              : humanize(e.source || "System"),
            time: time(e.timestamp),
          };
        });
  return (
    <div className="studio-root">
      <aside className="studio-sidebar" aria-label="Workspace navigation">
        <a className="studio-wordmark" href="/workspace">
          <span>
            <Icon name="studio" size={23} />
          </span>
          <strong>
            AutoSim<span>Executive Studio</span>
          </strong>
        </a>
        <a className="studio-business" href="/workspace">
          <span>{name.slice(0, 1).toUpperCase()}</span>
          <div>
            <strong>{name}</strong>
            <small>Business workspace</small>
          </div>
          <Icon name="chevron" size={15} />
        </a>
        <nav className="studio-primary-nav">
          <a
            className="active"
            href={`/workspace/${businessId}/boardroom`}
            aria-current="page"
          >
            <Icon name="cube" />
            Executive studio
          </a>
          <a href={`/workspace/${businessId}`}>
            <Icon name="grid" />
            Command center
          </a>
          <a href={`/workspace/${businessId}/automation`}>
            <Icon name="signal" />
            Schedules &amp; Docs
          </a>
          <a href={`/workspace/${businessId}/demo`}>
            <Icon name="grid" />
            Practice Launch
          </a>
          <a href="/workspace">
            <Icon name="back" />
            All businesses
          </a>
        </nav>
        <div className="studio-team-heading">
          <h2>Your executive team</h2>
          <span>5 roles</span>
        </div>
        <nav className="studio-team-nav" aria-label="Select department">
          {AGENTS.map((a) => (
            <button
              key={a.id}
              aria-pressed={selected === a.id}
              onClick={() => setSelected(a.id)}
            >
              <span
                className="studio-avatar-small has-portrait"
                style={{ "--agent-color": a.color } as React.CSSProperties}
              >
                <img src={a.avatar} alt="" className="studio-avatar-img" />
              </span>
              <span>
                <strong>{a.label}</strong>
                <small>{a.role}</small>
              </span>
              <i
                className={
                  snapshot.statuses[a.id] ? "status-dot" : "status-dot offline"
                }
              />
            </button>
          ))}
        </nav>
        <nav className="studio-workspace-links" aria-label="Agent working spaces">{AGENTS.map(a=><a key={a.id} href={`/workspace/${encodeURIComponent(businessId)}/agents/${a.id}`}>{a.label} workspace <Icon name="chevron" size={14}/></a>)}</nav>
        <div className="studio-sidebar-footer">
          <Icon name="signal" size={17} />
          <div>
            <strong>
              {snapshot.errors.length
                ? "Connection needs attention"
                : "Business-scoped workspace"}
            </strong>
            <small>Approvals stay in your hands.</small>
          </div>
        </div>
      </aside>
      <div className="studio-content">
        <header className="studio-header">
          <div>
            <a href="/workspace">Workspace</a>
            <Icon name="chevron" size={13} />
            <span>Executive studio</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <OriginMenu label="Quick jump ▾" triggerClassName="studio-owner">
              <a href={`/workspace/${businessId}`} role="menuitem">Command center</a>
              <a href={`/workspace/${businessId}/automation`} role="menuitem">Schedules &amp; Docs</a>
              <a href={`/workspace/${businessId}/demo`} role="menuitem">Practice Launch</a>
              <a href="/getting-started" role="menuitem">User Guide</a>
              <a href="/workspace" role="menuitem">All businesses</a>
            </OriginMenu>
            <a className="studio-owner" href="/workspace">
              <span>Y</span>Owner workspace
            </a>
          </div>
        </header>
        <main className="studio-main">
          <div className="studio-page-title">
            <div>
              <h1>
                Your team. <span>In motion.</span>
              </h1>
              <p>
                A shared floor for ideas, decisions and the work between them.
              </p>
            </div>
            <MagneticButton
              className="studio-primary-button"
              href={`/workspace/${businessId}/demo`}
            >
              <Icon name="play" size={16} />
              Start a Practice Launch
              <Icon name="arrow" size={17} />
            </MagneticButton>
          </div>
          <div className="studio-status-strip">
            <span
              className={`studio-live-label ${preview ? "is-preview" : ""}`}
            >
              <i className="status-dot" />
              {preview
                ? "Team walkthrough · practice"
                : snapshot.errors.length
                  ? "Reconnecting..."
                  : "Executive team ready"}
            </span>
            <span>
              {preview
                ? "Watch how your departments collaborate. Nothing is saved or spent."
                : "Updates automatically every 5 seconds."}
            </span>
            <button
              onClick={() => void refresh()}
              disabled={refreshing}
              aria-label="Refresh workspace"
            >
              <Icon name="refresh" size={14} />
              {refreshing ? "Refreshing" : "Refresh"}
            </button>
          </div>
          {snapshot.errors.length > 0 && (
            <p className="studio-error" role="alert">
              {snapshot.errors.join(" ")} Last available records remain visible.{" "}
              <button onClick={() => void refresh()}>Retry connection</button>
            </p>
          )}
          <div className="studio-workspace-grid">
            <div className="studio-floor-column">
              <div className="studio-floor-heading">
                <h2>The executive floor</h2>
                <div className="studio-floor-actions">
                  <div className="studio-view-toggle ux-pill-track" ref={viewToggleRef} role="group" aria-label="Boardroom view mode">
                    {viewPill.visible && (
                      <span
                        className="ux-pill-indicator"
                        aria-hidden="true"
                        style={{
                          width: viewPill.width,
                          height: viewPill.height,
                          transform: `translate3d(${viewPill.left}px,${viewPill.top}px,0)`,
                        }}
                      />
                    )}
                    <button
                      type="button"
                      aria-pressed={viewMode === "3d"}
                      onClick={() => setViewMode("3d")}
                    >
                      3D Boardroom
                    </button>
                    <button
                      type="button"
                      aria-pressed={viewMode === "timeline"}
                      onClick={() => setViewMode("timeline")}
                    >
                      2D Timeline
                    </button>
                  </div>
                  <button
                    className={
                      preview ? "preview-button active" : "preview-button"
                    }
                    onClick={() => setPreview(!preview)}
                  >
                    <Icon name={preview ? "play" : "pause"} size={14} />
                    {preview ? "Stop walkthrough" : "Watch team collaborate"}
                  </button>
                </div>
              </div>
              {viewMode === "3d" ? (
                <Scene
                  focusAgent={focusAgent}
                  selected={selected}
                  onSelect={setSelected}
                  transfer={activeTransfer}
                />
              ) : (
                <section className="studio-timeline-fallback" aria-label="Collaboration timeline view">
                  <div className="studio-timeline-nodes">
                    {AGENTS.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        aria-pressed={selected === a.id}
                        onClick={() => setSelected(a.id)}
                        className={selected === a.id ? "active" : ""}
                      >
                        <span style={{ background: a.color }} />
                        <strong>{a.label}</strong>
                        <small>{a.role}</small>
                      </button>
                    ))}
                  </div>
                  <div className="studio-timeline-events">
                    {activity.length === 0 ? (
                      <p className="studio-timeline-empty">No inter-agent handoffs recorded yet. Trigger a CEO plan or preview a handoff.</p>
                    ) : (
                      activity.slice(0, 8).map((item) => (
                        <article key={item.id} className="studio-timeline-item">
                          <span className="studio-timeline-route">{item.route}</span>
                          <p>{item.title}</p>
                          <time>{item.time}</time>
                        </article>
                      ))
                    )}
                  </div>
                </section>
              )}
              <div className="studio-roster">
                {AGENTS.map((a) => (
                  <button
                    key={a.id}
                    aria-pressed={selected === a.id}
                    onClick={() => setSelected(a.id)}
                  >
                    <span className="roster-mark has-portrait" style={{ "--agent-color": a.color } as React.CSSProperties}>
                      <img src={a.avatar} alt="" className="studio-avatar-img" />
                    </span>
                    <strong>{a.label}</strong>
                    <small>
                      {snapshot.statuses[a.id]
                        ? "Active"
                        : "Standby"}
                    </small>
                  </button>
                ))}
              </div>
              <section className="studio-selected">
                <div
                  className="selected-avatar has-portrait"
                  style={
                    { "--agent-color": agent.color } as React.CSSProperties
                  }
                >
                  <img src={agent.avatar} alt={`${agent.label} portrait`} className="studio-avatar-img" />
                </div>
                <div>
                  <h2>
                    {agent.label}
                    <span>{agent.role}</span>
                  </h2>
                  <p>
                    {selectedTasks.length
                      ? `${selectedTasks.length} active proposal${selectedTasks.length === 1 ? "" : "s"}`
                      : "No active proposals yet"}
                  </p>
                </div>
                <span className="selected-state">
                  {snapshot.statuses[selected]
                    ? "Ready"
                    : "Connecting..."}
                </span>
              </section>
              <p><a className="studio-agent-open" href={`/workspace/${encodeURIComponent(businessId)}/agents/${selected}`}>Open {agent.label} working space <Icon name="chevron" size={14}/></a></p>
              <div className="studio-state-details">
                <details>
                  <summary>
                    Inspect {agent.label} tasks and state{" "}
                    <Icon name="chevron" size={14} />
                  </summary>
                  <div className="studio-inspection">
                    {selectedTasks.slice(0, 8).map((t) => (
                      <p key={t.id}>
                        <strong>
                          {t.objective || humanize(t.action_type)}
                        </strong>
                        <span>{taskPhase(t)}</span>
                      </p>
                    ))}
                    <dl>
                      {Object.entries(snapshot.statuses[selected] || {})
                        .filter(([, v]) =>
                          ["string", "number", "boolean"].includes(typeof v),
                        )
                        .slice(0, 8)
                        .map(([key, value]) => (
                          <div key={key}>
                            <dt>{humanize(key)}</dt>
                            <dd>{String(value)}</dd>
                          </div>
                        ))}
                    </dl>
                    {!snapshot.statuses[selected] && (
                      <p>
                        Agent state is not available. Refresh after checking the
                        backend.
                      </p>
                    )}
                  </div>
                </details>
              </div>
            </div>
            <aside className="studio-work-column">
              <section className="studio-attention">
                <div>
                  <Icon name="clock" size={20} />
                  <span>Your attention</span>
                  <strong>{approvals.length}</strong>
                </div>
                <h2>You have the final say.</h2>
                <p>
                  {approvals.length
                    ? `${approvals.length} loaded task${approvals.length === 1 ? " is" : "s are"} waiting for your decision.`
                    : "Nothing waiting for approval in this snapshot."}
                </p>
                <span>Inspect the exact action before approving.</span>
              </section>
              <section className="studio-task-section">
                <div className="studio-section-title">
                  <h2>{preview ? "Illustrative handoff" : "Approval inbox"}</h2>
                  <span>
                    {preview ? "Preview" : `${approvals.length} pending`}
                  </span>
                </div>
                {preview ? (
                  <div className="studio-preview-task">
                    <span className="task-badge">Synthetic visual preview</span>
                    <h3>{previewTransfer?.title || "Preparing handoff"}</h3>
                    <p>
                      {humanize(previewTransfer?.sender || "ceo")}
                      <Icon name="arrow" size={14} />
                      {humanize(previewTransfer?.receiver || "marketing")}
                    </p>
                    <strong>{previewTransfer?.label}</strong>
                    <small>
                      This animation never sends, accepts or executes a real
                      task.
                    </small>
                  </div>
                ) : approvals.length === 0 ? (
                  <div className="studio-inbox-empty">
                    <Icon name="check" size={27} />
                    <strong>All clear for now.</strong>
                    <p>
                      Tasks needing a decision will appear here. You can explore
                      the handoff preview while your team is idle.
                    </p>
                  </div>
                ) : (
                  <div className="studio-approval-list">
                    {approvals.slice(0, 8).map((task) => (
                      <article key={task.id} className="studio-task">
                        <div>
                          <span className="task-badge">
                            {task.mode === "simulation"
                              ? "Simulation"
                              : "Approval required"}
                          </span>
                          <small>{humanize(task.agent)}</small>
                        </div>
                        <h3>{task.objective || humanize(task.action_type)}</h3>
                        <p>{taskPhase(task)}</p>
                        <details>
                          <summary>
                            Review exact action{" "}
                            <Icon name="chevron" size={14} />
                          </summary>
                          <dl>
                            <div>
                              <dt>Action</dt>
                              <dd>{humanize(task.action_type)}</dd>
                            </div>
                            <div>
                              <dt>Task</dt>
                              <dd>{task.id}</dd>
                            </div>
                            {task.approval_expires_at && (
                              <div>
                                <dt>Expires</dt>
                                <dd>
                                  {new Date(
                                    task.approval_expires_at,
                                  ).toLocaleString()}
                                </dd>
                              </div>
                            )}
                          </dl>
                          <pre>{JSON.stringify(task.payload, null, 2)}</pre>
                          <p className="studio-action-warning">
                            {task.mode === "simulation"
                              ? "This is a synthetic simulation."
                              : "Approval may execute this action immediately through the existing task pipeline."}
                          </p>
                          <div className="studio-task-actions">
                            <HoldToConfirmButton
                              disabled={!!busy}
                              label="Hold to reject"
                              holdingLabel="Keep holding…"
                              confirmedLabel="Rejecting…"
                              onConfirm={() => void decide(task, "reject")}
                            />
                            <button
                              className="ux-progress-btn"
                              data-pending={busy === task.id ? "true" : "false"}
                              disabled={!!busy}
                              onClick={() => void decide(task, "approve")}
                            >
                              {busy === task.id ? (
                                <span className="ux-progress-spinner" aria-hidden="true" />
                              ) : (
                                <Icon name="check" size={15} />
                              )}
                              {busy === task.id ? "Saving…" : "Approve action"}
                            </button>
                          </div>
                        </details>
                      </article>
                    ))}
                  </div>
                )}
                {feedback && (
                  <p role="status" className="studio-feedback">
                    {feedback}
                  </p>
                )}
              </section>
              <div className="studio-task-totals">
                <div>
                  <span>Working / queued</span>
                  <strong>{working.length}</strong>
                </div>
                <div>
                  <span>Executed / verified</span>
                  <strong>{completed.length}</strong>
                </div>
                <small>Counts reflect the latest 200 loaded tasks.</small>
              </div>
            </aside>
          </div>
          <details><summary>Earlier saved recommendation records</summary><Recommendations businessId={businessId} boardroom/></details>
          <AgentConversation key={businessId+selected} businessId={businessId} role={agentId(selected)||"ceo"}/>
          <section className="studio-activity">
            <div className="studio-section-title">
              <h2>Across the floor</h2>
          <div className="room-filters"><button onClick={() => setSoloMode(false)} aria-pressed={!focusAgent}>All events</button><button onClick={() => setSoloMode(true)} aria-pressed={!!focusAgent}>{AGENTS.find(a => a.id === selected)?.label} only</button></div>
              <SearchExpand
                value={activityQuery}
                onChange={setActivityQuery}
                placeholder="Filter activity…"
                ariaLabel="Filter recorded activity"
              />
              <span>{preview ? "Synthetic preview" : "Recorded activity"}</span>
            </div>
            <SkeletonHandoff loading={refreshing && activity.length === 0} rows={3}>
            {activity.filter((a) => !activityQuery.trim() || `${a.title} ${a.route}`.toLowerCase().includes(activityQuery.trim().toLowerCase())).length ? (
              <div className="studio-activity-list">
                {activity.filter((a) => !activityQuery.trim() || `${a.title} ${a.route}`.toLowerCase().includes(activityQuery.trim().toLowerCase())).map((a) => (
                  <article key={a.id}>
                    <span className="activity-icon">
                      <Icon name="arrow" size={16} />
                    </span>
                    <div>
                      <strong>{a.title}</strong>
                      <p>{a.route}</p>
                    </div>
                    <time>{a.time}</time>
                  </article>
                ))}
              </div>
            ) : (
              <p className="studio-no-events">
                No events recorded yet. Task state and approvals are shown
                above; activity will appear when the backend records it.
              </p>
            )}
            </SkeletonHandoff>
          </section>
          <footer className="studio-footer">
            <span>Five departments. One shared direction.</span>
            <span suppressHydrationWarning>Last refresh {time(snapshot.updatedAt)}</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
