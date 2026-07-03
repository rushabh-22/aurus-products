import { useEffect, useMemo, useState } from "react";

import { ApiError, api, tokenStore } from "../api";
import { canReviewQa, getCurrentRole, getRoleLabel, getAllowedRoutes } from "../auth/rbac";
import { defaultRoute, emptyDashboard, routePaths } from "../config/provenza";
import { usePathRoute } from "./usePathRoute";
import type { ProvenzaDashboard, ProvenzaDocument, ProvenzaUploadRequest, RouteKey, SessionPayload } from "../types";

type UploadProgressStatus = "queued" | "processing" | "done-pass" | "done-warn" | "done-fail" | "upload-failed";
const MAX_PARALLEL_UPLOADS = 4;

export function useProvenzaApp() {
  const [session, setSession] = useState<SessionPayload | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [dashboard, setDashboard] = useState<ProvenzaDashboard>(emptyDashboard);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [selectedCaseId, setSelectedCaseId] = useState("");
  const [route, setRoute, isRecognizedPath] = usePathRoute();

  const workspaceId = session?.active_workspace?.id || "";
  const sessionMenuSignature = (session?.menu_items || session?.current_context?.menu_items || [])
    .map((item) => `${item.id}:${item.code || ""}:${item.url}`)
    .join("|");
  const selectedCase = useMemo(
    () => dashboard.cases.find((item) => item.id === selectedCaseId) || dashboard.cases[0] || null,
    [dashboard.cases, selectedCaseId],
  );

  useEffect(() => {
    const access = tokenStore.getAccess();
    if (!access) {
      setInitialized(true);
      return;
    }

    api
      .session(tokenStore.getWorkspaceId())
      .then((payload) => setSession(payload))
      .catch(() => api.logout())
      .finally(() => setInitialized(true));
  }, []);

  useEffect(() => {
    if (!workspaceId || (session?.active_workspace?.company_status || "approved") !== "approved") return;
    void loadDashboard(workspaceId);
  }, [workspaceId, session?.active_workspace?.company_status]);

  useEffect(() => {
    if (!session) return;
    const availableRoutes = getAllowedRoutes(session);
    if (availableRoutes.length === 0) return;

    const fallbackRoute = getSessionLandingRoute(session, availableRoutes);
    const roleLabel = getRoleLabel(getCurrentRole(session) || "this role");
    if (!isRecognizedPath) {
      setRoute(fallbackRoute, true);
      setError(`This path is not available in ${roleLabel}. Please come to your original role so it works.`);
      return;
    }

    if (!availableRoutes.includes(route)) {
      const fallbackRoute = getSessionLandingRoute(session, availableRoutes);
      setRoute(fallbackRoute, true);
      setError(`This page is not available in ${roleLabel}. Please come to your original role so it works.`);
    }
  }, [
    session?.current_context?.role,
    session?.current_context?.roles?.join("|"),
    sessionMenuSignature,
    route,
    isRecognizedPath,
    session?.current_context?.landing_route,
  ]);

  useEffect(() => {
    if (!session?.active_workspace?.id) return;
    let cancelled = false;

    async function refreshAccessContext() {
      if (document.visibilityState === "hidden") return;

      try {
        const payload = await api.session(tokenStore.getWorkspaceId());
        if (!cancelled) setSession(payload);
      } catch {
        // Keep the current view usable if a background access refresh fails.
      }
    }

    const handleFocus = () => {
      void refreshAccessContext();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") void refreshAccessContext();
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [session?.active_workspace?.id]);

  useEffect(() => {
    if (!session) return;
    const status = session.active_workspace?.company_status || "approved";
    if (status === "approved") return;

    const interval = window.setInterval(() => {
      void refreshSession();
    }, 10000);

    return () => window.clearInterval(interval);
  }, [session?.active_workspace?.id, session?.active_workspace?.company_status]);

  useEffect(() => {
    if (!selectedCaseId && dashboard.cases.length > 0) {
      setSelectedCaseId(dashboard.cases[0].id);
    }
  }, [dashboard.cases, selectedCaseId]);

  async function loadDashboard(targetWorkspaceId = workspaceId) {
    if (!targetWorkspaceId) return;
    setLoading(true);
    setError("");

    try {
      setDashboard(await api.dashboard(targetWorkspaceId));
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Unable to load Provenza dashboard.");
    } finally {
      setLoading(false);
    }
  }

  async function refreshSession() {
    setLoading(true);
    setError("");

    try {
      const payload = await api.session(tokenStore.getWorkspaceId());
      setSession(payload);

      const nextWorkspaceId = payload.active_workspace?.id || "";
      if ((payload.active_workspace?.company_status || "approved") === "approved" && nextWorkspaceId) {
        await loadDashboard(nextWorkspaceId);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Unable to refresh company validation status.");
    } finally {
      setLoading(false);
    }
  }

  function handleSession(nextSession: SessionPayload) {
    setSession(nextSession);
    setNotice("");
    setError("");
  }

  async function switchRole(roleName: string) {
    const currentContext = session?.current_context;
    const targetWorkspaceId = session?.active_workspace?.id || currentContext?.workspace.id || "";
    if (!currentContext || !targetWorkspaceId || currentContext.access_mode !== "live") return;

    setLoading(true);
    setError("");
    try {
      const payload = await api.switchContext({
        workspace_id: targetWorkspaceId,
        product_slug: currentContext.product.slug,
        access_mode: "live",
        role_name: roleName,
        save_as_default: true,
      });
      setSession(payload);
      setNotice(`Switched role to ${roleName === "client_admin" ? "Client Admin" : roleName}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Unable to switch role.");
    } finally {
      setLoading(false);
    }
  }

  function clearNotice() {
    setNotice("");
  }

  function clearError() {
    setError("");
  }

  function logout() {
    api.logout();
    setSession(null);
    setDashboard(emptyDashboard);
    setSelectedCaseId("");
    setNotice("");
    setError("");
    setRoute(defaultRoute, true);
  }

  async function uploadDocument(payload: ProvenzaUploadRequest) {
    if (!workspaceId) return;
    setLoading(true);
    setError("");

    try {
      const document = await api.uploadPriorAuthDocument(workspaceId, payload);
      setNotice(`Queued ${document.name} for Provenza document processing.`);
      await loadDashboard(workspaceId);
      window.setTimeout(() => void loadDashboard(workspaceId), 2500);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Document upload failed.");
    } finally {
      setLoading(false);
    }
  }

  async function uploadImage(
    files: File[],
    payload: Pick<ProvenzaUploadRequest, "name" | "title" | "external_ref">,
    onProgress?: (event: {
      index: number;
      file: File;
      status: UploadProgressStatus;
      document?: ProvenzaDocument;
      error?: string;
    }) => void,
  ) {
    if (!workspaceId || files.length === 0) return;
    setLoading(true);
    setError("");

    const uploadedDocuments: ProvenzaDocument[] = [];
    const failedUploads: Array<{ file: File; detail: string }> = [];
    try {
      const batchId =
        files.length > 1
          ? typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID().replace(/-/g, "")
            : `${Date.now()}${Math.random().toString(16).slice(2)}`
          : "";
      async function uploadFile(index: number, file: File) {
        onProgress?.({ index, file, status: "processing" });
        try {
          const document = await api.uploadPriorAuthImage(workspaceId, file, {
            name: files.length === 1 ? payload.name || file.name : file.name,
            title: payload.title || payload.name || file.name,
            external_ref: payload.external_ref || "",
            upload_batch_id: batchId,
            upload_batch_size: files.length,
          });
          uploadedDocuments.push(document);
          onProgress?.({ index, file, status: uploadProgressStatusFromDocument(document), document });
        } catch (err) {
          const detail = err instanceof ApiError ? err.detail : "Document upload failed.";
          failedUploads.push({ file, detail });
          onProgress?.({ index, file, status: "upload-failed", error: detail });
        }
      }

      let nextIndex = 0;
      const workerCount = Math.min(MAX_PARALLEL_UPLOADS, files.length);
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (nextIndex < files.length) {
            const index = nextIndex;
            nextIndex += 1;
            await uploadFile(index, files[index]);
          }
        }),
      );

      if (uploadedDocuments.length > 0) {
        const queuedLabel = uploadedDocuments.length === 1 ? uploadedDocuments[0].name : `${uploadedDocuments.length} documents`;
        setNotice(`Queued ${queuedLabel} for Provenza document processing.`);
      }
      await loadDashboard(workspaceId);
      if (failedUploads.length > 0) {
        setError(
          uploadedDocuments.length > 0
            ? `${uploadedDocuments.length} document(s) uploaded; ${failedUploads.length} could not upload.`
            : failedUploads[0]?.detail || "Document upload failed.",
        );
      }
      window.setTimeout(() => void loadDashboard(workspaceId), 2500);
      window.setTimeout(() => void loadDashboard(workspaceId), 8000);
    } catch (err) {
      const detail = err instanceof ApiError ? err.detail : "Document upload failed.";
      setError(uploadedDocuments.length > 0 ? `Queued ${uploadedDocuments.length} document(s), then upload failed: ${detail}` : detail);
      if (uploadedDocuments.length > 0) {
        await loadDashboard(workspaceId);
      }
    } finally {
      setLoading(false);
    }
  }

  async function resetUploads() {
    if (!workspaceId) return;
    setLoading(true);
    setError("");

    try {
      const result = await api.resetPriorAuthUploads(workspaceId);
      const countLabel =
        result.deleted_documents === 1 ? "1 uploaded document" : `${result.deleted_documents} uploaded documents`;
      setNotice(`Reset ${countLabel}.`);
      setSelectedCaseId("");
      await loadDashboard(workspaceId);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Unable to reset uploaded documents.");
    } finally {
      setLoading(false);
    }
  }

  async function runPipeline() {
    if (!workspaceId) return;
    setLoading(true);
    setError("");

    try {
      const item = await api.runDemoPipeline(workspaceId);
      setNotice(`Queued and processed ${item.pa_reference || "the sample fax"}.`);
      setSelectedCaseId(item.id);
      await loadDashboard(workspaceId);
      if (canReviewQa(session)) setRoute("workbench");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Pipeline run failed.");
    } finally {
      setLoading(false);
    }
  }

  async function reviewCase(caseId: string, payload: Record<string, unknown>) {
    setLoading(true);
    setError("");

    try {
      await api.reviewCase(caseId, payload);
      setNotice("QA review saved and case is ready for Cerner.");
      await loadDashboard(workspaceId);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "QA review failed.");
    } finally {
      setLoading(false);
    }
  }

  async function correctCaseField(caseId: string, payload: Record<string, unknown>) {
    setLoading(true);
    setError("");

    try {
      const result = await api.correctCaseField(caseId, payload);
      setDashboard((current) => ({
        ...current,
        cases: current.cases.map((item) => (item.id === result.case.id ? result.case : item)),
      }));
      setSelectedCaseId(result.case.id);
      setNotice(result.audit_event ? "Field correction saved to the HIPAA audit log." : "Field correction saved.");
      return result;
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Field correction failed.");
      throw err;
    } finally {
      setLoading(false);
    }
  }

  async function dispatchCase(caseId: string, message = "Case dispatched to Cerner.") {
    setLoading(true);
    setError("");

    try {
      await api.dispatchCase(caseId);
      setNotice(message);
      await loadDashboard(workspaceId);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Cerner dispatch failed.");
    } finally {
      setLoading(false);
    }
  }

  async function submitPayerDecision(caseId: string, decision: "approved" | "denied" | "needs_info") {
    setLoading(true);
    setError("");

    try {
      await api.payerResponse(caseId, decision);
      setNotice(`Payer response recorded: ${decision.replace("_", " ")}.`);
      await loadDashboard(workspaceId);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Unable to save payer response.");
    } finally {
      setLoading(false);
    }
  }

  function openCase(caseId: string) {
    setSelectedCaseId(caseId);
    setRoute(canReviewQa(session) ? "workbench" : "pa-queue");
  }

  function changeRoute(nextRoute: RouteKey) {
    setRoute(nextRoute);
  }

    return {
    initialized,
    session,
    dashboard,
    loading,
    notice,
    error,
    route,
    workspaceId,
    selectedCase,
    companyStatus: session?.active_workspace?.company_status || "approved",
    isRecognizedPath,
    actions: {
      changeRoute,
      correctCaseField,
      clearError,
      clearNotice,
      dispatchCase,
      handleSession,
      logout,
      openCase,
      refreshSession,
      reviewCase,
      runPipeline,
      resetUploads,
      setError,
      setNotice,
      setSelectedCaseId,
      switchRole,
      submitPayerDecision,
      uploadDocument,
      uploadImage,
    },
  };
}

function uploadProgressStatusFromDocument(document: ProvenzaDocument): UploadProgressStatus {
  const status = String(document.status || "").toLowerCase();
  const validation = String(document.validated_status || "").toLowerCase();
  if (status === "error" || status === "failed" || status === "quarantined" || validation === "rejected") {
    return "done-fail";
  }
  if (status === "completed" && validation === "approved") return "done-pass";
  if (status === "completed") return "done-warn";
  return "done-pass";
}

function getSessionLandingRoute(session: SessionPayload, availableRoutes: RouteKey[]): RouteKey {
  const landingRoute = resolveRouteKey(session.current_context?.landing_route || "");
  if (landingRoute && availableRoutes.includes(landingRoute)) return landingRoute;
  return availableRoutes[0] || defaultRoute;
}

function resolveRouteKey(pathOrCode: string): RouteKey | null {
  const normalizedPath = String(pathOrCode || "").replace(/\/+$/, "").toLowerCase();
  if (!normalizedPath) return null;

  for (const [route, routePath] of Object.entries(routePaths) as Array<[RouteKey, string]>) {
    if (normalizedPath === route || normalizedPath === routePath || normalizedPath.endsWith(routePath)) return route;
  }
  return null;
}
