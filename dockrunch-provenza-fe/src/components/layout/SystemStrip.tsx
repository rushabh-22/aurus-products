export function SystemStrip() {
  return (
    <div className="sor-bar">
      <span className="sor-lbl">Connected</span>
      <span className="sor-chip">
        <span className="s-dot dot-live" /> Django
      </span>
      <span className="sor-chip">
        <span className="s-dot dot-live" /> Document Processor
      </span>
      <span className="sor-chip">
        <span className="s-dot dot-warn" /> Cerner Sandbox
      </span>
      <span className="sor-right">
        Reconciliation <b>enabled</b>
      </span>
    </div>
  );
}
