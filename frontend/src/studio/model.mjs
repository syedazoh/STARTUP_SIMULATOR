// Business state is authoritative. The renderer never changes approval or task state.
export const AGENTS = [
  {
    id: "ceo",
    label: "CEO",
    role: "Company Leader",
    color: "#7667f8",
    avatar: "/agents/ceo.jpg",
    position: [0, 0, -2.5],
  },
  {
    id: "finance",
    label: "Finance",
    role: "Money & Budgets",
    color: "#35d0c2",
    avatar: "/agents/finance.jpg",
    position: [-3.15, 0, -0.5],
  },
  {
    id: "marketing",
    label: "Marketing",
    role: "Growth & Campaigns",
    color: "#e98275",
    avatar: "/agents/marketing.jpg",
    position: [3.15, 0, -0.5],
  },
  {
    id: "hr",
    label: "HR",
    role: "People & Hiring",
    color: "#63a9ef",
    avatar: "/agents/hr.jpg",
    position: [-2.45, 0, 1.9],
  },
  {
    id: "operations",
    label: "Operations",
    role: "Daily Operations",
    color: "#f2b866",
    avatar: "/agents/operations.jpg",
    position: [2.45, 0, 1.9],
  },
];
const LEGACY_STRATEGY = {id:"strategy",label:"Strategy",role:"Legacy analysis records",color:"#e7c99b",avatar:"/agents/ceo.jpg",position:[0,0,-2.5]};
const ALL_AGENTS = [...AGENTS, LEGACY_STRATEGY];
export const humanize = (value) =>
  String(value || "unknown")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
export const agentId = (value) => {
  if (typeof value !== "string") return null;
  return (
    ALL_AGENTS.find(
      (a) =>
        value === a.id ||
        new RegExp(
          `^${a.id}_(agent|[0-9]+|[a-f0-9]{24}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$`,
        ).test(value),
    )?.id || null
  );
};
const NEEDS_APPROVAL = new Set(["pending_approval", "needs_changes"]);
export const isPending = (task) => NEEDS_APPROVAL.has(task.status);
export function taskPhase(task) {
  if (isPending(task)) return "Needs your approval";
  return (
    {
      pending_ceo_review: "CEO review",
      approved: "Approved",
      auto_approved: "Policy approved",
      queued: "Queued",
      executing: "Working",
      executed: "Executed",
      verified_complete: "Verified complete",
      rejected: "Rejected",
      failed: "Failed",
      blocked: "Blocked",
      cancelled: "Cancelled",
    }[task.status] || humanize(task.status)
  );
}
export function taskTransfer(task, previous) {
  const receiver = agentId(task.agent);
  if (!receiver || !task.id || previous?.status === task.status) return null;
  const base = {
    id: `task:${task.id}:${task.status}`,
    taskId: task.id,
    title: task.objective || humanize(task.action_type),
    status: task.status,
    source: "backend",
  };
  if (!previous && task.source === "ceo" && task.plan_id && receiver !== "ceo")
    return { ...base, sender: "ceo", receiver, label: "Task assigned" };
  if (task.status === "needs_changes" && previous)
    return {...base, sender: "owner", receiver, label: "Owner requested changes"};
  if (previous?.status === "pending_ceo_review" && ["approved", "auto_approved"].includes(task.status) && task.ceo_authorized)
    return {...base, sender: "ceo", receiver, label: "CEO reviewed"};
  if (isPending(task))
    return {
      ...base,
      sender: receiver,
      receiver: "owner",
      label: "Approval requested",
    };
  if (task.status === "pending_ceo_review")
    return {
      ...base,
      sender: receiver,
      receiver: "ceo",
      label: "Review requested",
    };
  if (
    ["approved", "executing", "executed", "verified_complete"].includes(
      task.status,
    ) &&
    previous &&
    isPending(previous)
  )
    return {
      ...base,
      sender: "owner",
      receiver,
      label: task.status === "approved" ? "Owner approved" : taskPhase(task),
    };
  if (task.status === "rejected" && previous && isPending(previous))
    return { ...base, sender: "owner", receiver, label: "Owner rejected" };
  return null;
}
export function observedChanges(previous, tasks) {
  // First successful snapshot is a baseline, including an empty snapshot.
  if (previous === null) return [];
  return tasks
    .flatMap((task) => {
      const result = taskTransfer(task, previous.get(task.id));
      return result && result.sender !== result.receiver ? [result] : [];
    })
    .slice(-32);
}
// One illustrative launch meeting: each executive both sends and receives work.
export function previewTransfers() {
  return [
    ["ceo", "finance", "Task assigned", "Review department budget"],
    [
      "finance",
      "marketing",
      "Budget review",
      "Share the campaign budget limits",
    ],
    ["marketing", "hr", "Staffing request", "Check launch support headcount"],
    [
      "hr",
      "operations",
      "Hiring handoff",
      "Share onboarding timeline assumptions",
    ],
    ["operations", "finance", "Cost review", "Review delivery resource costs"],
    [
      "finance",
      "ceo",
      "Review requested",
      "Present the proposed launch budget",
    ],
    [
      "ceo",
      "owner",
      "Approval requested",
      "Review the illustrative launch proposal",
    ],
    [
      "owner",
      "ceo",
      "Illustrative approval",
      "Preview only — no action authorized",
    ],
    ["ceo", "marketing", "Task assigned", "Prepare the launch campaign"],
    [
      "marketing",
      "operations",
      "Delivery handoff",
      "Coordinate the launch schedule",
    ],
    ["operations", "hr", "Readiness update", "Confirm launch staffing coverage"],
    ["hr", "ceo", "People update", "Share the team readiness brief"],
  ].map(([sender, receiver, label, title], i) => ({
    id: `preview-${i + 1}`,
    sender,
    receiver,
    label,
    title,
    status:
      sender === "owner"
        ? "approved"
        : receiver === "owner"
          ? "pending_approval"
          : "illustrative",
    source: "visual preview",
  }));
}

// These describe the visual exchange, never an inferred backend acceptance.
export function collaborationRoles(transfer, stage) {
  const name = (id) =>
    ALL_AGENTS.find((a) => a.id === id)?.label || (id === "owner" ? "Owner" : id);
  return (transfer && [transfer.sender,transfer.receiver].includes("hr") ? ALL_AGENTS : AGENTS).map((agent) => {
    const sending = transfer?.sender === agent.id;
    const receiving = transfer?.receiver === agent.id;
    return {
      ...agent,
      direction: sending ? "sending" : receiving ? "receiving" : "idle",
      activity: sending
        ? `${stage === "arrived" ? "Sent to" : "Sending to"} ${name(transfer.receiver)}`
        : receiving
          ? `${stage === "arrived" ? "Visual arrived from" : "Receiving from"} ${name(transfer.sender)}`
          : "No active transfer",
    };
  });
}

// Keep projected controls apart without per-frame DOM measurements.
export function layoutLabels(positions, width, height) {
  const placed = [];
  const result = {};
  const entries = Object.entries(positions)
    .filter(([id]) => id !== "owner")
    .sort((a, b) => a[1][1] - b[1][1]);
  if (positions.owner) entries.push(["owner", positions.owner]);
  for (const [id, point] of entries) {
    const label = ALL_AGENTS.find((a) => a.id === id)?.label || "Approval desk";
    const w = id === "owner" ? 90 : Math.max(48, label.length * 8 + 28),
      h = id === "owner" ? (width < 550 ? 26 : 42) : 36;
    const x = Math.max(w / 2 + 8, Math.min(width - w / 2 - 8, point[0]));
    const initial = point[1] - (id === "owner" ? 25 : 0);
    let y = Math.max(70, Math.min(height - h / 2 - 12, initial));
    for (const offset of [0, -38, 38, -76, 76, -114, 114, -152, 152]) {
      const candidate = Math.max(
        70,
        Math.min(height - h / 2 - 12, initial + offset),
      );
      if (
        !placed.some(
          (b) =>
            Math.abs(x - b.x) < (w + b.w) / 2 + 7 &&
            Math.abs(candidate - b.y) < (h + b.h) / 2 + 7,
        )
      ) {
        y = candidate;
        break;
      }
    }
    placed.push({ x, y, w, h });
    result[id] = [x, y];
  }
  return result;
}
