/**
 * Isolated MOCK_DATA adapter for Vite Dashboard & Wizard presets.
 * Live FastAPI agent snapshots, tasks, and financial ledger always take precedence.
 */
export const MOCK_DATA = {
  kpiPreviews: [
    {
      id: 'growth_rate',
      label: 'GROWTH RATE (PREVIEW)',
      value: '18.4%',
      delta: '+2.1% simulated',
      tone: 'emerald',
      sparkline: [11, 13, 12.5, 14.8, 16.1, 17.2, 18.4],
    },
    {
      id: 'csat',
      label: 'CUSTOMER SATISFACTION (PREVIEW)',
      value: '92.6%',
      delta: '+1.8% simulated',
      tone: 'cyan',
      sparkline: [86, 87, 89, 88.5, 90.2, 91.4, 92.6],
    },
    {
      id: 'market_share',
      label: 'MARKET SHARE (PREVIEW)',
      value: '11.3%',
      delta: '+0.6% simulated',
      tone: 'purple',
      sparkline: [8.2, 8.9, 9.1, 9.8, 10.2, 10.8, 11.3],
    },
  ],
  presets: [
    {
      id: 'saas-b2b',
      label: 'SaaS B2B',
      industry: 'B2B Cloud Software',
      starting_budget: 75000,
      starting_customer_base: 400,
      starting_headcount: 12,
    },
    {
      id: 'fintech',
      label: 'FinTech',
      industry: 'Financial Analytics',
      starting_budget: 120000,
      starting_customer_base: 250,
      starting_headcount: 18,
    },
    {
      id: 'ecommerce',
      label: 'E-Commerce',
      industry: 'Direct-to-Consumer Retail',
      starting_budget: 50000,
      starting_customer_base: 1200,
      starting_headcount: 10,
    },
  ],
}
