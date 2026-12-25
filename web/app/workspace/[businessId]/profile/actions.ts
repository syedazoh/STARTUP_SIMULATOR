"use server";

import { backend } from "../../../../lib/backend";
import type { Business } from "../../../../lib/workspace-contracts";

export type BusinessProfileData = {
  business_id: string;
  brand: {
    voice_tone: string;
    mission_statement: string;
    target_audience: string;
    competitors: string[];
  };
  product: {
    description: string;
    pricing_model: string;
    price_points: number[];
  };
  marketing: {
    active_channels: string[];
    posting_frequency: string;
    content_dos: string[];
    content_donts: string[];
  };
  finance: {
    monthly_budget_cap: number;
    currency: string;
    spend_categories: string[];
  };
  operations: {
    support_hours: string;
    escalation_policy: string;
  };
  custom_context: Array<{
    label: string;
    text: string;
    uploaded_at: string;
  }>;
  updated_at: string;
};

export type FinanceAccount = {
  cash: number;
  reserved: number;
  available: number;
  revenue: number;
  expenses: number;
  monthly_payroll_commitment: number;
  version: number;
};

export type ProfileBundle = {
  business: Business;
  profile: BusinessProfileData;
  finances: FinanceAccount | null;
};

const splitList = (raw: FormDataEntryValue | null) =>
  String(raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const splitNumbers = (raw: FormDataEntryValue | null) =>
  splitList(raw)
    .map((s) => Number(s))
    .filter((n) => Number.isFinite(n) && n >= 0);

export async function readProfileBundle(businessId: string): Promise<ProfileBundle> {
  const encoded = encodeURIComponent(businessId);
  const [business, profile, finances] = await Promise.all([
    backend(`/api/businesses/${encoded}`),
    backend(`/api/businesses/${encoded}/profile`),
    backend(`/api/businesses/${encoded}/finances`).catch(() => null),
  ]);
  return { business, profile, finances };
}

export async function saveBusinessIdentity(
  businessId: string,
  form: FormData,
): Promise<{ ok: true; data: Business } | { ok: false; error: string }> {
  const company_name = String(form.get("company_name") || "").trim();
  const industry = String(form.get("industry") || "").trim();
  if (!company_name || !industry) {
    return { ok: false, error: "Company name and industry are required." };
  }
  try {
    const data = await backend(`/api/businesses/${encodeURIComponent(businessId)}`, {
      method: "PUT",
      body: JSON.stringify({ company_name, industry }),
    });
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not update company details." };
  }
}

export async function saveBusinessProfile(
  businessId: string,
  form: FormData,
): Promise<{ ok: true; data: BusinessProfileData } | { ok: false; error: string }> {
  const cap = Number(form.get("monthly_budget_cap") || 0);
  const payload = {
    brand: {
      voice_tone: String(form.get("voice_tone") || "").trim(),
      mission_statement: String(form.get("mission_statement") || "").trim(),
      target_audience: String(form.get("target_audience") || "").trim(),
      competitors: splitList(form.get("competitors")),
    },
    product: {
      description: String(form.get("product_description") || "").trim(),
      pricing_model: String(form.get("pricing_model") || "").trim(),
      price_points: splitNumbers(form.get("price_points")),
    },
    marketing: {
      active_channels: splitList(form.get("active_channels")),
      posting_frequency: String(form.get("posting_frequency") || "").trim(),
      content_dos: splitList(form.get("content_dos")),
      content_donts: splitList(form.get("content_donts")),
    },
    finance: {
      monthly_budget_cap: Number.isFinite(cap) && cap >= 0 ? cap : 0,
      currency: String(form.get("currency") || "USD").trim() || "USD",
      spend_categories: splitList(form.get("spend_categories")),
    },
    operations: {
      support_hours: String(form.get("support_hours") || "").trim(),
      escalation_policy: String(form.get("escalation_policy") || "").trim(),
    },
  };
  try {
    const data = await backend(`/api/businesses/${encodeURIComponent(businessId)}/profile`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save business profile." };
  }
}

export async function adjustSimulatedBudget(
  businessId: string,
  form: FormData,
): Promise<{ ok: true; data: FinanceAccount } | { ok: false; error: string }> {
  const amount = Number(form.get("amount") || 0);
  const direction = String(form.get("direction") || "add");
  const reason = String(form.get("reason") || "").trim();
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "Enter a positive amount to adjust." };
  }
  const delta = direction === "reduce" ? -amount : amount;
  try {
    const data = await backend(`/api/businesses/${encodeURIComponent(businessId)}/finances/adjust`, {
      method: "POST",
      body: JSON.stringify({ delta, reason: reason || "Owner simulated budget update" }),
    });
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not adjust simulated budget." };
  }
}

export async function addProfileNote(
  businessId: string,
  form: FormData,
): Promise<{ ok: true; data: BusinessProfileData } | { ok: false; error: string }> {
  const label = String(form.get("label") || "").trim();
  const text = String(form.get("text") || "").trim();
  if (!label || !text) {
    return { ok: false, error: "Enter both a note label and details." };
  }
  try {
    const data = await backend(`/api/businesses/${encodeURIComponent(businessId)}/profile/context`, {
      method: "POST",
      body: JSON.stringify({ label, text }),
    });
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not add context note." };
  }
}
