import { Activity, Bell } from "lucide-react";

import { getUserInitials } from "../../auth/rbac";
import { routeLabels } from "../../config/provenza";
import type { RouteKey, SessionPayload } from "../../types";

type TopNavProps = {
  session: SessionPayload;
  route: RouteKey;
  loading: boolean;
};

export function TopNav({ session, route, loading }: TopNavProps) {
  return (
    <header className="topnav">
      <div className="topnav-crumbs">Provenza / {routeLabels[route]}</div>
      <div className="topnav-title">{routeLabels[route]}</div>
      <div className="topnav-actions">
        <div className="credits-chip">
          <span className="lbl">Workspace</span>
          {session.active_workspace?.name || "Workspace"}
        </div>
        <button className="hdr-icon-btn" title="Activity">
          <Activity />
          {loading && <span className="notif-dot" />}
        </button>
        <button className="hdr-icon-btn" title="Notifications">
          <Bell />
        </button>
        <div className="user-chip">{getUserInitials(session)}</div>
      </div>
    </header>
  );
}
