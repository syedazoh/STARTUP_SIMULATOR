"use client";
import { useState } from "react";
import {
  buildExecutiveSuggestions,
  type ExecutiveSuggestion,
} from "../lib/executive-suggestions";
import {
  labels,
  type Business,
  type Department,
  type Workspace,
} from "../lib/workspace-contracts";
import Icon from "./studio/icon";

export default function ExecutiveSuggestionsPanel({
  business,
  data,
  role,
}: {
  business: Business;
  data: Workspace;
  role?: Department;
}) {
  const [copiedId, setCopiedId] = useState<string>("");
  const suggestions: ExecutiveSuggestion[] = buildExecutiveSuggestions(
    business,
    data,
    role,
  );

  async function copyPrompt(item: ExecutiveSuggestion) {
    try {
      await navigator.clipboard.writeText(item.promptCopy);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((cur) => (cur === item.id ? "" : cur)), 2200);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  }

  return (
    <section
      className="card"
      aria-label={
        role ? `${labels[role]} recommendations` : "Recommended next steps"
      }
      style={{ margin: "28px 0" }}
    >
      <div style={{ marginBottom: "18px" }}>
        <h2 style={{ margin: "0 0 6px" }}>
          {role
            ? `Recommended actions for ${labels[role]}`
            : `Recommended next steps for ${business.company_name}`}
        </h2>
        <p style={{ margin: 0, fontSize: "14px" }}>
          Derived from your recorded ledger, team allocation, and task history.
          Nothing executes without your approval.
        </p>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: role
            ? "repeat(auto-fit, minmax(min(260px, 100%), 1fr))"
            : "repeat(auto-fit, minmax(min(280px, 100%), 1fr))",
          gap: "16px",
        }}
      >
        {suggestions.map((item) => (
          <article
            key={item.id}
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: "12px",
              padding: "18px",
              borderRadius: "14px",
              border: "1px solid var(--app-line)",
              background: "var(--app-subtle)",
            }}
          >
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                  marginBottom: "8px",
                }}
              >
                <strong
                  style={{
                    fontSize: "12px",
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                    color: "var(--app-accent)",
                  }}
                >
                  {labels[item.role]}
                </strong>
                {item.priority === "high" && (
                  <small style={{ fontWeight: 600, color: "var(--app-warn-ink)" }}>
                    Priority
                  </small>
                )}
              </div>
              <h3 style={{ margin: "0 0 6px", fontSize: "16px" }}>
                {item.title}
              </h3>
              <p style={{ margin: "0 0 8px", fontSize: "13.5px" }}>
                {item.rationale}
              </p>
              <small
                style={{
                  display: "block",
                  fontFamily: "var(--font-mono-stack)",
                  fontSize: "12px",
                }}
              >
                {item.evidence}
              </small>
            </div>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "8px",
                marginTop: "6px",
              }}
            >
              {!role && (
                <a
                  href={item.targetHref}
                  className="button secondary"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "13px",
                    padding: "8px 12px",
                    minHeight: "38px",
                  }}
                >
                  <span>{item.ctaLabel}</span>
                  <Icon name="arrow" size={15} />
                </a>
              )}
              <button
                type="button"
                className="secondary"
                style={{ fontSize: "13px", padding: "8px 12px", minHeight: "38px" }}
                onClick={() => void copyPrompt(item)}
              >
                {copiedId === item.id ? "Copied brief" : "Copy brief"}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
