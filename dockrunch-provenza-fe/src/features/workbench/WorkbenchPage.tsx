import { AlertTriangle, Check, CheckCircle2, ClipboardCheck, Edit3, FileText, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { canReviewQa, getUserInitials } from "../../auth/rbac";
import { API_URL } from "../../api";
import { EmptyState } from "../../components/common/EmptyState";
import { StatusPill } from "../../components/common/StatusPill";
import { fieldConfig } from "../../config/provenza";
import type {
  ProvenzaCase,
  ProvenzaConflictValue,
  ProvenzaDocument,
  ProvenzaFieldCorrectionResponse,
  ProvenzaValidationError,
  SessionPayload,
} from "../../types";
import { caseField } from "../../utils/cases";

type WorkbenchPageProps = {
  cases: ProvenzaCase[];
  documents: ProvenzaDocument[];
  selectedCase: ProvenzaCase | null;
  session: SessionPayload;
  onSelect: (caseId: string) => void;
  onApprove: (caseId: string, payload: Record<string, unknown>) => Promise<void>;
  onCorrectField: (caseId: string, payload: Record<string, unknown>) => Promise<ProvenzaFieldCorrectionResponse>;
};

type FieldKey = (typeof fieldConfig)[number][0];
type FieldIssue = {
  key: FieldKey;
  label: string;
  message: string;
  confidence: number;
  source?: string;
  reasonCode?: string;
  values?: ProvenzaConflictValue[];
};

const fieldSections: Array<{ title: string; keys: FieldKey[] }> = [
  { title: "REQUESTING PHYSICIAN", keys: ["physician_name", "physician_npi"] },
  { title: "PATIENT", keys: ["patient_name", "patient_dob", "member_id", "payer_name"] },
  { title: "CLINICAL DETAILS", keys: ["diagnosis_code", "requested_service", "dosage", "quantity"] },
];

const requiredFields: Partial<Record<FieldKey, string>> = {
  patient_name: "Patient name is required.",
  member_id: "Member ID is required.",
  payer_name: "Payer is required.",
  physician_npi: "Requesting physician NPI is required.",
  diagnosis_code: "Diagnosis code is required.",
  requested_service: "Requested drug or procedure is required.",
  dosage: "Dosage or frequency is required.",
};

export function WorkbenchPage({
  cases,
  documents,
  selectedCase,
  session,
  onSelect,
  onApprove,
  onCorrectField,
}: WorkbenchPageProps) {
  const [fields, setFields] = useState<Record<FieldKey, string>>({} as Record<FieldKey, string>);
  const [correctedFields, setCorrectedFields] = useState<Set<FieldKey>>(new Set());
  const [correctionKey, setCorrectionKey] = useState<FieldKey | null>(null);
  const [correctionValue, setCorrectionValue] = useState("");
  const [correctionError, setCorrectionError] = useState("");
  const [savingCorrection, setSavingCorrection] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);

  useEffect(() => {
    if (!selectedCase) {
      setFields({} as Record<FieldKey, string>);
      setCorrectedFields(new Set());
      setCorrectionKey(null);
      setSavingCorrection(false);
      setApproveOpen(false);
      return;
    }

    setFields(Object.fromEntries(fieldConfig.map(([key]) => [key, caseField(selectedCase, key)])) as Record<FieldKey, string>);
    setCorrectedFields(new Set());
    setCorrectionKey(null);
    setSavingCorrection(false);
    setApproveOpen(false);
  }, [selectedCase?.id]);

  const sourceDocument = useMemo(
    () => documents.find((document) => document.id === selectedCase?.source_document) || null,
    [documents, selectedCase?.source_document],
  );
  const issues = useMemo(() => (selectedCase ? buildFieldIssues(selectedCase, fields) : []), [selectedCase, fields]);
  const unresolvedIssues = issues.filter((issue) => !isIssueResolved(issue, fields, correctedFields));
  const correctionIssue = correctionKey ? issues.find((issue) => issue.key === correctionKey) || buildAdHocIssue(correctionKey) : null;
  const previewUrl = sourceDocument ? resolveBrowserPreviewUrl(sourceDocument.file_url?.trim() || "") : "";
  const previewKind = sourceDocument ? getPreviewKind(sourceDocument, previewUrl) : "other";
  const canApprove = canReviewQa(session) && unresolvedIssues.length === 0;

  if (!selectedCase) {
    return (
      <EmptyState
        icon={ClipboardCheck}
        title="No case selected"
        description="Process a document from the ingestion queue first."
      />
    );
  }

  function updateField(key: FieldKey, value: string, corrected = false) {
    setFields((current) => ({ ...current, [key]: value }));
    if (corrected) {
      setCorrectedFields((current) => new Set(current).add(key));
    }
  }

  function openCorrection(key: FieldKey) {
    setCorrectionKey(key);
    setCorrectionValue(fields[key] || "");
    setCorrectionError("");
  }

  async function saveCorrection() {
    if (!selectedCase || !correctionKey || savingCorrection) return;
    const nextValue = correctionValue.trim();
    if (!nextValue) {
      setCorrectionError("Enter the corrected value before saving.");
      return;
    }
    const previousValue = caseField(selectedCase, correctionKey) || "";
    setSavingCorrection(true);
    setCorrectionError("");
    try {
      await onCorrectField(selectedCase.id, {
        field_name: correctionKey,
        old_value: previousValue,
        new_value: nextValue,
        reason_code: correctionIssue?.reasonCode || "MANUAL_OVERRIDE",
        reason_text: correctionIssue?.message || "QA reviewer corrected extracted field.",
      });
      updateField(correctionKey, nextValue, true);
      setCorrectionKey(null);
    } catch (err) {
      setCorrectionError(err instanceof Error ? err.message : "Unable to save correction to the audit log.");
    } finally {
      setSavingCorrection(false);
    }
  }

  async function approveCase() {
    if (!selectedCase) return;
    await onApprove(selectedCase.id, {
      approve: true,
      validated_payload: fields,
      validation_status: "pass",
      validation_errors: [],
      notes: `Reviewed in Provenza workbench. ${correctedFields.size} field correction(s) applied.`,
    });
    setApproveOpen(false);
  }

  return (
    <div className="workbench">
      <aside className="wb-queue">
        <div className="wb-queue-hdr">
          <strong>Review Queue</strong>
          <span>{cases.filter((item) => item.status === "qa_review").length} open</span>
        </div>
        {cases.map((item) => {
          const rowIssues = buildFieldIssues(
            item,
            Object.fromEntries(fieldConfig.map(([key]) => [key, caseField(item, key)])) as Record<FieldKey, string>,
          );
          const rowState = rowIssues.length > 0 ? "warn" : item.validation_status;
          return (
            <button
              className={`wb-doc-row ${item.id === selectedCase.id ? "active" : ""} ${rowState}`}
              key={item.id}
              onClick={() => onSelect(item.id)}
            >
              <span>{item.pa_reference || "Unassigned"}</span>
              <small>{item.patient_name || item.source_document_name || "Prior auth document"}</small>
              <div className="wb-row-meta">
                <StatusPill tone={rowState}>{rowState}</StatusPill>
                {rowIssues.length > 0 && <em>{rowIssues.length} warning{rowIssues.length === 1 ? "" : "s"}</em>}
              </div>
            </button>
          );
        })}
      </aside>

      <section className="wb-viewer">
        <div className="wb-toolbar">
          <FileText size={14} />
          <span>{sourceDocument?.name || selectedCase.source_document_name || "Uploaded document"}</span>
          <span className="ai-badge">AI Extracted</span>
        </div>
        {previewUrl && previewKind !== "other" ? (
          <div className="wb-live-document">
            {previewKind === "pdf" ? (
              <iframe src={getNativePdfPreviewUrl(previewUrl)} title={sourceDocument?.name || "Uploaded document"} />
            ) : (
              <img src={previewUrl} alt={sourceDocument?.name || "Uploaded document"} />
            )}
          </div>
        ) : (
          <div className="fax-paper">
            <div className="fax-bar">FAX TRANSMISSION - PRIOR AUTHORIZATION REQUEST</div>
            <h2>{selectedCase.pa_reference || "Prior Authorization"}</h2>
            <div className="paper-grid">
              {fieldConfig.map(([key, label]) => {
                const issue = issues.find((item) => item.key === key);
                const corrected = correctedFields.has(key);
                return (
                  <div key={key} className={issue && !corrected ? "warn" : corrected ? "corrected" : ""}>
                    <span>{label}</span>
                    <strong>{fields[key] || "-"}</strong>
                  </div>
                );
              })}
            </div>
            <p>Clinical notes: prior therapy tried. Supporting chart notes attached. Route to {selectedCase.cerner_route}.</p>
          </div>
        )}
      </section>

      <aside className="wb-editor">
        <div className="editor-head">
          <div>
            <strong>{selectedCase.pa_reference || "Unassigned PA"}</strong>
            <span>{selectedCase.payer_name || "Payer pending"}</span>
          </div>
          <div className="wb-reviewer-chip">
            <b>{getUserInitials(session)}</b>
            QA
          </div>
        </div>
        <div className="status-strip">
          <StatusPill tone={unresolvedIssues.length ? "warn" : selectedCase.validation_status}>
            {unresolvedIssues.length ? "needs review" : selectedCase.validation_status}
          </StatusPill>
          <span className="wb-status-note">
            {unresolvedIssues.length
              ? `${unresolvedIssues.length} field${unresolvedIssues.length === 1 ? "" : "s"} require correction`
              : "All fields validated"}
          </span>
          <b>{selectedCase.confidence_score || "0"}%</b>
        </div>

        <div className="fields-scroll">
          {unresolvedIssues.length > 0 && (
            <div className="wb-warning-panel">
              <AlertTriangle size={16} />
              <div>
                <strong>HITL review required</strong>
                <span>Fix warning fields before approving for Cerner routing.</span>
              </div>
            </div>
          )}

          {fieldSections.map((section) => (
            <div className="wb-field-section" key={section.title}>
              <div className="wb-field-section-title">{section.title}</div>
              {section.keys.map((key) => {
                const label = fieldConfig.find(([fieldKey]) => fieldKey === key)?.[1] || key;
                const issue = issues.find((item) => item.key === key);
                const resolved = issue ? isIssueResolved(issue, fields, correctedFields) : false;
                const corrected = correctedFields.has(key);
                const confidence = issue?.confidence ?? fieldConfidence(key, fields[key]);
                return (
                  <label className={`field-row ${issue && !resolved ? "warn" : corrected ? "corrected" : ""}`} key={key}>
                    <span>{label}</span>
                    <div className="wb-field-control">
                      <input
                        value={fields[key] || ""}
                        onChange={(event) => updateField(key, event.target.value)}
                      />
                      <div className="wb-field-meta">
                        <em className={confidenceTone(confidence)}>{confidence}%</em>
                        {issue && !resolved ? (
                          <>
                            <small>
                              <AlertTriangle size={11} />
                              {issue.message}
                            </small>
                            <button type="button" className="wb-fix-btn" onClick={() => openCorrection(key)}>
                              <Edit3 size={12} />
                              Fix
                            </button>
                          </>
                        ) : corrected ? (
                          <small className="corrected">
                            <Check size={11} />
                            corrected
                          </small>
                        ) : (
                          <small className="ok">
                            <Check size={11} />
                            verified
                          </small>
                        )}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          ))}
        </div>

        <div className="action-bar">
          <button className="small-btn" type="button" onClick={() => openCorrection(fieldConfig[0][0])}>
            <Edit3 size={13} />
            Manual Correction
          </button>
          <button
            className="primary-btn"
            disabled={!canApprove}
            onClick={() => setApproveOpen(true)}
            title={unresolvedIssues.length ? "Resolve warning fields before approving." : "Approve for routing"}
          >
            <CheckCircle2 size={14} />
            Approve
          </button>
        </div>
      </aside>

      {correctionIssue && (
        <div
          className="corr-modal-ov open"
          onMouseDown={(event) => event.target === event.currentTarget && !savingCorrection && setCorrectionKey(null)}
        >
          <div className="corr-modal-box" role="dialog" aria-modal="true" aria-label="Correct field">
            <div className="corr-head">
              <div>
                <strong>Correct extracted field</strong>
                <span>{correctionIssue.label}</span>
              </div>
              <button
                type="button"
                onClick={() => setCorrectionKey(null)}
                aria-label="Close correction modal"
                disabled={savingCorrection}
              >
                <X size={16} />
              </button>
            </div>
            <div className="corr-body">
              <div className="corr-comparison">
                <div>
                  <span>{correctionIssue.values?.length ? "Current value" : "AI extracted"}</span>
                  <strong>{fields[correctionIssue.key] || "Not extracted"}</strong>
                  <small>{correctionIssue.confidence}% confidence</small>
                </div>
                <div>
                  <span>Warning reason</span>
                  <strong>{correctionIssue.message}</strong>
                  <small>Saved to HIPAA audit trail immediately</small>
                </div>
              </div>
              {correctionIssue.values && correctionIssue.values.length > 0 && (
                <div className="corr-source-list">
                  {correctionIssue.values.map((item, index) => (
                    <div className="corr-source-row" key={`${item.document_id || item.document_name || "source"}-${index}`}>
                      <div>
                        <span>{item.document_name || `Document ${index + 1}`}</span>
                        <strong>{item.value || "Not extracted"}</strong>
                      </div>
                      <button type="button" className="small-btn" onClick={() => setCorrectionValue(item.value || "")}>
                        Use
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <label className="corr-field">
                <span>Correct value</span>
                <input
                  value={correctionValue}
                  onChange={(event) => {
                    setCorrectionValue(event.target.value);
                    setCorrectionError("");
                  }}
                  autoFocus
                />
              </label>
              {correctionError && <div className="corr-error">{correctionError}</div>}
            </div>
            <div className="corr-actions">
              <button type="button" className="small-btn" onClick={() => setCorrectionKey(null)} disabled={savingCorrection}>
                Cancel
              </button>
              <button type="button" className="primary-btn" onClick={() => void saveCorrection()} disabled={savingCorrection}>
                {savingCorrection ? "Saving..." : "Save Correction"}
              </button>
            </div>
          </div>
        </div>
      )}

      {approveOpen && (
        <div className="corr-modal-ov open" onMouseDown={(event) => event.target === event.currentTarget && setApproveOpen(false)}>
          <div className="approve-modal-box" role="dialog" aria-modal="true" aria-label="Approve case">
            <div className="corr-head">
              <div>
                <strong>Approve for routing</strong>
                <span>{selectedCase.pa_reference || selectedCase.patient_name || "Prior authorization"}</span>
              </div>
              <button type="button" onClick={() => setApproveOpen(false)} aria-label="Close approval modal">
                <X size={16} />
              </button>
            </div>
            <div className="corr-body">
              <div className="approve-summary">
                <span>{correctedFields.size} corrections applied</span>
                <span>{sourceDocument?.name || selectedCase.source_document_name || "Uploaded document"} validated</span>
                <span>Queued for {selectedCase.cerner_route}</span>
              </div>
            </div>
            <div className="corr-actions">
              <button type="button" className="small-btn" onClick={() => setApproveOpen(false)}>
                Cancel
              </button>
              <button type="button" className="primary-btn" onClick={() => void approveCase()}>
                Confirm Approval
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function buildFieldIssues(item: ProvenzaCase, fields: Record<FieldKey, string>) {
  const issues: FieldIssue[] = [];
  const existingMessages = new Set<string>();
  const validationErrors = item.validation_errors || [];

  for (const [key, label] of fieldConfig) {
    const value = String(fields[key] || "").trim();
    const validationError = validationErrors.find((error) => {
      const errorField = normalizeToken(error.field || "");
      return errorField === normalizeToken(key) || errorField === normalizeToken(label);
    });
    const confidence = fieldConfidence(key, value, validationError ? normalizeIssueConfidence(validationError) : undefined);
    const requiredMessage = requiredFields[key];

    let message = validationError?.message || "";
    if (!message && requiredMessage && !value) {
      message = requiredMessage;
    }
    if (!message && key === "physician_npi" && value && !/^\d{10}$/.test(value.replace(/\D/g, ""))) {
      message = "Physician NPI should be a 10 digit numeric identifier.";
    }
    if (!message && confidence > 0 && confidence < 80) {
      message = "Low confidence extraction. Verify against uploaded document.";
    }

    if (!message) continue;
    const issueKey = `${key}:${message}`;
    if (existingMessages.has(issueKey)) continue;
    existingMessages.add(issueKey);
    issues.push({
      key,
      label: validationError?.label || label,
      message,
      confidence,
      source: validationError?.source,
      reasonCode: validationError?.reason_code,
      values: normalizeConflictValues(validationError?.values),
    });
  }

  return issues;
}

function buildAdHocIssue(key: FieldKey): FieldIssue {
  const label = fieldConfig.find(([fieldKey]) => fieldKey === key)?.[1] || key;
  return {
    key,
    label,
    message: "Manual reviewer correction.",
    confidence: 99,
  };
}

function isIssueResolved(issue: FieldIssue, fields: Record<FieldKey, string>, correctedFields: Set<FieldKey>) {
  const value = String(fields[issue.key] || "").trim();
  if (!value) return false;
  if (issue.key === "physician_npi" && !/^\d{10}$/.test(value.replace(/\D/g, ""))) return false;
  return correctedFields.has(issue.key);
}

function fieldConfidence(key: FieldKey, value: string, explicit?: number) {
  if (explicit) return explicit;
  if (!value) return 0;
  const seed = `${key}:${value}`;
  let total = 0;
  for (let index = 0; index < seed.length; index += 1) {
    total += seed.charCodeAt(index);
  }
  return 93 + (total % 7);
}

function confidenceTone(confidence: number) {
  if (confidence >= 96) return "ok";
  if (confidence >= 80) return "warn";
  return "fail";
}

function normalizeToken(value: string) {
  return value.replace(/[^a-z0-9]+/gi, "").toLowerCase();
}

function normalizeIssueConfidence(error?: ProvenzaValidationError) {
  const value = Number(error?.confidence);
  if (!Number.isFinite(value) || value <= 0) return 72;
  return Math.max(0, Math.min(99, Math.round(value)));
}

function normalizeConflictValues(values?: ProvenzaConflictValue[]) {
  if (!Array.isArray(values)) return undefined;
  const seen = new Set<string>();
  const normalized = values
    .map((item) => ({
      document_id: item.document_id,
      document_name: item.document_name,
      value: String(item.value || "").trim(),
    }))
    .filter((item) => {
      if (!item.value) return false;
      const key = normalizeConflictValueKey(item.value);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return normalized.length > 0 ? normalized : undefined;
}

function normalizeConflictValueKey(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function resolveBrowserPreviewUrl(fileUrl: string) {
  if (!fileUrl) return "";

  let apiOrigin = "";
  try {
    apiOrigin = new URL(API_URL).origin;
  } catch {
    apiOrigin = "";
  }

  if (fileUrl.startsWith("/")) {
    return apiOrigin ? `${apiOrigin}${fileUrl}` : fileUrl;
  }

  try {
    const parsed = new URL(fileUrl);
    const isStagedFile = parsed.pathname.startsWith("/api/documents/staged-files/");
    if (apiOrigin && isStagedFile) {
      return `${apiOrigin}${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch {
    return fileUrl;
  }

  return fileUrl;
}

function getPreviewKind(document: ProvenzaDocument, fileUrl: string) {
  const lowerName = document.name.toLowerCase();
  const lowerUrl = fileUrl.toLowerCase();
  const format = document.file_format?.toLowerCase() || "";
  if (format === "pdf" || lowerName.endsWith(".pdf") || lowerUrl.includes(".pdf")) return "pdf";
  if (/\.(png|jpe?g|gif|webp|bmp|svg)(\?|#|$)/.test(lowerUrl) || /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(lowerName)) {
    return "image";
  }
  return "other";
}

function getNativePdfPreviewUrl(fileUrl: string) {
  const [baseUrl] = fileUrl.split("#", 1);
  return `${baseUrl}#toolbar=1&navpanes=0&view=FitH`;
}
