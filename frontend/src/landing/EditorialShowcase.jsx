'use client';
import { useEffect, useRef, useState } from 'react';
import { MagneticButton } from '../appearance/TactileUI';
import { shouldReduceMotion } from '../appearance/interactions.mjs';

const SHOWCASE_TILES_ROW1 = [
  { src: '/backgrounds/boardroom-night.jpg', label: 'Twilight Executive Boardroom', portrait: false },
  { src: '/agents/ceo.jpg', label: 'CEO · Direction & Strategy', portrait: true },
  { src: '/backgrounds/boardroom-day.jpg', label: 'Daylight Executive Boardroom', portrait: false },
  { src: '/agents/finance.jpg', label: 'Finance · Capital & Budgets', portrait: true },
  { src: '/media/quick-start-poster.jpg', label: 'Command Center Overview', portrait: false },
  { src: '/agents/marketing.jpg', label: 'Marketing · Campaigns & Packs', portrait: true },
];

const SHOWCASE_TILES_ROW2 = [
  { src: '/agents/hr.jpg', label: 'HR · People & Hiring', portrait: true },
  { src: '/backgrounds/boardroom-day.jpg', label: 'Live Department Handoffs', portrait: false },
  { src: '/agents/operations.jpg', label: 'Operations · Delivery & Scale', portrait: true },
  { src: '/backgrounds/boardroom-night.jpg', label: 'Founder Approval Hub', portrait: false },
  { src: '/agents/ceo.jpg', label: 'Executive Strategy & Review', portrait: true },
  { src: '/media/quick-start-poster.jpg', label: 'Simulated KPI & Ledger View', portrait: false },
];

const CAPABILITIES = [
  {
    number: '01',
    name: 'CEO & Strategy',
    description:
      'Turns your founder goal into coordinated, multi-department action plans while keeping final execution authority strictly in your hands.',
  },
  {
    number: '02',
    name: 'Finance & Ledger',
    description:
      'Tracks simulated cash, runway, revenue, and budget requests with atomic ledger entries — zero real bank details required.',
  },
  {
    number: '03',
    name: 'Marketing & Growth',
    description:
      'Generates campaign proposals, messaging options, and downloadable post packs you can review and publish yourself with zero social logins.',
  },
  {
    number: '04',
    name: 'HR & Workforce',
    description:
      'Plans roles, hiring schedules, onboarding capacity, and team balance so your virtual startup scales sustainably.',
  },
  {
    number: '05',
    name: 'Operations & Delivery',
    description:
      'Maps infrastructure capacity, resource budgets, deadlines, and execution dependencies across every launch milestone.',
  },
];

const STACK_PROJECTS = [
  {
    number: '01',
    category: 'Virtual HQ',
    name: 'Interactive 3D Boardroom',
    href: '/signup',
    cta: 'Enter Boardroom',
    col1: ['/agents/ceo.jpg', '/agents/marketing.jpg'],
    col2: '/backgrounds/boardroom-night.jpg',
  },
  {
    number: '02',
    category: 'Mission Control',
    name: 'Executive Command Center',
    href: '/signup',
    cta: 'Launch Startup',
    col1: ['/agents/finance.jpg', '/agents/hr.jpg'],
    col2: '/media/quick-start-poster.jpg',
  },
  {
    number: '03',
    category: 'Governance & RAG',
    name: 'Owner Approvals & Knowledge',
    href: '/getting-started',
    cta: 'Read User Guide',
    col1: ['/agents/operations.jpg', '/backgrounds/studio-dark.jpg'],
    col2: '/backgrounds/boardroom-day.jpg',
  },
];

const ABOUT_COPY =
  'AutoSim brings five specialized AI executives into one virtual boardroom. Set your startup direction, watch departments collaborate across the table, inspect every payload and cost, and keep every final decision strictly yours.';

export function ScrollMarquee({ motion = true }) {
  const sectionRef = useRef(null);
  const row1Ref = useRef(null);
  const row2Ref = useRef(null);

  useEffect(() => {
    if (!motion || shouldReduceMotion()) return;
    const onScroll = () => {
      if (!sectionRef.current || !row1Ref.current || !row2Ref.current) return;
      const rect = sectionRef.current.getBoundingClientRect();
      const sectionTop = window.scrollY + rect.top;
      const scrolled = window.scrollY - sectionTop + window.innerHeight;
      const offset = scrolled * 0.24;
      row1Ref.current.style.transform = `translate3d(${offset - 180}px, 0, 0)`;
      row2Ref.current.style.transform = `translate3d(${-(offset - 180)}px, 0, 0)`;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, [motion]);

  const r1 = [...SHOWCASE_TILES_ROW1, ...SHOWCASE_TILES_ROW1];
  const r2 = [...SHOWCASE_TILES_ROW2, ...SHOWCASE_TILES_ROW2];

  return (
    <section
      className="ed-marquee"
      ref={sectionRef}
      aria-label="AutoSim executive studio gallery"
    >
      <div className="ed-marquee-rows">
        <div className="ed-marquee-clip">
          <div className="ed-marquee-row" ref={row1Ref}>
            {r1.map((tile, i) => (
              <figure key={`r1-${i}`} className={`ed-marquee-tile${tile.portrait ? ' is-portrait' : ''}`}>
                <img src={tile.src} alt={tile.label} loading="lazy" />
                <figcaption>{tile.label}</figcaption>
              </figure>
            ))}
          </div>
        </div>
        <div className="ed-marquee-clip">
          <div className="ed-marquee-row" ref={row2Ref}>
            {r2.map((tile, i) => (
              <figure key={`r2-${i}`} className={`ed-marquee-tile${tile.portrait ? ' is-portrait' : ''}`}>
                <img src={tile.src} alt={tile.label} loading="lazy" />
                <figcaption>{tile.label}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function ScrollRevealAbout({ signupHref = '/signup', motion = true }) {
  const textRef = useRef(null);
  const [progress, setProgress] = useState(motion ? 0.25 : 1);

  useEffect(() => {
    if (!motion || shouldReduceMotion()) {
      setProgress(1);
      return;
    }
    const onScroll = () => {
      if (!textRef.current) return;
      const rect = textRef.current.getBoundingClientRect();
      const viewH = window.innerHeight || 800;
      const start = viewH * 0.85;
      const end = viewH * 0.22;
      const total = Math.max(1, rect.height + (start - end));
      const p = Math.max(0, Math.min(1, (start - rect.top) / total));
      setProgress(p);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, [motion]);

  const chars = ABOUT_COPY.split('');
  const total = chars.length;

  return (
    <section className="ed-about" id="about-autosim" aria-labelledby="ed-about-heading">
      <div className="ed-about-inner">
        <h2 id="ed-about-heading" className="ed-display-heading">
          Built for Founders
        </h2>
        <p className="ed-reveal-text" ref={textRef} aria-label={ABOUT_COPY}>
          {chars.map((ch, i) => {
            const charStart = Math.max(0, i / total - 0.12);
            const charEnd = Math.min(1, i / total + 0.06);
            let opacity = 1;
            if (motion) {
              if (progress <= charStart) opacity = 0.24;
              else if (progress >= charEnd) opacity = 1;
              else opacity = 0.24 + (0.76 * (progress - charStart)) / (charEnd - charStart);
            }
            return (
              <span
                key={i}
                aria-hidden="true"
                style={{ opacity }}
              >
                {ch}
              </span>
            );
          })}
        </p>
        <MagneticButton className="launch-primary ed-cta-pill" href={signupHref}>
          Launch Your Startup →
        </MagneticButton>
      </div>
    </section>
  );
}

export function EditorialCapabilities() {
  return (
    <section className="ed-services" id="capabilities" aria-labelledby="ed-services-heading">
      <h2 id="ed-services-heading" className="ed-services-heading">
        Departments
      </h2>
      <div className="ed-services-list">
        {CAPABILITIES.map((item, i) => (
          <div key={item.number} className="ed-service-wrap">
            {i > 0 && <div className="ed-service-divider" />}
            <div className="ed-service-item">
              <span className="ed-service-number">{item.number}</span>
              <div className="ed-service-info">
                <h3>{item.name}</h3>
                <p>{item.description}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function StickyProjectStack({ motion = true }) {
  const sectionRef = useRef(null);
  const [scales, setScales] = useState([1, 1, 1]);

  useEffect(() => {
    if (!motion || shouldReduceMotion()) {
      setScales([1, 1, 1]);
      return;
    }
    const onScroll = () => {
      if (!sectionRef.current) return;
      const rect = sectionRef.current.getBoundingClientRect();
      const maxScroll = Math.max(1, sectionRef.current.scrollHeight - window.innerHeight);
      const progress = Math.max(0, Math.min(1, -rect.top / maxScroll));
      const total = STACK_PROJECTS.length;
      setScales(
        STACK_PROJECTS.map((_, index) => {
          const rangeStart = index / total;
          const targetScale = 1 - (total - 1 - index) * 0.035;
          if (progress <= rangeStart) return 1;
          const s = 1 - (1 - targetScale) * ((progress - rangeStart) / (1 - rangeStart));
          return Math.max(targetScale, Math.min(1, Number(s.toFixed(4))));
        }),
      );
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, [motion]);

  return (
    <section className="ed-projects" id="platform-stack" ref={sectionRef} aria-labelledby="ed-projects-heading">
      <div className="ed-projects-heading-wrap">
        <h2 id="ed-projects-heading" className="ed-display-heading">
          Inside AutoSim
        </h2>
      </div>
      <div className="ed-stack-list">
        {STACK_PROJECTS.map((project, index) => (
          <div key={project.number} className="ed-stack-slot">
            <article
              className="ed-stack-card"
              style={{
                top: `${index * 24}px`,
                transform: `scale(${scales[index] ?? 1})`,
              }}
            >
              <header className="ed-stack-header">
                <div className="ed-stack-meta">
                  <span className="ed-stack-num">{project.number}</span>
                  <div>
                    <span className="ed-stack-cat">{project.category}</span>
                    <h3>{project.name}</h3>
                  </div>
                </div>
                <MagneticButton className="ed-ghost-pill" href={project.href}>
                  {project.cta}
                </MagneticButton>
              </header>
              <div className="ed-stack-grid">
                <div className="ed-stack-col1">
                  <img src={project.col1[0]} alt={`${project.name} preview 1`} loading="lazy" />
                  <img src={project.col1[1]} alt={`${project.name} preview 2`} loading="lazy" />
                </div>
                <div className="ed-stack-col2">
                  <img src={project.col2} alt={`${project.name} showcase`} loading="lazy" />
                </div>
              </div>
            </article>
          </div>
        ))}
      </div>
    </section>
  );
}
