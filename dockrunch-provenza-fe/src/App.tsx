import { Sidebar } from "./components/layout/Sidebar";
import { SystemStrip } from "./components/layout/SystemStrip";
import { TopNav } from "./components/layout/TopNav";
import { AuditPage } from "./features/audit/AuditPage";
import { AuthScreen } from "./features/auth/AuthScreen";
import { CernerDispatchPage } from "./features/dispatch/CernerDispatchPage";
import { IngestionPage } from "./features/ingestion/IngestionPage";
import { PaQueuePage } from "./features/queue/PaQueuePage";
import { ReconciliationPage } from "./features/reconciliation/ReconciliationPage";
import { TeamPage } from "./features/team/TeamPage";
import { PendingValidation } from "./features/validation/PendingValidation";
import { WorkbenchPage } from "./features/workbench/WorkbenchPage";
import { useProvenzaApp } from "./hooks/useProvenzaApp";
import { getAllowedRoutes, getCurrentRole, getRoleLabel } from "./auth/rbac";
import type { ProvenzaDocument } from "./types";
import { defaultRoute, routeLabels } from "./config/provenza";

function renderRouteContent(app: ReturnType<typeof useProvenzaApp>) {
  const { session, dashboard, loading, route, selectedCase, actions, isRecognizedPath } = app;

  if (!session) return null;

  const allowedRoutes = getAllowedRoutes(session);
  if (!isRecognizedPath) {
    const fallbackRoute = allowedRoutes[0] || defaultRoute;
    return (
      <section className="content centered">
        <div className="empty-card">
          <h2>Page is not available</h2>
          <p>The path you opened is not valid in this workspace.</p>
          <button className="primary-btn" onClick={() => actions.changeRoute(fallbackRoute)}>
            Continue to your available start page
          </button>
        </div>
      </section>
    );
  }

  if (!allowedRoutes.includes(route)) {
    const fallbackRoute = allowedRoutes[0] || defaultRoute;
    const roleName = getRoleLabel(getCurrentRole(session) || "your current role");

    return (
      <section className="content centered">
        <div className="empty-card">
          <h2>Role access is restricted</h2>
          <p>
            The page you opened ({routeLabels[route]}) is not available for {roleName}. Please come to your original role so it
            works.
          </p>
          <button className="primary-btn" onClick={() => actions.changeRoute(fallbackRoute)}>
            Continue to your available start page
          </button>
        </div>
      </section>
    );
  }

  switch (route) {
    case "team":
      return (
        <TeamPage
          session={session}
          onCreated={async (email, role) => {
            actions.setNotice(`${email} created with ${role} access.`);
          }}
          onError={actions.setError}
        />
      );
    case "ingestion":
      return (
        <IngestionPage
          dashboard={dashboard}
          session={session}
          loading={loading}
          onUpload={actions.uploadDocument}
          onImageUpload={actions.uploadImage}
          onRun={actions.runPipeline}
          onResetUploads={actions.resetUploads}
          onSelect={actions.openCase}
        />
      );
    case "workbench":
      return (
        <WorkbenchPage
          cases={dashboard.cases}
          documents={dashboard.documents}
          selectedCase={selectedCase}
          session={session}
          onSelect={actions.setSelectedCaseId}
          onApprove={actions.reviewCase}
          onCorrectField={actions.correctCaseField}
        />
      );
    case "pa-queue":
      return <PaQueuePage cases={dashboard.cases} session={session} onDispatch={actions.dispatchCase} />;
    case "reconciliation":
      return <ReconciliationPage dashboard={dashboard} />;
    case "cerner-dispatch":
      return (
        <CernerDispatchPage
          cases={dashboard.cases}
          session={session}
          onDispatch={(caseId) => actions.dispatchCase(caseId, "Case sent to Cerner.")}
          onDecision={actions.submitPayerDecision}
        />
      );
    case "audit-log":
      return <AuditPage session={session} />;
    default:
      return null;
  }
}

export default function App() {
  const app = useProvenzaApp();
  const { initialized, session, loading, notice, error, route, companyStatus, actions } = app;

  if (!initialized) {
    return <div className="loading-screen">Loading Provenza...</div>;
  }

  if (!session) {
    return <AuthScreen onSession={actions.handleSession} />;
  }

  return (
    <div className="app-shell">
      <Sidebar
        session={session}
        route={route}
        onRouteChange={actions.changeRoute}
        onLogout={actions.logout}
        onRoleChange={actions.switchRole}
      />
      <main className="main">
        <TopNav session={session} route={route} loading={loading} />
        <SystemStrip />
        {companyStatus !== "approved" ? (
          <PendingValidation status={companyStatus} loading={loading} onRefresh={actions.refreshSession} />
        ) : (
          <section className={route === "workbench" ? "content flush" : "content"}>
            {notice && <div className="notice success">{notice}</div>}
            {error && <div className="notice error">{error}</div>}
            {renderRouteContent(app)}
          </section>
        )}
        <ProcessingPopup documents={app.dashboard.documents} loading={loading} />
        <footer className="footer">St. Luke's Medical Group - DoKrunch Provenza - Operational</footer>
      </main>
    </div>
  );
}

function ProcessingPopup({ documents, loading }: { documents: ProvenzaDocument[]; loading: boolean }) {
  const counts = documents.reduce(
    (acc, document) => {
      if (document.status === "pending") acc.pending += 1;
      else if (document.status === "processing") acc.processing += 1;
      else if (document.status === "completed") acc.completed += 1;
      else if (document.status === "error" || document.status === "quarantined") acc.exceptions += 1;
      return acc;
    },
    { pending: 0, processing: 0, completed: 0, exceptions: 0 },
  );
  const active = counts.pending + counts.processing;
  const show = loading || active > 0;

  if (!show) return null;

  const total = Math.max(loading && documents.length === 0 ? 1 : documents.length, 1);
  const finished = counts.completed + counts.exceptions;
  const progress = active > 0 || documents.length > 0 ? Math.round((finished / total) * 100) : 12;
  const clampedProgress = Math.max(8, Math.min(100, progress));

  return (
    <div className="processing-popup" role="status" aria-live="polite">
      <div className="processing-head">
        <strong>Document processing</strong>
        <span>{active > 0 ? `${active} active` : "syncing"}</span>
      </div>
      <div className="processing-track">
        <div className="processing-bar" style={{ width: `${clampedProgress}%` }} />
      </div>
      <div className="processing-counts">
        <span>0 Pending: {counts.pending}</span>
        <span>1 Processing: {counts.processing}</span>
        <span>2 Complete: {counts.completed}</span>
        <span>3 Exceptions: {counts.exceptions}</span>
      </div>
    </div>
  );
}
