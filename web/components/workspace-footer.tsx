"use client";
import { usePathname } from "next/navigation";

export default function WorkspaceFooter() {
  const path = usePathname();
  if (!path.startsWith("/workspace")) return null;
  const id = path.split("/")[2];
  const root = id ? `/workspace/${encodeURIComponent(id)}` : "/workspace";
  return (
    <footer className="workspace-footer basic-footer">
      <div className="basic-footer-brand">
        <a href="/">AutoSim | Executive Studio</a>
        <span>Autonomous Startup Simulator — all business outcomes are simulated.</span>
      </div>
      <nav aria-label="Workspace footer">
        <a href="/">Home</a>
        <a href="/workspace">Workspaces</a>
        <a href="/getting-started">Guide</a>
        {id && (
          <>
            <a href={root}>Command Center</a>
            <a href={`${root}/boardroom`}>3D Boardroom</a>
            <a href={`${root}/automation`}>Automation</a>
          </>
        )}
      </nav>
    </footer>
  );
}
