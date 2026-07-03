import { PageHeadline } from "../../components/common/PageHeadline";
import { Kpi } from "../../components/common/Kpi";
import { StatusPill } from "../../components/common/StatusPill";
import { canUseCerner } from "../../auth/rbac";
import type { ProvenzaCase, SessionPayload } from "../../types";
import { statusLabel } from "../../utils/format";

type PaQueuePageProps = {
  cases: ProvenzaCase[];
  session: SessionPayload;
  onDispatch: (caseId: string) => Promise<void>;
};

export function PaQueuePage({ cases, session, onDispatch }: PaQueuePageProps) {
  return (
    <>
      <PageHeadline
        eyebrow="Cerner Millennium - PA tracking"
        title="PA queue"
        subtitle="Approved QA cases arrive here for Cerner routing and payer tracking."
      />
      <div className="kpi-strip">
        <Kpi label="Ready for Cerner" value={cases.filter((item) => item.status === "qa_approved").length} tone="gold" />
        <Kpi label="Awaiting Payer" value={cases.filter((item) => item.status === "awaiting_payer").length} tone="blue" />
        <Kpi label="Approved" value={cases.filter((item) => item.status === "approved").length} tone="green" />
        <Kpi label="Denied" value={cases.filter((item) => item.status === "denied").length} tone="red" />
      </div>
      <div className="pa-table-wrap">
        {cases.map((item) => (
          <div className="pa-row" key={item.id}>
            <div>
              <strong>{item.pa_reference || "Unassigned"}</strong>
              <span>{item.patient_name} - {item.requested_service}</span>
            </div>
            <div>{item.payer_name}</div>
            <StatusPill tone={item.status}>{statusLabel(item.status)}</StatusPill>
            <button className="small-btn" disabled={!canUseCerner(session) || item.status !== "qa_approved"} onClick={() => onDispatch(item.id)}>
              Dispatch
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
