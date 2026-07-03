import {
  Check,
  ChevronDown,
  ClipboardCheck,
  History,
  Inbox,
  ListChecks,
  LogOut,
  RefreshCw,
  Send,
  Users,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  getCurrentRole,
  getMenuRouteItems,
  getRoleLabel,
  getUserInitials,
} from "../../auth/rbac";
import type { RouteKey, SessionPayload } from "../../types";

type NavItem = {
  route: RouteKey;
  label: string;
  icon: typeof Users;
  category: string;
  order: number;
};

type SidebarProps = {
  session: SessionPayload;
  route: RouteKey;
  onRouteChange: (route: RouteKey) => void;
  onLogout: () => void;
  onRoleChange: (roleName: string) => void;
};

export function Sidebar({ session, route, onRouteChange, onLogout, onRoleChange }: SidebarProps) {
  const role = getCurrentRole(session);
  const switchableRoles = getSwitchableRoles(session);
  const navItems = getMenuRouteItems(session).map((item) => ({
    route: item.route,
    label: item.label,
    icon: routeIcons[item.route],
    category: item.category || "Workspace",
    order: item.order,
  }));
  const navSections = groupNavItems(navItems);
  const renderItems = (items: NavItem[]) =>
    items
      .map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.route}
            className={`nav-item ${route === item.route ? "active" : ""}`}
            onClick={() => onRouteChange(item.route)}
          >
            <Icon />
            {item.label}
          </button>
        );
      });

  return (
    <aside className="sidebar">
      <div className="logo-wrap">
        <div className="logo-mark">DK</div>
        <div>
          <div className="logo-name">Provenza</div>
          <div className="logo-sub">PreAuth</div>
        </div>
      </div>
      <div className="nav-scroller">
        {navSections.map((section) => (
          <div className="nav-section" key={section.category}>
            <div className="nav-label">{section.category}</div>
            {renderItems(section.items)}
          </div>
        ))}
        <div className="edi-pill">
          <div className="edi-label">EDI / Cerner</div>
          <div className="edi-text">HL7 queue, payer response, and audit reconciliation are isolated per workspace.</div>
        </div>
      </div>
      <div className="user-strip">
        <div className="avatar">{getUserInitials(session)}</div>
        <div className="user-strip-main">
          <div className="user-name">{session.user.full_name || session.user.email}</div>
          {switchableRoles.length > 1 ? (
            <RoleSwitcher activeRole={role} roles={switchableRoles} onRoleChange={onRoleChange} />
          ) : (
            <div className="user-role">{role ? getRoleLabel(role) : "Provenza"}</div>
          )}
        </div>
        <button className="logout-btn" onClick={onLogout} title="Logout">
          <LogOut />
        </button>
      </div>
    </aside>
  );
}

type RoleSwitcherProps = {
  activeRole: string;
  roles: string[];
  onRoleChange: (roleName: string) => void;
};

function RoleSwitcher({ activeRole, roles, onRoleChange }: RoleSwitcherProps) {
  const [open, setOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function selectRole(roleName: string) {
    setOpen(false);
    if (roleName !== activeRole) {
      onRoleChange(roleName);
    }
  }

  return (
    <div className={`user-role-switcher ${open ? "open" : ""}`} ref={switcherRef}>
      <button
        type="button"
        className="user-role-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span>{activeRole ? getRoleLabel(activeRole) : "Provenza"}</span>
        <ChevronDown size={13} />
      </button>
      {open && (
        <div className="user-role-menu" role="listbox" aria-label="Switch role">
          {roles.map((roleName) => {
            const selected = roleName === activeRole;
            return (
              <button
                key={roleName}
                type="button"
                className={`user-role-option ${selected ? "active" : ""}`}
                role="option"
                aria-selected={selected}
                onClick={() => selectRole(roleName)}
              >
                <span>{getRoleLabel(roleName)}</span>
                {selected && <Check size={13} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const routeIcons: Record<RouteKey, typeof Users> = {
  team: Users,
  ingestion: Inbox,
  workbench: ClipboardCheck,
  "pa-queue": ListChecks,
  reconciliation: RefreshCw,
  "cerner-dispatch": Send,
  "audit-log": History,
};

function groupNavItems(items: NavItem[]) {
  const grouped = new Map<string, NavItem[]>();
  items.forEach((item) => {
    const current = grouped.get(item.category) || [];
    current.push(item);
    grouped.set(item.category, current);
  });
  return Array.from(grouped.entries()).map(([category, sectionItems]) => ({
    category,
    items: sectionItems.sort((a, b) => a.order - b.order || a.label.localeCompare(b.label)),
  }));
}

function getSwitchableRoles(session: SessionPayload) {
  const currentContext = session.current_context;
  if (!currentContext || currentContext.access_mode !== "live") return [];

  const currentProductSlug = currentContext.product.slug;
  const currentWorkspaceId = currentContext.workspace.id;
  const matchingContext = session.available_contexts.find(
    (context) =>
      context.access_mode === "live" &&
      context.product.slug === currentProductSlug &&
      context.workspace.id === currentWorkspaceId,
  );
  const roles = matchingContext?.roles || currentContext.roles || [];
  const currentRole = getCurrentRole(session);
  return Array.from(new Set([currentRole, ...roles].filter(Boolean)));
}
