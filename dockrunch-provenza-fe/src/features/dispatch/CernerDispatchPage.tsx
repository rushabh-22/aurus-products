import { canUseCerner } from "../../auth/rbac";
import { PageHeadline } from "../../components/common/PageHeadline";
import { StatusPill } from "../../components/common/StatusPill";
import type { ProvenzaCase, SessionPayload } from "../../types";
import { statusLabel } from "../../utils/format";

type CernerDispatchPageProps = {
  cases: ProvenzaCase[];
  session: SessionPayload;
  onDispatch: (caseId: string) => Promise<void>;
  onDecision: (caseId: string, decision: "approved" | "denied" | "needs_info") => Promise<void>;
};

export function CernerDispatchPage({ cases, session, onDispatch, onDecision }: CernerDispatchPageProps) {
  const queue = cases.filter((item) => ["qa_approved", "routed_to_cerner", "awaiting_payer"].includes(item.status));

  return (
    <>
      <PageHeadline
        eyebrow="Cerner interface monitor"
        title="Cerner dispatch"
        subtitle="Send approved cases to Cerner and record payer decisions for reconciliation."
      />
      <div className="dispatch-list">
        {queue.map((item) => (
          <div className="dispatch-card" key={item.id}>
            <div>
              <strong>{item.pa_reference || "Unassigned"}</strong>
              <span>{item.patient_name} - {item.requested_service} - {item.payer_name}</span>
            </div>
            <StatusPill tone={item.status}>{statusLabel(item.status)}</StatusPill>
            <button className="small-btn" disabled={!canUseCerner(session) || item.status !== "qa_approved"} onClick={() => onDispatch(item.id)}>
              Send
            </button>
            <button className="small-btn green" disabled={!canUseCerner(session)} onClick={() => onDecision(item.id, "approved")}>
              Approved
            </button>
            <button className="small-btn red" disabled={!canUseCerner(session)} onClick={() => onDecision(item.id, "denied")}>
              Denied
            </button>
            <button className="small-btn" disabled={!canUseCerner(session)} onClick={() => onDecision(item.id, "needs_info")}>
              Info Req
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
