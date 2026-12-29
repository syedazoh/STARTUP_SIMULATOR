/**
 * Record the current AutoSim Sunset Plum glassmorphism interface end-to-end
 * against a disposable localhost fixture and output:
 *   - quick-start.webm (ready for ffmpeg H.264 packaging)
 *   - quick-start-poster.jpg (1280x720 crisp current UI hero/command-center frame)
 *   - quick-start.vtt (synchronized WebVTT captions)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..', '..');
const WEB_DIR = path.join(ROOT, 'web');
const OUT_DIR = path.join(ROOT, 'scripts', 'walkthrough', 'out');
fs.mkdirSync(OUT_DIR, { recursive: true });

// Mutable in-memory fixture so the recording shows real live budget & profile sync
let availableFunds = 11000;
let cashFunds = 12500;
const profileNotes = [
  {
    label: 'HR Approved Hire',
    text: 'Approved simulated hire: +1 Product Designer (Operations) at 4000/mo. Workforce updated automatically.',
    uploaded_at: '2026-12-24T11:15:00Z',
  },
  {
    label: 'Marketing Campaign Executed',
    text: "Approved simulated campaign 'Q1 Product Launch' executed (simulated spend: 800).",
    uploaded_at: '2026-12-24T11:45:00Z',
  },
];

const businessDoc = {
  id: 'demo-biz-1',
  owner_user_id: 'u-1',
  company_name: 'Sprout Desk Kits',
  industry: 'Hardware & Workspace Design',
  starting_budget: 12500,
  starting_customer_base: 120,
  starting_headcount: 5,
  starting_resources: 250,
  enabled_agents: ['ceo', 'finance', 'marketing', 'hr', 'operations'],
  workforce: {
    total_headcount: 5,
    positions: [
      { department: 'Operations', role: 'Fulfillment Specialist', count: 2, employment_type: 'full_time' },
      { department: 'Engineering', role: 'Product Designer', count: 2, employment_type: 'full_time' },
      { department: 'Marketing', role: 'Campaign Planner', count: 1, employment_type: 'part_time' },
    ],
  },
  created_at: '2026-12-20T09:00:00Z',
};

const mockBackend = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  const u = req.url || '';
  if (req.method === 'POST' && u.includes('/finances/adjust')) {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const delta = Number(parsed.delta || 0);
        cashFunds += delta;
        availableFunds += delta;
        profileNotes.push({
          label: 'Owner Budget Adjustment',
          text: `Simulated capital adjusted by +${delta.toLocaleString()} (${parsed.reason || 'Seed top-up'}). Available simulated funds: ${availableFunds.toLocaleString()}.`,
          uploaded_at: new Date().toISOString(),
        });
      } catch {}
      res.end(JSON.stringify({ cash: cashFunds, reserved: 1500, available: availableFunds, revenue: 16000, expenses: 3500, monthly_payroll_commitment: 4000, version: 2, entries: [] }));
    });
    return;
  }
  if (u.startsWith('/api/auth/me')) {
    return res.end(JSON.stringify({
      id: 'u-1',
      email: 'founder@autosim.local',
      role: 'owner',
      email_verified: true,
      auth_provider: 'local',
      created_at: '2026-12-20T09:00:00Z',
    }));
  }
  if (u.startsWith('/api/auth/providers')) {
    return res.end(JSON.stringify({
      google_enabled: true,
      google_client_id: 'demo.apps.googleusercontent.com',
      google_redirect_uri: 'http://127.0.0.1:3096/auth/callback',
      email_verification_enabled: true,
      verification_algorithm: 'SHA-256',
    }));
  }
  if (u === '/api/businesses') return res.end(JSON.stringify([businessDoc]));
  if (u === '/api/businesses/demo-biz-1') return res.end(JSON.stringify(businessDoc));
  if (u.includes('/profile')) {
    return res.end(JSON.stringify({
      business_id: 'demo-biz-1',
      brand: {
        voice_tone: 'Practical, transparent, founder-first',
        mission_statement: 'Build ergonomic modular desk kits for remote engineering teams.',
        target_audience: 'Remote startups, designers, and hybrid engineers',
        competitors: ['Grovemade', 'Orbitkey'],
      },
      product: {
        description: 'Modular walnut & anodized aluminum desk organizer kits.',
        pricing_model: 'Direct-to-team bundles',
        price_points: [79, 149, 299],
      },
      marketing: {
        active_channels: ['Newsletter', 'Product Hunt', 'YouTube'],
        posting_frequency: '3x weekly',
        content_dos: ['Show real desk setups'],
        content_donts: ['No hype claims'],
      },
      finance: { monthly_budget_cap: 5000, currency: 'USD', spend_categories: ['Inventory', 'Campaigns', 'Hiring'] },
      operations: { support_hours: 'Mon-Fri 09:00-17:00 UTC', escalation_policy: 'Owner approves spend above 200 USD' },
      custom_context: profileNotes,
      updated_at: new Date().toISOString(),
    }));
  }
  if (u.includes('/finances')) {
    return res.end(JSON.stringify({ cash: cashFunds, reserved: 1500, available: availableFunds, revenue: 16000, expenses: 3500, monthly_payroll_commitment: 4000, version: 1, entries: [] }));
  }
  if (u.includes('/tasks')) {
    return res.end(JSON.stringify([
      { id: 't1', agent: 'finance', action_type: 'budget_request', source: 'ceo', ceo_authorized: true, objective: 'Allocate Q1 launch budget', status: 'executed', created_at: '2026-12-24T10:00:00Z', payload: { amount: 1200, department: 'Marketing' } },
      { id: 't2', agent: 'marketing', action_type: 'campaign_launch', source: 'ceo', ceo_authorized: true, objective: 'Prepare Product Hunt launch campaign', status: 'pending_approval', approval_fingerprint: 'fp-demo-t2', created_at: '2026-12-24T11:30:00Z', payload: { campaign_name: 'Q1 Launch', requested_budget: 800 } },
      { id: 't3', agent: 'hr', action_type: 'recruitment_request', source: 'ceo', ceo_authorized: true, objective: 'Hire Product Designer for modular kit v2', status: 'executed', created_at: '2026-12-24T11:15:00Z', payload: { role: 'Product Designer', headcount: 1, monthly_salary: 4000 } },
      { id: 't4', agent: 'operations', action_type: 'resource_request', source: 'ceo', ceo_authorized: true, objective: 'Provision initial fulfillment packaging', status: 'executed', created_at: '2026-12-24T12:00:00Z', payload: { resource_type: 'Packaging kits', quantity: 50, unit_cost: 12 } },
    ]));
  }
  if (u.includes('/agents/') && u.includes('/chat')) {
    return res.end(JSON.stringify({ messages: [] }));
  }
  if (u.includes('/agents/') && u.includes('/mode')) {
    return res.end(JSON.stringify({ mode: 'manual', auto_thresholds: { auto_approve_max: null } }));
  }
  if (u.includes('/agents/') && u.includes('/policy')) {
    return res.end(JSON.stringify({ enabled: false, auto_approve_max: null, auto_deny_min: null }));
  }
  if (u.includes('/agents/') && u.includes('/history')) {
    return res.end(JSON.stringify([]));
  }
  if (u.endsWith('/agents') || u.includes('/agents/status')) {
    return res.end(JSON.stringify({
      ceo: { status: 'ready', active_tasks: 0 },
      finance: { status: 'ready', cash: cashFunds, available: availableFunds },
      marketing: { status: 'ready', active_campaigns: 1 },
      hr: { status: 'ready', employee_count: 5 },
      operations: { status: 'ready', resource_pool: 250 },
    }));
  }
  if (u.includes('/workflow/') && u.endsWith('/conversation')) {
    return res.end(JSON.stringify({ turns: [], artifacts: [] }));
  }
  if (u.includes('/workflow/launch/state')) {
    return res.end(JSON.stringify({ plans: [], tasks: [], submissions: [] }));
  }
  if (u.includes('/workflow/') && u.includes('/images')) {
    return res.end(JSON.stringify([]));
  }
  if (u.includes('/recommendations')) {
    return res.end(JSON.stringify([]));
  }
  if (u.includes('/events/boardroom')) {
    return res.end(JSON.stringify([]));
  }
  if (u.includes('/simulation/decision-log')) {
    return res.end(JSON.stringify([]));
  }
  if (u.endsWith('/demo')) return res.end(JSON.stringify({ imports: [] }));
  if (u.endsWith('/retail')) return res.end(JSON.stringify({ summary: null, imports: [] }));
  return res.end(JSON.stringify([]));
});

async function waitForServer(url, tries = 40) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url); if (r.status < 500) return true; } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('Next server did not start');
}

function formatVttTime(sec) {
  const ms = Math.round(sec * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0');
  const s = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
  const r = String(ms % 1000).padStart(3, '0');
  return `${h}:${m}:${s}.${r}`;
}

(async () => {
  mockBackend.keepAliveTimeout = 65000;
  mockBackend.headersTimeout = 66000;
  await new Promise((r) => mockBackend.listen(18096, '127.0.0.1', r));
  const nextProc = spawn(process.execPath, [path.join(WEB_DIR, 'node_modules/next/dist/bin/next'), 'start', '-p', '3096', '-H', '127.0.0.1'], {
    cwd: WEB_DIR,
    env: {
      ...process.env,
      APP_URL: 'http://127.0.0.1:3096',
      BACKEND_URL: 'http://127.0.0.1:18096',
      NEXT_PUBLIC_BACKEND_URL: 'http://127.0.0.1:18096',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  nextProc.stderr.on('data', (d) => process.stderr.write(d));
  try {
    await waitForServer('http://127.0.0.1:3096/');
    const browser = await chromium.launch();
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: { dir: OUT_DIR, size: { width: 1280, height: 720 } },
    });
    await context.addCookies([{ name: 'startup_access', value: 'mock-valid-token', domain: '127.0.0.1', path: '/' }]);
    const page = await context.newPage();

    const startTime = Date.now();
    const chapters = [];
    const alertsSeen = [];

    async function showChapter(title, caption, ms = 5500) {
      chapters.push({ start: (Date.now() - startTime) / 1000, title, caption });
      await page.evaluate((t) => {
        let bar = document.getElementById('autosim-demo-chapter');
        if (!bar) {
          bar = document.createElement('div');
          bar.id = 'autosim-demo-chapter';
          bar.style.cssText = 'position:fixed;left:24px;bottom:20px;z-index:99999;padding:10px 18px;border-radius:12px;background:rgba(27,25,49,0.92);border:1px solid rgba(237,158,89,0.48);color:#fcf6f4;font:600 15px Inter,system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,0.45);pointer-events:none';
          document.body.appendChild(bar);
        }
        bar.textContent = t;
      }, title);
      await page.waitForTimeout(ms);
      const pageAlerts = await page.evaluate(() => {
        const items = Array.from(document.querySelectorAll('[role="alert"], .error'))
          .map((el) => (el.textContent || '').trim())
          .filter(Boolean);
        if (document.body.innerText.includes("couldn’t load") || document.body.innerText.includes("couldn't load")) {
          items.push('ERROR_BOUNDARY_VISIBLE');
        }
        return items;
      });
      if (pageAlerts.length) alertsSeen.push({ title, alerts: pageAlerts });
    }

    // 1. Landing Page & 3D Executive Floor
    await page.goto('http://127.0.0.1:3096/', { waitUntil: 'load' });
    await page.waitForTimeout(1000);
    await showChapter('1 · Interactive 3D Executive Floor', 'Meet your five AI executives on the landing page with responsive 3D staging and tap pill glide navigation.', 5000);

    // 2. Startups Selector
    await page.goto('http://127.0.0.1:3096/workspace', { waitUntil: 'load' });
    await page.waitForTimeout(700);
    await showChapter('2 · Your Startups Workspace', 'Select an existing startup, launch the five-agent demo, or create a new simulated company.', 4200);

    // 3. Command Center & Toggleable Slide Sidebar
    await page.goto('http://127.0.0.1:3096/workspace/demo-biz-1', { waitUntil: 'load' });
    await page.waitForTimeout(700);
    // Capture clean poster frame from the live Command Center
    await page.screenshot({ path: path.join(OUT_DIR, 'quick-start-poster.jpg'), type: 'jpeg', quality: 88 });
    await showChapter('3 · Executive Command Center & Slide Sidebar', 'Track simulated funds, pending approvals, workspace readiness, and collapse or expand the responsive slide sidebar.', 3500);
    await page.click('.autosim-topbar .autosim-sidebar-toggle.is-desktop-only');
    await page.waitForTimeout(1600);
    await page.click('.autosim-topbar .autosim-sidebar-toggle.is-desktop-only');
    await page.waitForTimeout(1000);

    // 4. Business Profile & Live Budget Sync
    await page.goto('http://127.0.0.1:3096/workspace/demo-biz-1/profile', { waitUntil: 'load' });
    await page.waitForTimeout(700);
    await showChapter('4 · Business Profile & Live Budget Sync', 'Update company details or adjust simulated capital. Every edit syncs immediately to all five AI executives.', 2800);
    await page.fill('input[name="amount"]', '2500');
    await page.fill('input[name="reason"]', 'Seed top-up for Q2 launch');
    await page.click('button:has-text("Update simulated budget")');
    await page.waitForTimeout(2400);

    // 5. CEO Planning & Review
    await page.goto('http://127.0.0.1:3096/workspace/demo-biz-1/agents/ceo', { waitUntil: 'load' });
    await page.waitForTimeout(800);
    await showChapter('5 · AI Executive Workspaces', 'Collaborate with CEO, Finance, Marketing, HR, and Operations. Every recommendation stays reviewable before approval.', 4800);

    // 6. 3D Boardroom
    await page.goto('http://127.0.0.1:3096/workspace/demo-biz-1/boardroom', { waitUntil: 'load' });
    await page.waitForTimeout(1400);
    await showChapter('6 · Live 3D Boardroom & Handoffs', 'Watch five seated AI executives coordinate tasks, inspect payloads, and approve actions inside the boardroom.', 5000);

    // 7. Data Laboratory
    await page.goto('http://127.0.0.1:3096/workspace/demo-biz-1/demo', { waitUntil: 'load' });
    await page.waitForTimeout(700);
    await showChapter('7 · Data Laboratory', 'Test historical retail CSV slices and synthetic launch datasets safely without touching real accounts.', 4200);

    // 8. Light Mode Frosted Glass
    await page.goto('http://127.0.0.1:3096/workspace/demo-biz-1', { waitUntil: 'load' });
    await page.waitForTimeout(600);
    await page.evaluate(() => document.documentElement.setAttribute('data-interface-theme', 'light'));
    await showChapter('8 · Dark & Light Frosted Glass Themes', 'Switch seamlessly between Dark and Light Sunset Plum frosted glass across desktop, tablet, and mobile.', 4200);

    const totalSec = (Date.now() - startTime) / 1000;
    const video = page.video();
    await context.close();
    const webmPath = path.join(OUT_DIR, 'quick-start.webm');
    await video.saveAs(webmPath);
    await browser.close();

    // Write WebVTT captions
    const vttLines = ['WEBVTT', ''];
    chapters.forEach((ch, idx) => {
      const end = idx + 1 < chapters.length ? chapters[idx + 1].start : totalSec;
      vttLines.push(String(idx + 1));
      vttLines.push(`${formatVttTime(ch.start)} --> ${formatVttTime(end)} line:82% position:50% size:88%`);
      vttLines.push(ch.caption);
      vttLines.push('');
    });
    fs.writeFileSync(path.join(OUT_DIR, 'quick-start.vtt'), vttLines.join('\n'), 'utf8');
    console.log(JSON.stringify({ ok: alertsSeen.length === 0, durationSec: +totalSec.toFixed(1), webmPath, chapters: chapters.length, alertsSeen }));
    if (alertsSeen.length > 0) {
      process.exitCode = 2;
    }
  } finally {
    nextProc.kill();
    mockBackend.close();
  }
})();
