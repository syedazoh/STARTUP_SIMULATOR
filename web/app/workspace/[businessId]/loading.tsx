export default function CommandCenterLoading() {
  return (
    <div className="autosim-boardroom-container" role="status" aria-label="Loading command center">
      <div className="autosim-shell-glass autosim-loading-shell">
        <div className="ux-skeleton" style={{ width: "160px", height: "14px" }} />
        <div className="ux-skeleton" style={{ width: "320px", height: "36px" }} />
        <div className="autosim-skeleton-grid">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="autosim-skeleton-card">
              <div className="ux-skeleton" style={{ width: "55%", height: "14px" }} />
              <div className="ux-skeleton" style={{ width: "45%", height: "28px" }} />
            </div>
          ))}
        </div>
        <div className="ux-skeleton autosim-skeleton-block" />
      </div>
    </div>
  );
}
