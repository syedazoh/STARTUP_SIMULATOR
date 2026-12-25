import type { Business, Workspace } from "./workspace-contracts";

export type ReadinessSummary = {
  score: number;
  label: string;
  factors: string[];
};

/** Computes a truthful 0-100 workspace readiness score strictly from recorded backend state. */
export function computeWorkspaceReadiness(
  business: Business,
  data: Workspace,
): ReadinessSummary {
  let score = 20; // Base: authenticated business workspace exists
  const factors: string[] = [];

  const positions = business.workforce?.positions || [];
  if (positions.length > 0) {
    score += 20;
    factors.push("Team recorded");
  }

  const fin = data.finances.data;
  const available = Number(fin?.available);
  if (!data.finances.error && fin && Number.isFinite(available) && available > 0) {
    score += 25;
    factors.push("Funded ledger");
  }

  const tasks = data.tasks.data || [];
  const executed = tasks.filter((t) => t.status === "executed").length;
  const failed = tasks.filter((t) =>
    ["failed", "rejected", "cancelled"].includes(t.status),
  ).length;
  const pending = tasks.filter(
    (t) => t.status === "pending_approval" || t.status === "needs_changes",
  ).length;

  if (executed > 0) {
    score += 20;
    factors.push(`${executed} executed`);
  }
  if (pending === 0 && tasks.length > 0) {
    score += 10;
    factors.push("Approvals clear");
  }
  if (failed === 0 && tasks.length > 0) {
    score += 5;
  } else if (failed > 0) {
    score = Math.max(15, score - Math.min(15, failed * 5));
    factors.push(`${failed} stopped`);
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const label =
    clamped >= 80
      ? "Ready"
      : clamped >= 50
        ? "Active"
        : "Setup";
  return { score: clamped, label, factors };
}
