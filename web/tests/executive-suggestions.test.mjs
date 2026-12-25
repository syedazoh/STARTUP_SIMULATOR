import { test } from "node:test";
import assert from "node:assert/strict";
import { buildExecutiveSuggestions } from "../lib/executive-suggestions.ts";

const baseBusiness = {
  id: "biz-1",
  company_name: "Sprout Desk Kits",
  industry: "Eco desk accessories",
  starting_budget: 0,
  enabled_agents: ["ceo", "finance", "marketing", "hr", "operations"],
  workforce: {
    total_headcount: 5,
    positions: [
      { department: "Operations", role: "Packer", count: 2, employment_type: "full_time" },
      { department: "Engineering", role: "Designer", count: 1, employment_type: "full_time" },
    ],
  },
};

const baseWorkspace = {
  finances: {
    data: { available: 0, revenue: 0, expenses: 0, monthly_payroll_commitment: 6000 },
    error: "",
  },
  tasks: {
    data: [
      {
        id: "t1",
        business_id: "biz-1",
        agent: "operations",
        action_type: "resource_budget",
        status: "failed",
        source: "manual",
        payload: {},
        ceo_authorized: false,
        created_at: "2026-12-22T00:00:00Z",
      },
      {
        id: "t2",
        business_id: "biz-1",
        agent: "finance",
        action_type: "budget_request",
        status: "pending_approval",
        source: "manual",
        payload: {},
        ceo_authorized: true,
        created_at: "2026-12-22T00:00:00Z",
      },
    ],
    error: "",
  },
  agents: { data: [], error: "" },
  plans: { data: [], error: "" },
  reports: { data: [], error: "" },
  history: { data: [], error: "" },
  chat: { data: [], error: "" },
};

test("surfaces Finance capital, HR unassigned staff, Operations failed task, and CEO approval suggestions", () => {
  const suggestions = buildExecutiveSuggestions(baseBusiness, baseWorkspace);
  assert.ok(suggestions.length >= 4);
  assert.ok(suggestions.every((s) => s.simulationOnly === true));

  const fin = suggestions.find((s) => s.role === "finance");
  assert.ok(fin && fin.priority === "high");
  assert.match(fin.title, /simulated capital/i);
  assert.match(fin.evidence, /Available: 0/);

  const hr = suggestions.find((s) => s.role === "hr");
  assert.ok(hr);
  assert.match(hr.title, /2 unallocated team members/i);

  const ops = suggestions.find((s) => s.role === "operations");
  assert.ok(ops && ops.priority === "high");
  assert.match(ops.title, /1 stopped or failed task/i);

  const ceo = suggestions.find((s) => s.role === "ceo");
  assert.ok(ceo && ceo.priority === "high");
  assert.match(ceo.title, /1 proposal awaiting your decision/i);
});

test("never fabricates finance suggestions when financial snapshot is unavailable", () => {
  const noFinance = {
    ...baseWorkspace,
    finances: { data: null, error: "unavailable" },
  };
  const finOnly = buildExecutiveSuggestions(baseBusiness, noFinance, "finance");
  assert.equal(finOnly.length, 1);
  assert.equal(finOnly[0].id, "finance-steady-state");
  assert.doesNotMatch(finOnly[0].evidence, /Available:/);
});

test("recommends reinvestment when simulated balance is healthy", () => {
  const healthy = {
    ...baseWorkspace,
    finances: {
      data: { available: 50000, revenue: 18000, expenses: 8000, monthly_payroll_commitment: 4000 },
      error: "",
    },
    tasks: { data: [], error: "" },
  };
  const finOnly = buildExecutiveSuggestions(baseBusiness, healthy, "finance");
  assert.equal(finOnly[0].id, "fin-invest-surplus");
  assert.match(finOnly[0].title, /10,000/);
});
