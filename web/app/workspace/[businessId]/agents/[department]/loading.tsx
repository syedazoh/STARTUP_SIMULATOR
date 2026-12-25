export default function AgentWorkspaceLoading() {
  return (
    <div className="autosim-boardroom-container" role="status" aria-label="Loading agent workspace">
      <div className="autosim-shell-glass autosim-loading-shell">
        <div className="ux-skeleton" style={{ width: "260px", height: "32px" }} />
        <div className="autosim-skeleton-card">
          <div className="ux-skeleton" style={{ width: "70%", height: "16px" }} />
          <div className="ux-skeleton" style={{ width: "90%", height: "16px" }} />
        </div>
        <div className="ux-skeleton autosim-skeleton-block" />
      </div>
    </div>
  );
}
