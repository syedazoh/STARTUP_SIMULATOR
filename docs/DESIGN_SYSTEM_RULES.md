# Design System Rules — Startup Simulator (Figma MCP Integration)

Repository-grounded rules for translating Figma designs into code across both frontends of **STARTUP_SIMULATOR**:

- **`web/`** — Next.js 16 (App Router, Turbopack), React 19, TypeScript (primary authenticated workspace & public site on port `3000`).
- **`frontend/`** — Vite 6, React 18, JavaScript/JSX (retained classic workspace & shared framework-neutral modules on port `5173`).

> **Non-negotiable invariant:** Neither frontend may import CSS files across `web/` ↔ `frontend/` boundaries because Turbopack resolves `frontend/postcss.config.js` and fails. Three shared stylesheets are maintained as **byte-identical mirrored pairs**.

---

## 1. Token Definitions

### Where Tokens Live
- **Primary single source of truth (mirrored byte-identical):**
  - `web/components/appearance.css`
  - `frontend/src/appearance/appearance.css`
- **Appearance state & allowed values:**
  - `frontend/src/appearance/preferences.mjs`
  - `frontend/src/appearance/Appearance.jsx` (shared UI dock & provider)
  - `web/components/appearance.tsx` (Next.js wrapper)
- **Fallback CSS variables & typography aliases:**
  - `web/app/globals.css`
  - `frontend/src/theme/night-studio.css`
- **Agent role metadata & colors:**
  - `frontend/src/studio/model.mjs` (`AGENTS`, `LEGACY_HR`)
- **Figma reference file:** `https://www.figma.com/design/ZPVO5EPA9MbOcQlPhaOKHa` (*ASim — Executive Studio & Command Center*)

### Token Format & Structure
Tokens are native **CSS Custom Properties** (`--app-*`, `--chart-*`) scoped by three orthogonal HTML `data-*` attributes set on `<html>`:

| Attribute | Values | Controls |
| --- | --- | --- |
| `data-interface-theme` | `dark`, `light` | Light/dark polarity, background, ink, semantic alert fills |
| `data-appearance` | `glass`, `water`, `monolith` | Surface geometry (`--app-radius`, `--app-blur`, `--app-shine`, `--app-shadow`) |
| `data-palette` | `lavender`, `emerald`, `champagne` | Brand hue, accent, link, CTA, callout, and chart series colors |

```css
/* Core contract excerpt from web/components/appearance.css */
html[data-interface-theme=dark], :root {
  --app-bg: #0d0b12;
  --app-panel: #191421;
  --app-raised: #261e32;
  --app-subtle: rgba(255, 255, 255, 0.045);
  --app-glass: rgba(25, 20, 33, 0.9);
  --app-ink: #f4efe7;
  --app-muted: #cbbed7;
  --app-line: #635073;
  --app-link: #d8bdff;
  --app-input: #15101c;
  --app-accent: #c5a4ed;
  --app-action: #c5a4ed;
  --app-action-ink: #22132e;
  --app-callout-bg: #2a2038;
  --app-callout-ink: #f4efe7;
  --app-callout-link: #dfc6ff;
  --app-callout-border: #7d6099;
  /* Semantic statuses: --app-ok-*, --app-warn-*, --app-danger-*, --app-info-* */
  /* Chart series: --chart-1 .. --chart-7 */
}
```

### Typography Tokens
- Loaded in `web/app/layout.tsx` via `next/font/google` (self-hosted for `'self'` CSP):
  - `--font-display`: **Space Grotesk** (`500`, `700`)
  - `--font-sans`: **Inter** (`400`, `500`, `600`, `700`)
  - `--font-mono`: **JetBrains Mono** (`400`, `500`)
- Loaded in `frontend/index.html` via Google Fonts `<link>`, plus local OFL `Studio Sans` (`/fonts/studio-sans.woff2`).
- Use `font-variant-numeric: tabular-nums` on KPIs, currency, timestamps, and counters.

### Token Transformation Systems
- None (no Style Dictionary / Tokens Studio build pipeline). Tokens are authored directly in CSS custom properties and mirrored manually between `web/` and `frontend/`.
- Always verify parity after editing any mirrored pair:
  ```powershell
  git diff --no-index --stat web/components/appearance.css frontend/src/appearance/appearance.css
  git diff --no-index --stat web/components/landing/playable-showcase.css frontend/src/landing/playable-showcase.css
  git diff --no-index --stat web/components/onboarding/quick-start.css frontend/src/onboarding/quick-start.css
  ```

### Adding a New Palette (Integration Rule)
1. Add the palette ID to `normalizeAppearance()` in `frontend/src/appearance/preferences.mjs`.
2. Add an `<option>` inside `#appearance-palette` in `frontend/src/appearance/Appearance.jsx`.
3. Define both `html[data-palette=<id>][data-interface-theme=dark]` and `html[data-palette=<id>][data-interface-theme=light]` blocks in `web/components/appearance.css` (and mirror byte-identical to `frontend/src/appearance/appearance.css`).
4. Ensure every text/surface pair meets **WCAG AA** (`>= 4.5:1` normal text, `>= 3.0:1` large text & UI controls).

---

## 2. Component Library

### Where Components Live
- **Next.js (`web/components/`):**
  - `appearance.tsx` / `appearance.css` — theme/palette/surface dock.
  - `workspace-footer.tsx` — compact single-band `.basic-footer`.
  - `agent-avatar.tsx` / `agent-avatar.css` — wrapper around shared 3D/portrait avatar.
  - `studio/` — Executive Studio UI (`studio.tsx`, `scene.tsx`, `icon.tsx`, `studio.css`, `types.ts`).
  - `landing/` — mirrored landing CSS (`landing.css`, `playable-showcase.css`).
  - `onboarding/` — mirrored guide CSS (`quick-start.css`).
  - `recommendations.tsx`, `agent-conversation.tsx`, `agent-workflow.tsx`, `workforce-editor.tsx`, `retail-data.tsx`, `submit.tsx`.
- **Shared framework-neutral modules (`frontend/src/`):**
  - `studio/model.mjs` — agent roster, status labels, task transfer logic, label collision layout.
  - `studio/scene.mjs` — pure Three.js WebGL boardroom scene (used by both React 18 and React 19!).
  - `studio/AgentAvatar.jsx` — standalone avatar renderer.
  - `landing/LandingExperience.jsx` & `landing/PlayableSimShowcase.jsx` — shared landing UI.
  - `onboarding/QuickStart.jsx` — shared 6-section user guide.
  - `components/boardroom/` — classic Boardroom3D & event routing (`eventRoutes.js`).
  - `charts/` — shared charting utilities (`task-charts`).

### Component Architecture
- **Server vs. Client boundary (Next.js):** Route pages under `web/app/` load authenticated data on the server (`no-store`), passing initial snapshots to `"use client"` interactive views (`studio.tsx`, `command-center.tsx`).
- **Framework-neutral 3D core:** Never import React inside `frontend/src/studio/scene.mjs` or `model.mjs`. Pass `THREE`, `canvas`, and callbacks in via `createStudio(THREE, canvas, options)`.
- **Storybook:** None. Visual verification is done via Playwright browser scripts (`web/tests/*.browser.cjs`) and screenshot inspection across the 18-combo appearance matrix.

---

## 3. Frameworks & Libraries

| Layer | `web/` | `frontend/` |
| --- | --- | --- |
| UI Framework | Next.js `16.4.6` (App Router) + React `19.3.1` | Vite `6.4.5` + React `18.2.0` |
| Language | TypeScript `^5.9.0` | JavaScript (ESM) |
| Animation | `framer-motion` `12.23.24` | `framer-motion` `12.23.24` |
| 3D Rendering | `three` `0.170.0` (direct WebGL API) | `three` `^0.170.0`, `@react-three/fiber`, `@react-three/drei` |
| Charts | Custom SVG sparklines & CSS bars | `recharts` `^2.10.3` |
| State / Routing | React state + Server Actions | `@reduxjs/toolkit`, `react-redux`, `react-router-dom` `7` |
| Styling | Hand-authored CSS + CSS Custom Properties | Tailwind `3.4.19` + PostCSS + CSS Custom Properties |
| Bundler | Turbopack (`turbopack.root: ".."`) | Vite / Rollup |
| Tests | `node --experimental-strip-types --test` + Playwright `1.62.1` | `node --experimental-vm-modules --test` + ESLint `8` |

---

## 4. Asset Management

- **Storage paths:**
  - `web/public/` (`datasets/`, `fonts/`, `licenses/`, `media/`)
  - `frontend/public/` (`datasets/`, `fonts/`, `licenses/`, `media/`)
  - Static media (e.g., `/media/quick-start.mp4`, `/media/quick-start-poster.jpg`, `/media/quick-start.vtt`, `/fonts/studio-sans.woff2`) is served locally with zero external stock URLs or hotlinks.
- **Generated / dynamic artifacts:** Served through authenticated Next.js route `web/app/api/agent-image/route.ts` with `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`.
- **Caching headers (`web/next.config.ts`):**
  - Default pages: `Cache-Control: private, no-store`
  - Public media (`/media/:path*`): `Cache-Control: public, max-age=3600`
- **CDN:** None configured. All assets are bundled/served from the container origin to satisfy strict CSP rules.
- **Optimization rule for new agent portraits & boardroom textures:** Prefer sized `.webp` / optimized `.png` assets stored in **both** `web/public/agents/` and `frontend/public/agents/` (e.g., `512x512` portraits for UI cards/avatars). Avoid unoptimized multi-MB images or external URLs.

---

## 5. Icon System

- **No third-party icon library** (no `lucide-react` or Heroicons dependency).
- Inline SVG stroke icons live in:
  - `web/components/studio/icon.tsx` (`Icon({ name, size = 20 })`)
  - Local `Symbol({ name, ...props })` helper inside `frontend/src/landing/LandingExperience.jsx`
  - Inline `<svg>` in `frontend/src/appearance/Appearance.jsx`

```tsx
// Pattern from web/components/studio/icon.tsx
<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  strokeWidth="1.6"
  strokeLinecap="round"
  strokeLinejoin="round"
  aria-hidden="true"
>
  <path d={paths[name] || paths.cube} />
</svg>
```

- **Naming convention:** Short lowercase semantic keys (`studio`, `arrow`, `back`, `grid`, `cube`, `check`, `clock`, `play`, `pause`, `refresh`, `chevron`, `list`, `expand`, `cross`, `signal`, `logout`).
- Always inherit `currentColor` and include `aria-hidden="true"` when paired with text (or `aria-label` on icon-only buttons).

---

## 6. Styling Approach

- **Methodology:** Plain semantic CSS files scoped by root feature class (`.studio-root`, `.command-center`, `.launch-page`, `.quick-start`, `.hq-app-shell`, `.public-app`) powered by `var(--app-*)` design tokens. No CSS Modules or CSS-in-JS.
- **Global stylesheets loaded in `web/app/layout.tsx`:**
  1. `web/app/globals.css`
  2. `web/components/workflow.css`
  3. `web/components/appearance.css` (token overrides & dock)
  4. `web/components/agent-avatar.css`
  5. `web/components/studio/studio.css`
- **Button rule (critical!):** Do **not** let broad container rules override button backgrounds globally. Primary CTAs explicitly use `background: var(--app-action); color: var(--app-action-ink);`, while navigation, toggle, roster, and toolbar buttons stay `var(--app-panel)` / `var(--app-raised)` / `transparent` with `var(--app-ink)`.
- **Callout rule:** Always pair background and foreground tokens together (`--app-callout-bg` + `--app-callout-ink` + `--app-callout-border`) so dark mode never renders light text on a cream/beige box.
- **Responsive breakpoints:**
  - `>= 1600px`: expanded studio viewport & wider inspector column.
  - `1240px`, `1060px` / `1000px`: compact sidebar, stacked 2-column inspector.
  - `700px` / `780px` / `480px`: single-column mobile layout, horizontal scrollable nav strips, `min-height: 44px` touch targets, zero horizontal overflow down to `320px`.
- **Reduced motion:** Always honor `@media (prefers-reduced-motion: reduce)` and `preferences.motion` (`data-motion="off"`).

---

## 7. Project Structure

```text
STARTUP_SIMULATOR/
├── backend/                  # FastAPI + MongoDB + Gemini (google-genai) + LangGraph
│   ├── app/                  # Routes, agents, services, RAG, config
│   └── tests/                # Pytest suites & disposable browser fixtures
├── docker/                   # docker-compose.yml & .env templates
├── docs/                     # Architecture, PRD, impact.md, DESIGN_SYSTEM_RULES.md
├── frontend/                 # Vite 6 + React 18 (port 5173) + shared studio modules
│   ├── public/               # Fonts, datasets, licenses, media
│   ├── src/
│   │   ├── appearance/       # Mirrored appearance.css + Appearance.jsx + preferences.mjs
│   │   ├── components/       # Layout, PublicLayout, boardroom/
│   │   ├── landing/          # Shared LandingExperience + PlayableSimShowcase
│   │   ├── onboarding/       # Shared QuickStart guide
│   │   ├── pages/            # Route pages (Dashboard, Boardroom, AgentDetail, etc.)
│   │   ├── studio/           # Framework-neutral model.mjs & scene.mjs (Three.js)
│   │   └── theme/            # night-studio.css
│   └── tests/                # Node test runner (74 tests)
└── web/                      # Next.js 16 + React 19 + TS (port 3000)
    ├── app/                  # App Router pages & server actions
    │   ├── workspace/[businessId]/
    │   │   ├── command-center.tsx / .css
    │   │   ├── boardroom/    # Executive Studio route
    │   │   ├── agents/[department]/
    │   │   ├── automation/
    │   │   ├── demo/
    │   │   ├── distributed/
    │   │   └── evidence/
    ├── components/           # Mirrored CSS pairs + studio/ + shared UI
    ├── lib/                  # Auth, backend client, contracts, mock-simulation-data.ts
    ├── public/               # Fonts, datasets, licenses, media
    └── tests/                # Unit tests (43) & Playwright browser tests
```

### Feature Integration Checklist
- Preserve existing FastAPI endpoints, Server Actions, approval fingerprints, and business-scope isolation.
- Keep `web/` and `frontend/` mirrored CSS pairs byte-identical.
- Never hardcode hex colors inside component CSS where an `--app-*` token exists.
- Always run `npm test`, `tsc --noEmit` / `eslint`, production build, Docker `web` rebuild (`--no-deps web`), and Playwright light/dark contrast checks before marking UI work complete.


---

## Sunset Plum Glassmorphism Palette (Default — Synced to Figma)

- **Default Appearance Preset:** `glass` (`Executive Glass` — `24px` backdrop blur, `145%` saturation, inner specular top rim, subtle plum-sunset refraction mesh)
- **Default Palette ID:** `autosim` (`Sunset Plum Glass`)
- **Core 6 Swatches:**
  - `#1B1931` — Deep Twilight Indigo (Dark mode canvas, Light mode primary ink)
  - `#44174E` — Royal Velvet Plum (Dark frosted glass base)
  - `#662249` — Berry Mulberry (Elevated glass tint, Light mode primary CTA — >10:1 with `#FFFFFF`)
  - `#A34054` — Rose Crimson (Dark mode primary CTA — 6.15:1 with `#FFFFFF`, Light mode accent)
  - `#ED9E59` — Sunset Apricot Gold (Dark mode luminous accent & link — 7.0:1 on `#1B1931`, 3D table hologram)
  - `#E9BCB9` — Soft Blush Pearl (Dark mode muted text — >8.4:1, glass specular rims, Light mode blush glass tint)
- **Figma Collection:** `Sunset Plum Glass Tokens` in file `ZPVO5EPA9MbOcQlPhaOKHa`.
