"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { GlassPanel } from "../ui/GlassPrimitives";
import Icon from "../studio/icon";
import { usePillGlide } from "../../../frontend/src/appearance/TactileUI";
import {
  departments,
  labels,
  type Business,
  type Department,
} from "../../lib/workspace-contracts";

type IconName = "studio" | "signal" | "users" | "clock" | "list" | "play" | "building";

const STORAGE_KEY = "autosim-sidebar-collapsed";

export function BoardroomShell({
  business,
  initialDepartment,
  children,
}: {
  business: Business;
  initialDepartment?: Department;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "";
  const base = `/workspace/${encodeURIComponent(business.id)}`;
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      // Storage may be unavailable in restricted contexts.
    }
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  function toggleDesktop() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage write errors.
      }
      return next;
    });
  }

  const primaryNav: Array<{ href: string; label: string; active: boolean; icon: IconName }> = [
    { href: base, label: "Overview", active: !initialDepartment && pathname === base, icon: "signal" },
    { href: `${base}/profile`, label: "Business Profile", active: pathname.startsWith(`${base}/profile`), icon: "building" },
    { href: `${base}/boardroom`, label: "3D Boardroom", active: pathname.startsWith(`${base}/boardroom`), icon: "studio" },
    { href: `${base}/automation`, label: "Automation", active: pathname.startsWith(`${base}/automation`), icon: "clock" },
    { href: `${base}/distributed`, label: "Seven-Role", active: pathname.startsWith(`${base}/distributed`), icon: "list" },
    { href: `${base}/demo`, label: "Launch Lab", active: pathname.startsWith(`${base}/demo`), icon: "play" },
  ];

  const activeNavHref = primaryNav.find((i) => i.active)?.href || "";
  const { containerRef: navRef, pill: navPill } = usePillGlide(`${activeNavHref}:${collapsed}:${mobileOpen}`);

  return (
    <div
      className={`autosim-shell-frame${collapsed ? " is-collapsed" : ""}${mobileOpen ? " is-mobile-open" : ""}`}
    >
      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div
          className="autosim-sidebar-scrim"
          aria-hidden="true"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Collapsible / Slide-Out Sidebar */}
      <aside
        id="autosim-slide-sidebar"
        className="autosim-sidebar"
        aria-label="Workspace sidebar"
      >
        <div className="autosim-sidebar-top">
          <Link href="/workspace" className="autosim-sidebar-brand" title={business.company_name}>
            <span className="autosim-sidebar-mark" aria-hidden="true">
              <Icon name="building" size={18} />
            </span>
            <span className="autosim-sidebar-brand-text">
              <strong>{business.company_name}</strong>
              <small>{business.industry || "Startup workspace"}</small>
            </span>
          </Link>

          <button
            type="button"
            className="autosim-sidebar-toggle is-mobile-only"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation sidebar"
          >
            <Icon name="cross" size={18} />
          </button>
        </div>

        <div className="autosim-sidebar-section">
          <p className="autosim-sidebar-label">Workspace</p>
          <nav
            ref={navRef}
            className="autosim-sidebar-nav ux-pill-track"
            aria-label="Workspace sections"
          >
            {navPill.visible && (
              <span
                className="ux-pill-indicator"
                aria-hidden="true"
                style={{
                  width: navPill.width,
                  height: navPill.height,
                  transform: `translate3d(${navPill.left}px, ${navPill.top}px, 0)`,
                }}
              />
            )}
            {primaryNav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                aria-current={item.active ? "page" : undefined}
                className={`autosim-sidebar-link${item.active ? " is-active" : ""}`}
                onClick={() => setMobileOpen(false)}
              >
                <Icon name={item.icon} size={18} />
                <span>{item.label}</span>
              </Link>
            ))}
          </nav>
        </div>

        <div className="autosim-sidebar-section">
          <p className="autosim-sidebar-label">AI Executives</p>
          <nav className="autosim-sidebar-nav" aria-label="Executive departments">
            {departments.map((role) => {
              const active = initialDepartment === role;
              return (
                <Link
                  key={role}
                  href={`${base}/agents/${role}`}
                  title={labels[role]}
                  aria-current={active ? "page" : undefined}
                  className={`autosim-sidebar-link${active ? " is-active" : ""}`}
                  onClick={() => setMobileOpen(false)}
                >
                  <span className="autosim-role-monogram" aria-hidden="true">
                    {labels[role].slice(0, 2).toUpperCase()}
                  </span>
                  <span>{labels[role]}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="autosim-sidebar-footer">
          <Link
            href="/getting-started"
            title="User Guide"
            className="autosim-sidebar-link"
            onClick={() => setMobileOpen(false)}
          >
            <Icon name="book" size={18} />
            <span>User Guide</span>
          </Link>
          <Link
            href="/workspace"
            title="Switch Startup"
            className="autosim-sidebar-link"
            onClick={() => setMobileOpen(false)}
          >
            <Icon name="grid" size={18} />
            <span>All Startups</span>
          </Link>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="autosim-shell-main">
        <div className="autosim-topbar">
          <div className="autosim-topbar-left">
            <button
              type="button"
              className="autosim-sidebar-toggle is-mobile-only ux-toggle-squash"
              onClick={() => setMobileOpen(true)}
              aria-expanded={mobileOpen}
              aria-controls="autosim-slide-sidebar"
              aria-label="Open navigation sidebar"
            >
              <Icon name="menu" size={18} />
            </button>
            <button
              type="button"
              className="autosim-sidebar-toggle is-desktop-only ux-toggle-squash"
              onClick={toggleDesktop}
              aria-expanded={!collapsed}
              aria-controls="autosim-slide-sidebar"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              <Icon name="panel" size={18} />
            </button>
            <span className="autosim-topbar-context">
              {initialDepartment ? `${labels[initialDepartment]} · ` : ""}
              {business.company_name}
            </span>
          </div>
        </div>

        <GlassPanel className="autosim-viewport-panel">{children}</GlassPanel>
      </div>
    </div>
  );
}
