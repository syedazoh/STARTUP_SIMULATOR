'use client';
import { useRef } from 'react';

const SECTIONS = [
  { id: 'overview', label: '1. Overview' },
  { id: 'getting-started', label: '2. Getting Started' },
  { id: 'executive-team', label: '3. Executive Team' },
  { id: 'interfaces', label: '4. Key Interfaces' },
  { id: 'appearance', label: '5. Appearance & Accessibility' },
  { id: 'faq', label: '6. Troubleshooting & FAQ' },
];

const ROLES = [
  {
    name: 'CEO',
    focus: 'Direction, planning & cross-department coordination',
    details:
      'Turns your business goals into structured multi-department plans, reviews department reports, and flags proposals that need owner sign-off. A CEO recommendation never bypasses your approval.',
  },
  {
    name: 'Finance',
    focus: 'Simulated ledger, budgets & runway constraints',
    details:
      'Tracks simulated inflows, expenses, available funds, and budget requests. All financial records are purely simulated — no real bank accounts or payment credentials are ever required.',
  },
  {
    name: 'Marketing',
    focus: 'Campaign strategy & downloadable post packs',
    details:
      'Plans organic campaigns, messaging drafts, and downloadable social post packs (.md, .json, .txt) you can review and publish manually. No live social account logins are connected.',
  },
  {
    name: 'HR',
    focus: 'People, hiring plans & team morale',
    details:
      'Evaluates headcount, role distribution, staffing proposals, and team readiness so every hiring decision fits your budget and goals. Legacy strategy records remain readable.',
  },
  {
    name: 'Operations & Support',
    focus: 'Capacity, execution tracking & grounded support answers',
    details:
      'Plans resource allocation, operational checklists, and fulfillment readiness. Support views cite authorized workspace documents or explicitly abstain when evidence is missing.',
  },
];

const FAQS = [
  {
    q: 'What is the difference between synthetic/demo data and live backend AI?',
    a: 'Cards labeled Preview or MOCK_DATA (such as landing page mini-HUDs or preview sparklines) run locally in your browser without changing workspace records. Real proposals, chat replies, and CEO plans call the configured FastAPI backend and Google Gemini API (GEMINI_API_KEY, default model gemini-3.5-flash-lite).',
  },
  {
    q: 'Does Startup Simulator spend real money or post to social media?',
    a: 'No. Budgets, revenues, and transactions are strictly simulated in MongoDB. Social media workflows generate downloadable ideas and post packs (.md, .json, .txt) for manual review so no external logins or banking credentials are needed.',
  },
  {
    q: 'Why did an AI request return "unavailable" or a fallback message?',
    a: 'Check GET http://127.0.0.1:8000/health — expect "mongo": "connected", "ai_configured": true, and "ai_provider": "gemini". If you changed docker/.env or backend/.env, recreate the backend container (with --env-file docker/.env) or restart Uvicorn. You can also run python ../scripts/check_ai.py from backend/.',
  },
  {
    q: 'How do I reset or restart a simulation?',
    a: 'In the Launch Laboratory (/demo) you can reset only the active synthetic dataset generation while keeping audit history. In the classic Command Center (:5173) you can start, pause, resume, or stop simulation runs directly from the simulation controls panel.',
  },
  {
    q: 'What is the difference between the Next.js app (port 3000) and the classic Vite app (port 5173)?',
    a: 'Both interfaces share the same FastAPI backend and MongoDB database. Port 3000 hosts the Executive Studio, Command Center, Automation & Knowledge, Launch Laboratory, and Seven-Role Analysis. Port 5173 retains the classic HQ dashboard, admin console, decision log, and memory inspector.',
  },
];

export default function QuickStart({ classic = false }) {
  const video = useRef(null);

  return (
    <article className="quick-start" aria-labelledby="guide-title">
      <header className="guide-header">
        <p className="guide-eyebrow">COMPLETE USER GUIDE</p>
        <h1 id="guide-title">Everything explained, in plain language.</h1>
        <p className="guide-lead">
          Learn how Startup Simulator turns your business direction into supervised AI proposals,
          collaborative boardroom handoffs, and traceable simulated results.
        </p>
        {classic && (
          <p className="guide-note">
            You are viewing this guide from the classic interface (port 5173). Both interfaces share
            the same backend, accounts, and owner-approval workflow.
          </p>
        )}
      </header>

      <nav className="guide-toc" aria-label="Guide sections">
        <strong className="guide-toc-title">On this page</strong>
        <div className="guide-toc-links">
          {SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`}>
              {s.label}
            </a>
          ))}
        </div>
      </nav>

      <div className="guide-sections">
        <section id="overview" className="guide-section">
          <h2>1. Overview &amp; How Startup Simulator Works</h2>
          <p>
            Startup Simulator is a human-in-the-loop multi-agent boardroom. You act as the founder
            and owner while five AI departments coordinate proposals around your business context.
          </p>
          <ol className="guide-loop">
            <li>
              <strong>Set direction</strong>
              <span>Create a workspace, define starting capital and team size, and give the CEO a clear goal.</span>
            </li>
            <li>
              <strong>AI executives propose</strong>
              <span>Departments analyze constraints and draft plans, budgets, campaigns, or staffing proposals.</span>
            </li>
            <li>
              <strong>Owner reviews &amp; approves</strong>
              <span>Inspect exact payloads, cost, and mode before choosing Approve, Request changes, or Reject.</span>
            </li>
            <li>
              <strong>Recorded results &amp; metrics</strong>
              <span>Approved simulation actions persist to MongoDB with audit trails, reports, and chart updates.</span>
            </li>
          </ol>
          <details
            onToggle={(event) => {
              if (!event.currentTarget.open) video.current?.pause();
            }}
          >
            <summary>Watch the 62-second captioned walkthrough video</summary>
            <video
              ref={video}
              controls
              playsInline
              preload="none"
              poster="/media/quick-start-poster.jpg"
              aria-label="Startup Simulator quick-start demo"
            >
              <source src="/media/quick-start.mp4" type="video/mp4" />
              <track
                kind="captions"
                src="/media/quick-start.vtt"
                srcLang="en"
                label="English"
                default
              />
              Your browser cannot play this video. Read the transcript below or{' '}
              <a href="/media/quick-start.mp4">download the demo</a>.
            </video>
            <p>
              Audio-free captioned recording using synthetic demonstration data. On mobile, rotate or
              use full screen for the clearest view.
            </p>
          </details>
          <details>
            <summary>Read the video transcript</summary>
            <p>
              Start by creating a business and entering your simulator starting values. Give the CEO
              a concrete goal and review the resulting assignments. Activate the plan only after
              inspecting it. Open the executive studio to see recorded work. Expand an exact action
              before approving it. Approval may execute that action, so check its mode and payload
              first. Watch the recorded handoff and refreshed task result, then return to the command
              center for history and reports. This demonstration uses a disposable local identity,
              synthetic tasks, and a simulated result.
            </p>
          </details>
        </section>

        <section id="getting-started" className="guide-section">
          <h2>2. Getting Started</h2>
          <div className="guide-card-grid">
            <div className="guide-card">
              <h3>Sign in or create an account</h3>
              <p>
                Open <strong>/login</strong> with your Startup Simulator email and password, or
                create a new account at <strong>/signup</strong> (includes a live password strength
                meter and email verification status screen at <strong>/verify-email</strong>).
              </p>
            </div>
            <div className="guide-card">
              <h3>Try the Demo or create your startup</h3>
              <p>
                From <strong>/workspace</strong>, launch the isolated synthetic demo to explore
                safely, or expand <strong>Create a business</strong> to start your own company with
                1-click presets (<strong>SaaS B2B</strong>, <strong>FinTech</strong>, or{' '}
                <strong>E-Commerce</strong>).
              </p>
            </div>
            <div className="guide-card">
              <h3>Configure business details &amp; switch companies</h3>
              <p>
                Add industry, starting simulated budget, customer baseline, and team breakdown so
                agents ground proposals in your numbers. Use the workspace selector to switch
                between businesses at any time — no separate account is needed per department.
              </p>
            </div>
          </div>
        </section>

        <section id="executive-team" className="guide-section">
          <h2>3. The Executive Team (AI Agents)</h2>
          <p>
            Each department has its own workspace containing proposals, task history, settings, and
            saved conversations. Work flows between roles through recorded backend handoffs.
          </p>
          <div className="guide-role-grid">
            {ROLES.map((role) => (
              <div className="guide-card" key={role.name}>
                <h3>{role.name}</h3>
                <p className="guide-role-focus">{role.focus}</p>
                <p>{role.details}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="interfaces" className="guide-section">
          <h2>4. Key Interfaces Explained</h2>
          <div className="guide-card-grid">
            <div className="guide-card">
              <h3>Command Center</h3>
              <p>
                Shows your 5-card Hero KPI strip (clearly distinguishing live simulated funds from{' '}
                <code>MOCK_DATA</code> preview cards), pinned Pending Approvals banner, workload
                donut &amp; bar charts, department filters, and recorded activity.
              </p>
            </div>
            <div className="guide-card">
              <h3>3D Boardroom &amp; 2D Timeline</h3>
              <p>
                Drag to orbit the 3D executive floor, click any executive to inspect tasks and
                recorded state, or run a clearly labeled synthetic handoff preview. On lower-powered
                devices, toggle to the <strong>2D Timeline</strong> fallback view or press{' '}
                <code>Escape</code> to exit immersive mode.
              </p>
            </div>
            <div className="guide-card">
              <h3>Approvals &amp; Human-in-the-Loop</h3>
              <p>
                AI recommendations are never self-executing authorizations. Every approval binds to
                a fingerprint of the displayed payload. Choose <strong>Approve</strong>,{' '}
                <strong>Request changes</strong> (with feedback), or <strong>Reject</strong>.
              </p>
            </div>
            <div className="guide-card">
              <h3>Automation, Knowledge &amp; Evidence</h3>
              <p>
                Queue background briefs and CEO drafts, manage versioned UTC deadlines, upload
                department-scoped <code>.txt</code>/<code>.md</code> knowledge documents for cited
                RAG retrieval, mint short-lived private MCP tokens, and inspect/export seven-role
                launch analysis evidence.
              </p>
            </div>
          </div>
        </section>

        <section id="appearance" className="guide-section">
          <h2>5. Light/Dark Mode &amp; Accessibility</h2>
          <p>
            Startup Simulator uses a unified frosted glassmorphism theme across every screen. Use
            the <strong>Light mode / Dark mode</strong> button in the top bar anytime — your
            choice saves in your browser and never alters business data.
          </p>
          <ul className="guide-list">
            <li>
              <strong>Light &amp; Dark mode:</strong> Flip between Dark and Light mode in one click.
              Every surface, button, link, badge, callout, and chart stays coordinated for WCAG AA
              readability.
            </li>
            <li>
              <strong>Reduced motion:</strong> Use the page motion button or your operating
              system&apos;s <code>prefers-reduced-motion</code> setting to pause decorative motion
              and 3D animations at any time.
            </li>
          </ul>
        </section>

        <section id="faq" className="guide-section">
          <h2>6. Troubleshooting &amp; FAQ</h2>
          <div className="guide-faq">
            {FAQS.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
          {!classic && (
            <div id="classic-interface" className="guide-card guide-classic-note">
              <h3>Using the classic workspace (port 5173)</h3>
              <p>
                Keep FastAPI and MongoDB running, then launch the classic Vite tools in a separate
                terminal when you need the legacy HQ dashboard, admin panel, decision log, or memory
                inspector:
              </p>
              <pre>
                cd frontend
                {'\n'}npm ci
                {'\n'}npm run dev
              </pre>
              <a href="http://localhost:5173" target="_blank" rel="noreferrer">
                Open classic interface (localhost:5173) →
              </a>
            </div>
          )}
        </section>
      </div>
    </article>
  );
}
