import type {
  CreateWorkspaceMemberPayload,
  DocumentResetResult,
  GoogleLoginPayload,
  LoginResponse,
  ProvenzaAuditEvent,
  ProvenzaCase,
  ProvenzaDashboard,
  ProvenzaDocument,
  ProvenzaFieldCorrectionResponse,
  ProvenzaUploadRequest,
  RegisterResponse,
  SessionPayload,
  UpdateWorkspaceMemberPayload,
  WorkspaceMember,
  WorkspaceMemberCatalogResponse,
  WorkspaceMembersResponse,
} from "./types";

export const API_URL =
  import.meta.env.VITE_COMMON_SERVICES_API_URL ||
  import.meta.env.VITE_API_URL ||
  "http://localhost:8000";
const ACCESS_KEY = "provenza.access";
const REFRESH_KEY = "provenza.refresh";
const WORKSPACE_KEY = "provenza.workspace";

type RequestOptions = RequestInit & {
  auth?: boolean;
  retry?: boolean;
};

type SwitchContextPayload = {
  workspace_id: string;
  product_slug: string;
  access_mode: "live" | "demo";
  role_name?: string | null;
  save_as_default?: boolean;
};

export const tokenStore = {
  getAccess() {
    return localStorage.getItem(ACCESS_KEY);
  },
  getRefresh() {
    return localStorage.getItem(REFRESH_KEY);
  },
  getWorkspaceId() {
    return localStorage.getItem(WORKSPACE_KEY);
  },
  setTokens(access: string, refresh: string) {
    localStorage.setItem(ACCESS_KEY, access);
    localStorage.setItem(REFRESH_KEY, refresh);
  },
  setWorkspaceId(workspaceId?: string | null) {
    if (workspaceId) {
      localStorage.setItem(WORKSPACE_KEY, workspaceId);
    } else {
      localStorage.removeItem(WORKSPACE_KEY);
    }
  },
  clear() {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(WORKSPACE_KEY);
  },
};

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (!headers.has("Content-Type") && options.body && !isFormData) {
    headers.set("Content-Type", "application/json");
  }
  if (options.auth !== false) {
    const access = tokenStore.getAccess();
    if (access) {
      headers.set("Authorization", `Bearer ${access}`);
    }
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 401 && options.auth !== false && options.retry !== false) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return request<T>(path, { ...options, retry: false });
    }
  }

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    throw new ApiError(response.status, data?.detail || data?.message || "Request failed.");
  }
  return data as T;
}

async function refreshAccessToken() {
  const refresh = tokenStore.getRefresh();
  if (!refresh) return false;
  try {
    const data = await request<{ access: string }>("/api/auth/token/refresh/", {
      method: "POST",
      body: JSON.stringify({ refresh }),
      auth: false,
      retry: false,
    });
    tokenStore.setTokens(data.access, refresh);
    return true;
  } catch {
    tokenStore.clear();
    return false;
  }
}

function workspaceQuery(workspaceId: string) {
  return `workspace_id=${encodeURIComponent(workspaceId)}`;
}

export const api = {
  async login(identifier: string, password: string, workspaceId?: string) {
    const data = await request<LoginResponse>("/api/auth/login/", {
      method: "POST",
      auth: false,
      body: JSON.stringify({
        identifier,
        password,
        workspace_id: workspaceId || undefined,
      }),
    });
    tokenStore.setTokens(data.access, data.refresh);
    tokenStore.setWorkspaceId(data.session.active_workspace?.id || null);
    return data.session;
  },

  async googleLogin(payload: GoogleLoginPayload) {
    const data = await request<LoginResponse>("/api/auth/google/", {
      method: "POST",
      auth: false,
      body: JSON.stringify({
        product_slug: "provenza",
        ...payload,
      }),
    });
    tokenStore.setTokens(data.access, data.refresh);
    tokenStore.setWorkspaceId(data.session.active_workspace?.id || null);
    return data.session;
  },

  async registerCompany(payload: Record<string, unknown>) {
    const data = await request<RegisterResponse>("/api/companies/registrations/", {
      method: "POST",
      auth: false,
      body: JSON.stringify({
        onboarding_type: "organization",
        product_slug: "provenza",
        ...payload,
      }),
    });
    tokenStore.setTokens(data.access, data.refresh);
    tokenStore.setWorkspaceId(data.session.active_workspace?.id || null);
    return data;
  },

  async session(workspaceId?: string | null) {
    const query = workspaceId ? `?${workspaceQuery(workspaceId)}` : "";
    const data = await request<SessionPayload>(`/api/auth/session/${query}`);
    tokenStore.setWorkspaceId(data.active_workspace?.id || null);
    return data;
  },

  async switchContext(payload: SwitchContextPayload) {
    const data = await request<SessionPayload>("/api/auth/context/switch/", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    tokenStore.setWorkspaceId(data.active_workspace?.id || null);
    return data;
  },

  async dashboard(workspaceId: string) {
    return request<ProvenzaDashboard>(`/api/products/provenza/dashboard/?${workspaceQuery(workspaceId)}`);
  },

  async auditLog(workspaceId: string) {
    return request<ProvenzaAuditEvent[]>(`/api/products/provenza/audit-log/?${workspaceQuery(workspaceId)}`);
  },

  async clearAuditLog(workspaceId: string) {
    return request<{ deleted_events: number }>(`/api/products/provenza/audit-log/clear/?${workspaceQuery(workspaceId)}`, {
      method: "POST",
      body: JSON.stringify({ workspace_id: workspaceId }),
    });
  },

  async teamMembers(workspaceId: string) {
    return request<WorkspaceMembersResponse>(`/api/workspaces/${workspaceId}/members/?product_slug=provenza`);
  },

  async teamMemberCatalog(workspaceId: string) {
    return request<WorkspaceMemberCatalogResponse>(`/api/workspaces/${workspaceId}/members/catalog/?product_slug=provenza`);
  },

  async createTeamMember(workspaceId: string, payload: CreateWorkspaceMemberPayload) {
    const roleNames = payload.role_names.length > 0 ? payload.role_names : ["QA Reviewer"];
    return request(`/api/workspaces/${workspaceId}/members/?product_slug=provenza`, {
      method: "POST",
      body: JSON.stringify({
        email: payload.email,
        first_name: payload.first_name,
        last_name: payload.last_name,
        password: payload.password,
        membership_type: roleNames.includes("client_admin") ? "admin" : "member",
        send_invite: false,
        assignments: [
          {
            product_slug: "provenza",
            roles: roleNames,
          },
        ],
      }),
    });
  },

  async updateTeamMember(workspaceId: string, userId: number, payload: UpdateWorkspaceMemberPayload) {
    const body: Record<string, unknown> = {};
    if (payload.first_name !== undefined) body.first_name = payload.first_name;
    if (payload.last_name !== undefined) body.last_name = payload.last_name;
    if (payload.membership_type !== undefined) body.membership_type = payload.membership_type;
    if (payload.is_active !== undefined) body.is_active = payload.is_active;
    if (payload.role_names !== undefined) {
      body.assignments = [
        {
          product_slug: "provenza",
          roles: payload.role_names,
        },
      ];
    }
    return request<WorkspaceMember>(`/api/workspaces/${workspaceId}/members/${userId}/?product_slug=provenza`, {
      method: "PUT",
      body: JSON.stringify(body),
    });
  },

  async runDemoPipeline(workspaceId: string) {
    return request<ProvenzaCase>("/api/products/provenza/pipeline/demo/", {
      method: "POST",
      body: JSON.stringify({ workspace_id: workspaceId }),
    });
  },

  async uploadPriorAuthDocument(workspaceId: string, payload: ProvenzaUploadRequest) {
    return request<ProvenzaDocument>("/api/documents/uploads/", {
      method: "POST",
      body: JSON.stringify({
        workspace_id: workspaceId,
        product_slug: "provenza",
        title: payload.title || payload.name || "Provenza Intake Document",
        name: payload.name,
        file_url: payload.file_url || "",
        file_size_bytes: 0,
        storage_provider: "passthrough",
        source_system: "upload",
        source_metadata: {
          classification_category: "provenza_intake",
          ingestion_channel: "manual_url_upload",
        },
        external_ref: payload.external_ref || "",
        document_type: "",
        azure_model_id: "",
        azure_model_label: "",
        file_format: payload.file_format || "pdf",
        async_processing: false,
        skip_remote_processing: false,
      }),
    });
  },

  async resetPriorAuthUploads(workspaceId: string) {
    return request<DocumentResetResult>("/api/documents/uploads/reset/", {
      method: "POST",
      body: JSON.stringify({
        workspace_id: workspaceId,
        product_slug: "provenza",
        source_system: "upload",
      }),
    });
  },

  async uploadPriorAuthFile(
    workspaceId: string,
    file: File,
    payload: Partial<Pick<ProvenzaUploadRequest, "name" | "title" | "external_ref">> & {
      upload_batch_id?: string;
      upload_batch_size?: number;
    } = {}
  ) {
    const form = new FormData();
    form.set("workspace_id", workspaceId);
    form.set("file", file);
    form.set("name", payload.name || file.name || "WhatsApp Image 2026-05-26 at 11.39.23 AM.jpeg");
    form.set("title", payload.title || payload.name || file.name || "Provenza Intake Document");
    form.set("external_ref", payload.external_ref || "");
    form.set("upload_batch_id", payload.upload_batch_id || "");
    form.set("upload_batch_size", String(payload.upload_batch_size || 1));
    return request<ProvenzaDocument>("/api/products/provenza/documents/upload/", {
      method: "POST",
      body: form,
    });
  },

  async uploadPriorAuthImage(
    workspaceId: string,
    file: File,
    payload: Partial<Pick<ProvenzaUploadRequest, "name" | "title" | "external_ref">> & {
      upload_batch_id?: string;
      upload_batch_size?: number;
    } = {}
  ) {
    const form = new FormData();
    form.set("workspace_id", workspaceId);
    form.set("file", file);
    form.set("name", payload.name || file.name || "WhatsApp Image 2026-05-26 at 11.39.23 AM.jpeg");
    form.set("title", payload.title || payload.name || file.name || "Provenza Intake Document");
    form.set("external_ref", payload.external_ref || "");
    form.set("upload_batch_id", payload.upload_batch_id || "");
    form.set("upload_batch_size", String(payload.upload_batch_size || 1));
    return request<ProvenzaDocument>("/api/products/provenza/documents/upload/", {
      method: "POST",
      body: form,
    });
  },

  async reviewCase(caseId: string, payload: Record<string, unknown>) {
    return request<ProvenzaCase>(`/api/products/provenza/cases/${caseId}/review/`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async correctCaseField(caseId: string, payload: Record<string, unknown>) {
    return request<ProvenzaFieldCorrectionResponse>(`/api/products/provenza/cases/${caseId}/field-correction/`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async dispatchCase(caseId: string) {
    return request<ProvenzaCase>(`/api/products/provenza/cases/${caseId}/dispatch/`, {
      method: "POST",
      body: JSON.stringify({ cerner_ack_status: "accepted" }),
    });
  },

  async payerResponse(caseId: string, decision: "approved" | "denied" | "needs_info") {
    return request<ProvenzaCase>(`/api/products/provenza/cases/${caseId}/payer-response/`, {
      method: "POST",
      body: JSON.stringify({
        decision,
        authorization_number: decision === "approved" ? `AUTH-${Date.now().toString().slice(-6)}` : "",
      }),
    });
  },

  logout() {
    tokenStore.clear();
  },
};
