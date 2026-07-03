import { ChevronDown, Save, UserPlus, Users, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";

import { canManageTeam, getMemberRoles, getRoleLabel } from "../../auth/rbac";
import { ApiError, api } from "../../api";
import { roleOptions } from "../../config/provenza";
import { PageHeadline } from "../../components/common/PageHeadline";
import { StatusPill } from "../../components/common/StatusPill";
import type {
  CreateWorkspaceMemberPayload,
  SessionPayload,
  WorkspaceInvite,
  WorkspaceMember,
  WorkspaceMemberCatalogProduct,
} from "../../types";
import { formatDate } from "../../utils/format";

type TeamPageProps = {
  session: SessionPayload;
  onCreated: (email: string, role: string) => Promise<void>;
  onError: (message: string) => void;
};

export function TeamPage({ session, onCreated, onError }: TeamPageProps) {
  const workspaceId = session.active_workspace?.id || "";
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [invites, setInvites] = useState<WorkspaceInvite[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<WorkspaceMemberCatalogProduct[]>([]);
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [draftRoles, setDraftRoles] = useState<Record<number, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<CreateWorkspaceMemberPayload>({
    email: "",
    first_name: "",
    last_name: "",
    password: "StrongPass123!",
    role_names: ["QA Reviewer"],
  });

  const roleChoices = useMemo(() => {
    const provenzaCatalog = catalogProducts.find((item) => item.product.slug === "provenza");
    const catalogRoles =
      provenzaCatalog?.roles.map((role) => ({
        value: role.name,
        label: getRoleLabel(role.name),
      })) || [];
    return catalogRoles.length > 0 ? catalogRoles : roleOptions;
  }, [catalogProducts]);
  const defaultRoleName = roleChoices[0]?.value || "QA Reviewer";

  async function loadTeam() {
    if (!workspaceId) return;
    setBusy(true);
    try {
      const [payload, catalog] = await Promise.all([api.teamMembers(workspaceId), api.teamMemberCatalog(workspaceId)]);
      setMembers(payload.members || []);
      setInvites(payload.invites || []);
      setCatalogProducts(catalog.products || []);
    } catch (err) {
      onError(err instanceof ApiError ? err.detail : "Unable to load team.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void loadTeam();
  }, [workspaceId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspaceId) return;
    if (form.role_names.length === 0) {
      onError("Select at least one role.");
      return;
    }

    setBusy(true);
    try {
      await api.createTeamMember(workspaceId, form);
      await loadTeam();
      await onCreated(form.email, form.role_names.map((role) => getRoleOptionLabel(role)).join(", "));
      setForm({
        email: "",
        first_name: "",
        last_name: "",
        password: "StrongPass123!",
        role_names: [defaultRoleName],
      });
    } catch (err) {
      onError(err instanceof ApiError ? err.detail : "Unable to create team member.");
    } finally {
      setBusy(false);
    }
  }

  function getRoleOptionLabel(roleName: string) {
    return roleChoices.find((item) => item.value === roleName)?.label || getRoleLabel(roleName);
  }

  function toggleFormRole(roleName: string) {
    setForm((current) => ({
      ...current,
      role_names: current.role_names.includes(roleName)
        ? current.role_names.filter((item) => item !== roleName)
        : [...current.role_names, roleName],
    }));
  }

  function startEditing(member: WorkspaceMember) {
    const memberRoles = getMemberRoles(member);
    setEditingUserId(member.user.id);
    setDraftRoles((current) => ({
      ...current,
      [member.user.id]: memberRoles.length > 0 ? memberRoles : [defaultRoleName],
    }));
  }

  function cancelEditing(userId: number) {
    setEditingUserId(null);
    setDraftRoles((current) => {
      const next = { ...current };
      delete next[userId];
      return next;
    });
  }

  function toggleDraftRole(userId: number, roleName: string) {
    setDraftRoles((current) => {
      const currentRoles = current[userId] || [];
      return {
        ...current,
        [userId]: currentRoles.includes(roleName)
          ? currentRoles.filter((item) => item !== roleName)
          : [...currentRoles, roleName],
      };
    });
  }

  async function saveMemberRoles(member: WorkspaceMember) {
    const selectedRoles = draftRoles[member.user.id] || [];
    if (selectedRoles.length === 0) {
      onError("Select at least one role.");
      return;
    }
    setBusy(true);
    try {
      await api.updateTeamMember(workspaceId, member.user.id, { role_names: selectedRoles });
      setEditingUserId(null);
      await loadTeam();
    } catch (err) {
      onError(err instanceof ApiError ? err.detail : "Unable to update member roles.");
    } finally {
      setBusy(false);
    }
  }

  function renderRoleDropdown(selectedRoles: string[], onToggle: (roleName: string) => void, label: string) {
    return (
      <details className="role-dropdown">
        <summary>
          <span>{selectedRoles.length > 0 ? selectedRoles.map((role) => getRoleOptionLabel(role)).join(", ") : label}</span>
          <ChevronDown size={14} />
        </summary>
        <div className="role-dropdown-menu">
          {roleChoices.map((item) => (
            <label key={item.value}>
              <input
                type="checkbox"
                checked={selectedRoles.includes(item.value)}
                onChange={() => onToggle(item.value)}
              />
              <span>{item.label}</span>
            </label>
          ))}
        </div>
      </details>
    );
  }

  return (
    <>
      <PageHeadline
        eyebrow="Client administration"
        title="Team & roles"
        subtitle="Create workspace users and assign Provenza access with explicit role ownership."
      />
      <form className="team-panel" onSubmit={submit}>
        <label>
          <span>Email</span>
          <input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
        </label>
        <label>
          <span>First Name</span>
          <input value={form.first_name} onChange={(event) => setForm({ ...form, first_name: event.target.value })} />
        </label>
        <label>
          <span>Last Name</span>
          <input value={form.last_name} onChange={(event) => setForm({ ...form, last_name: event.target.value })} />
        </label>
        <label>
          <span>Roles</span>
          {renderRoleDropdown(form.role_names, toggleFormRole, "Select roles")}
        </label>
        <label>
          <span>Password</span>
          <input
            type="password"
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
            required
          />
        </label>
        <button className="primary-btn team-submit" disabled={busy || !canManageTeam(session)}>
          <UserPlus size={14} />
          Create User
        </button>
      </form>
      <div className="team-table">
        <div className="table-ctrl">
          <div className="ctl-group">
            <Users size={14} />
            <span>{members.length} active members</span>
          </div>
        </div>
        <div className="team-head">
          <span>User</span>
          <span>Membership</span>
          <span>Provenza Roles</span>
          <span>Status</span>
          <span>Updated</span>
          <span>Actions</span>
        </div>
        {members.map((member) => (
          <div className="team-member-entry" key={member.user.id}>
            <div className="team-row">
              <div>
                <strong>{member.user.full_name || member.user.email}</strong>
                <small>{member.user.email}</small>
              </div>
              <span>{member.membership_type}</span>
              <div className="role-chip-row">
                {getMemberRoles(member).map((role) => (
                  <span key={role}>{getRoleOptionLabel(role)}</span>
                ))}
              </div>
              <StatusPill tone={member.is_active ? "approved" : "denied"}>
                {member.is_active ? "active" : "inactive"}
              </StatusPill>
              <span>{formatDate(member.updated_at)}</span>
              <button className="table-link-btn" type="button" disabled={busy || !canManageTeam(session)} onClick={() => startEditing(member)}>
                Edit
              </button>
            </div>
            {editingUserId === member.user.id && (
              <div className="team-role-editor">
                <div className="team-role-editor-main">
                  <span>Roles</span>
                  {renderRoleDropdown(draftRoles[member.user.id] || [], (roleName) => toggleDraftRole(member.user.id, roleName), "Select roles")}
                </div>
                <div className="team-role-editor-actions">
                  <button className="primary-btn" type="button" disabled={busy} onClick={() => saveMemberRoles(member)}>
                    <Save size={14} />
                    Save
                  </button>
                  <button className="secondary-btn" type="button" disabled={busy} onClick={() => cancelEditing(member.user.id)}>
                    <X size={14} />
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
        {members.length === 0 && (
          <div className="team-empty">
            <Users size={26} />
            <span>No team members yet</span>
          </div>
        )}
      </div>
      {invites.length > 0 && (
        <div className="team-table">
          <div className="table-ctrl">
            <div className="ctl-group">
              <UserPlus size={14} />
              <span>{invites.length} pending invites</span>
            </div>
          </div>
          {invites.map((invite) => (
            <div className="team-row invite" key={invite.id}>
              <div>
                <strong>{invite.email}</strong>
                <small>{invite.status}</small>
              </div>
              <span>{invite.membership_type}</span>
              <div className="role-chip-row">
                {invite.assignment_snapshot.flatMap((assignment) => assignment.roles).map((role) => (
                  <span key={`${invite.id}-${role}`}>{getRoleOptionLabel(role)}</span>
                ))}
              </div>
              <StatusPill tone="pending">{invite.status}</StatusPill>
              <span>{formatDate(invite.updated_at)}</span>
              <span />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
