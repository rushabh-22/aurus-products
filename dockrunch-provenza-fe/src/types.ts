export type WorkspaceSummary = {
  id: string;
  name: string;
  slug: string;
  status: string;
  membership_type: string;
  company_status?: string | null;
};

export type SessionContext = {
  workspace: { id: string; name: string; slug: string };
  product: { id: string; slug: string; name: string };
  access_mode: "live" | "demo";
  role?: string | null;
  roles?: string[];
  landing_route: string;
  menu_items: Array<{
    id: string | number;
    code?: string;
    name: string;
    url: string;
    parent?: number | null;
    order?: number;
    category?: string;
    icon?: string;
  }>;
};

export type SessionPayload = {
  user: {
    id: number;
    username: string;
    email: string;
    first_name: string;
    last_name: string;
    full_name: string;
  };
  workspaces: WorkspaceSummary[];
  active_workspace?: WorkspaceSummary | null;
  current_context?: SessionContext | null;
  available_contexts: SessionContext[];
  menu_items: SessionContext["menu_items"];
};

export type WorkspaceMemberUser = {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
};

export type WorkspaceMember = {
  user: WorkspaceMemberUser;
  membership_type: string;
  is_active: boolean;
  product_assignments: Array<{
    product: { slug: string; name: string };
    roles: string[];
    landing_route: string;
  }>;
  created_at: string;
  updated_at: string;
};

export type WorkspaceInvite = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  membership_type: string;
  status: string;
  invite_url: string;
  assignment_snapshot: Array<{ product_slug: string; roles: string[] }>;
  created_at: string;
  updated_at: string;
};

export type WorkspaceMembersResponse = {
  members: WorkspaceMember[];
  invites: WorkspaceInvite[];
};

export type WorkspaceProductRole = {
  id: number;
  name: string;
  code: string;
  priority: number;
};

export type WorkspaceMemberCatalogProduct = {
  product: { slug: string; name: string };
  roles: WorkspaceProductRole[];
  menus: SessionContext["menu_items"];
  role_menus: Record<
    string,
    Array<{
      menu_id: number;
      menu_code: string;
      menu_name: string;
      menu_url: string;
      is_default_landing: boolean;
    }>
  >;
};

export type WorkspaceMemberCatalogResponse = {
  products: WorkspaceMemberCatalogProduct[];
};

export type CreateWorkspaceMemberPayload = {
  email: string;
  first_name: string;
  last_name: string;
  password: string;
  role_names: string[];
};

export type UpdateWorkspaceMemberPayload = {
  first_name?: string;
  last_name?: string;
  membership_type?: string;
  is_active?: boolean;
  role_names?: string[];
};

export type LoginResponse = {
  access: string;
  refresh: string;
  session: SessionPayload;
};

export type GoogleLoginPayload = {
  credential: string;
  product_slug?: string;
  workspace_id?: string;
  workspace_name?: string;
  display_name?: string;
  legal_name?: string;
  company_type?: string;
  agreement_accepted?: boolean;
  training_acknowledged?: boolean;
  purpose_acknowledged?: boolean;
};

export type CompanyProfile = {
  id: string;
  status: "pending_review" | "approved" | "rejected" | "suspended";
  due_diligence_status: string;
  display_name: string;
  legal_name: string;
};

export type RegisterResponse = LoginResponse & {
  company: CompanyProfile;
};

export type ProvenzaUploadRequest = {
  name: string;
  title?: string;
  file_url?: string;
  external_ref?: string;
  file_format?: string;
};

export type DocumentResetResult = {
  deleted_documents: number;
  deleted_tasks: number;
  deleted_batches: number;
  deleted_document_ids: string[];
};

export type ProvenzaDocumentActionButton = {
  id?: string;
  label: string;
  icon?: "check" | "x" | "mail" | "eye" | "download" | "alert" | "external-link";
  variant?: "filled" | "outline" | "subtle";
  color?: "gold" | "blue" | "green" | "red" | "slate";
  action?: "open_url" | "download_url" | "open_preview" | "none";
  url?: string | null;
  target?: "_blank" | "_self";
  disabled?: boolean;
};

export type ProvenzaDocument = {
  id: string;
  product_record: string;
  task?: {
    requested_document_type?: string;
    detected_document_type?: string;
    model_id?: string;
    request_payload?: Record<string, unknown>;
  } | null;
  name: string;
  title?: string;
  status: "pending" | "processing" | "completed" | "error" | "quarantined";
  validated_status: "pending" | "approved" | "rejected";
  document_type_name?: string;
  file_url?: string | null;
  file_format?: string | null;
  external_ref?: string | null;
  source_system?: string | null;
  storage_provider?: string | null;
  storage_metadata?: Record<string, unknown> | null;
  source_metadata?: Record<string, unknown> | null;
  notes?: string;
  metadata?: Record<string, unknown> | null;
  action_buttons?: ProvenzaDocumentActionButton[] | null;
  validation_errors?: ProvenzaValidationError[] | null;
  extracted_payload?: Record<string, unknown> | null;
  raw_extracted_payload?: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
};

export type ProvenzaCaseEvent = {
  id: string;
  event_type: string;
  message: string;
  data: Record<string, unknown>;
  actor_email?: string;
  created_at: string;
};

export type ProvenzaConflictValue = {
  document_id?: string;
  document_name?: string;
  value: string;
};

export type ProvenzaValidationError = {
  type?: string;
  data?: string;
  field?: string;
  label?: string;
  message?: string;
  severity?: string;
  source?: string;
  reason_code?: string;
  confidence?: number;
  values?: ProvenzaConflictValue[];
};

export type ProvenzaAuditEvent = {
  id: string;
  event_seq: number;
  case_id?: string;
  product_record_id?: string;
  document_uuid: string;
  document_short_id: string;
  document_name: string;
  document_type_name?: string;
  pa_reference?: string;
  batch_id?: string;
  correlation_id: string;
  event_type: string;
  event_label: string;
  outcome: "SUCCESS" | "WARNING" | "FAILURE" | "PENDING";
  actor_type: "HUMAN" | "SYSTEM" | "AI_AGENT";
  actor?: number | null;
  actor_email?: string | null;
  actor_name: string;
  actor_initials: string;
  actor_role?: string;
  source_system: string;
  source_system_label: string;
  occurred_at: string;
  recorded_at: string;
  field_name?: string;
  old_value?: string;
  new_value?: string;
  confidence_before?: string | number | null;
  confidence_after?: string | number | null;
  reason_code?: string;
  reason_label?: string;
  reason_text?: string;
  metadata: Record<string, unknown>;
  prev_hash: string;
  row_hash: string;
  patient_name?: string;
  member_id?: string;
  payer_name?: string;
  requested_service?: string;
  detail: string;
};

export type ProvenzaCase = {
  id: string;
  workspace: string;
  product_record: string;
  source_document?: string | null;
  source_document_name?: string | null;
  pa_reference: string;
  patient_name: string;
  patient_dob: string;
  member_id: string;
  payer_name: string;
  payer_code: string;
  physician_name: string;
  physician_npi: string;
  practice: string;
  diagnosis_code: string;
  diagnosis_description: string;
  requested_service: string;
  dosage: string;
  quantity: string;
  priority: "low" | "normal" | "high" | "urgent";
  status:
    | "intake"
    | "qa_review"
    | "qa_approved"
    | "routed_to_cerner"
    | "awaiting_payer"
    | "approved"
    | "denied"
    | "needs_info"
    | "closed";
  validation_status: "pending" | "pass" | "warn" | "fail";
  reconciliation_status: "pending" | "partial" | "matched" | "exception" | "unlinked";
  confidence_score?: string | number | null;
  cerner_route: string;
  cerner_message_id: string;
  cerner_ack_status: string;
  payer_decision: string;
  payer_authorization_number: string;
  payer_effective_date: string;
  payer_expiry_date: string;
  extracted_payload: Record<string, unknown>;
  validated_payload: Record<string, unknown>;
  validation_errors: ProvenzaValidationError[];
  metadata: Record<string, unknown>;
  qa_reviewed_at?: string | null;
  cerner_dispatched_at?: string | null;
  created_at: string;
  updated_at: string;
  events: ProvenzaCaseEvent[];
};

export type ProvenzaFieldCorrectionResponse = {
  case: ProvenzaCase;
  audit_event: ProvenzaAuditEvent | null;
};

export type ReconciliationStage = {
  label: string;
  status: "pending" | "completed" | "exception";
  detail: string;
};

export type ReconciliationItem = {
  case_id: string;
  pa_reference: string;
  patient_name: string;
  payer_name: string;
  requested_service: string;
  status: string;
  validation_status: string;
  reconciliation_status: ProvenzaCase["reconciliation_status"];
  missing_items: string[];
  stages: Record<string, ReconciliationStage>;
  notes: string[];
};

export type ProvenzaDashboard = {
  metrics: {
    case_count: number;
    document_count: number;
    qa_review: number;
    qa_approved: number;
    cerner_queue: number;
    approved: number;
    denied: number;
    exceptions: number;
    pending_validation: number;
  };
  cases: ProvenzaCase[];
  documents: ProvenzaDocument[];
  reconciliation: ReconciliationItem[];
};

export type RouteKey =
  | "team"
  | "ingestion"
  | "workbench"
  | "pa-queue"
  | "reconciliation"
  | "cerner-dispatch"
  | "audit-log";
