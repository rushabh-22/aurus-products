import { RefreshCw, ShieldCheck } from "lucide-react";

import { statusLabel } from "../../utils/format";

type PendingValidationProps = {
  status: string;
  loading: boolean;
  onRefresh: () => void;
};

export function PendingValidation({ status, loading, onRefresh }: PendingValidationProps) {
  return (
    <section className="content centered">
      <div className="empty-card">
        <ShieldCheck size={34} />
        <h2>Company validation is {statusLabel(status)}</h2>
        <p>The workspace stays in review mode until Django admin approves the company profile.</p>
        <button className="primary-btn" onClick={onRefresh} disabled={loading}>
          <RefreshCw size={14} />
          Refresh Status
        </button>
      </div>
    </section>
  );
}
