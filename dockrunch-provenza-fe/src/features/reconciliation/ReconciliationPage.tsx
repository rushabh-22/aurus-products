import { PageHeadline } from "../../components/common/PageHeadline";
import { StatusPill } from "../../components/common/StatusPill";
import type { ProvenzaDashboard } from "../../types";
import { statusLabel } from "../../utils/format";

type ReconciliationPageProps = {
  dashboard: ProvenzaDashboard;
};

export function ReconciliationPage({ dashboard }: ReconciliationPageProps) {
  return (
    <>
      <PageHeadline
        eyebrow="Pre-authorization reconciliation"
        title="Reconciliation"
        subtitle="Match source document, extraction, QA approval, Cerner dispatch, and payer response for each PA case."
      />
      <div className="recon-grid">
        {dashboard.reconciliation.map((item) => (
          <div className="recon-card" key={item.case_id}>
            <div className="recon-head">
              <div>
                <strong>{item.pa_reference || "Unassigned"}</strong>
                <span>{item.patient_name} - {item.payer_name}</span>
              </div>
              <StatusPill tone={item.reconciliation_status}>{statusLabel(item.reconciliation_status)}</StatusPill>
            </div>
            <div className="stage-list">
              {Object.entries(item.stages).map(([key, stage]) => (
                <div className={`stage-line ${stage.status}`} key={key}>
                  <span>{stage.label}</span>
                  <small>{stage.detail}</small>
                </div>
              ))}
            </div>
            {item.notes.length > 0 && <p className="note-text">{item.notes.join(" ")}</p>}
          </div>
        ))}
      </div>
    </>
  );
}
