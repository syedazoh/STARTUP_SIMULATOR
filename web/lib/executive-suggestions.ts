import type {
  Business,
  Department,
  Workspace,
} from "./workspace-contracts";

const departments: readonly Department[] = [
  "ceo",
  "finance",
  "marketing",
  "operations",
  "hr",
];
const labels: Record<Department, string> = {
  ceo: "CEO",
  finance: "Finance",
  marketing: "Marketing",
  operations: "Operations",
  hr: "HR",
  strategy: "Strategy (legacy)",
};

export type SuggestionPriority = "high" | "medium" | "opportunity";

export type ExecutiveSuggestion = {
  id: string;
  role: Department;
  priority: SuggestionPriority;
  title: string;
  rationale: string;
  evidence: string;
  ctaLabel: string;
  targetHref: string;
  promptCopy: string;
  simulationOnly: true;
};

const fmt = (n: number) =>
  new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(
    Math.round(n),
  );

function priorityRank(p: SuggestionPriority): number {
  return p === "high" ? 0 : p === "medium" ? 1 : 2;
}

export function buildExecutiveSuggestions(
  business: Business,
  data: Workspace,
  filterRole?: Department,
): ExecutiveSuggestion[] {
  const bid = encodeURIComponent(business.id);
  const items: ExecutiveSuggestion[] = [];
  const tasks = data.tasks.data || [];
  const finance = data.finances.data;
  const available = Number(finance?.available);
  const revenue = Number(finance?.revenue);
  const expenses = Number(finance?.expenses);
  const payroll = Number(finance?.monthly_payroll_commitment ?? 0);
  const hasFinance =
    !data.finances.error &&
    Boolean(finance) &&
    [available, revenue, expenses, payroll].every(Number.isFinite);

  const pendingApprovals = tasks.filter(
    (t) => t.status === "pending_approval" || t.status === "needs_changes",
  );
  const failedTasks = tasks.filter((t) =>
    ["failed", "rejected", "cancelled"].includes(t.status),
  );
  const taskCounts: Record<string, number> = Object.fromEntries(
    departments.map((d) => [d, tasks.filter((t) => t.agent === d).length]),
  );

  // --- FINANCE SUGGESTIONS ---
  if (hasFinance) {
    if (available <= 0) {
      const targetTopUp = Math.max(25000, Math.round(Math.max(payroll, 5000) * 6));
      items.push({
        id: "fin-zero-funds",
        role: "finance",
        priority: "high",
        title: `Add ~${fmt(targetTopUp)} in simulated capital to unlock execution`,
        rationale:
          "Available simulated funds are currently 0, so budget-bearing proposals from Marketing, HR, or Operations cannot execute until capital or revenue is recorded.",
        evidence: `Available: ${fmt(available)} · Monthly payroll: ${fmt(payroll)}`,
        ctaLabel: "Open Finance workspace",
        targetHref: `/workspace/${bid}/agents/finance`,
        promptCopy: `Recommend a simulated capital allocation of ${fmt(targetTopUp)} units to cover 6 months of operations and priority department proposals for ${business.company_name}.`,
        simulationOnly: true,
      });
    } else if (payroll > 0 && available / payroll < 3) {
      const runway = (available / payroll).toFixed(1);
      const bufferNeeded = Math.round(payroll * 6 - available);
      items.push({
        id: "fin-low-runway",
        role: "finance",
        priority: "high",
        title: `Runway is ${runway} months — raise ~${fmt(bufferNeeded)} or trim burn`,
        rationale:
          "Simulated available funds cover fewer than 3 months of recorded payroll commitment. Either allocate additional simulated funding or reduce discretionary expenses.",
        evidence: `Available: ${fmt(available)} · Monthly payroll: ${fmt(payroll)} · Expenses: ${fmt(expenses)}`,
        ctaLabel: "Review Finance ledger",
        targetHref: `/workspace/${bid}/agents/finance`,
        promptCopy: `Our simulated runway is ${runway} months (${fmt(available)} available vs ${fmt(payroll)}/mo payroll). Propose a concrete cost-trimming and funding plan to reach 6+ months runway.`,
        simulationOnly: true,
      });
    } else if (expenses > revenue && expenses > 0) {
      const gap = expenses - revenue;
      items.push({
        id: "fin-expense-gap",
        role: "finance",
        priority: "medium",
        title: `Expenses exceed revenue by ${fmt(gap)} — review unit economics`,
        rationale:
          "Recorded simulated expenses are higher than recorded revenue. Ask Finance to audit recurring spend and model break-even revenue targets.",
        evidence: `Revenue: ${fmt(revenue)} · Expenses: ${fmt(expenses)} · Available: ${fmt(available)}`,
        ctaLabel: "Audit spend with Finance",
        targetHref: `/workspace/${bid}/agents/finance`,
        promptCopy: `Recorded expenses (${fmt(expenses)}) exceed revenue (${fmt(revenue)}) by ${fmt(gap)}. Recommend which expenses to optimize and what revenue milestone reaches break-even.`,
        simulationOnly: true,
      });
    } else if (available >= 15000) {
      const investAmt = Math.round(available * 0.2);
      items.push({
        id: "fin-invest-surplus",
        role: "finance",
        priority: "opportunity",
        title: `Reinvest ~${fmt(investAmt)} (20% of available funds) into growth`,
        rationale:
          "Your simulated balance is healthy. Allocating a bounded 20% growth tranche to Marketing or Operations can accelerate simulated customer acquisition while keeping an 80% reserve.",
        evidence: `Available: ${fmt(available)} · Revenue: ${fmt(revenue)} · Expenses: ${fmt(expenses)}`,
        ctaLabel: "Plan allocation in Finance",
        targetHref: `/workspace/${bid}/agents/finance`,
        promptCopy: `With ${fmt(available)} in available simulated funds, draft a safe 20% (${fmt(investAmt)}) reinvestment split across Marketing acquisition and Operations capacity.`,
        simulationOnly: true,
      });
    }
  }

  // --- HR SUGGESTIONS ---
  const workforce = business.workforce;
  const positions = workforce?.positions || [];
  const assignedCount = positions.reduce((sum, p) => sum + (Number(p.count) || 0), 0);
  const totalHeadcount = Number(workforce?.total_headcount ?? business.starting_headcount ?? 0);
  const unassigned = Math.max(0, totalHeadcount - assignedCount);

  if (!workforce || positions.length === 0) {
    items.push({
      id: "hr-setup-team",
      role: "hr",
      priority: "medium",
      title: "Record your human team breakdown to ground hiring advice",
      rationale:
        "No department role breakdown is saved yet. Recording who is in Operations, Engineering, Marketing, or Finance helps HR recommend targeted hires.",
      evidence: `Reported headcount: ${totalHeadcount} · Assigned roles: 0`,
      ctaLabel: "Configure Team setup",
      targetHref: `/workspace/${bid}#team-setup`,
      promptCopy: `Propose an initial 5-person human team structure for ${business.company_name} (${business.industry}) with full-time and part-time roles.`,
      simulationOnly: true,
    });
  } else {
    if (unassigned > 0) {
      items.push({
        id: "hr-unassigned",
        role: "hr",
        priority: "medium",
        title: `Assign ${unassigned} unallocated team member${unassigned === 1 ? "" : "s"} to active departments`,
        rationale:
          "You have human headcount marked 'Not assigned yet'. Placing them into Marketing, Operations, or Engineering clarifies delivery capacity.",
        evidence: `${assignedCount} assigned · ${unassigned} not assigned yet · ${totalHeadcount} total`,
        ctaLabel: "Open HR workspace",
        targetHref: `/workspace/${bid}/agents/hr`,
        promptCopy: `We have ${unassigned} unassigned team member(s) out of ${totalHeadcount}. Recommend which department roles should absorb them first based on our current workload.`,
        simulationOnly: true,
      });
    }
    const busyZeroStaff = (["marketing", "operations", "finance"] as const).find((dept) => {
      const deptTasks = taskCounts[dept] || 0;
      const deptStaff = positions
        .filter((p) => p.department.toLowerCase() === dept)
        .reduce((s, p) => s + (Number(p.count) || 0), 0);
      return deptTasks > 0 && deptStaff === 0;
    });
    if (busyZeroStaff) {
      items.push({
        id: `hr-hire-${busyZeroStaff}`,
        role: "hr",
        priority: "opportunity",
        title: `Consider hiring 1 ${labels[busyZeroStaff]} specialist to cover active workload`,
        rationale: `${labels[busyZeroStaff]} has ${taskCounts[busyZeroStaff]} recorded task(s) but 0 human staff listed in your team breakdown. A dedicated hire can remove execution bottlenecks.`,
        evidence: `${labels[busyZeroStaff]} tasks: ${taskCounts[busyZeroStaff]} · Listed ${labels[busyZeroStaff]} staff: 0`,
        ctaLabel: "Plan hire with HR",
        targetHref: `/workspace/${bid}/agents/hr`,
        promptCopy: `Draft a simulated hiring plan for 1 ${labels[busyZeroStaff]} role to support our ${taskCounts[busyZeroStaff]} active ${labels[busyZeroStaff]} tasks, including estimated monthly payroll impact.`,
        simulationOnly: true,
      });
    } else if (taskCounts.hr === 0) {
      items.push({
        id: "hr-capacity-check",
        role: "hr",
        priority: "opportunity",
        title: "Run a workforce capacity & hiring readiness check",
        rationale: `HR has no recorded plans yet for your ${totalHeadcount}-person team. Ask HR to identify the next high-leverage hire as ${business.company_name} scales.`,
        evidence: `Team size: ${totalHeadcount} across ${positions.length} role group(s) · HR tasks: 0`,
        ctaLabel: "Open HR workspace",
        targetHref: `/workspace/${bid}/agents/hr`,
        promptCopy: `Review our current ${totalHeadcount}-person team breakdown and recommend the next 1–2 hires needed as ${business.company_name} grows in ${business.industry}.`,
        simulationOnly: true,
      });
    }
  }

  // --- MARKETING SUGGESTIONS ---
  if (taskCounts.marketing === 0) {
    items.push({
      id: "mkt-first-pack",
      role: "marketing",
      priority: "opportunity",
      title: "Generate a downloadable launch post pack & campaign visual",
      rationale:
        "Marketing has no recorded campaigns yet. Draft a ready-to-publish post pack and generate a downloadable PNG visual you can upload manually — no social login needed.",
      evidence: `Marketing tasks: 0 · Industry: ${business.industry}`,
      ctaLabel: "Open Marketing studio",
      targetHref: `/workspace/${bid}/agents/marketing`,
      promptCopy: `Create a 3-idea organic launch campaign and downloadable post pack for ${business.company_name} targeting customers in ${business.industry}.`,
      simulationOnly: true,
    });
  } else if (hasFinance && available >= 5000 && revenue === 0) {
    const campaignCap = Math.min(2500, Math.round(available * 0.1));
    items.push({
      id: "mkt-conversion-push",
      role: "marketing",
      priority: "medium",
      title: `Launch a conversion campaign (capped at ~${fmt(campaignCap)}) to drive initial revenue`,
      rationale:
        "You have active marketing drafts and available simulated funds, but recorded revenue is still 0. Propose a focused acquisition push with measurable conversion goals.",
      evidence: `Recorded revenue: ${fmt(revenue)} · Available funds: ${fmt(available)} · Marketing tasks: ${taskCounts.marketing}`,
      ctaLabel: "Draft campaign in Marketing",
      targetHref: `/workspace/${bid}/agents/marketing`,
      promptCopy: `Propose a focused customer-acquisition campaign capped at ${fmt(campaignCap)} simulated units plus a matching downloadable visual to generate our first recorded sales.`,
      simulationOnly: true,
    });
  }

  // --- OPERATIONS SUGGESTIONS ---
  if (failedTasks.length > 0) {
    items.push({
      id: "ops-failed-tasks",
      role: "operations",
      priority: "high",
      title: `Resolve ${failedTasks.length} stopped or failed task${failedTasks.length === 1 ? "" : "s"}`,
      rationale:
        "One or more recorded assignments did not complete. Review failure reasons (such as budget limits or missing prerequisites) and re-scope or retry cleanly.",
      evidence: `Stopped / failed tasks: ${failedTasks.length} of ${tasks.length} loaded`,
      ctaLabel: "Inspect Operations tasks",
      targetHref: `/workspace/${bid}/agents/operations`,
      promptCopy: `Review our ${failedTasks.length} failed/stopped task(s), identify the operational bottleneck, and propose a reliable execution sequence.`,
      simulationOnly: true,
    });
  } else if (taskCounts.operations === 0) {
    items.push({
      id: "ops-capacity-plan",
      role: "operations",
      priority: "opportunity",
      title: "Establish delivery milestones and operational capacity limits",
      rationale:
        "Operations has no recorded tasks yet. Define fulfillment capacity, tooling costs, and key deadlines so launches scale smoothly.",
      evidence: `Operations tasks: 0 · Total loaded tasks: ${tasks.length}`,
      ctaLabel: "Open Operations workspace",
      targetHref: `/workspace/${bid}/agents/operations`,
      promptCopy: `Create an operational readiness checklist and delivery capacity plan for ${business.company_name} in ${business.industry}.`,
      simulationOnly: true,
    });
  }

  // --- CEO SUGGESTIONS ---
  if (pendingApprovals.length > 0) {
    items.push({
      id: "ceo-pending-approvals",
      role: "ceo",
      priority: "high",
      title: `Review ${pendingApprovals.length} proposal${pendingApprovals.length === 1 ? "" : "s"} awaiting your decision`,
      rationale:
        "Proposals stay paused until you explicitly Approve, Request changes, or Reject them. Clearing the queue keeps departments moving.",
      evidence: `Awaiting owner review: ${pendingApprovals.length}`,
      ctaLabel: "Review approvals",
      targetHref: `/workspace/${bid}#tasks`,
      promptCopy: `Summarize the ${pendingApprovals.length} pending proposal(s), their financial trade-offs, and recommend which to approve first.`,
      simulationOnly: true,
    });
  }

  const idleDepts = (["finance", "marketing", "hr", "operations"] as const).filter(
    (d) => taskCounts[d] === 0,
  );
  if (idleDepts.length >= 2) {
    const names = idleDepts.map((d) => labels[d]).join(", ");
    items.push({
      id: "ceo-coordinate-idle",
      role: "ceo",
      priority: "medium",
      title: `Coordinate a company-wide plan covering ${names}`,
      rationale: `${idleDepts.length} departments currently have 0 recorded assignments. Giving the CEO a unified goal delegates concrete work across every executive simultaneously.`,
      evidence: `Idle departments: ${names} · Loaded tasks: ${tasks.length}`,
      ctaLabel: "Create CEO goal plan",
      targetHref: `/workspace/${bid}/agents/ceo`,
      promptCopy: `Create a coordinated 30-day growth plan for ${business.company_name} that assigns clear tasks to Finance, Marketing, HR, and Operations.`,
      simulationOnly: true,
    });
  }

  const sorted = items.sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority));
  if (filterRole) {
    const roleMatches = sorted.filter((item) => item.role === filterRole);
    if (roleMatches.length > 0) return roleMatches;
    return [
      {
        id: `${filterRole}-steady-state`,
        role: filterRole,
        priority: "opportunity",
        title: `${labels[filterRole]} is caught up — set the next milestone`,
        rationale: `All current ${labels[filterRole]} indicators look balanced. Ask ${labels[filterRole]} to model a new scenario or review cross-department trade-offs.`,
        evidence: `${labels[filterRole]} tasks: ${taskCounts[filterRole] || 0} · Loaded tasks: ${tasks.length}`,
        ctaLabel: `Message ${labels[filterRole]}`,
        targetHref: `/workspace/${bid}/agents/${filterRole}`,
        promptCopy: `Review our latest recorded state for ${business.company_name} and recommend the top 2 next actions for ${labels[filterRole]}.`,
        simulationOnly: true,
      },
    ];
  }
  return sorted.slice(0, 6);
}
