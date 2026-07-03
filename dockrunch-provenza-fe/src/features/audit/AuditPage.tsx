import { useEffect, useMemo, useState } from "react";
import { Download, Search, ShieldCheck, Trash2 } from "lucide-react";

import { api } from "../../api";
import { PageHeadline } from "../../components/common/PageHeadline";
import type { ProvenzaAuditEvent, SessionPayload } from "../../types";

const filters = [
  { id: "all", label: "All Events" },
  { id: "ingest", label: "Ingested" },
  { id: "correct", label: "Corrected" },
  { id: "approve", label: "Approved" },
  { id: "route", label: "Routed" },
  { id: "reject", label: "Rejected" },
] as const;

type AuditFilter = (typeof filters)[number]["id"];

type AuditPageProps = {
  session: SessionPayload;
};

type AuditGroupSummary = {
  group_id: string;
  group_label: string;
  document_ids: Set<string>;
  document_names: Set<string>;
  document_types: Set<string>;
  pa_references: Set<string>;
  member_ids: Set<string>;
  payer_names: Set<string>;
  document_type_name?: string;
  pa_reference?: string;
  patient_name?: string;
  member_id?: string;
  payer_name?: string;
  requested_service?: string;
  latestEvent: ProvenzaAuditEvent;
  eventCount: number;
  correctionCount: number;
  routed: boolean;
  approved: boolean;
  document_count?: number;
  document_names_list?: string[];
  document_types_list?: string[];
  pa_references_list?: string[];
  member_ids_list?: string[];
  payer_names_list?: string[];
};

export function AuditPage({ session }: AuditPageProps) {
  const workspaceId = session.active_workspace?.id || session.current_context?.workspace.id || "";
  const [events, setEvents] = useState<ProvenzaAuditEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState<AuditFilter>("all");
  const [search, setSearch] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState("");

  useEffect(() => {
    let mounted = true;
    if (!workspaceId) return;

    setLoading(true);
    setError("");
    api
      .auditLog(workspaceId)
      .then((data) => {
        if (!mounted) return;
        setEvents(data);
        setSelectedGroupId((current) =>
          current && data.some((event) => auditGroupId(event) === current) ? current : auditGroupId(data[0]),
        );
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : "Unable to load audit log.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [workspaceId]);

  const visibleEvents = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return events.filter((event) => {
      if (!matchesFilter(event, filter)) return false;
      if (!normalizedSearch) return true;
      return [
        event.document_short_id,
        event.document_uuid,
        event.document_name,
        event.document_type_name,
        event.pa_reference,
        event.patient_name,
        event.member_id,
        event.payer_name,
        event.requested_service,
        event.event_label,
        eventDetail(event),
        event.actor_name,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(normalizedSearch));
    });
  }, [events, filter, search]);

  const groupSummaries = useMemo(() => {
    const summaries = new Map<string, AuditGroupSummary>();

    [...events]
      .sort((a, b) => b.event_seq - a.event_seq)
      .forEach((event) => {
        const groupId = auditGroupId(event);
        const current = summaries.get(groupId);
        if (!current) {
          summaries.set(groupId, {
            group_id: groupId,
            group_label: auditGroupLabel(event),
            document_ids: new Set([event.document_uuid]),
            document_names: new Set(event.document_name ? [event.document_name] : []),
            document_types: new Set(event.document_type_name ? [event.document_type_name] : []),
            pa_references: new Set(event.pa_reference ? [event.pa_reference] : []),
            member_ids: new Set(event.member_id ? [event.member_id] : []),
            payer_names: new Set(event.payer_name ? [event.payer_name] : []),
            document_type_name: event.document_type_name,
            pa_reference: event.pa_reference,
            patient_name: event.patient_name,
            member_id: event.member_id,
            payer_name: event.payer_name,
            requested_service: event.requested_service,
            latestEvent: event,
            eventCount: 1,
            correctionCount: event.event_type === "FIELD_CORRECTED" ? 1 : 0,
            routed: event.event_type === "ROUTED_TO_CERNER",
            approved: event.event_type === "APPROVED_FOR_ROUTING",
          });
          return;
        }

        current.eventCount += 1;
        current.document_ids.add(event.document_uuid);
        if (event.document_name) current.document_names.add(event.document_name);
        if (event.document_type_name) current.document_types.add(event.document_type_name);
        if (event.pa_reference) current.pa_references.add(event.pa_reference);
        if (event.member_id) current.member_ids.add(event.member_id);
        if (event.payer_name) current.payer_names.add(event.payer_name);
        if (!current.pa_reference && event.pa_reference) current.pa_reference = event.pa_reference;
        if (!current.patient_name && event.patient_name) current.patient_name = event.patient_name;
        if (!current.member_id && event.member_id) current.member_id = event.member_id;
        if (!current.payer_name && event.payer_name) current.payer_name = event.payer_name;
        if (!current.requested_service && event.requested_service) current.requested_service = event.requested_service;
        if (event.event_type === "FIELD_CORRECTED") current.correctionCount += 1;
        if (event.event_type === "ROUTED_TO_CERNER") current.routed = true;
        if (event.event_type === "APPROVED_FOR_ROUTING") current.approved = true;
      });

    return Array.from(summaries.values())
      .map((summary) => ({
        ...summary,
        document_count: summary.document_ids.size,
        document_names_list: Array.from(summary.document_names),
        document_types_list: Array.from(summary.document_types),
        pa_references_list: Array.from(summary.pa_references),
        member_ids_list: Array.from(summary.member_ids),
        payer_names_list: Array.from(summary.payer_names),
      }))
      .sort(
        (a, b) =>
          new Date(b.latestEvent.occurred_at).getTime() - new Date(a.latestEvent.occurred_at).getTime() ||
          b.latestEvent.event_seq - a.latestEvent.event_seq,
      );
  }, [events]);

  const selectedGroupEvents = useMemo(() => {
    const targetGroupId = selectedGroupId || groupSummaries[0]?.group_id || "";
    return events
      .filter((event) => auditGroupId(event) === targetGroupId)
      .sort((a, b) => new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime() || a.event_seq - b.event_seq);
  }, [groupSummaries, events, selectedGroupId]);

  const selectedGroup = groupSummaries.find((summary) => summary.group_id === selectedGroupId) || groupSummaries[0];
  const selectedEvent = selectedGroupEvents[selectedGroupEvents.length - 1] || visibleEvents[0] || events[0];
  const documentCount = new Set(events.map((event) => event.document_uuid)).size;
  const correctionCount = selectedGroupEvents.filter((event) => event.event_type === "FIELD_CORRECTED").length;
  const routed = selectedGroupEvents.some((event) => event.event_type === "ROUTED_TO_CERNER");
  const approved = selectedGroupEvents.some((event) => event.event_type === "APPROVED_FOR_ROUTING");

  const selectGroup = (groupId: string) => {
    if (!groupId) return;
    setSelectedGroupId(groupId);
  };

  const exportCsv = () => {
    const header = ["Timestamp", "PA Reference", "Document", "Action", "Patient", "Detail", "Actor", "Hash"];
    const rows = visibleEvents.map((event) =>
      [
        formatTableTimestamp(event.occurred_at),
        event.pa_reference || "",
        event.document_name,
        eventActionLabel(event),
        event.patient_name || "",
        eventTableDetail(event),
        event.actor_name,
        event.row_hash,
      ]
        .map(csvValue)
        .join(","),
    );
    const blob = new Blob([[header.map(csvValue).join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `provenza-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const clearAuditLog = async () => {
    if (!workspaceId || clearing) return;
    const confirmed = window.confirm("Clear all audit log events for this Provenza workspace?");
    if (!confirmed) return;

    setClearing(true);
    setError("");
    setNotice("");
    try {
      const result = await api.clearAuditLog(workspaceId);
      setEvents([]);
      setSelectedGroupId("");
      setNotice(`Cleared ${result.deleted_events} audit event${result.deleted_events === 1 ? "" : "s"}.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to clear audit log.");
    } finally {
      setClearing(false);
    }
  };

  return (
    <>
      <PageHeadline
        eyebrow="DoKrunch Intelligence · Compliance & Traceability"
        title="Audit log"
        subtitle={`Chronological document, QA, routing, and payer events · ${events.length} events`}
        action={
          <div className="audit-head-actions">
            <button className="small-btn red audit-clear-btn" onClick={() => void clearAuditLog()} disabled={clearing || !events.length}>
              <Trash2 />
              {clearing ? "Clearing..." : "Clear Audit Log"}
            </button>
            <button className="small-btn audit-export-btn" onClick={exportCsv} disabled={!visibleEvents.length}>
              <Download />
              Export CSV
            </button>
          </div>
        }
      />

      {notice && <div className="notice success">{notice}</div>}
      {error && <div className="notice error">{error}</div>}

      <section className="audit-thread">
        <div className="audit-thread-header">
          <div className="audit-thread-icon">
            <ShieldCheck />
          </div>
          <div>
            <div className="audit-thread-title">
              Patient Case — {selectedGroup?.group_label || "No patient"}
            </div>
            <div className="audit-thread-subtitle">
              {selectedGroup ? groupDetailLine(selectedGroup) : selectedEvent?.patient_name || "Patient pending"}
            </div>
          </div>
          <div className="audit-thread-badges">
            <span className="audit-status-pill blue">{selectedGroup?.document_count || 0} documents</span>
            <span className={`audit-status-pill ${routed ? "green" : approved ? "amber" : "blue"}`}>
              {routed ? "Routed to Cerner" : approved ? "Approved" : "In review"}
            </span>
            <span className="audit-status-pill amber">{correctionCount} corrections</span>
          </div>
        </div>

        <div className="audit-thread-body">
          {loading && !selectedGroupEvents.length ? (
            <div className="audit-empty">Loading document audit events...</div>
          ) : selectedGroupEvents.length ? (
            <div className="audit-timeline">
              {selectedGroupEvents.map((event, index) => (
                <div className="audit-timeline-item" key={event.id}>
                  <div className="audit-timeline-rail">
                    <div className={`audit-timeline-dot ${eventClass(event)}`}>{eventShortCode(event)}</div>
                    {index < selectedGroupEvents.length - 1 && <div className="audit-timeline-line" />}
                  </div>
                  <div className="audit-timeline-content">
                    <div className="audit-time">{formatTimelineTimestamp(event.occurred_at)}</div>
                    <div className="audit-timeline-title">{eventTimelineTitle(event)}</div>
                    <div className="audit-timeline-detail">{eventNarrative(event)}</div>
                    <div className="audit-code">
                      {eventTechnicalLine(event)}
                    </div>
                    <div className="audit-actor-chip">
                      <span>{event.actor_initials}</span>
                      {event.actor_name}
                      {event.actor_role ? ` · ${event.actor_role}` : ""}
                    </div>
                    <div className="audit-code">
                      SEQ: {event.event_seq} · SOURCE: {event.source_system_label} · HASH: {event.row_hash.slice(0, 12)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="audit-empty">No audit events are available for this workspace yet.</div>
          )}
        </div>
      </section>

      <section className="audit-controls" aria-label="Audit log filters">
        {filters.map((item) => (
          <button
            key={item.id}
            className={`audit-filter-chip ${filter === item.id ? "active" : ""}`}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </button>
        ))}
        <label className="audit-search">
          <Search />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search patient, member, PA, document, action..."
          />
        </label>
        <span className="audit-count">
          <strong>{visibleEvents.length}</strong> events shown · {documentCount} documents
        </span>
      </section>

      <div className="audit-hint">
        <span>Click an audit row to focus its timeline.</span>
        <span>AI and system events are separated from human QA actions.</span>
        <span>Immutable hash chain active.</span>
      </div>

      <div className="audit-table-wrap">
        <table className="audit-table">
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>PA / Document</th>
              <th>Action</th>
              <th>Patient / Service</th>
              <th>Detail</th>
              <th>User / System</th>
            </tr>
          </thead>
          <tbody>
            {visibleEvents.map((event) => (
              <tr
                key={event.id}
                className={auditGroupId(event) === selectedGroup?.group_id ? "selected" : ""}
                onClick={() => selectGroup(auditGroupId(event))}
              >
                <td className="mono">{formatTableTimestamp(event.occurred_at)}</td>
                <td>
                  <strong>{event.document_short_id}</strong>
                  {event.pa_reference && <span>PA {event.pa_reference}</span>}
                  <span>{event.document_name || event.document_uuid}</span>
                </td>
                <td>
                  <span className={`audit-action-badge ${eventClass(event)}`}>{eventActionLabel(event)}</span>
                </td>
                <td>
                  <strong>{event.patient_name || event.document_type_name || "Document"}</strong>
                  <span>{patientEventLine(event)}</span>
                </td>
                <td>{eventTableDetail(event)}</td>
                <td>
                  <div className="audit-user">
                    <span className={event.actor_type === "HUMAN" ? "human" : ""}>{event.actor_initials}</span>
                    <div>
                      <strong>{event.actor_name}</strong>
                      <small>{event.actor_role || event.actor_type.replace("_", " ")}</small>
                    </div>
                  </div>
                </td>
              </tr>
            ))}
            {!visibleEvents.length && (
              <tr>
                <td colSpan={6} className="audit-empty-cell">
                  {loading ? "Loading audit log..." : "No audit events match the current filter."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function matchesFilter(event: ProvenzaAuditEvent, filter: AuditFilter) {
  if (filter === "all") return true;
  if (filter === "ingest") {
    return ["FAX_RECEIVED", "AI_EXTRACTION_COMPLETE", "CLASSIFICATION_ASSIGNED", "FLAGGED_HITL"].includes(
      event.event_type,
    );
  }
  if (filter === "correct") return ["FIELD_CORRECTED", "FIELD_CONFIRMED"].includes(event.event_type);
  if (filter === "approve") return event.event_type === "APPROVED_FOR_ROUTING";
  if (filter === "route") return ["ROUTED_TO_CERNER", "PAYER_SUBMITTED", "PAYER_RESPONSE"].includes(event.event_type);
  if (filter === "reject") return ["REJECTED", "VALIDATION_FAILED", "SLA_BREACH"].includes(event.event_type);
  return true;
}

function eventClass(event: ProvenzaAuditEvent) {
  if (["FAX_RECEIVED", "CLASSIFICATION_ASSIGNED", "AI_EXTRACTION_COMPLETE"].includes(event.event_type)) return "ingest";
  if (event.event_type === "FLAGGED_HITL") return "flag";
  if (["FIELD_CORRECTED", "FIELD_CONFIRMED"].includes(event.event_type)) return "correct";
  if (event.event_type === "APPROVED_FOR_ROUTING") return "approve";
  if (["ROUTED_TO_CERNER", "PAYER_SUBMITTED", "PAYER_RESPONSE"].includes(event.event_type)) return "route";
  if (["REJECTED", "VALIDATION_FAILED", "SLA_BREACH"].includes(event.event_type)) return "reject";
  return "system";
}

function eventShortCode(event: ProvenzaAuditEvent) {
  if (event.event_type === "FAX_RECEIVED") return "IN";
  if (event.event_type === "AI_EXTRACTION_COMPLETE") return "AI";
  if (event.event_type === "CLASSIFICATION_ASSIGNED") return "CL";
  if (event.event_type === "FLAGGED_HITL") return "QA";
  if (event.event_type === "FIELD_CORRECTED") return "FX";
  if (event.event_type === "APPROVED_FOR_ROUTING") return "OK";
  if (event.event_type === "ROUTED_TO_CERNER") return "RT";
  if (event.event_type === "PAYER_RESPONSE") return "PR";
  if (event.event_type === "REJECTED") return "RJ";
  return "EV";
}

function eventDetail(event: ProvenzaAuditEvent) {
  if (event.event_type === "FIELD_CORRECTED" && event.field_name) {
    const oldValue = event.old_value || "blank";
    const newValue = event.new_value || "blank";
    return `${humanFieldLabel(event.field_name)}: "${oldValue}" -> "${newValue}"`;
  }
  return event.detail;
}

function eventTimelineTitle(event: ProvenzaAuditEvent) {
  if (event.event_type === "FAX_RECEIVED") return "Fax received - Ingestion Queue";
  if (event.event_type === "CLASSIFICATION_ASSIGNED") {
    return `Document classified - ${metaText(event, "document_type") || event.document_type_name || "Document"}`;
  }
  if (event.event_type === "AI_EXTRACTION_COMPLETE") {
    const confidence = eventConfidence(event);
    return `AI extraction complete${confidence ? ` - ${confidence}` : ""}`;
  }
  if (event.event_type === "FLAGGED_HITL") return "Flagged for HITL review - routed to Workbench";
  if (event.event_type === "FIELD_CORRECTED") return `Field corrected - ${humanFieldLabel(event.field_name || "field")}`;
  if (event.event_type === "APPROVED_FOR_ROUTING") return "Approved for routing - all fields validated";
  if (event.event_type === "ROUTED_TO_CERNER") return `Routed to ${metaText(event, "cerner_route") || "Cerner PA Queue"}`;
  if (event.event_type === "PAYER_RESPONSE") return `Payer response recorded - ${metaText(event, "decision") || event.outcome}`;
  if (event.event_type === "VALIDATION_FAILED") return "Validation failed - reviewer attention required";
  if (event.event_type === "VALIDATION_RUN") return `Validation run - ${metaText(event, "validation_status") || event.outcome}`;
  return event.event_label;
}

function eventNarrative(event: ProvenzaAuditEvent) {
  if (event.event_type === "FAX_RECEIVED") {
    return `Document received via ${event.source_system_label || event.source_system}. Assigned ID ${event.document_short_id}. Batch ${event.batch_id || "unbatched"}.`;
  }
  if (event.event_type === "CLASSIFICATION_ASSIGNED") {
    return `Document classified as ${metaText(event, "document_type") || event.document_type_name || "document"}.`;
  }
  if (event.event_type === "AI_EXTRACTION_COMPLETE") {
    const fields = metaText(event, "fields_extracted");
    return `OCR, classification, and field extraction completed. ${fields ? `${fields} fields extracted.` : "Fields extracted."}`;
  }
  if (event.event_type === "FLAGGED_HITL") {
    return metaText(event, "reason") || "Document automatically flagged and routed to Workbench HITL for human review.";
  }
  if (event.event_type === "FIELD_CORRECTED") {
    const oldValue = event.old_value || "blank";
    const newValue = event.new_value || "blank";
    const reason = event.reason_label || event.reason_text || event.reason_code || "Manual reviewer correction";
    return `AI extracted: "${oldValue}" -> Corrected to: "${newValue}". Reason: ${reason}.`;
  }
  if (event.event_type === "APPROVED_FOR_ROUTING") {
    return `${event.actor_name} approved the document after QA validation. Document marked approved and queued for routing.`;
  }
  if (event.event_type === "ROUTED_TO_CERNER") {
    return `Message dispatched to ${metaText(event, "cerner_route") || "Cerner PA Queue"}. PA reference ${event.pa_reference || "pending"} is awaiting payer activity.`;
  }
  if (event.event_type === "PAYER_RESPONSE") {
    return `Payer decision recorded: ${metaText(event, "decision") || event.outcome.toLowerCase()}.`;
  }
  return event.detail;
}

function eventTechnicalLine(event: ProvenzaAuditEvent) {
  if (event.event_type === "FAX_RECEIVED") {
    return `DOC: ${event.document_short_id} · SOURCE: ${event.source_system} · BATCH: ${event.batch_id || "unbatched"} · SEQ: ${event.event_seq}`;
  }
  if (event.event_type === "AI_EXTRACTION_COMPLETE") {
    return `DOC: ${event.document_short_id} · CLASSIFICATION: ${event.document_type_name || metaText(event, "document_type") || "Document"} · FIELDS: ${metaText(event, "fields_extracted") || "n/a"} · SEQ: ${event.event_seq}`;
  }
  if (event.event_type === "FLAGGED_HITL") {
    return `DOC: ${event.document_short_id} · QUEUE: ${metaText(event, "queue") || "QA Workbench"} · STATUS: ${metaText(event, "validation_status") || event.outcome}`;
  }
  if (event.event_type === "FIELD_CORRECTED") {
    return `FIELD: ${humanFieldLabel(event.field_name || "field")} · OLD: "${event.old_value || "blank"}" · NEW: "${event.new_value || "blank"}" · CONF: ${confidenceTransition(event)}`;
  }
  if (event.event_type === "APPROVED_FOR_ROUTING") {
    return `DOC: ${event.document_short_id} · VALIDATION: ${metaText(event, "validation_status") || "pass"} · ERRORS: ${metaText(event, "validation_errors") || "0"}`;
  }
  if (event.event_type === "ROUTED_TO_CERNER") {
    return `CERNER_QUEUE: ${metaText(event, "cerner_route") || "PA Queue"} · MESSAGE: ${metaText(event, "cerner_message_id") || "pending"} · PA_REF: ${event.pa_reference || "pending"}`;
  }
  return `DOC: ${event.document_short_id} · SOURCE: ${event.source_system_label} · HASH: ${event.row_hash.slice(0, 12)}`;
}

function eventActionLabel(event: ProvenzaAuditEvent) {
  if (["FAX_RECEIVED", "CLASSIFICATION_ASSIGNED", "AI_EXTRACTION_COMPLETE"].includes(event.event_type)) return "Ingested";
  if (event.event_type === "FLAGGED_HITL") return "Flagged";
  if (["FIELD_CORRECTED", "FIELD_CONFIRMED"].includes(event.event_type)) return "Corrected";
  if (event.event_type === "APPROVED_FOR_ROUTING") return "Approved";
  if (["ROUTED_TO_CERNER", "PAYER_SUBMITTED"].includes(event.event_type)) return "Routed";
  if (event.event_type === "PAYER_RESPONSE") return "Payer";
  if (["REJECTED", "VALIDATION_FAILED", "SLA_BREACH"].includes(event.event_type)) return "Rejected";
  return event.event_label;
}

function eventTableDetail(event: ProvenzaAuditEvent) {
  if (event.event_type === "FIELD_CORRECTED" && event.field_name) return eventDetail(event);
  if (event.event_type === "FAX_RECEIVED") return `Received · ${event.source_system} · ${event.batch_id || "unbatched"}`;
  if (event.event_type === "AI_EXTRACTION_COMPLETE") {
    return `AI extracted · ${eventConfidence(event) || "completed"} · ${metaText(event, "fields_extracted") || "fields"} fields`;
  }
  if (event.event_type === "FLAGGED_HITL") return `HITL flag · ${metaText(event, "reason") || "human review required"}`;
  if (event.event_type === "APPROVED_FOR_ROUTING") return "Approved - all fields validated";
  if (event.event_type === "ROUTED_TO_CERNER") return `Routed to ${metaText(event, "cerner_route") || "Cerner PA Queue"}`;
  return event.detail;
}

function groupDetailLine(group: AuditGroupSummary) {
  const paReferences = group.pa_references_list?.length
    ? group.pa_references_list.join(", ")
    : group.pa_reference || "Pending";
  const memberIds = group.member_ids_list?.length
    ? group.member_ids_list.join(", ")
    : group.member_id || "Pending";
  const payerNames = group.payer_names_list?.length
    ? group.payer_names_list.join(", ")
    : group.payer_name || "Pending";
  const documentTypes = group.document_types_list?.length ? group.document_types_list.join(", ") : "Documents pending type";
  const pieces = [
    `Audit key: ${auditGroupKeyLabel(group.group_id)}`,
    `Member ID: ${memberIds}`,
    `Patient: ${group.patient_name || group.group_label || "Pending"}`,
    `PA ID: ${paReferences}`,
    `Payer: ${payerNames}`,
    `Documents: ${documentTypes}`,
  ];
  return pieces.join(" · ");
}

function patientEventLine(event: ProvenzaAuditEvent) {
  const pieces = [
    event.member_id ? `Member ${event.member_id}` : "",
    event.pa_reference ? `PA ${event.pa_reference}` : "",
    event.payer_name,
    event.requested_service,
    event.document_type_name,
  ];
  return pieces.filter(Boolean).join(" · ") || "Patient identity pending";
}

function humanFieldLabel(fieldName: string) {
  return fieldName
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function auditGroupId(event?: ProvenzaAuditEvent) {
  if (!event) return "";
  const member = normalizeGroupPart(event.member_id);
  const patient = normalizePatientNameKey(event.patient_name);
  const payer = normalizeGroupPart(event.payer_name);
  const paReference = normalizeGroupPart(event.pa_reference);
  const service = normalizeGroupPart(event.requested_service);
  if (patient) return `patient:${patient}`;
  if (member) return `member:${member}:payer:${payer || "unknown"}`;
  if (paReference && service) return `pa:${paReference}:service:${service}`;
  if (paReference) return `pa:${paReference}`;
  if (event.case_id) return `case:${event.case_id}`;
  if (event.product_record_id) return `record:${event.product_record_id}`;
  return `document:${event.document_uuid}`;
}

function auditGroupLabel(event: ProvenzaAuditEvent) {
  if (event.patient_name) return event.patient_name;
  if (event.member_id) return `Member ${event.member_id}`;
  if (event.pa_reference) return event.pa_reference;
  return event.document_short_id || "Unassigned patient";
}

function normalizeGroupPart(value?: string) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function normalizePatientNameKey(value?: string) {
  const tokens = String(value || "")
    .trim()
    .toLowerCase()
    .match(/[a-z0-9]+/g);
  if (!tokens?.length) return "";
  const significantTokens = tokens.filter((token) => token.length > 1);
  return (significantTokens.length >= 2 ? significantTokens : tokens).sort().join(" ");
}

function auditGroupKeyLabel(groupId: string) {
  if (groupId.startsWith("document-set:")) return "Upload batch + canonical patient name";
  if (groupId.startsWith("patient:")) return "Canonical patient name";
  if (groupId.startsWith("member:")) return "Member ID + payer";
  if (groupId.startsWith("pa:")) return "PA reference";
  if (groupId.startsWith("case:")) return "Backend case";
  if (groupId.startsWith("record:")) return "Document set";
  return "Document";
}

function formatTimelineTimestamp(value?: string) {
  const parts = timestampParts(value);
  if (!parts) return "-";
  return `${parts.date} · ${parts.time}`;
}

function formatTableTimestamp(value?: string) {
  const parts = timestampParts(value);
  if (!parts) return "-";
  return `${parts.date} ${parts.time}`;
}

function timestampParts(value?: string) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (item: number) => String(item).padStart(2, "0");
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
  };
}

function metaText(event: ProvenzaAuditEvent, key: string) {
  const value = event.metadata?.[key];
  if (value === undefined || value === null || value === "") return "";
  if (Array.isArray(value)) return String(value.length);
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function eventConfidence(event: ProvenzaAuditEvent) {
  const value = event.confidence_after ?? event.metadata?.confidence_score ?? event.metadata?.confidence;
  if (value === undefined || value === null || value === "") return "";
  const numeric = Number(value);
  return Number.isFinite(numeric) ? `${numeric.toFixed(numeric % 1 === 0 ? 0 : 1)}% confidence` : `${value}% confidence`;
}

function confidenceTransition(event: ProvenzaAuditEvent) {
  const before = event.confidence_before ? `${event.confidence_before}%` : "AI";
  const after = event.confidence_after ? `${event.confidence_after}%` : "100%";
  return `${before}->${after}`;
}

function csvValue(value: unknown) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}
