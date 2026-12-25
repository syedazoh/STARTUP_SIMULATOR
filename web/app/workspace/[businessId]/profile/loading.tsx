export default function BusinessProfileLoading() {
  return (
    <div className="autosim-boardroom-container" role="status" aria-label="Loading business profile">
      <div className="autosim-shell-glass autosim-loading-shell">
        <div className="ux-skeleton" style={{ width: "220px", height: "32px" }} />
        <div className="autosim-skeleton-grid">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="autosim-skeleton-card">
              <div className="ux-skeleton" style={{ width: "50%", height: "14px" }} />
              <div className="ux-skeleton" style={{ width: "45%", height: "28px" }} />
            </div>
          ))}
        </div>
        <div className="ux-skeleton autosim-skeleton-block" />
      </div>
    </div>
  );
}
