import type { ProvenzaDashboard, RouteKey } from "../types";

export const routeLabels: Record<RouteKey, string> = {
  team: "Team & Roles",
  ingestion: "Ingestion Queue",
  workbench: "QA Workbench",
  "pa-queue": "PA Queue",
  reconciliation: "Reconciliation",
  "cerner-dispatch": "Cerner Dispatch",
  "audit-log": "Audit Log",
};

export const routePaths: Record<RouteKey, string> = {
  team: "/team",
  ingestion: "/ingestion",
  workbench: "/workbench",
  "pa-queue": "/pa-queue",
  reconciliation: "/reconciliation",
  "cerner-dispatch": "/cerner-dispatch",
  "audit-log": "/audit-log",
};

export const defaultRoute: RouteKey = "ingestion";

export const emptyDashboard: ProvenzaDashboard = {
  metrics: {
    case_count: 0,
    document_count: 0,
    qa_review: 0,
    qa_approved: 0,
    cerner_queue: 0,
    approved: 0,
    denied: 0,
    exceptions: 0,
    pending_validation: 0,
  },
  cases: [],
  documents: [],
  reconciliation: [],
};

export const fieldConfig = [
  ["patient_name", "Patient Name"],
  ["patient_dob", "DOB"],
  ["member_id", "Member ID"],
  ["payer_name", "Payer"],
  ["physician_name", "Physician"],
  ["physician_npi", "NPI"],
  ["diagnosis_code", "ICD-10"],
  ["requested_service", "Drug / Procedure"],
  ["dosage", "Dosage / Frequency"],
  ["quantity", "Quantity"],
] as const;

export const roleOptions: Array<{ value: string; label: string }> = [
  { value: "QA Reviewer", label: "QA Reviewer" },
  { value: "Cerner", label: "Cerner" },
  { value: "client_admin", label: "Client Admin" },
];
