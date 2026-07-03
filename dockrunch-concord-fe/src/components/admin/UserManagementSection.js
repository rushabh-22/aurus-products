import { useState, useMemo, useEffect, useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import { PricingAPI } from "@/utils/API";
import { roleNames } from "@/utils/lib";
import { formatPacificDateTime } from "@/utils/dates";
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faCheck,
    faPen,
    faTrash,
    faUserCheck,
    faUserSlash,
    faXmark
} from '@fortawesome/free-solid-svg-icons';
import styles from '@/styles/userManagementSection.module.css';

const PRODUCT_CLIENT_SLUG =
  String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || 'loan').trim().toLowerCase() === 'concord'
    ? 'loan'
    : String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || 'loan').trim().toLowerCase();

const DEFAULT_PRODUCT_ROLE_NAMES = [
    'client_admin',
    'loan_officer',
    'underwriter',
    'processor',
    'closer',
    'compliance_officer',
    'loan_assistant',
    'appraiser',
];

const getRoleLabel = (roleName) => (
    roleNames[roleName] ||
    String(roleName || '')
        .split('_')
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
);

const getWorkspaceId = (user) => (
    user?.workspace_id ||
    user?.workspace?.id ||
    user?.organization?.workspace_id ||
    user?.subscription_context?.workspace_id ||
    user?.active_workspace?.id ||
    user?.client_id ||
    ''
);

const getProductAssignments = (member) => (
    Array.isArray(member?.product_assignments)
        ? member.product_assignments.filter((assignment) => (
            String(assignment?.product?.slug || '').toLowerCase() === PRODUCT_CLIENT_SLUG
        ))
        : []
);

const getWorkspaceMemberRoles = (member) => (
    getProductAssignments(member)
        .flatMap((assignment) => Array.isArray(assignment.roles) ? assignment.roles : [])
        .filter(Boolean)
);

const normalizeWorkspaceMember = (member) => {
    const memberUser = member?.user || {};
    const roles = getWorkspaceMemberRoles(member);
    return {
        id: memberUser.id,
        username: memberUser.username,
        email: memberUser.email,
        first_name: memberUser.first_name,
        last_name: memberUser.last_name,
        phone: memberUser.phone || '',
        role: roles,
        roles,
        is_active: Boolean(member?.is_active),
        membership_type: member?.membership_type || 'member',
        created_at: member?.created_at,
        updated_at: member?.updated_at,
        last_login: memberUser.last_login || null,
        loan_officer_profile: memberUser.loan_officer_profile || null,
        read_only: false,
    };
};

const buildAssignmentsPayload = (roles) => [
    {
        product_slug: PRODUCT_CLIENT_SLUG,
        roles,
    },
];

const getManagedMembershipType = (currentMembershipType, roles) => {
    if (currentMembershipType === 'owner') return currentMembershipType;
    return roles.includes('client_admin') ? 'admin' : 'member';
};

const getWorkspaceMemberError = (error, fallback) => (
    error.response?.data?.detail ||
    error.response?.data?.error ||
    error.response?.data?.message ||
    fallback
);

const UserManagementSection = ({
    showHeader = true,
    showCreateSection = true,
    showUsersSection = true,
    className = '',
}) => {
    const { user } = useAuth();
    const [newUser, setNewUser] = useState({
        firstName: "",
        lastName: "",
        email: "",
        role: "",
        clientId: "",
        phone: "",
        nmlsId: "",
        businessAddress: "",
        dreNumber: "",
        dreExpiry: "",
        password: "",
        confirmPassword: "",
    });
    const [nmlsValidation, setNmlsValidation] = useState({ status: "", message: "" });
    const [users, setUsers] = useState([]);
    const [usersLoading, setUsersLoading] = useState(false);
    const [usersError, setUsersError] = useState(null);
    const [creatingUser, setCreatingUser] = useState(false);
    const [createUserError, setCreateUserError] = useState(null);
    const [createUserSuccess, setCreateUserSuccess] = useState(null);
    const [userActionLoading, setUserActionLoading] = useState({});
    const [editingUser, setEditingUser] = useState(null);
    const [editUserError, setEditUserError] = useState(null);
    const [editUserSaving, setEditUserSaving] = useState(false);
    const [editNmlsValidation, setEditNmlsValidation] = useState({ status: "", message: "" });
    const [searchQuery, setSearchQuery] = useState("");
    const [roleFilter, setRoleFilter] = useState("all");
    const [statusFilter, setStatusFilter] = useState("all");
    const [sortField, setSortField] = useState("created_at");
    const [sortOrder, setSortOrder] = useState("desc");
    const [seatUsage, setSeatUsage] = useState({ limit: null, used: null, remaining: null });
    const [totalCount, setTotalCount] = useState(0);
    const [selectedUserIds, setSelectedUserIds] = useState([]);
    const [bulkActionLoading, setBulkActionLoading] = useState(false);
    const [bulkActionError, setBulkActionError] = useState(null);
    const [bulkActionSuccess, setBulkActionSuccess] = useState(null);
    const [bulkRole, setBulkRole] = useState("");
    const [catalogRoles, setCatalogRoles] = useState([]);

    const isAdminUser = user?.role?.includes('client_admin') || user?.role?.includes('dokrunch_admin');
    const canCreateDokrunchAdmin = user?.role?.includes('dokrunch_admin');
    const workspaceId = useMemo(() => getWorkspaceId(user), [user]);

    const roleOptions = useMemo(() => {
        const roleNamesForOptions = catalogRoles.length
            ? catalogRoles.map((role) => role.name).filter(Boolean)
            : DEFAULT_PRODUCT_ROLE_NAMES;
        return roleNamesForOptions.map((roleName) => ({
            value: roleName,
            label: getRoleLabel(roleName),
        }));
    }, [catalogRoles]);

    const editableRoleValues = useMemo(() => roleOptions.map((option) => option.value), [roleOptions]);
    const activeClientAdminIds = useMemo(
        () => users.filter((item) => item.is_active && (item.role || []).includes('client_admin')).map((item) => item.id),
        [users]
    );
    const lastActiveClientAdminId = activeClientAdminIds.length === 1 ? activeClientAdminIds[0] : null;

    const isLastActiveClientAdmin = useCallback(
        (targetUser) => Boolean(targetUser?.id && lastActiveClientAdminId && targetUser.id === lastActiveClientAdminId),
        [lastActiveClientAdminId]
    );

    useEffect(() => {
        if (!isAdminUser || !roleOptions.length) return;
        setNewUser((prev) => {
            if (prev.role && roleOptions.some((option) => option.value === prev.role)) {
                return prev;
            }
            return { ...prev, role: roleOptions[0].value };
        });
    }, [isAdminUser, roleOptions]);

    useEffect(() => {
        if (newUser.role !== 'loan_officer') {
            setNmlsValidation({ status: "", message: "" });
            return;
        }
        const value = newUser.nmlsId.trim();
        if (!value) {
            setNmlsValidation({ status: "", message: "" });
            return;
        }
        setNmlsValidation({ status: "validating", message: "Validating..." });
        const handler = setTimeout(() => {
            if (/^\d{6,10}$/.test(value)) {
                setNmlsValidation({ status: "valid", message: "✓ Valid NMLS ID" });
            } else {
                setNmlsValidation({ status: "invalid", message: "✗ Invalid NMLS format" });
            }
        }, 400);
        return () => clearTimeout(handler);
    }, [newUser.nmlsId, newUser.role]);

    useEffect(() => {
        if (!editingUser || !editingUser.roles?.includes('loan_officer')) {
            setEditNmlsValidation({ status: "", message: "" });
            return;
        }
        const value = editingUser.nmlsId?.trim() || '';
        if (!value) {
            setEditNmlsValidation({ status: "", message: "" });
            return;
        }
        setEditNmlsValidation({ status: "validating", message: "Validating..." });
        const handler = setTimeout(() => {
            if (/^\d{6,10}$/.test(value)) {
                setEditNmlsValidation({ status: "valid", message: "✓ Valid NMLS ID" });
            } else {
                setEditNmlsValidation({ status: "invalid", message: "✗ Invalid NMLS format" });
            }
        }, 400);
        return () => clearTimeout(handler);
    }, [editingUser?.nmlsId, editingUser?.roles]);

    useEffect(() => {
        if (newUser.role !== 'loan_officer') {
            setNewUser((prev) => ({
                ...prev,
                phone: "",
                nmlsId: "",
                businessAddress: "",
                dreNumber: "",
                dreExpiry: "",
            }));
        }
    }, [newUser.role]);

    const handleNewUserChange = (field, value) => {
        setNewUser((prev) => ({
            ...prev,
            [field]: value,
        }));
        setCreateUserError(null);
        setCreateUserSuccess(null);
    };

    const fetchRoleCatalog = useCallback(async () => {
        if (!isAdminUser || !workspaceId) return;
        try {
            const response = await PricingAPI.get(`/api/workspaces/${workspaceId}/members/catalog/`, {
                params: {
                    product_slug: PRODUCT_CLIENT_SLUG,
                    _ts: Date.now(),
                },
            });
            const productCatalog = (response.data?.products || []).find((item) => (
                String(item?.product?.slug || '').toLowerCase() === PRODUCT_CLIENT_SLUG
            ));
            setCatalogRoles(productCatalog?.roles || []);
        } catch {
            setCatalogRoles([]);
        }
    }, [isAdminUser, workspaceId]);

    const fetchUsers = useCallback(async () => {
        if (!isAdminUser) return;
        if (!workspaceId) {
            setUsers([]);
            setTotalCount(0);
            setSeatUsage({ limit: null, used: null, remaining: null });
            setUsersError("Workspace setup is missing for this account.");
            return;
        }
        setUsersLoading(true);
        setUsersError(null);
        try {
            const [membersResponse, seatResponse] = await Promise.all([
                PricingAPI.get(`/api/workspaces/${workspaceId}/members/`, {
                    params: {
                        product_slug: PRODUCT_CLIENT_SLUG,
                        _ts: Date.now(),
                    },
                }),
                PricingAPI.get('/api/products/catalog/clients/', {
                    params: {
                        product_slug: PRODUCT_CLIENT_SLUG,
                        _ts: Date.now(),
                    },
                }).catch(() => null),
            ]);
            const query = searchQuery.trim().toLowerCase();
            const normalizedMembers = (membersResponse.data?.members || [])
                .map(normalizeWorkspaceMember)
                .filter((item) => item.id)
                .filter((item) => {
                    if (!query) return true;
                    const haystack = [
                        item.first_name,
                        item.last_name,
                        item.username,
                        item.email,
                    ].filter(Boolean).join(' ').toLowerCase();
                    return haystack.includes(query);
                })
                .filter((item) => {
                    if (!roleFilter || roleFilter === 'all') return true;
                    return (item.role || []).includes(roleFilter);
                })
                .filter((item) => {
                    if (!statusFilter || statusFilter === 'all') return true;
                    return statusFilter === 'active' ? item.is_active : !item.is_active;
                })
                .sort((left, right) => {
                    const direction = sortOrder === 'asc' ? 1 : -1;
                    const getValue = (item) => {
                        if (sortField === 'name') {
                            return `${item.first_name || ''} ${item.last_name || ''}`.trim() || item.username || item.email || '';
                        }
                        if (sortField === 'email') return item.email || '';
                        if (sortField === 'last_login') return item.last_login || '';
                        return item.created_at || '';
                    };
                    return String(getValue(left)).localeCompare(String(getValue(right))) * direction;
                });

            setUsers(normalizedMembers);
            setTotalCount(normalizedMembers.length);
            const seatData = seatResponse?.data || {};
            setSeatUsage({
                limit: seatData.seat_limit ?? null,
                used: seatData.seat_used ?? normalizedMembers.filter((item) => item.is_active).length,
                remaining: seatData.seat_remaining ?? null,
            });
        } catch (error) {
            setUsersError(getWorkspaceMemberError(error, "Failed to load users."));
        } finally {
            setUsersLoading(false);
        }
    }, [isAdminUser, workspaceId, searchQuery, roleFilter, statusFilter, sortField, sortOrder]);

    useEffect(() => {
        fetchRoleCatalog();
    }, [fetchRoleCatalog]);

    const buildCreatePayload = () => {
        const roles = newUser.role ? [newUser.role] : [];
        const payload = {
            email: newUser.email.trim(),
            password: newUser.password,
            first_name: newUser.firstName.trim(),
            last_name: newUser.lastName.trim(),
            membership_type: getManagedMembershipType('member', roles),
            send_invite: false,
            assignments: buildAssignmentsPayload(roles),
        };

        if (newUser.phone.trim()) {
            payload.phone = newUser.phone.trim();
        }

        if (newUser.role === 'loan_officer') {
            payload.nmls_id = newUser.nmlsId.trim();
            payload.business_address = newUser.businessAddress.trim();
            if (newUser.dreNumber.trim()) payload.dre_number = newUser.dreNumber.trim();
            if (newUser.dreExpiry) payload.dre_expiry = newUser.dreExpiry;
        }

        return payload;
    };

    const buildUpdatePayload = (targetUser, nextRoles, extras = {}) => {
        const payload = {
            first_name: extras.firstName ?? targetUser?.first_name ?? '',
            last_name: extras.lastName ?? targetUser?.last_name ?? '',
            is_active: extras.isActive ?? Boolean(targetUser?.is_active),
        };

        if (nextRoles?.length) {
            payload.membership_type = getManagedMembershipType(targetUser?.membership_type || 'member', nextRoles);
            payload.assignments = buildAssignmentsPayload(nextRoles);
        }

        if (extras.phone !== undefined) payload.phone = extras.phone;
        if (extras.nmlsId !== undefined) payload.nmls_id = extras.nmlsId;
        if (extras.businessAddress !== undefined) payload.business_address = extras.businessAddress;
        if (extras.dreNumber !== undefined) payload.dre_number = extras.dreNumber;
        if (extras.dreExpiry !== undefined && extras.dreExpiry) payload.dre_expiry = extras.dreExpiry;

        return payload;
    };

    const updateWorkspaceMember = (targetUser, payload) => (
        PricingAPI.put(`/api/workspaces/${workspaceId}/members/${targetUser.id}/`, payload, {
            params: {
                product_slug: PRODUCT_CLIENT_SLUG,
            },
        })
    );

    const handleCreateUser = async (event) => {
        event.preventDefault();
        setCreateUserError(null);
        setCreateUserSuccess(null);

        if (!workspaceId) {
            setCreateUserError("Workspace setup is missing for your account.");
            return;
        }
        if (!newUser.email) {
            setCreateUserError("Email is required.");
            return;
        }
        if (!newUser.password) {
            setCreateUserError("Password is required.");
            return;
        }
        if (newUser.password !== newUser.confirmPassword) {
            setCreateUserError("Passwords do not match.");
            return;
        }
        if (!newUser.role) {
            setCreateUserError("Role is required.");
            return;
        }
        if (!editableRoleValues.includes(newUser.role)) {
            setCreateUserError("Select a role from the product RBAC catalog.");
            return;
        }
        if (newUser.role === 'loan_officer') {
            if (!newUser.firstName.trim() && !newUser.lastName.trim()) {
                setCreateUserError("First or last name is required for loan officers.");
                return;
            }
            if (!newUser.phone.trim()) {
                setCreateUserError("Phone is required for loan officers.");
                return;
            }
            if (!newUser.nmlsId.trim()) {
                setCreateUserError("NMLS ID is required for loan officers.");
                return;
            }
            if (!/^\d{6,10}$/.test(newUser.nmlsId.trim())) {
                setCreateUserError("Invalid NMLS ID format.");
                return;
            }
            if (!newUser.businessAddress.trim()) {
                setCreateUserError("Business address is required for loan officers.");
                return;
            }
        }

        setCreatingUser(true);
        try {
            const response = await PricingAPI.post(`/api/workspaces/${workspaceId}/members/`, buildCreatePayload(), {
                params: {
                    product_slug: PRODUCT_CLIENT_SLUG,
                },
            });
            const createdEmail = response.data?.member?.user?.email || newUser.email;
            setCreateUserSuccess(`Created user ${createdEmail}.`);
            setNewUser((prev) => ({
                ...prev,
                firstName: "",
                lastName: "",
                email: "",
                clientId: "",
                phone: "",
                nmlsId: "",
                businessAddress: "",
                dreNumber: "",
                dreExpiry: "",
                password: "",
                confirmPassword: "",
            }));
            if (showUsersSection) {
                await fetchUsers();
            }
        } catch (error) {
            setCreateUserError(getWorkspaceMemberError(error, "Failed to create user."));
        } finally {
            setCreatingUser(false);
        }
    };

    const setUserLoadingState = (userId, isLoading) => {
        setUserActionLoading((prev) => {
            if (isLoading) {
                return { ...prev, [userId]: true };
            }
            const next = { ...prev };
            delete next[userId];
            return next;
        });
    };

    const getExtraRoles = useCallback((roles) => {
        if (!roles?.length) return [];
        return roles.filter((role) => !editableRoleValues.includes(role));
    }, [editableRoleValues]);

    const startEditUser = (targetUser) => {
        if (!targetUser?.id) return;
        setEditUserError(null);
        setEditingUser({
            id: targetUser.id,
            firstName: targetUser.first_name || '',
            lastName: targetUser.last_name || '',
            email: targetUser.email || '',
            phone: targetUser.phone || '',
            roles: targetUser.role ? [...targetUser.role] : [],
            nmlsId: targetUser.loan_officer_profile?.nmls_id || '',
            businessAddress: targetUser.loan_officer_profile?.business_address || '',
            dreNumber: targetUser.loan_officer_profile?.dre_number || '',
            dreExpiry: targetUser.loan_officer_profile?.dre_expiry || '',
            isActive: Boolean(targetUser.is_active),
        });
    };

    const closeEditUser = () => {
        setEditingUser(null);
        setEditUserError(null);
        setEditUserSaving(false);
    };

    const updateEditingUser = (field, value) => {
        setEditingUser((prev) => (prev ? { ...prev, [field]: value } : prev));
    };

    const toggleEditRole = (roleValue) => {
        setEditingUser((prev) => {
            if (!prev) return prev;
            const roles = prev.roles?.includes(roleValue)
                ? prev.roles.filter((role) => role !== roleValue)
                : [...(prev.roles || []), roleValue];
            return { ...prev, roles };
        });
    };

    const handleSaveEditUser = async () => {
        if (!editingUser?.id) return;
        const targetUser = users.find((item) => item.id === editingUser.id);
        if (!targetUser) return;
        if (!workspaceId) {
            setEditUserError("Workspace setup is missing for your account.");
            return;
        }
        const nextRoles = editingUser.roles || [];
        if (!nextRoles.length) {
            setEditUserError("At least one role is required.");
            return;
        }
        if (nextRoles.some((role) => !editableRoleValues.includes(role))) {
            setEditUserError("Only roles from the product RBAC catalog can be assigned here.");
            return;
        }
        if (targetUser && isLastActiveClientAdmin(targetUser) && !nextRoles.includes('client_admin')) {
            setEditUserError("Assign another client admin before removing this role.");
            return;
        }
        if (targetUser && isLastActiveClientAdmin(targetUser) && editingUser.isActive === false) {
            setEditUserError("Assign another active client admin before deactivating this user.");
            return;
        }
        if (!editingUser.email.trim()) {
            setEditUserError("Email is required.");
            return;
        }

        const isLoanOfficer = nextRoles.includes('loan_officer');
        if (isLoanOfficer) {
            if (!editingUser.firstName.trim() && !editingUser.lastName.trim()) {
                setEditUserError("First or last name is required for loan officers.");
                return;
            }
            if (!editingUser.phone.trim()) {
                setEditUserError("Phone is required for loan officers.");
                return;
            }
            if (!editingUser.nmlsId.trim()) {
                setEditUserError("NMLS ID is required for loan officers.");
                return;
            }
            if (!/^\d{6,10}$/.test(editingUser.nmlsId.trim())) {
                setEditUserError("Invalid NMLS ID format.");
                return;
            }
            if (!editingUser.businessAddress.trim()) {
                setEditUserError("Business address is required for loan officers.");
                return;
            }
        }

        setEditUserSaving(true);
        setEditUserError(null);
        try {
            const payload = buildUpdatePayload(targetUser, nextRoles, {
                firstName: editingUser.firstName.trim(),
                lastName: editingUser.lastName.trim(),
                isActive: Boolean(editingUser.isActive),
                phone: editingUser.phone.trim(),
                nmlsId: isLoanOfficer ? editingUser.nmlsId.trim() : undefined,
                businessAddress: isLoanOfficer ? editingUser.businessAddress.trim() : undefined,
                dreNumber: isLoanOfficer ? editingUser.dreNumber.trim() : undefined,
                dreExpiry: isLoanOfficer ? editingUser.dreExpiry : undefined,
            });

            await updateWorkspaceMember(targetUser, payload);
            await fetchUsers();
            closeEditUser();
        } catch (error) {
            setEditUserError(getWorkspaceMemberError(error, "Failed to update user."));
        } finally {
            setEditUserSaving(false);
        }
    };

    const handleUserStatusChange = async (targetUser, nextStatus) => {
        if (!targetUser?.id || targetUser.id === user?.id) return;
        if (!workspaceId) {
            setUsersError("Workspace setup is missing for your account.");
            return;
        }
        setUsersError(null);
        setUserLoadingState(targetUser.id, true);
        try {
            await updateWorkspaceMember(
                targetUser,
                buildUpdatePayload(targetUser, targetUser.role || [], { isActive: nextStatus }),
            );
            await fetchUsers();
        } catch (error) {
            setUsersError(getWorkspaceMemberError(error, "Failed to update user status."));
        } finally {
            setUserLoadingState(targetUser.id, false);
        }
    };

    const handleDeleteUser = async (targetUser) => {
        if (!targetUser?.id || targetUser.id === user?.id) return;

        const displayName = (targetUser.first_name || targetUser.last_name)
            ? `${targetUser.first_name || ''} ${targetUser.last_name || ''}`.trim()
            : targetUser.username || targetUser.email || 'this user';

        const confirmed = window.confirm(`Delete ${displayName}? This action cannot be undone.`);
        if (!confirmed) return;
        if (!workspaceId) {
            setUsersError("Workspace setup is missing for your account.");
            return;
        }

        setUsersError(null);
        setUserLoadingState(targetUser.id, true);
        try {
            await PricingAPI.delete(`/api/workspaces/${workspaceId}/members/${targetUser.id}/`, {
                params: {
                    product_slug: PRODUCT_CLIENT_SLUG,
                },
            });
            await fetchUsers();
        } catch (error) {
            setUsersError(getWorkspaceMemberError(error, "Failed to delete user."));
        } finally {
            setUserLoadingState(targetUser.id, false);
        }
    };

    const selectableUserIds = useMemo(
        () => users.filter((item) => item.id !== user?.id && !item.read_only).map((item) => item.id),
        [users, user]
    );

    const allSelected = selectableUserIds.length > 0 && selectedUserIds.length === selectableUserIds.length;

    const toggleSelectAll = () => {
        if (allSelected) {
            setSelectedUserIds([]);
            return;
        }
        setSelectedUserIds(selectableUserIds);
    };

    const toggleSelectUser = (userId) => {
        if (!selectableUserIds.includes(userId)) return;
        setSelectedUserIds((prev) => (
            prev.includes(userId)
                ? prev.filter((id) => id !== userId)
                : [...prev, userId]
        ));
    };

    const handleBulkAction = async (action, payload = {}) => {
        if (!selectedUserIds.length) return;
        if (!workspaceId) {
            setBulkActionError("Workspace setup is missing for your account.");
            return;
        }
        if (action === 'delete') {
            const confirmed = window.confirm(`Delete ${selectedUserIds.length} users? This action cannot be undone.`);
            if (!confirmed) return;
        }
        setBulkActionError(null);
        setBulkActionSuccess(null);
        setBulkActionLoading(true);
        try {
            const selectedUsers = users.filter((item) => selectedUserIds.includes(item.id));
            await Promise.all(selectedUsers.map((targetUser) => {
                if (action === 'delete') {
                    return PricingAPI.delete(`/api/workspaces/${workspaceId}/members/${targetUser.id}/`, {
                        params: {
                            product_slug: PRODUCT_CLIENT_SLUG,
                        },
                    });
                }
                if (action === 'activate' || action === 'deactivate') {
                    return updateWorkspaceMember(
                        targetUser,
                        buildUpdatePayload(targetUser, targetUser.role || [], {
                            isActive: action === 'activate',
                        }),
                    );
                }
                if (action === 'set_roles') {
                    return updateWorkspaceMember(
                        targetUser,
                        buildUpdatePayload(targetUser, payload.roles || []),
                    );
                }
                throw new Error('Unsupported bulk action.');
            }));
            setBulkActionSuccess('Bulk action completed.');
            await fetchUsers();
            setSelectedUserIds([]);
        } catch (error) {
            setBulkActionError(getWorkspaceMemberError(error, 'Bulk action failed.'));
        } finally {
            setBulkActionLoading(false);
        }
    };

    const handleBulkRoleApply = async () => {
        if (!bulkRole) {
            setBulkActionError('Select a role to apply.');
            return;
        }
        if (lastActiveClientAdminId && bulkRole !== 'client_admin' && selectedUserIds.includes(lastActiveClientAdminId)) {
            setBulkActionError('Assign another client admin before removing this role.');
            return;
        }
        await handleBulkAction('set_roles', { roles: [bulkRole] });
    };

    const formatDateTime = (value) => {
        return formatPacificDateTime(value) || '—';
    };

    useEffect(() => {
        if (!isAdminUser || !showUsersSection) return;
        const handler = setTimeout(() => {
            fetchUsers();
        }, 300);
        return () => clearTimeout(handler);
    }, [fetchUsers, isAdminUser, showUsersSection]);

    useEffect(() => {
        if (!showUsersSection) return;
        setSelectedUserIds([]);
    }, [showUsersSection, users]);

    const formatRoleList = (roles) => {
        if (!roles?.length) return '—';
        return roles.map((role) => roleNames[role] || role).join(', ');
    };

    if (!isAdminUser) {
        return null;
    }

    const editingIsLoanOfficer = Boolean(editingUser?.roles?.includes('loan_officer'));
    const containerClassName = [styles.userManagementSection, className].filter(Boolean).join(' ');
    const getValidationClassName = (status) => (
        [
            styles.validationMessage,
            status === 'invalid'
                ? styles.validationInvalid
                : status === 'valid'
                    ? styles.validationValid
                    : '',
        ].filter(Boolean).join(' ')
    );

    return (
        <div className={containerClassName}>
            {showHeader && (
                <div className={styles.sectionHeader}>
                    <h2>User Management</h2>
                    <p>Create a user, assign a role, and share the credentials securely.</p>
                </div>
            )}
            {showCreateSection && (
                <section className={styles.sectionCard}>
                    <div className={styles.sectionTitleWrap}>
                        <h3 className={styles.sectionTitle}>Create User</h3>
                        <p className={styles.sectionHint}>Add new team members and assign permissions.</p>
                    </div>
            <form onSubmit={handleCreateUser} className="flex flex-col gap-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1">
                        <label htmlFor="new-user-first-name">First Name</label>
                        <input
                            id="new-user-first-name"
                            type="text"
                            value={newUser.firstName}
                            onChange={(e) => handleNewUserChange("firstName", e.target.value)}
                            placeholder="First name"
                            autoComplete="given-name"
                            disabled={creatingUser}
                        />
                    </div>
                    <div className="flex flex-col gap-1">
                        <label htmlFor="new-user-last-name">Last Name</label>
                        <input
                            id="new-user-last-name"
                            type="text"
                            value={newUser.lastName}
                            onChange={(e) => handleNewUserChange("lastName", e.target.value)}
                            placeholder="Last name"
                            autoComplete="family-name"
                            disabled={creatingUser}
                        />
                    </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1">
                        <label htmlFor="new-user-email">Email</label>
                        <input
                            id="new-user-email"
                            type="email"
                            value={newUser.email}
                            onChange={(e) => handleNewUserChange("email", e.target.value)}
                            placeholder="Email address"
                            autoComplete="email"
                            required
                            disabled={creatingUser}
                        />
                    </div>
                    <div className="flex flex-col gap-1">
                        <label htmlFor="new-user-role">Role</label>
                        <select
                            id="new-user-role"
                            value={newUser.role}
                            onChange={(e) => handleNewUserChange("role", e.target.value)}
                            disabled={creatingUser}
                        >
                            {roleOptions.map((option) => (
                                <option key={option.value} value={option.value}>
                                    {option.label}
                                </option>
                            ))}
                        </select>
                </div>
            </div>
                {newUser.role === 'loan_officer' && (
                    <>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="flex flex-col gap-1">
                                <label htmlFor="new-user-phone">Phone</label>
                                <input
                                    id="new-user-phone"
                                    type="tel"
                                    value={newUser.phone}
                                    onChange={(e) => handleNewUserChange("phone", e.target.value)}
                                    placeholder="(555) 123-4567"
                                    autoComplete="tel"
                                    required
                                    disabled={creatingUser}
                                />
                            </div>
                            <div className="flex flex-col gap-1">
                                <label htmlFor="new-user-nmls">NMLS ID</label>
                                <input
                                    id="new-user-nmls"
                                    type="text"
                                    value={newUser.nmlsId}
                                    onChange={(e) => handleNewUserChange("nmlsId", e.target.value)}
                                    placeholder="Enter 6-10 digit NMLS ID"
                                    inputMode="numeric"
                                    maxLength={10}
                                    required
                                    disabled={creatingUser}
                                />
                                {nmlsValidation.message && (
                                    <span className={getValidationClassName(nmlsValidation.status)}>
                                        {nmlsValidation.message}
                                    </span>
                                )}
                            </div>
                        </div>
                        <div className="flex flex-col gap-1">
                            <label htmlFor="new-user-business-address">Business Address</label>
                            <textarea
                                id="new-user-business-address"
                                rows="2"
                                value={newUser.businessAddress}
                                onChange={(e) => handleNewUserChange("businessAddress", e.target.value)}
                                placeholder="Street address, City, State, ZIP"
                                required
                                disabled={creatingUser}
                            />
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="flex flex-col gap-1">
                                <label htmlFor="new-user-dre-number">DRE License Number</label>
                                <input
                                    id="new-user-dre-number"
                                    type="text"
                                    value={newUser.dreNumber}
                                    onChange={(e) => handleNewUserChange("dreNumber", e.target.value)}
                                    placeholder="12345678"
                                    disabled={creatingUser}
                                />
                            </div>
                            <div className="flex flex-col gap-1">
                                <label htmlFor="new-user-dre-expiry">DRE Expiry Date</label>
                                <input
                                    id="new-user-dre-expiry"
                                    type="date"
                                    value={newUser.dreExpiry}
                                    onChange={(e) => handleNewUserChange("dreExpiry", e.target.value)}
                                    disabled={creatingUser}
                                />
                            </div>
                        </div>
                    </>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1">
                        <label htmlFor="new-user-password">Password</label>
                        <input
                            id="new-user-password"
                            type="password"
                            value={newUser.password}
                            onChange={(e) => handleNewUserChange("password", e.target.value)}
                            placeholder="Set a password"
                            autoComplete="new-password"
                            required
                            disabled={creatingUser}
                        />
                    </div>
                    <div className="flex flex-col gap-1">
                        <label htmlFor="new-user-confirm-password">Confirm Password</label>
                        <input
                            id="new-user-confirm-password"
                            type="password"
                            value={newUser.confirmPassword}
                            onChange={(e) => handleNewUserChange("confirmPassword", e.target.value)}
                            placeholder="Re-enter password"
                            autoComplete="new-password"
                            required
                            disabled={creatingUser}
                        />
                    </div>
                </div>
                {createUserError && (
                    <p className={styles.errorMessage}>{createUserError}</p>
                )}
                {createUserSuccess && (
                    <p className={styles.successMessage}>{createUserSuccess}</p>
                )}
                <div className="flex justify-end">
                    <button className="actionButton" type="submit" disabled={creatingUser}>
                        {creatingUser ? "Creating..." : "Create User"}
                    </button>
                </div>
            </form>
                </section>
            )}
            {showUsersSection && (
                <section className={styles.sectionCard}>
            <div className="mt-1">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                    <div>
                        <h3 className={styles.sectionTitle}>Existing Users</h3>
                        <p className="text-sm text-gray-500">
                            Showing {users.length} of {totalCount}
                        </p>
                    </div>
                    <button
                        className="actionButton"
                        type="button"
                        onClick={() => fetchUsers()}
                        disabled={usersLoading}
                    >
                        {usersLoading ? "Refreshing..." : "Refresh"}
                    </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-5 gap-3 mt-3">
                    <div className="flex flex-col gap-1">
                        <label htmlFor="user-search">Search</label>
                        <input
                            id="user-search"
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Name or email"
                        />
                    </div>
                    <div className="flex flex-col gap-1">
                        <label htmlFor="role-filter">Role</label>
                        <select
                            id="role-filter"
                            value={roleFilter}
                            onChange={(e) => setRoleFilter(e.target.value)}
                        >
                            <option value="all">All roles</option>
                            {roleOptions.map((option) => (
                                <option key={option.value} value={option.value}>
                                    {option.label}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="flex flex-col gap-1">
                        <label htmlFor="status-filter">Status</label>
                        <select
                            id="status-filter"
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                        >
                            <option value="all">All</option>
                            <option value="active">Active</option>
                            <option value="inactive">Inactive</option>
                        </select>
                    </div>
                    <div className="flex flex-col gap-1">
                        <label htmlFor="sort-field">Sort by</label>
                        <select
                            id="sort-field"
                            value={sortField}
                            onChange={(e) => setSortField(e.target.value)}
                        >
                            <option value="created_at">Created</option>
                            <option value="last_login">Last login</option>
                            <option value="name">Name</option>
                            <option value="email">Email</option>
                        </select>
                    </div>
                    <div className="flex flex-col gap-1">
                        <label htmlFor="sort-order">Order</label>
                        <select
                            id="sort-order"
                            value={sortOrder}
                            onChange={(e) => setSortOrder(e.target.value)}
                        >
                            <option value="desc">Descending</option>
                            <option value="asc">Ascending</option>
                        </select>
                    </div>
                </div>
                {seatUsage.limit !== null && (
                    <div
                        className={[
                            styles.seatUsage,
                            seatUsage.remaining !== null && seatUsage.remaining <= 1 ? styles.seatUsageWarning : ''
                        ].join(' ')}
                    >
                        <span>
                            Seats used: <strong>{seatUsage.used ?? 0}</strong> / {seatUsage.limit}
                        </span>
                        <span>
                            Remaining: <strong>{seatUsage.remaining ?? 0}</strong>
                        </span>
                    </div>
                )}
                <div className="mt-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                    <div className="text-sm text-gray-600">
                        Selected: <strong>{selectedUserIds.length}</strong>
                    </div>
                    <div className={styles.bulkActions}>
                        <button
                            className={styles.bulkActionButton}
                            type="button"
                            onClick={() => handleBulkAction('activate')}
                            disabled={!selectedUserIds.length || bulkActionLoading}
                        >
                            <FontAwesomeIcon icon={faUserCheck} />
                            Activate
                        </button>
                        <button
                            className={styles.bulkActionButton}
                            type="button"
                            onClick={() => handleBulkAction('deactivate')}
                            disabled={!selectedUserIds.length || bulkActionLoading}
                        >
                            <FontAwesomeIcon icon={faUserSlash} />
                            Deactivate
                        </button>
                        <button
                            className={`${styles.bulkActionButton} ${styles.bulkDangerButton}`}
                            type="button"
                            onClick={() => handleBulkAction('delete')}
                            disabled={!selectedUserIds.length || bulkActionLoading}
                        >
                            <FontAwesomeIcon icon={faTrash} />
                            Delete
                        </button>
                        <div className={styles.bulkRoleControls}>
                            <select
                                value={bulkRole}
                                onChange={(e) => setBulkRole(e.target.value)}
                                disabled={bulkActionLoading}
                            >
                                <option value="">Set role...</option>
                                {roleOptions.map((option) => (
                                    <option key={option.value} value={option.value}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                            <button
                                className={styles.bulkActionButton}
                                type="button"
                                onClick={handleBulkRoleApply}
                                disabled={!selectedUserIds.length || !bulkRole || bulkActionLoading}
                            >
                                <FontAwesomeIcon icon={faCheck} />
                                Apply
                            </button>
                        </div>
                    </div>
                </div>
                {bulkActionError && (
                    <p className={styles.errorMessage}>{bulkActionError}</p>
                )}
                {bulkActionSuccess && (
                    <p className={styles.successMessage}>{bulkActionSuccess}</p>
                )}
                {usersError && (
                    <p className={styles.errorMessage}>{usersError}</p>
                )}
                {!usersLoading && !usersError && users.length === 0 && (
                    <p>No users found.</p>
                )}
                {!usersLoading && users.length > 0 && (
                    <div className={styles.tableWrap}>
                        <table className="w-full text-sm">
                            <thead>
                                <tr className={styles.tableHeaderRow}>
                                    <th className={`${styles.tableCell} ${styles.selectColumn}`}>
                                        <input
                                            type="checkbox"
                                            checked={allSelected}
                                            onChange={toggleSelectAll}
                                            disabled={!selectableUserIds.length}
                                            aria-label="Select all users"
                                        />
                                    </th>
                                    <th className={`${styles.tableCell} ${styles.memberColumn}`}>Member</th>
                                    <th className={`${styles.tableCell} ${styles.roleColumn}`}>Role</th>
                                    <th className={`${styles.tableCell} ${styles.statusColumn}`}>Status</th>
                                    <th className={`${styles.tableCell} ${styles.activityColumn}`}>Activity</th>
                                    <th className={`${styles.tableCell} ${styles.actionsColumn}`}>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {users.map((item) => (
                                    <tr key={item.id} className={styles.tableRow}>
                                        <td className={`${styles.tableCell} ${styles.selectColumn}`}>
                                            <input
                                                type="checkbox"
                                                checked={selectedUserIds.includes(item.id)}
                                                onChange={() => toggleSelectUser(item.id)}
                                                disabled={item.id === user?.id || item.read_only}
                                                aria-label={`Select ${item.email}`}
                                            />
                                        </td>
                                        <td className={`${styles.tableCell} ${styles.memberColumn}`}>
                                            <p className={styles.memberPrimary}>
                                                {(item.first_name || item.last_name)
                                                    ? `${item.first_name || ''} ${item.last_name || ''}`.trim()
                                                    : item.username}
                                            </p>
                                            <p className={styles.memberSecondary}>{item.email}</p>
                                        </td>
                                        <td className={`${styles.tableCell} ${styles.roleColumn}`}>
                                            <div className={styles.roleBadges}>
                                                {(item.role?.length ? item.role : ['unknown']).map((roleValue) => (
                                                    <span key={`${item.id}-${roleValue}`} className={styles.roleBadge}>
                                                        {roleNames[roleValue] || roleValue}
                                                    </span>
                                                ))}
                                            </div>
                                        </td>
                                        <td className={`${styles.tableCell} ${styles.statusColumn}`}>
                                            <span
                                                className={[
                                                    styles.statusChip,
                                                    item.is_active ? styles.statusChipActive : styles.statusChipInactive
                                                ].join(' ')}
                                            >
                                                {item.is_active ? 'Active' : 'Inactive'}
                                            </span>
                                        </td>
                                        <td className={`${styles.tableCell} ${styles.activityColumn}`}>
                                            <p className={styles.memberPrimary}>{formatDateTime(item.last_login)}</p>
                                            <p className={styles.memberSecondary}>Joined {formatDateTime(item.created_at)}</p>
                                        </td>
                                        <td className={`${styles.tableCell} ${styles.actionsColumn}`}>
                                            <div className={styles.rowActions}>
                                                <button
                                                    className={styles.iconActionButton}
                                                    type="button"
                                                    onClick={() => startEditUser(item)}
                                                    title="Edit user"
                                                    aria-label={`Edit ${item.email}`}
                                                    disabled={
                                                        Boolean(userActionLoading[item.id]) ||
                                                        item.read_only ||
                                                        ((item.role || []).includes('dokrunch_admin') && !canCreateDokrunchAdmin) ||
                                                        (editingUser && editingUser.id !== item.id)
                                                    }
                                                >
                                                    <FontAwesomeIcon icon={faPen} />
                                                </button>
                                                <button
                                                    className={`${styles.iconActionButton} ${styles.iconDeleteButton}`}
                                                    type="button"
                                                    onClick={() => handleDeleteUser(item)}
                                                    title="Delete user"
                                                    aria-label={`Delete ${item.email}`}
                                                    disabled={Boolean(userActionLoading[item.id]) || item.id === user?.id || item.read_only}
                                                >
                                                    <FontAwesomeIcon icon={faTrash} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
                </section>
            )}
            {editingUser && showUsersSection && (
                <div
                    className={styles.editModalBackdrop}
                    onClick={closeEditUser}
                >
                    <div
                        className={styles.editModal}
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div className={styles.editModalHeader}>
                            <h3 className={styles.editModalTitle}>
                                Edit User
                            </h3>
                            <button
                                type="button"
                                onClick={closeEditUser}
                                className={styles.editModalClose}
                                aria-label="Close"
                            >
                                <FontAwesomeIcon icon={faXmark} />
                            </button>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="flex flex-col gap-1">
                                <label htmlFor="edit-user-first-name">First Name</label>
                                <input
                                    id="edit-user-first-name"
                                    type="text"
                                    value={editingUser.firstName}
                                    onChange={(e) => updateEditingUser("firstName", e.target.value)}
                                    placeholder="First name"
                                    autoComplete="given-name"
                                    disabled={editUserSaving}
                                />
                            </div>
                            <div className="flex flex-col gap-1">
                                <label htmlFor="edit-user-last-name">Last Name</label>
                                <input
                                    id="edit-user-last-name"
                                    type="text"
                                    value={editingUser.lastName}
                                    onChange={(e) => updateEditingUser("lastName", e.target.value)}
                                    placeholder="Last name"
                                    autoComplete="family-name"
                                    disabled={editUserSaving}
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="flex flex-col gap-1">
                                <label htmlFor="edit-user-email">Email</label>
                                <input
                                    id="edit-user-email"
                                    type="email"
                                    value={editingUser.email}
                                    onChange={(e) => updateEditingUser("email", e.target.value)}
                                    placeholder="Email address"
                                    autoComplete="email"
                                    required
                                    disabled
                                />
                            </div>
                            <div className="flex flex-col gap-1">
                                <label>Roles</label>
                                <div className={styles.roleChecklist}>
                                    {roleOptions.map((option) => {
                                        const isClientAdminOption = option.value === 'client_admin';
                                        const targetUser = users.find((item) => item.id === editingUser.id);
                                        const isLastAdmin = targetUser ? isLastActiveClientAdmin(targetUser) : false;
                                        const disableClientAdminToggle = isClientAdminOption && isLastAdmin;
                                        return (
                                            <label key={option.value} className={styles.roleOption}>
                                                <input
                                                    type="checkbox"
                                                    checked={editingUser.roles?.includes(option.value)}
                                                    onChange={() => toggleEditRole(option.value)}
                                                    disabled={editUserSaving || disableClientAdminToggle}
                                                />
                                                <span>{option.label}</span>
                                            </label>
                                        );
                                    })}
                                    {getExtraRoles(editingUser.roles).length > 0 && (
                                        <span className={styles.otherRoles}>
                                            Other roles: {getExtraRoles(editingUser.roles).join(', ')}
                                        </span>
                                    )}
                                </div>
                            </div>
                            <div className="flex flex-col gap-1">
                                <label htmlFor="edit-user-status">Account Status</label>
                                <div
                                    id="edit-user-status"
                                    className={styles.statusTabs}
                                    role="tablist"
                                    aria-orientation="horizontal"
                                    aria-label="Account status"
                                >
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={editingUser.isActive}
                                        className={[
                                            styles.statusTab,
                                            editingUser.isActive ? styles.statusTabSelectedActive : ''
                                        ].join(' ')}
                                        onClick={() => updateEditingUser("isActive", true)}
                                        disabled={editUserSaving || editingUser.id === user?.id}
                                    >
                                        Active
                                    </button>
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={!editingUser.isActive}
                                        className={[
                                            styles.statusTab,
                                            !editingUser.isActive ? styles.statusTabSelectedInactive : ''
                                        ].join(' ')}
                                        onClick={() => updateEditingUser("isActive", false)}
                                        disabled={editUserSaving || editingUser.id === user?.id}
                                    >
                                        Inactive
                                    </button>
                                </div>
                                {editingUser.id === user?.id && (
                                    <span className={styles.otherRoles}>You cannot deactivate your own account.</span>
                                )}
                            </div>
                        </div>
                        {editingIsLoanOfficer && (
                            <>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div className="flex flex-col gap-1">
                                        <label htmlFor="edit-user-phone">Phone</label>
                                        <input
                                            id="edit-user-phone"
                                            type="tel"
                                            value={editingUser.phone}
                                            onChange={(e) => updateEditingUser("phone", e.target.value)}
                                            placeholder="(555) 123-4567"
                                            autoComplete="tel"
                                            required
                                            disabled={editUserSaving}
                                        />
                                    </div>
                                    <div className="flex flex-col gap-1">
                                        <label htmlFor="edit-user-nmls">NMLS ID</label>
                                        <input
                                            id="edit-user-nmls"
                                            type="text"
                                            value={editingUser.nmlsId}
                                            onChange={(e) => updateEditingUser("nmlsId", e.target.value)}
                                            placeholder="Enter 6-10 digit NMLS ID"
                                            inputMode="numeric"
                                            maxLength={10}
                                            required
                                            disabled={editUserSaving}
                                        />
                                        {editNmlsValidation.message && (
                                            <span className={getValidationClassName(editNmlsValidation.status)}>
                                                {editNmlsValidation.message}
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <div className="flex flex-col gap-1">
                                    <label htmlFor="edit-user-business-address">Business Address</label>
                                    <textarea
                                        id="edit-user-business-address"
                                        rows="2"
                                        value={editingUser.businessAddress}
                                        onChange={(e) => updateEditingUser("businessAddress", e.target.value)}
                                        placeholder="Street address, City, State, ZIP"
                                        required
                                        disabled={editUserSaving}
                                    />
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div className="flex flex-col gap-1">
                                        <label htmlFor="edit-user-dre-number">DRE License Number</label>
                                        <input
                                            id="edit-user-dre-number"
                                            type="text"
                                            value={editingUser.dreNumber}
                                            onChange={(e) => updateEditingUser("dreNumber", e.target.value)}
                                            placeholder="12345678"
                                            disabled={editUserSaving}
                                        />
                                    </div>
                                    <div className="flex flex-col gap-1">
                                        <label htmlFor="edit-user-dre-expiry">DRE Expiry Date</label>
                                        <input
                                            id="edit-user-dre-expiry"
                                            type="date"
                                            value={editingUser.dreExpiry}
                                            onChange={(e) => updateEditingUser("dreExpiry", e.target.value)}
                                            disabled={editUserSaving}
                                        />
                                    </div>
                                </div>
                            </>
                        )}
                        {editUserError && (
                            <p className={styles.errorMessage}>{editUserError}</p>
                        )}
                        <div className={styles.modalActions}>
                            <button
                                className="actionButton"
                                type="button"
                                onClick={closeEditUser}
                                disabled={editUserSaving}
                            >
                                Cancel
                            </button>
                            <button
                                className="actionButton"
                                type="button"
                                onClick={handleSaveEditUser}
                                disabled={editUserSaving}
                            >
                                {editUserSaving ? "Saving..." : "Save Changes"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default UserManagementSection;
