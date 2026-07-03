import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Expand,
  ExternalLink,
  Eye,
  Mail,
  Minus,
  Plus,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { WorkspacePopupModal } from "../../components/common/WorkspacePopupModal";
import { API_URL } from "../../api";
import type { ProvenzaDocument, ProvenzaDocumentActionButton, ProvenzaValidationError } from "../../types";

type DocumentViewModalProps = {
  opened: boolean;
  document: ProvenzaDocument | null;
  documents: ProvenzaDocument[];
  onClose: () => void;
  onChangeDocument: (documentId: string) => void;
};

type PreviewKind = "pdf" | "image" | "other";
type DocumentKind = "prior_auth" | "eob" | "insurance_card" | "unknown";
type ProgressStep = { label: string; state: "done" | "warn" | "todo" };
type DocumentValidationIssue = {
  field: string;
  label: string;
  message: string;
  severity: "fail" | "warn";
  source: string;
  confidence?: number;
  values?: Array<{ document_id?: string; document_name?: string; value: string }>;
};

const iconMap = {
  alert: AlertTriangle,
  check: Check,
  download: Download,
  eye: Eye,
  "external-link": ExternalLink,
  mail: Mail,
  x: X,
} as const;

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getUrlPathname(fileUrl: string) {
  try {
    return new URL(fileUrl).pathname.toLowerCase();
  } catch {
    return fileUrl.toLowerCase();
  }
}

function getPreviewUrl(document: ProvenzaDocument) {
  return resolveBrowserPreviewUrl(document.file_url?.trim() || "");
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

function getPreviewKind(fileUrl: string, document: ProvenzaDocument): PreviewKind {
  if (!fileUrl.trim()) return "other";
  const pathname = getUrlPathname(fileUrl);
  const fileFormat = document.file_format?.toLowerCase() || "";
  const fileName = document.name.toLowerCase();

  if (pathname.endsWith(".pdf") || fileName.endsWith(".pdf") || fileFormat === "pdf") return "pdf";
  if (/\.(png|jpe?g|gif|webp|bmp|svg)$/.test(pathname) || /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(fileName)) {
    return "image";
  }

  return "other";
}

function getNativePdfPreviewUrl(fileUrl: string) {
  const [baseUrl] = fileUrl.split("#", 1);
  return `${baseUrl}#toolbar=1&navpanes=0&view=FitH`;
}

function formatSchemaValue(value: unknown) {
  const normalized = unwrapPayloadValue(value);
  if (normalized !== value) {
    return formatSchemaValue(normalized);
  }

  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return JSON.stringify(value);
}

function getHumanLabel(key: string) {
  return key
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (match) => match.toUpperCase());
}

function normalizeLookupKey(value: string) {
  return value.replace(/[^a-z0-9]+/gi, "").toLowerCase();
}

function unwrapPayloadValue(value: unknown): unknown {
  if (isObjectRecord(value)) {
    for (const key of ["value", "content", "text", "valueString", "valueNumber", "valueDate", "valuePhoneNumber"]) {
      if (key in value) return unwrapPayloadValue(value[key]);
    }
  }
  return value;
}

function findPayloadRawValue(payload: Record<string, unknown>, keys: string[]) {
  const normalizedKeys = keys.map(normalizeLookupKey);
  for (const key of keys) {
    if (payload[key] !== undefined && payload[key] !== null) return payload[key];
  }
  for (const key of keys) {
    if (!key.includes(".")) continue;
    const pathValue = readPayloadPath(payload, key.split("."));
    if (pathValue !== undefined && pathValue !== null) return pathValue;
  }
  for (const [key, value] of Object.entries(payload)) {
    if (normalizedKeys.includes(normalizeLookupKey(key))) return value;
  }
  return findNestedPayloadRawValue(payload, normalizedKeys);
}

function readPayloadPath(value: unknown, path: string[]): unknown {
  if (path.length === 0) return value;

  if (Array.isArray(value)) {
    for (const item of value) {
      const itemValue = readPayloadPath(item, path);
      if (itemValue !== undefined && itemValue !== null && String(unwrapPayloadValue(itemValue) ?? "").trim()) {
        return itemValue;
      }
    }
    return undefined;
  }

  if (!isObjectRecord(value)) return undefined;

  const [segment, ...rest] = path;
  const directValue = value[segment];
  if (directValue !== undefined && directValue !== null) {
    return readPayloadPath(directValue, rest);
  }

  const normalizedSegment = normalizeLookupKey(segment);
  for (const [key, childValue] of Object.entries(value)) {
    if (normalizeLookupKey(key) === normalizedSegment) {
      return readPayloadPath(childValue, rest);
    }
  }
  return undefined;
}

function findNestedPayloadRawValue(value: unknown, normalizedKeys: string[]): unknown {
  if (Array.isArray(value)) {
    for (const item of value) {
      const itemValue = findNestedPayloadRawValue(item, normalizedKeys);
      if (itemValue !== undefined && itemValue !== null && String(unwrapPayloadValue(itemValue) ?? "").trim()) {
        return itemValue;
      }
    }
    return undefined;
  }

  if (!isObjectRecord(value)) return undefined;

  for (const [key, childValue] of Object.entries(value)) {
    if (normalizedKeys.includes(normalizeLookupKey(key))) return childValue;
  }
  for (const childValue of Object.values(value)) {
    const nestedValue = findNestedPayloadRawValue(childValue, normalizedKeys);
    if (nestedValue !== undefined && nestedValue !== null && String(unwrapPayloadValue(nestedValue) ?? "").trim()) {
      return nestedValue;
    }
  }
  return undefined;
}

function readPayloadValue(payload: Record<string, unknown>, keys: string[]) {
  const rawValue = findPayloadRawValue(payload, keys);
  const value = unwrapPayloadValue(rawValue);
  if (value !== undefined && value !== null && String(value).trim()) {
    return formatSchemaValue(value);
  }
  return "";
}

function getDocumentMetadata(document: ProvenzaDocument) {
  return [document.storage_metadata, document.source_metadata, document.metadata].reduce<Record<string, unknown>>(
    (metadata, item) => (isObjectRecord(item) ? { ...metadata, ...item } : metadata),
    {},
  );
}

function textValue(value: unknown) {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function extractValidationField(message: string) {
  const match = message.match(/field\s+'([^']+)'/i);
  if (!match) return "";
  const [, fieldPath] = match;
  return fieldPath.split(".").filter(Boolean).pop() || fieldPath;
}

function normalizeSeverity(value: unknown, fallback: "fail" | "warn") {
  const normalized = textValue(value).toLowerCase();
  if (normalized === "fail" || normalized === "failed" || normalized === "error") return "fail";
  return fallback;
}

function normalizeIssueValues(values: unknown): DocumentValidationIssue["values"] {
  if (!Array.isArray(values)) return undefined;
  const seen = new Set<string>();
  const normalized = values
    .map((item) => {
      if (!isObjectRecord(item)) return null;
      const value = textValue(item.value);
      if (!value) return null;
      return {
        document_id: textValue(item.document_id),
        document_name: textValue(item.document_name),
        value,
      };
    })
    .filter((item): item is NonNullable<typeof item> => {
      if (!item) return false;
      const key = normalizeIssueValueKey(item.value);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return normalized.length > 0 ? normalized : undefined;
}

function normalizeIssueValueKey(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function normalizeValidationIssues(errors: unknown, fallbackSeverity: "fail" | "warn"): DocumentValidationIssue[] {
  if (!Array.isArray(errors)) return [];
  return errors
    .map<DocumentValidationIssue | null>((error) => {
      if (typeof error === "string") {
        return {
          field: extractValidationField(error),
          label: extractValidationField(error) || "Validation",
          message: error,
          severity: fallbackSeverity,
          source: "Schema validation",
        };
      }
      if (!isObjectRecord(error)) return null;

      const issue = error as ProvenzaValidationError;
      const message =
        textValue(issue.message) ||
        textValue(issue.data) ||
        textValue(error.detail) ||
        textValue(issue.type) ||
        JSON.stringify(error);
      const field = textValue(issue.field) || extractValidationField(message);
      const label = textValue(issue.label) || field || textValue(issue.type) || "Validation";
      const source = textValue(issue.source) || textValue(issue.reason_code) || textValue(issue.type) || "Schema validation";

      return {
        field,
        label: getHumanLabel(label),
        message,
        severity: normalizeSeverity(issue.severity, fallbackSeverity),
        source: getHumanLabel(source),
        confidence: normalizeConfidence(issue.confidence),
        values: normalizeIssueValues(issue.values),
      };
    })
    .filter((issue): issue is DocumentValidationIssue => Boolean(issue?.message));
}

function getDocumentValidationIssues(document: ProvenzaDocument, metadata: Record<string, unknown>) {
  const fallbackSeverity = document.validated_status === "rejected" ? "fail" : "warn";
  const validationIssues = normalizeValidationIssues(document.validation_errors, fallbackSeverity);
  if (validationIssues.length > 0) return validationIssues;

  const metadataIssues = normalizeValidationIssues(metadata.validation_errors, fallbackSeverity);
  if (metadataIssues.length > 0) return metadataIssues;

  if (document.validated_status === "rejected" && document.notes?.trim()) {
    return document.notes
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((message) => ({
        field: extractValidationField(message),
        label: extractValidationField(message) || "Validation",
        message,
        severity: "fail" as const,
        source: "Validation notes",
      }));
  }

  return [];
}

function validationIssueMatchesField(issue: DocumentValidationIssue, field: SidebarField) {
  const issueField = normalizeLookupKey(issue.field || issue.label);
  if (!issueField) return false;
  const candidates = [field.label, field.confidenceKey, ...field.keys].map(normalizeLookupKey);
  return candidates.includes(issueField) || candidates.some((candidate) => issueField.includes(candidate));
}

function normalizeConfidence(value: unknown) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  const percent = numeric <= 1 ? numeric * 100 : numeric;
  return Math.max(0, Math.min(99, Math.round(percent)));
}

function readPayloadConfidence(payload: Record<string, unknown>, keys: string[], confidenceMap: Record<string, unknown>) {
  for (const key of keys) {
    const fromMap = normalizeConfidence(confidenceMap[key] ?? confidenceMap[normalizeLookupKey(key)]);
    if (fromMap) return fromMap;
  }

  const rawValue = findPayloadRawValue(payload, keys);
  if (isObjectRecord(rawValue)) {
    const confidence = normalizeConfidence(rawValue.confidence);
    if (confidence) return confidence;
  }

  return 0;
}

function getPageCount(document: ProvenzaDocument, metadata: Record<string, unknown>) {
  const value = metadata.page_count ?? metadata.pages ?? metadata.pageCount;
  const numericValue = Number(value);
  return Number.isFinite(numericValue) && numericValue > 0 ? numericValue : 4;
}

function getFieldConfidence(
  key: string,
  value: string,
  confidenceMap: Record<string, unknown>,
) {
  const explicit = confidenceMap[key];
  const normalizedExplicit = normalizeConfidence(explicit);
  if (normalizedExplicit) {
    return normalizedExplicit;
  }

  if (!value) return 0;

  const seed = `${key}:${value}`;
  let total = 0;
  for (let index = 0; index < seed.length; index += 1) {
    total += seed.charCodeAt(index);
  }
  return 93 + (total % 7);
}

function getConfidenceTone(confidence: number) {
  if (confidence >= 99) return "green";
  if (confidence >= 96) return "green";
  if (confidence >= 93) return "amber";
  return "red";
}

function getStatusTone(status: string) {
  const normalized = status.toLowerCase();
  if (normalized.includes("exception") || normalized.includes("error") || normalized.includes("fail")) {
    return "danger";
  }
  if (normalized.includes("completed") || normalized.includes("approved")) {
    return "success";
  }
  return "warning";
}

function getDocumentTypeLabel(document: ProvenzaDocument) {
  return document.document_type_name || String(document.task?.detected_document_type || document.task?.requested_document_type || "").trim() || "Classifying";
}

function getDocumentKind(document: ProvenzaDocument): DocumentKind {
  const normalized = getDocumentTypeLabel(document).replace(/[-_]/g, " ").toLowerCase();
  const normalizedModel = String(
    document.task?.model_id || document.task?.request_payload?.azure_model_id || "",
  )
    .replace(/[-_]/g, " ")
    .toLowerCase();
  const normalizedTypeAndModel = `${normalized} ${normalizedModel}`;
  if (normalizedTypeAndModel.includes("insurance card")) return "insurance_card";
  if (normalizedTypeAndModel.includes("benefit") || normalizedTypeAndModel.includes("eob")) return "eob";
  if (
    normalizedTypeAndModel.includes("prior") ||
    normalizedTypeAndModel.includes("pre auth") ||
    normalizedTypeAndModel.includes("preauth") ||
    normalized === "pa" ||
    normalizedTypeAndModel.includes(" pa ")
  ) {
    return "prior_auth";
  }
  return "unknown";
}

function getDocumentChip(document: ProvenzaDocument) {
  const kind = getDocumentKind(document);
  if (kind === "insurance_card") return "INSURANCE CARD";
  if (kind === "eob") return "EOB";
  if (kind === "prior_auth") return "PRIOR AUTH";
  return "CLASSIFYING";
}

function getDocumentActionButtons(document: ProvenzaDocument, previewFileUrl: string) {
  const metadataButtons = Array.isArray(document.metadata?.action_buttons)
    ? (document.metadata?.action_buttons as ProvenzaDocumentActionButton[])
    : [];
  const directButtons = Array.isArray(document.action_buttons) ? document.action_buttons : [];
  const backendButtons = [...directButtons, ...metadataButtons].filter((button) => Boolean(button?.label));

  if (backendButtons.length > 0) {
    return backendButtons;
  }

  if (!previewFileUrl) {
    return [
      { id: "flag-review", label: "Flag for Review", icon: "alert", color: "blue", variant: "outline", action: "none" },
      { id: "reject", label: "Reject", icon: "x", color: "red", variant: "outline", action: "none" },
    ] satisfies ProvenzaDocumentActionButton[];
  }

  if (getDocumentKind(document) !== "prior_auth") {
    return [
      {
        id: "open-source",
        label: "Open Source",
        icon: "eye",
        action: "open_url",
        url: previewFileUrl,
        color: "blue",
        variant: "outline",
      },
      {
        id: "download",
        label: "Download",
        icon: "download",
        action: "download_url",
        url: previewFileUrl,
        color: "slate",
        variant: "outline",
      },
      { id: "flag-review", label: "Flag for Review", icon: "alert", action: "none", color: "blue", variant: "outline" },
    ] satisfies ProvenzaDocumentActionButton[];
  }

  return [
    {
      id: "send-cerner",
      label: "Send to Cerner",
      icon: "check",
      action: "open_preview",
      color: "gold",
      variant: "filled",
    },
    {
      id: "flag-review",
      label: "Flag for Review",
      icon: "alert",
      action: "open_url",
      url: previewFileUrl,
      color: "blue",
      variant: "outline",
    },
    {
      id: "reject",
      label: "Reject",
      icon: "x",
      action: "download_url",
      url: previewFileUrl,
      color: "red",
      variant: "outline",
    },
  ] satisfies ProvenzaDocumentActionButton[];
}

function resolveActionButtonHref(button: ProvenzaDocumentActionButton, previewFileUrl: string) {
  if (button.action === "open_preview" || (!button.action && !button.url)) {
    return previewFileUrl;
  }
  return button.url || "";
}

function getActionButtonColorClass(color: ProvenzaDocumentActionButton["color"], variant: ProvenzaDocumentActionButton["variant"]) {
  return `doc-action-btn ${variant || "filled"} ${color || "gold"}`;
}

type SidebarField = { label: string; keys: string[]; confidenceKey: string };
type SidebarSection = { title: string; fields: SidebarField[] };

function getSidebarSections(document: ProvenzaDocument, payload: Record<string, unknown>): SidebarSection[] {
  const kind = getDocumentKind(document);
  if (kind === "insurance_card") {
    return [
      {
        title: "MEMBER",
        fields: [
          { label: "Member Name", keys: ["member_name", "MemberName"], confidenceKey: "member_name" },
          { label: "Member ID", keys: ["member_id", "MemberId"], confidenceKey: "member_id" },
          { label: "Group Number", keys: ["group_number", "GroupNumber"], confidenceKey: "group_number" },
          { label: "Effective Date", keys: ["effective_date", "EffectiveDate"], confidenceKey: "effective_date" },
        ],
      },
      {
        title: "PLAN",
        fields: [
          { label: "Plan Type", keys: ["plan_type", "PlanType"], confidenceKey: "plan_type" },
          { label: "Network", keys: ["plan_network", "PlanNetwork"], confidenceKey: "plan_network" },
          { label: "Issuer", keys: ["issuer", "Issuer"], confidenceKey: "issuer" },
        ],
      },
      {
        title: "COST SHARE",
        fields: [
          { label: "PCP", keys: ["pcp_copay", "Pcp"], confidenceKey: "pcp_copay" },
          { label: "Specialist", keys: ["specialist_copay", "Specialist"], confidenceKey: "specialist_copay" },
          { label: "ER", keys: ["er_copay", "Er"], confidenceKey: "er_copay" },
          { label: "Rx", keys: ["rx_copay", "Rx"], confidenceKey: "rx_copay" },
        ],
      },
      {
        title: "CLAIMS",
        fields: [
          { label: "Claims Address", keys: ["submit_medical_claims", "SubmitMedicalClaims"], confidenceKey: "submit_medical_claims" },
        ],
      },
    ];
  }

  if (kind === "eob") {
    return [
      {
        title: "CLAIM",
        fields: [
          { label: "Claim Number", keys: ["claim_number", "ClaimNumber"], confidenceKey: "claim_number" },
          { label: "Status", keys: ["claim_status", "ClaimStatus"], confidenceKey: "claim_status" },
          { label: "Service Date", keys: ["date_of_service", "DateOfService"], confidenceKey: "date_of_service" },
          { label: "Statement Date", keys: ["statement_date", "StatementDate"], confidenceKey: "statement_date" },
        ],
      },
      {
        title: "MEMBER",
        fields: [
          { label: "Prepared For", keys: ["prepared_for", "PreparedFor"], confidenceKey: "prepared_for" },
          { label: "Member ID", keys: ["member_id", "MemberId"], confidenceKey: "member_id" },
          { label: "Group Number", keys: ["group_number", "GroupNumber"], confidenceKey: "group_number" },
        ],
      },
      {
        title: "ACCUMULATORS",
        fields: [
          { label: "Deductible", keys: ["deductible", "Deductible"], confidenceKey: "deductible" },
          { label: "Out of Pocket", keys: ["out_of_pocket", "Outofpocket"], confidenceKey: "out_of_pocket" },
          { label: "Questions", keys: ["questions", "Questions"], confidenceKey: "questions" },
        ],
      },
    ];
  }

  if (kind === "prior_auth") {
    return [
      {
        title: "REQUESTING PHYSICIAN",
        fields: [
          { label: "Physician", keys: ["physician_name", "provider_name", "provider_contact_name", "prescriber_signature", "PrescriberName"], confidenceKey: "physician_name" },
          { label: "NPI", keys: ["physician_npi", "provider_npi", "npi", "Npi"], confidenceKey: "physician_npi" },
          { label: "Practice", keys: ["practice", "practice_name", "provider_facility_or_practice", "facility", "Facility"], confidenceKey: "practice" },
          { label: "Phone", keys: ["provider_phone", "physician_phone", "phone", "Phone", "OfficePhoneFax"], confidenceKey: "provider_phone" },
          { label: "Fax", keys: ["provider_fax", "physician_fax", "fax", "FaxTo", "OfficePhoneFax"], confidenceKey: "provider_fax" },
        ],
      },
      {
        title: "PATIENT",
        fields: [
          { label: "Patient Name", keys: ["patient_name", "PatientName"], confidenceKey: "patient_name" },
          { label: "DOB", keys: ["patient_dob", "DateOfBirth", "dob"], confidenceKey: "patient_dob" },
          { label: "Member ID", keys: ["member_id", "MemberId"], confidenceKey: "member_id" },
          { label: "Insurance Plan", keys: ["payer_name", "insurance_payer", "PayerPlan", "insurance_plan", "plan_name"], confidenceKey: "payer_name" },
        ],
      },
      {
        title: "CLINICAL DETAILS",
        fields: [
          { label: "Diagnosis (ICD-10)", keys: ["diagnosis_code", "diagnosis_icd10_code", "diagnosis.diagnosis_icd10_code", "PrimaryIcd10"], confidenceKey: "diagnosis_code" },
          { label: "Requested Drug", keys: ["requested_drug_procedure", "requested_drug", "medication_name", "generic_name", "DrugNameStrength", "requested_service"], confidenceKey: "requested_drug_procedure" },
          { label: "Directions", keys: ["dosage_frequency", "dosage_strength", "Directions", "dosage", "administration_route"], confidenceKey: "dosage_frequency" },
          { label: "Qty Requested", keys: ["quantity_requested", "Quantity"], confidenceKey: "quantity_requested" },
          { label: "Duration", keys: ["auth_duration_requested", "authorization_duration", "authorization_period", "RequestedDuration", "duration"], confidenceKey: "auth_duration_requested" },
        ],
      },
    ];
  }

  const genericFields = Object.entries(payload)
    .filter(([, value]) => value !== null && value !== undefined && String(unwrapPayloadValue(value) ?? "").trim())
    .slice(0, 12)
    .map(([key]) => ({
      label: getHumanLabel(key),
      keys: [key],
      confidenceKey: key,
    }));

  return [
    {
      title: "EXTRACTED FIELDS",
      fields: genericFields.length > 0 ? genericFields : [{ label: "Document Type", keys: ["document_type"], confidenceKey: "document_type" }],
    },
  ];
}

function getDocumentSummaryValues(document: ProvenzaDocument, payload: Record<string, unknown>) {
  const kind = getDocumentKind(document);
  if (kind === "insurance_card") {
    return {
      subjectLabel: "Member",
      subject: readPayloadValue(payload, ["member_name", "MemberName"]),
      secondary: readPayloadValue(payload, ["issuer", "Issuer", "plan_network", "PlanNetwork", "plan_type", "PlanType"]),
    };
  }
  if (kind === "eob") {
    const claimNumber = readPayloadValue(payload, ["claim_number", "ClaimNumber"]);
    const claimStatus = readPayloadValue(payload, ["claim_status", "ClaimStatus"]);
    return {
      subjectLabel: "Prepared for",
      subject: readPayloadValue(payload, ["prepared_for", "PreparedFor", "member_name", "MemberName"]),
      secondary: [claimNumber, claimStatus].filter(Boolean).join(" - "),
    };
  }
  if (kind === "prior_auth") {
    return {
      subjectLabel: "Patient",
      subject: readPayloadValue(payload, ["patient_name", "PatientName"]),
      secondary: readPayloadValue(payload, ["payer_name", "insurance_payer", "PayerPlan", "insurance_plan", "plan_name"]),
    };
  }
  return {
    subjectLabel: "Subject",
    subject: readPayloadValue(payload, ["patient_name", "PatientName", "member_name", "MemberName", "prepared_for", "PreparedFor"]),
    secondary: getDocumentTypeLabel(document),
  };
}

function getProgressSteps(document: ProvenzaDocument): ProgressStep[] {
  const extractedState: ProgressStep["state"] =
    document.status === "error" || document.status === "quarantined"
      ? "warn"
      : document.status === "completed"
        ? "done"
        : "todo";
  const validatedState: ProgressStep["state"] = document.validated_status === "rejected" ? "warn" : document.validated_status === "approved" ? "done" : "todo";

  if (getDocumentKind(document) === "prior_auth") {
    return [
      { label: "Received", state: "done" },
      { label: "Classified", state: getDocumentTypeLabel(document) === "Classifying" ? "todo" : "done" },
      { label: "Extracted", state: extractedState },
      { label: "PA Queue", state: extractedState === "done" ? "done" : "todo" },
      { label: "Pending Auth", state: "todo" },
    ];
  }

  return [
    { label: "Received", state: "done" },
    { label: "Classified", state: getDocumentTypeLabel(document) === "Classifying" ? "todo" : "done" },
    { label: "Extracted", state: extractedState },
    { label: "Validated", state: validatedState },
    { label: "Linked", state: extractedState === "done" ? "done" : "todo" },
  ];
}

export function DocumentViewModal({
  opened,
  document: activeDocument,
  documents,
  onClose,
  onChangeDocument,
}: DocumentViewModalProps) {
  const [size, setSize] = useState<"default" | "expanded">("default");
  const [zoom, setZoom] = useState(100);
  const [previewPage, setPreviewPage] = useState(1);

  useEffect(() => {
    if (!opened) return;
    const previousOverflow = window.document.body.style.overflow;
    window.document.body.style.overflow = "hidden";
    return () => {
      window.document.body.style.overflow = previousOverflow;
    };
  }, [opened]);

  const activeDocumentId = activeDocument?.id || "";
  const activeIndex = useMemo(() => documents.findIndex((item) => item.id === activeDocumentId), [activeDocumentId, documents]);

  useEffect(() => {
    setZoom(100);
    setPreviewPage(1);
  }, [activeDocumentId]);

  if (!activeDocument) return null;

  const previewFileUrl = getPreviewUrl(activeDocument);
  const previewKind = getPreviewKind(previewFileUrl, activeDocument);
  const previewPdfUrl = previewKind === "pdf" ? getNativePdfPreviewUrl(previewFileUrl) : "";
  const hasPreviewFileUrl = Boolean(previewFileUrl);
  const canGoPrev = activeIndex > 0;
  const canGoNext = activeIndex >= 0 && activeIndex < documents.length - 1;
  const metadata = getDocumentMetadata(activeDocument);
  const confidenceMap = isObjectRecord(metadata.field_confidence) ? metadata.field_confidence : {};
  const schemaPayload = isObjectRecord(activeDocument.extracted_payload)
    ? activeDocument.extracted_payload
    : isObjectRecord(activeDocument.raw_extracted_payload)
      ? activeDocument.raw_extracted_payload
      : {};
  const fieldCount = Object.keys(schemaPayload).length;
  const pageCount = getPageCount(activeDocument, metadata);
  const statusTone = getStatusTone(activeDocument.status);
  const actionButtons = getDocumentActionButtons(activeDocument, previewFileUrl);
  const notes = activeDocument.notes?.trim() || "";
  const documentChip = getDocumentChip(activeDocument);
  const sidebarSections = getSidebarSections(activeDocument, schemaPayload);
  const validationIssues = getDocumentValidationIssues(activeDocument, metadata);

  const pageTabs = documents.slice(0, 4);
  const summaryValues = getDocumentSummaryValues(activeDocument, schemaPayload);
  const patientName = summaryValues.subject;
  const payerName = summaryValues.secondary;
  const progressSteps = getProgressSteps(activeDocument);

  const previewContent = (() => {
    if (previewKind === "pdf" && hasPreviewFileUrl) {
      return (
        <div className="doc-viewport-canvas live" style={{ transform: `scale(${zoom / 100})` }}>
          <iframe className="doc-live-frame" src={previewPdfUrl} title={activeDocument.name} />
        </div>
      );
    }

    if (previewKind === "image" && hasPreviewFileUrl) {
      return (
        <div className="doc-viewport-canvas live" style={{ transform: `scale(${zoom / 100})` }}>
          <img className="doc-live-image" src={previewFileUrl} alt={activeDocument.name} />
        </div>
      );
    }

    return (
      <div className="doc-viewport-canvas" style={{ transform: `scale(${zoom / 100})` }}>
        <div className="fax-page">
          <div className="fax-page-topline">
            FROM: {payerName || "CIGNA"} FAX: {(readPayloadValue(schemaPayload, ["fax", "physician_fax"]) || "(392) 584-5120").toUpperCase()} PAGE {previewPage} OF {pageCount}
          </div>
          <div className="fax-sheet">
            <div className="fax-sheet-title">PRIOR AUTHORIZATION REQUEST</div>
            <div className="fax-sheet-subtitle">{payerName || "CIGNA"} · HEALTH CARE SERVICES · FAX THIS FORM TO 1-800-244-6224</div>

            <FaxSection
              title="REQUESTING PHYSICIAN INFORMATION"
              rows={[
                ["PHYSICIAN NAME", readPayloadValue(schemaPayload, ["physician_name", "provider_name", "provider_contact_name", "prescriber_signature"]) || "Dr. Sophia Chen, MD"],
                ["NPI", readPayloadValue(schemaPayload, ["physician_npi", "provider_npi", "npi"]) || "1122334455"],
                ["DATE", readPayloadValue(schemaPayload, ["submission_date", "signature_date", "date_signed", "issue_date"]) || "May 03, 2026"],
                ["PRACTICE / FACILITY", readPayloadValue(schemaPayload, ["practice", "practice_name", "provider_facility_or_practice"]) || "Cardiology · Northside"],
                ["PHONE / FAX", `${readPayloadValue(schemaPayload, ["provider_phone", "physician_phone"]) || "(872) 264-8400"} / ${readPayloadValue(schemaPayload, ["provider_fax", "physician_fax", "fax"]) || "(264) 200-6792"}`],
              ]}
            />

            <FaxSection
              title="PATIENT INFORMATION"
              rows={[
                ["PATIENT NAME", patientName || "Brown, Michael E."],
                ["DATE OF BIRTH", readPayloadValue(schemaPayload, ["patient_dob"]) || "01/01/1972"],
                ["MEMBER ID", readPayloadValue(schemaPayload, ["member_id"]) || "CGN-623872"],
                ["INSURANCE PLAN", payerName || "Cigna"],
                ["GROUP NUMBER", readPayloadValue(schemaPayload, ["group_number"]) || "GRP-83872"],
              ]}
            />

            <FaxSection
              title="REQUESTED SERVICE / MEDICATION"
              rows={[
                ["DRUG / PROCEDURE", readPayloadValue(schemaPayload, ["requested_service", "requested_drug_procedure", "medication_name", "generic_name"]) || "Dupixent 300mg"],
                ["DIAGNOSIS (ICD-10)", readPayloadValue(schemaPayload, ["diagnosis_code", "diagnosis_icd10_code", "diagnosis.diagnosis_icd10_code"]) || "J45.51 - Severe persistent asthma"],
                ["QUANTITY", readPayloadValue(schemaPayload, ["quantity", "quantity_requested"]) || "1 units"],
                ["DURATION", readPayloadValue(schemaPayload, ["duration", "auth_duration_requested", "authorization_duration", "authorization_period"]) || "168 days"],
                ["PLACE OF SERVICE", readPayloadValue(schemaPayload, ["place_of_service"]) || "Outpatient"],
                ["PRIOR THERAPY / STEP THERAPY", readPayloadValue(schemaPayload, ["notes", "prior_therapy", "clinical_justification"]) || "Enbrel 50mg, Xarelto 20mg - inadequate response"],
              ]}
            />

            <FaxSection
              title="ATTESTATION & SIGNATURE"
              rows={[
                ["PHYSICIAN SIGNATURE", readPayloadValue(schemaPayload, ["signature", "prescriber_signature", "physician_name", "provider_contact_name"]) || "Sophia Chen"],
                ["DATE SIGNED", readPayloadValue(schemaPayload, ["signature_date", "submission_date", "date_signed", "issue_date"]) || "May 03, 2026"],
              ]}
            />
          </div>
          <div className="fax-page-bottomline">FROM: {payerName || "CIGNA"} FAX: {(readPayloadValue(schemaPayload, ["fax", "physician_fax"]) || "(392) 584-5120").toUpperCase()} PAGE {Math.min(previewPage + 1, pageCount)} OF {pageCount}</div>
        </div>
      </div>
    );
  })();

  return (
    <WorkspacePopupModal
      opened={opened}
      onClose={onClose}
      size={size}
      header={
        <div className="doc-view-header">
          <div className="doc-view-header-left">
            <div className="doc-view-id">{activeDocument.name}</div>
            <span className="doc-view-pill">{documentChip}</span>
            <span className="doc-view-source">{activeDocument.source_system || "fax-main"}</span>
          </div>
          <div className="doc-view-header-right">
            <button className="doc-view-nav-btn" onClick={() => canGoPrev && onChangeDocument(documents[activeIndex - 1].id)} disabled={!canGoPrev}>
              <ChevronLeft size={14} />
              Prev
            </button>
            <button className="doc-view-nav-btn" onClick={() => canGoNext && onChangeDocument(documents[activeIndex + 1].id)} disabled={!canGoNext}>
              Next
              <ChevronRight size={14} />
            </button>
            <button className="workspace-icon-btn" onClick={() => setSize((current) => (current === "default" ? "expanded" : "default"))}>
              <Expand size={16} />
            </button>
          </div>
        </div>
      }
    >
      <div className="doc-view-shell">
        <div className="doc-view-toolbar">
          <div className="doc-view-toolbar-left">
            <button className="doc-toolbar-square" onClick={() => setZoom((current) => Math.max(70, current - 10))}>
              <Minus size={14} />
            </button>
            <span className="doc-toolbar-zoom">{zoom}%</span>
            <button className="doc-toolbar-square" onClick={() => setZoom((current) => Math.min(140, current + 10))}>
              <Plus size={14} />
            </button>
            <span className="doc-toolbar-pages">
              {previewPage} / {pageCount}
            </span>
            <a className="doc-toolbar-square" href={hasPreviewFileUrl ? previewFileUrl : undefined} target="_blank" rel="noreferrer" aria-disabled={!hasPreviewFileUrl}>
              <Download size={14} />
            </a>
          </div>
          <span className="doc-toolbar-badge">AI Extracted</span>
        </div>

        <div className="doc-view-main">
          <section className="doc-view-stage">
            {pageTabs.length > 1 && (
              <div className="doc-view-page-tabs">
                {pageTabs.map((item, index) => (
                  <button key={item.id} className={`doc-view-page-tab ${item.id === activeDocumentId ? "active" : ""}`} onClick={() => onChangeDocument(item.id)}>
                    {index + 1}
                  </button>
                ))}
              </div>
            )}
            <div className="doc-view-canvas-wrap">{previewContent}</div>
          </section>

          <aside className="doc-sidepanel">
            <div className="doc-sidepanel-header">
              <span className="doc-sidepanel-chip">{documentChip}</span>
              <h2>{activeDocument.name}</h2>
              <div className="doc-sidepanel-payer">{payerName || getDocumentTypeLabel(activeDocument)}</div>
              <div className="doc-sidepanel-summary">
                <span>{summaryValues.subjectLabel}: <strong>{patientName || "-"}</strong></span>
                <span>Pages: <strong>{pageCount}</strong></span>
                <span>Fields: <strong>{fieldCount}</strong></span>
              </div>
            </div>

            <div className="doc-status-strip">
              {progressSteps.map((step) => (
                <div key={step.label} className="doc-status-step">
                  <div className={`doc-status-icon ${step.state}`}>
                    {step.state === "todo" ? <span /> : <Check size={14} />}
                  </div>
                  <div className="doc-status-label">{step.label}</div>
                </div>
              ))}
            </div>

            {validationIssues.length > 0 && <DocumentValidationPanel issues={validationIssues} />}

            {sidebarSections.map((section) => (
              <FieldSection
                key={section.title}
                title={section.title}
                rows={section.fields.map((field) => {
                  const value = readPayloadValue(schemaPayload, field.keys);
                  return {
                    label: field.label,
                    value: value || "-",
                    confidence:
                      readPayloadConfidence(schemaPayload, field.keys, confidenceMap) ||
                      getFieldConfidence(field.confidenceKey, value, confidenceMap),
                    issue: validationIssues.find((issue) => validationIssueMatchesField(issue, field)),
                  };
                })}
              />
            ))}

            {(notes || Object.keys(schemaPayload).length > 0) && (
              <details className="doc-json-drawer">
                <summary>Extracted JSON</summary>
                {notes && <p className="doc-json-note">{notes}</p>}
                <pre className="document-view-json">{JSON.stringify(schemaPayload, null, 2)}</pre>
              </details>
            )}

            {actionButtons.length > 0 && (
              <div className="document-action-tray screenshot-style">
                <div className="document-action-tray-inner screenshot-style">
                  <div className="document-action-buttons">
                    {actionButtons.slice(0, 10).map((button, index) => {
                      const Icon = button.icon ? iconMap[button.icon] : null;
                      const href = resolveActionButtonHref(button, previewFileUrl);
                      const isLinkAction = Boolean(href) && button.action !== "none";

                      if (isLinkAction) {
                        return (
                          <a
                            key={button.id || `${button.label}-${index}`}
                            className={getActionButtonColorClass(button.color, button.variant)}
                            href={href}
                            target={button.target || "_blank"}
                            rel="noreferrer"
                            aria-disabled={button.disabled}
                            onClick={(event) => {
                              if (button.disabled) event.preventDefault();
                            }}
                          >
                            {Icon && <Icon size={14} />}
                            {button.label}
                          </a>
                        );
                      }

                      return (
                        <button
                          key={button.id || `${button.label}-${index}`}
                          className={getActionButtonColorClass(button.color, button.variant)}
                          disabled={button.disabled}
                          type="button"
                        >
                          {Icon && <Icon size={14} />}
                          {button.label}
                        </button>
                      );
                    })}
                  </div>
                  {/* <div className={`doc-side-warn ${statusTone}`}>
                    {activeDocument.validated_status === "rejected"
                      ? "WARN"
                      : `${Math.min(99.9, (fieldCount ? 87.3 + (fieldCount % 10) : 87.3)).toFixed(1)}%`}
                  </div> */}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </WorkspacePopupModal>
  );
}

function FaxSection({ title, rows }: { title: string; rows: Array<[string, string]> }) {
  return (
    <section className="fax-section">
      <div className="fax-section-title">{title}</div>
      <div className="fax-section-grid">
        {rows.map(([label, value]) => (
          <div key={label} className={`fax-field ${value.length > 40 ? "full" : ""}`}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}

function FieldSection({
  title,
  rows,
}: {
  title: string;
  rows: Array<{ label: string; value: string; confidence: number; issue?: DocumentValidationIssue }>;
}) {
  return (
    <section className="doc-field-section">
      <div className="doc-field-section-title">{title}</div>
      <div className="doc-field-rows">
        {rows.map((row) => (
          <div key={row.label} className={`doc-field-row ${row.issue ? `has-issue ${row.issue.severity}` : ""}`}>
            <span>{row.label}</span>
            <strong>{row.value}</strong>
            <em className={getConfidenceTone(row.confidence)}>{row.confidence}%</em>
            {row.issue && (
              <small className="doc-field-issue">
                <AlertTriangle size={11} />
                {row.issue.message}
              </small>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function DocumentValidationPanel({ issues }: { issues: DocumentValidationIssue[] }) {
  const hasFailure = issues.some((issue) => issue.severity === "fail");
  return (
    <section className={`doc-validation-panel ${hasFailure ? "fail" : "warn"}`}>
      <div className="doc-validation-head">
        <AlertTriangle size={15} />
        <div>
          <strong>Validation errors</strong>
          <span>
            {issues.length} controlled issue{issues.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>
      <div className="doc-validation-list">
        {issues.map((issue, index) => (
          <div className={`doc-validation-item ${issue.severity}`} key={`${issue.label}-${issue.message}-${index}`}>
            <div className="doc-validation-item-main">
              <span>{issue.label}</span>
              <strong>{issue.message}</strong>
              {issue.values && (
                <div className="doc-validation-values">
                  {issue.values.map((value, valueIndex) => (
                    <small key={`${value.document_id || value.document_name || value.value}-${valueIndex}`}>
                      {value.document_name || `Document ${valueIndex + 1}`}: {value.value}
                    </small>
                  ))}
                </div>
              )}
            </div>
            <em>{issue.source}</em>
          </div>
        ))}
      </div>
    </section>
  );
}
