'use client';
import { useEffect, useState } from 'react';

export function LivingStartupLoop({ motion }) {
  const nodes = [
    { x: 90, label: '01 IDEA' },
    { x: 340, label: '02 BUILD MVP' },
    { x: 610, label: '03 BURN CASH' },
    { x: 880, label: '04 LAUNCH' },
    { x: 1140, label: '05 SCALE' },
  ];
  return (
    <div className="living-loop-bg" aria-hidden="true" data-motion={motion ? 'on' : 'off'}>
      <div className="living-loop-grid" />
      <svg className="living-loop-svg" viewBox="0 0 1240 160" fill="none">
        <path
          d="M 90 78 C 190 36, 240 116, 340 78 S 490 38, 610 78 S 760 118, 880 78 S 1020 40, 1140 78"
          stroke="rgba(164, 125, 235, 0.22)"
          strokeWidth="1.5"
        />
        <path
          className="living-loop-pulse"
          d="M 90 78 C 190 36, 240 116, 340 78 S 490 38, 610 78 S 760 118, 880 78 S 1020 40, 1140 78"
          stroke="rgba(6, 182, 212, 0.72)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {nodes.map((node) => (
          <g key={node.label} transform={`translate(${node.x}, 78)`}>
            <rect x="-46" y="-16" width="92" height="32" rx="8" className="living-loop-node" />
            <text x="0" y="4" textAnchor="middle" className="living-loop-label">
              {node.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function PlayableHeroHud() {
  const [cash, setCash] = useState(120);
  const [users, setUsers] = useState(140);
  const [morale, setMorale] = useState(88);
  const [series, setSeries] = useState([18, 22, 25, 29, 34, 38, 42]);
  const [toast, setToast] = useState('');

  function hireEngineer() {
    setCash((c) => Math.max(8, c - 8));
    setMorale((m) => Math.min(100, m + 4));
    setSeries((s) => [...s.slice(-6), Math.min(96, s[s.length - 1] + 9)]);
    setToast('Senior Engineer hired (-$8k/mo). Build velocity +25%.');
  }

  function launchProductHunt() {
    setCash((c) => Math.max(4, c - 3));
    setUsers((u) => u + 420);
    setMorale((m) => Math.min(100, m + 6));
    setSeries((s) => [...s.slice(-6), Math.min(98, s[s.length - 1] + 18)]);
    setToast('+420 users! Server sweating — Finance watching burn rate.');
  }

  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = max - min || 1;
  const pts = series
    .map((v, i) => `${((i / Math.max(1, series.length - 1)) * 130).toFixed(1)},${(28 - ((v - min) / span) * 24).toFixed(1)}`)
    .join(' ');

  return (
    <section className="playable-hud" aria-label="Interactive startup preview HUD">
      <div className="playable-hud-header">
        <span className="playable-hud-badge">
          <i /> LIVE COMPANY HUD
        </span>
        <span>Interactive preview · synthetic</span>
      </div>
      <div className="playable-hud-metrics">
        <div className="playable-hud-stat">
          <span>Cash</span>
          <strong>${cash}k</strong>
        </div>
        <div className="playable-hud-stat">
          <span>Users</span>
          <strong>{users.toLocaleString()}</strong>
        </div>
        <div className="playable-hud-stat">
          <span>Morale</span>
          <strong>{morale}%</strong>
        </div>
      </div>
      <div className="playable-hud-chart">
        <svg width="130" height="32" viewBox="0 0 130 32" aria-hidden="true">
          <polyline
            fill="none"
            stroke="var(--app-ok-ink, #10b981)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={pts}
          />
        </svg>
        <div className="playable-hud-actions">
          <button type="button" className="playable-hud-btn" onClick={hireEngineer}>
            Hire Engineer (-$8k/mo)
          </button>
          <button type="button" className="playable-hud-btn" onClick={launchProductHunt}>
            Launch on Product Hunt
          </button>
        </div>
      </div>
      {toast && (
        <div className="playable-hud-toast" role="status">
          {toast}
        </div>
      )}
    </section>
  );
}

const CANDIDATES = [
  { name: '10x Systems Dev', note: 'Ships 3 features/day · demands cold brew & zero meetings' },
  { name: 'Growth PM', note: 'Optimizes funnel · +18% activation, asks for analytics budget' },
  { name: 'Scrappy Intern', note: 'Low burn · occasionally deploys directly to prod on Fridays' },
];

const INCIDENTS = [
  { text: 'Competitor copied your pricing page', tag: 'STRATEGY' },
  { text: 'Viral social thread (+180 signups)', tag: '+TRAFFIC' },
  { text: 'Enterprise lead requested SOC2 audit', tag: 'OPS' },
];

export function InteractiveBentoGrid() {
  const [candIdx, setCandIdx] = useState(0);
  const [runwayPct, setRunwayPct] = useState(58);
  const [tickerOffset, setTickerOffset] = useState(0);

  function handleSpotlight(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
  }

  const candidate = CANDIDATES[candIdx];

  return (
    <section className="bento-mechanics" id="mechanics" aria-labelledby="bento-mechanics-title">
      <div className="bento-header">
        <span>MECHANICS IN MINIATURE</span>
        <h2 id="bento-mechanics-title">Test the simulation loop before signing in.</h2>
        <p>Every department balances trade-offs across hiring, runway, and live market shifts.</p>
      </div>
      <div className="bento-grid">
        <article className="bento-card" onMouseMove={handleSpotlight}>
          <div>
            <span className="bento-card-kicker">01 · HR &amp; HIRING</span>
            <h3>Candidate pipeline</h3>
          </div>
          <div className="bento-candidate">
            <strong>{candidate.name}</strong>
            <small>{candidate.note}</small>
          </div>
          <button
            type="button"
            className="playable-hud-btn"
            onClick={() => setCandIdx((i) => (i + 1) % CANDIDATES.length)}
          >
            Cycle candidate ({candIdx + 1}/{CANDIDATES.length})
          </button>
        </article>

        <article className="bento-card" onMouseMove={handleSpotlight}>
          <div>
            <span className="bento-card-kicker">02 · FINANCE &amp; RUNWAY</span>
            <h3>{runwayPct}% Runway remaining</h3>
          </div>
          <div className="bento-gauge-track" aria-label={`Runway gauge ${runwayPct}%`}>
            <div className="bento-gauge-fill" style={{ width: `${runwayPct}%` }} />
          </div>
          <div className="playable-hud-actions">
            <button
              type="button"
              className="playable-hud-btn"
              onClick={() => setRunwayPct((r) => Math.min(100, r + 28))}
            >
              Raise Seed (+Runway)
            </button>
            <button
              type="button"
              className="playable-hud-btn"
              onClick={() => setRunwayPct((r) => Math.max(12, r - 15))}
            >
              Simulate Burn
            </button>
          </div>
        </article>

        <article className="bento-card" onMouseMove={handleSpotlight}>
          <div>
            <span className="bento-card-kicker">03 · MARKET EVENTS</span>
            <h3>Live incident ticker</h3>
          </div>
          <div className="bento-ticker-list">
            {INCIDENTS.map((item, idx) => {
              const shifted = INCIDENTS[(idx + tickerOffset) % INCIDENTS.length];
              return (
                <div key={shifted.text} className="bento-ticker-item">
                  <em>{shifted.text}</em>
                  <span>{shifted.tag}</span>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            className="playable-hud-btn"
            onClick={() => setTickerOffset((o) => (o + 1) % INCIDENTS.length)}
          >
            Next market tick
          </button>
        </article>
      </div>
    </section>
  );
}

const CURVE_STAGES = [
  { month: 2, label: 'Month 2: -$12k (Ramen Phase)' },
  { month: 6, label: 'Month 6: First 100 Paid Teams' },
  { month: 9, label: 'Month 9: Ramen Profitable' },
  { month: 14, label: 'Month 14: $2.4M ARR Run-rate' },
  { month: 18, label: 'Month 18: $10M Series A!' },
];

export function EndgameDivider() {
  const [progress, setProgress] = useState(0.62);

  function handleMove(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
    setProgress(ratio);
  }

  const idx = Math.min(CURVE_STAGES.length - 1, Math.floor(progress * CURVE_STAGES.length));
  const stage = CURVE_STAGES[idx];
  const scrubberX = Math.round(progress * 1160) + 20;

  return (
    <div className="endgame-divider" id="endgame-footer">
      <div
        className="endgame-scrubber-box"
        onMouseMove={handleMove}
        aria-label="Interactive startup revenue curve scrubber"
      >
        <div className="endgame-scrubber-badge">
          <span>TRAJECTORY SCRUBBER</span>
          <strong>{stage.label}</strong>
        </div>
        <svg width="100%" height="68" viewBox="0 0 1200 68" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="ux-light-curve" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#a34054" />
              <stop offset="55%" stopColor="#ed9e59" />
              <stop offset="100%" stopColor="#fbf4f2" />
            </linearGradient>
          </defs>
          <path
            d="M 20 58 Q 360 56, 620 44 T 1180 10"
            fill="none"
            stroke="url(#ux-light-curve)"
            strokeWidth="3.2"
            style={{ filter: 'drop-shadow(0 0 8px rgba(237, 158, 89, 0.65))' }}
          />
          <line
            x1={scrubberX}
            y1="4"
            x2={scrubberX}
            y2="66"
            stroke="var(--app-accent, #e6d6ba)"
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
        </svg>
      </div>
    </div>
  );
}

export function EndgameOutcomeControl({ signupHref }) {
  const [outcome, setOutcome] = useState('ipo');
  return (
    <div className="endgame-outcome-panel">
      <div className="endgame-outcome-controls" role="group" aria-label="Simulate your outcome">
        <button
          type="button"
          className="endgame-outcome-btn ipo ux-toggle-squash"
          aria-pressed={outcome === 'ipo'}
          onClick={() => setOutcome('ipo')}
        >
          IPO Exit
        </button>
        <button
          type="button"
          className="endgame-outcome-btn pivot ux-toggle-squash"
          aria-pressed={outcome === 'pivot'}
          onClick={() => setOutcome('pivot')}
        >
          Crash &amp; Pivot
        </button>
      </div>
      <div className={`endgame-outcome-banner ${outcome}`} role="status">
        {outcome === 'ipo'
          ? 'Valuation: $1.2B — Founder Retired (Synthetic Endgame Preview)'
          : 'Out of runway! Pivoting to AI-powered water bottles...'}
      </div>
      <div className="endgame-telemetry-bar">
        <span>
          <strong>● ENGINE: READY</strong> | AVG SURVIVAL RATE: 14% | CURRENT META: AI WRAPPER
        </span>
        <a href={signupHref}>ENTER SIMULATION ↗</a>
      </div>
    </div>
  );
}

export function StageIndicatorRail() {
  const [active, setActive] = useState('launch-title');
  useEffect(() => {
    const ids = ['launch-title', 'mechanics', 'demo', 'endgame-footer'];
    const onScroll = () => {
      let current = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.45) {
          current = id;
        }
      }
      setActive(current);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const stages = [
    { id: 'launch-title', label: '01. Garage' },
    { id: 'mechanics', label: '02. Seed Round' },
    { id: 'demo', label: '03. Hypergrowth' },
    { id: 'endgame-footer', label: '04. Exit' },
  ];

  return (
    <nav className="stage-rail" aria-label="Startup lifecycle stages">
      {stages.map((s) => (
        <a
          key={s.id}
          href={`#${s.id}`}
          aria-current={active === s.id ? 'true' : undefined}
        >
          {s.label}
        </a>
      ))}
    </nav>
  );
}
