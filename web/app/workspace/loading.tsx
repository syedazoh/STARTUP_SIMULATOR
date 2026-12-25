export default function WorkspaceLoading() {
  return (
    <div className="autosim-boardroom-container" role="status" aria-label="Loading your startups">
      <div className="autosim-shell-glass autosim-loading-shell">
        <div className="ux-skeleton" style={{ width: "220px", height: "32px" }} />
        <div className="ux-skeleton" style={{ width: "55%", height: "16px" }} />
        <div className="autosim-skeleton-grid">
          <div className="autosim-skeleton-card">
            <div className="ux-skeleton" style={{ width: "60%", height: "20px" }} />
            <div className="ux-skeleton" style={{ width: "40%", height: "14px" }} />
            <div className="ux-skeleton" style={{ width: "100%", height: "38px" }} />
          </div>
          <div className="autosim-skeleton-card">
            <div className="ux-skeleton" style={{ width: "52%", height: "20px" }} />
            <div className="ux-skeleton" style={{ width: "36%", height: "14px" }} />
            <div className="ux-skeleton" style={{ width: "100%", height: "38px" }} />
          </div>
        </div>
      </div>
    </div>
  );
}
