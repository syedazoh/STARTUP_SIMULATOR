"use client";

import React from "react";
import { GlassCard } from "./GlassPrimitives";

export function ExecutiveMetric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <GlassCard>
      <p className="autosim-metric-label">{label}</p>
      <p className="autosim-metric-value">{value}</p>
      {detail && <p className="autosim-metric-delta">{detail}</p>}
    </GlassCard>
  );
}

export function ActivityTimeline({
  items,
}: {
  items: Array<{
    id: string;
    actor: string;
    message: string;
    time: string;
  }>;
}) {
  if (!items.length) {
    return (
      <p style={{ margin: 0, fontSize: "13.5px", color: "var(--app-muted)" }}>
        No recorded activity yet. Propose a task or ask the CEO for a plan to
        populate the timeline.
      </p>
    );
  }
  return (
    <div className="autosim-timeline">
      {items.map((item) => (
        <div key={item.id} className="autosim-timeline-item">
          <span className="autosim-timeline-dot" aria-hidden="true" />
          <p>
            <span className="autosim-timeline-actor">{item.actor}</span>
            {item.message}
          </p>
          <span className="autosim-timeline-time">{item.time}</span>
        </div>
      ))}
    </div>
  );
}

export function CircularHealthDial({
  value,
  label = "Readiness",
}: {
  value: number;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  const r = 68;
  const circumference = 2 * Math.PI * r * 0.75;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="autosim-dial-wrap" aria-label={`${label}: ${clamped}%`}>
      <svg viewBox="0 0 180 180" className="autosim-dial-svg" aria-hidden="true">
        <circle
          cx="90"
          cy="90"
          r={r}
          fill="none"
          stroke="var(--app-line)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${2 * Math.PI * r}`}
        />
        <circle
          cx="90"
          cy="90"
          r={r}
          fill="none"
          stroke="var(--app-accent)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${2 * Math.PI * r}`}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="autosim-dial-center">
        <span>{label}</span>
        <strong>{clamped}%</strong>
      </div>
    </div>
  );
}
