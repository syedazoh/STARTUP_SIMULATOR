import { test } from "node:test";
import assert from "node:assert/strict";
import { computeWorkspaceReadiness } from "../lib/workspace-readiness.ts";

const baseBiz = {
  id: "b1",
  company_name: "Sprout Desk Kits",
  industry: "Desk kits",
  starting_budget: 0,
  enabled_agents: ["ceo", "finance", "marketing", "hr", "operations"],
  workforce: null,
};

const emptyData = {
  finances: { data: null, error: "" },
  tasks: { data: [], error: "" },
  agents: { data: [], error: "" },
  plans: { data: [], error: "" },
  reports: { data: [], error: "" },
  history: { data: [], error: "" },
  chat: { data: [], error: "" },
};

test("computes Setup readiness for a brand-new empty business", () => {
  const res = computeWorkspaceReadiness(baseBiz, emptyData);
  assert.equal(res.score, 20);
  assert.equal(res.label, "Setup");
});

test("computes 100% Ready score when team, funding, and clean executed tasks are recorded", () => {
  const biz = {
    ...baseBiz,
    workforce: {
      total_headcount: 5,
      positions: [{ department: "Operations", role: "Lead", count: 5, employment_type: "full_time" }],
    },
  };
  const data = {
    ...emptyData,
    finances: { data: { available: 25000, revenue: 5000, expenses: 2000, monthly_payroll_commitment: 4000 }, error: "" },
    tasks: {
      data: [{ id: "t1", business_id: "b1", agent: "finance", action_type: "budget_request", status: "executed", source: "manual", payload: {}, ceo_authorized: true, created_at: "2026-12-24T00:00:00Z" }],
      error: "",
    },
  };
  const res = computeWorkspaceReadiness(biz, data);
  assert.equal(res.score, 100);
  assert.equal(res.label, "Ready");
  assert.ok(res.factors.includes("Funded ledger"));
  assert.ok(res.factors.includes("1 executed"));
});

test("reduces readiness when failed tasks exist", () => {
  const data = {
    ...emptyData,
    finances: { data: { available: 10000, revenue: 0, expenses: 0, monthly_payroll_commitment: 0 }, error: "" },
    tasks: {
      data: [{ id: "t1", business_id: "b1", agent: "operations", action_type: "resource_budget", status: "failed", source: "manual", payload: {}, ceo_authorized: false, created_at: "2026-12-24T00:00:00Z" }],
      error: "",
    },
  };
  const res = computeWorkspaceReadiness(baseBiz, data);
  assert.ok(res.score < 60);
  assert.ok(res.factors.includes("1 stopped"));
});
