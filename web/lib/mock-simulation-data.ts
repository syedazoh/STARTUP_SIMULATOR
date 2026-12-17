/**
 * Isolated preview/mock telemetry adapter.
 * Live FastAPI balances, tasks, and events always take precedence;
 * values here are explicitly labeled MOCK_DATA for UI preview metrics.
 */
export interface KpiPreviewMetric {
  id: string;
  label: string;
  delta: string;
  tone: "emerald" | "cyan" | "purple" | "amber" | "rose";
  sparkline: number[];
  source: "MOCK_DATA" | "LIVE_LEDGER";
}

export interface SimulationPreset {
  id: string;
  label: string;
  industry: string;
  startingBudget: number;
  goal: string;
}

export const MOCK_DATA = {
  kpiPreviews: [
    {
      id: "growth_rate",
      label: "Growth Rate (Preview)",
      value: "18.4%",
      delta: "+2.1% vs prior tick",
      tone: "emerald" as const,
      sparkline: [11, 13, 12.5, 14.8, 16.1, 17.2, 18.4],
      source: "MOCK_DATA" as const,
    },
    {
      id: "csat",
      label: "Customer Satisfaction (Preview)",
      value: "92.6%",
      delta: "+1.8% simulated",
      tone: "cyan" as const,
      sparkline: [86, 87, 89, 88.5, 90.2, 91.4, 92.6],
      source: "MOCK_DATA" as const,
    },
    {
      id: "market_share",
      label: "Market Share (Preview)",
      value: "11.3%",
      delta: "+0.6% share",
      tone: "purple" as const,
      sparkline: [8.2, 8.9, 9.1, 9.8, 10.2, 10.8, 11.3],
      source: "MOCK_DATA" as const,
    },
    {
      id: "profitability",
      label: "Profitability (Preview)",
      value: "24.1%",
      delta: "-0.4% margin",
      tone: "amber" as const,
      sparkline: [22, 23.5, 24.8, 25.1, 24.9, 24.5, 24.1],
      source: "MOCK_DATA" as const,
    },
  ],
  presets: [
    {
      id: "saas-b2b",
      label: "SaaS B2B",
      industry: "B2B Cloud Software",
      startingBudget: 75000,
      goal: "Launch self-serve onboarding and first 50 paying teams",
    },
    {
      id: "fintech",
      label: "FinTech",
      industry: "Financial Analytics",
      startingBudget: 120000,
      goal: "Validate compliance-ready reporting workspace (simulated)",
    },
    {
      id: "ecommerce",
      label: "E-Commerce",
      industry: "Direct-to-Consumer Retail",
      startingBudget: 50000,
      goal: "Launch flagship product bundle with organic social packs",
    },
  ] satisfies SimulationPreset[],
};
