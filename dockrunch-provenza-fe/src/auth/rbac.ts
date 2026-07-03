import type { RouteKey, SessionPayload, WorkspaceMember } from "../types";
import { routePaths } from "../config/provenza";

type MenuRouteItem = {
  route: RouteKey;
  label: string;
  icon?: string;
  category?: string;
  order: number;
};

export function getCurrentRole(session: SessionPayload | null) {
  return session?.current_context?.role || session?.current_context?.roles?.[0] || "";
}

export function getRoleNames(session: SessionPayload | null) {
  const roles = session?.current_context?.roles || [];
  const currentRole = getCurrentRole(session);
  return currentRole && !roles.includes(currentRole) ? [currentRole, ...roles] : roles;
}

export function hasRole(session: SessionPayload | null, role: string) {
  return getRoleNames(session).includes(role);
}

export function canManageTeam(session: SessionPayload | null) {
  return hasRole(session, "client_admin");
}

export function canReviewQa(session: SessionPayload | null) {
  return hasRole(session, "QA Reviewer");
}

export function canUseCerner(session: SessionPayload | null) {
  return hasRole(session, "Cerner");
}

function getConfiguredMenuItems(session: SessionPayload | null) {
  return session?.menu_items ?? session?.current_context?.menu_items ?? [];
}

function routeFromMenuItem(menuItem: SessionPayload["menu_items"][number]): RouteKey | null {
  const normalizedUrl = String(menuItem.url || "").split(/[?#]/, 1)[0].replace(/\/+$/, "") || "/";
  const normalizedCode = String(menuItem.code || "").toLowerCase();

  for (const [route, routePath] of Object.entries(routePaths) as Array<[RouteKey, string]>) {
    if (normalizedUrl === routePath || normalizedUrl.endsWith(routePath)) return route;
    if (normalizedCode === route || normalizedCode.includes(route)) return route;
  }
  return null;
}

export function getMenuRouteItems(session: SessionPayload | null): MenuRouteItem[] {
  const menuItems = getConfiguredMenuItems(session);
  const seen = new Set<RouteKey>();
  const routeItems: MenuRouteItem[] = [];
  [...menuItems]
    .sort((a, b) => (a.order ?? 100) - (b.order ?? 100) || String(a.name).localeCompare(String(b.name)))
    .forEach((menuItem, index) => {
      const route = routeFromMenuItem(menuItem);
      if (!route || seen.has(route)) return;
      seen.add(route);
      routeItems.push({
        route,
        label: menuItem.name,
        icon: menuItem.icon,
        category: menuItem.category,
        order: menuItem.order ?? index,
      });
    });
  return routeItems;
}

export function getAllowedRoutes(session: SessionPayload | null): RouteKey[] {
  return getMenuRouteItems(session).map((item) => item.route);
}

export function canAccessRoute(session: SessionPayload | null, route: RouteKey) {
  return getAllowedRoutes(session).includes(route);
}

export function getRoleLabel(role: string) {
  return role === "client_admin" ? "Client Admin" : role;
}

export function getUserInitials(session: SessionPayload | null) {
  const user = session?.user;
  if (!user) return "DK";
  const first = user.first_name?.[0] || user.email?.[0] || "D";
  const last = user.last_name?.[0] || "K";
  return `${first}${last}`.toUpperCase();
}

export function getMemberRoles(member: WorkspaceMember) {
  return member.product_assignments
    .filter((assignment) => assignment.product.slug === "provenza")
    .flatMap((assignment) => assignment.roles);
}
