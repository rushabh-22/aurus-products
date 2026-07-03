import Head from 'next/head';
import { useRouter } from 'next/router';
import { useEffect, useMemo, useState } from 'react';

import { useAuth } from '@/context/AuthContext';
import { PricingAPI } from '@/utils/API';

const getQueryValue = (value) => (Array.isArray(value) ? value[0] : value);

const getRequestError = (error, fallback) => (
    error?.response?.data?.detail ||
    error?.response?.data?.error ||
    error?.response?.data?.message ||
    error?.message ||
    fallback
);

const formatRoleName = (roleName = '') => (
    String(roleName || '')
        .split('_')
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
);

export default function AcceptInvitePage() {
    const router = useRouter();
    const { login } = useAuth();
    const inviteRef = getQueryValue(router.query.ref) || getQueryValue(router.query.invite) || '';

    const [invite, setInvite] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [form, setForm] = useState({
        email: '',
        firstName: '',
        lastName: '',
        password: '',
        confirmPassword: '',
    });
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState('');
    const [accepted, setAccepted] = useState(false);
    const [signInError, setSignInError] = useState('');

    useEffect(() => {
        if (!router.isReady) return;
        if (!inviteRef) {
            setLoading(false);
            setLoadError('Invite link is missing a reference code.');
            return;
        }

        let active = true;
        const loadInvite = async () => {
            setLoading(true);
            setLoadError('');
            try {
                const response = await PricingAPI.get('/api/workspaces/invites/resolve/', {
                    params: {
                        ref: inviteRef,
                        _ts: Date.now(),
                    },
                });
                if (!active) return;
                const nextInvite = response.data || null;
                setInvite(nextInvite);
                setForm((current) => ({
                    ...current,
                    email: nextInvite?.email || current.email,
                    firstName: nextInvite?.first_name || current.firstName,
                    lastName: nextInvite?.last_name || current.lastName,
                }));
            } catch (error) {
                if (active) {
                    setLoadError(getRequestError(error, 'Unable to load this invite.'));
                }
            } finally {
                if (active) setLoading(false);
            }
        };

        loadInvite();
        return () => {
            active = false;
        };
    }, [router.isReady, inviteRef]);

    const inviteRoles = useMemo(() => (
        (invite?.assignment_snapshot || [])
            .flatMap((assignment) => assignment?.roles || [])
            .map(formatRoleName)
            .filter(Boolean)
    ), [invite]);

    const handleChange = (field) => (event) => {
        setForm((current) => ({
            ...current,
            [field]: event.target.value,
        }));
        setSubmitError('');
        setSignInError('');
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (!invite?.invite_token && !inviteRef) return;
        if (!form.email.trim()) {
            setSubmitError('Email is required.');
            return;
        }
        if (!form.password) {
            setSubmitError('Password is required.');
            return;
        }
        if (form.password !== form.confirmPassword) {
            setSubmitError('Passwords do not match.');
            return;
        }

        setSubmitting(true);
        setSubmitError('');
        setSignInError('');
        try {
            await PricingAPI.post(`/api/workspaces/invites/${invite?.invite_token || inviteRef}/accept/`, {
                email: form.email.trim(),
                first_name: form.firstName.trim(),
                last_name: form.lastName.trim(),
                password: form.password,
                enroll_mfa: false,
            });
            setAccepted(true);

            const loginResult = await login(form.email.trim(), form.password);
            const statusCode = loginResult?.status || loginResult?.response?.status;
            if (statusCode && statusCode !== 200) {
                setSignInError('Invite accepted. Please sign in with the email and password you entered.');
            }
        } catch (error) {
            setSubmitError(getRequestError(error, 'Unable to accept this invite.'));
        } finally {
            setSubmitting(false);
        }
    };

    const title = accepted ? 'Invite Accepted' : 'Accept Workspace Invite';
    const inviteStatus = String(invite?.status || '').toLowerCase();
    const isPendingInvite = !inviteStatus || inviteStatus === 'pending';

    return (
        <>
            <Head>
                <title>{title} - DoKrunch</title>
            </Head>
            <main className="invite-page">
                <section className="invite-card">
                    <div className="brand-mark">DK</div>
                    <p className="eyebrow">Workspace Invite</p>
                    <h1>{title}</h1>

                    {loading && <p className="notice">Loading invite...</p>}

                    {!loading && loadError && (
                        <div className="alert">
                            <strong>Invite unavailable</strong>
                            <span>{loadError}</span>
                        </div>
                    )}

                    {!loading && !loadError && invite && !accepted && !isPendingInvite && (
                        <div className="alert">
                            <strong>This invite is {invite.status}.</strong>
                            <span>Ask your workspace admin for a new invite if you still need access.</span>
                        </div>
                    )}

                    {!loading && !loadError && invite && accepted && (
                        <div className="success">
                            <strong>You have joined {invite?.workspace?.name || 'the workspace'}.</strong>
                            <span>{signInError || 'Taking you to your workspace...'}</span>
                        </div>
                    )}

                    {!loading && !loadError && invite && !accepted && isPendingInvite && (
                        <>
                            <div className="invite-summary">
                                <span>Workspace</span>
                                <strong>{invite?.workspace?.name || 'Workspace'}</strong>
                                <span>Email</span>
                                <strong>{invite.email}</strong>
                                {inviteRoles.length > 0 && (
                                    <>
                                        <span>Access</span>
                                        <strong>{inviteRoles.join(', ')}</strong>
                                    </>
                                )}
                            </div>

                            <form onSubmit={handleSubmit}>
                                <label>
                                    Email
                                    <input
                                        type="email"
                                        value={form.email}
                                        onChange={handleChange('email')}
                                        readOnly
                                        required
                                    />
                                </label>
                                <div className="name-grid">
                                    <label>
                                        First name
                                        <input
                                            type="text"
                                            value={form.firstName}
                                            onChange={handleChange('firstName')}
                                        />
                                    </label>
                                    <label>
                                        Last name
                                        <input
                                            type="text"
                                            value={form.lastName}
                                            onChange={handleChange('lastName')}
                                        />
                                    </label>
                                </div>
                                <label>
                                    Password
                                    <input
                                        type="password"
                                        value={form.password}
                                        onChange={handleChange('password')}
                                        minLength={8}
                                        required
                                    />
                                </label>
                                <label>
                                    Confirm password
                                    <input
                                        type="password"
                                        value={form.confirmPassword}
                                        onChange={handleChange('confirmPassword')}
                                        minLength={8}
                                        required
                                    />
                                </label>

                                {submitError && <p className="form-error">{submitError}</p>}

                                <button type="submit" disabled={submitting}>
                                    {submitting ? 'Accepting...' : 'Accept Invite'}
                                </button>
                            </form>
                        </>
                    )}

                    <button
                        type="button"
                        className="secondary"
                        onClick={() => router.push('/')}
                    >
                        Back to Sign In
                    </button>
                </section>
            </main>

            <style jsx>{`
                .invite-page {
                    min-height: 100vh;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 32px 16px;
                    background: #f4f7fb;
                    color: #0f172a;
                    font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
                }

                .invite-card {
                    width: min(100%, 520px);
                    border: 1px solid #d8e0ec;
                    border-radius: 8px;
                    background: #ffffff;
                    box-shadow: 0 18px 48px rgba(15, 23, 42, 0.12);
                    padding: 32px;
                }

                .brand-mark {
                    width: 44px;
                    height: 44px;
                    display: grid;
                    place-items: center;
                    border-radius: 8px;
                    background: #0a2540;
                    color: #ffffff;
                    font-weight: 800;
                    margin-bottom: 20px;
                }

                .eyebrow {
                    margin: 0 0 8px;
                    color: #52627a;
                    font-size: 12px;
                    font-weight: 800;
                    text-transform: uppercase;
                    letter-spacing: 0;
                }

                h1 {
                    margin: 0 0 20px;
                    font-size: 28px;
                    line-height: 1.15;
                    letter-spacing: 0;
                }

                .notice,
                .form-error {
                    color: #52627a;
                    margin: 0 0 16px;
                }

                .form-error {
                    color: #b42318;
                    font-weight: 700;
                }

                .alert,
                .success {
                    display: grid;
                    gap: 6px;
                    border-radius: 8px;
                    padding: 14px 16px;
                    margin-bottom: 18px;
                    border: 1px solid #fecaca;
                    background: #fef2f2;
                    color: #991b1b;
                }

                .success {
                    border-color: #bbf7d0;
                    background: #f0fdf4;
                    color: #166534;
                }

                .invite-summary {
                    display: grid;
                    grid-template-columns: 96px 1fr;
                    gap: 8px 12px;
                    border: 1px solid #e3e9f2;
                    border-radius: 8px;
                    background: #f8fafc;
                    padding: 14px;
                    margin-bottom: 20px;
                    font-size: 14px;
                }

                .invite-summary span {
                    color: #64748b;
                }

                form {
                    display: grid;
                    gap: 14px;
                }

                label {
                    display: grid;
                    gap: 6px;
                    font-size: 13px;
                    font-weight: 800;
                    color: #334155;
                }

                input {
                    width: 100%;
                    border: 1px solid #cbd5e1;
                    border-radius: 8px;
                    padding: 11px 12px;
                    font: inherit;
                    color: #0f172a;
                    background: #ffffff;
                    box-sizing: border-box;
                }

                input[readonly] {
                    color: #475569;
                    background: #f8fafc;
                }

                .name-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 12px;
                }

                button {
                    border: 0;
                    border-radius: 8px;
                    padding: 12px 16px;
                    font: inherit;
                    font-weight: 800;
                    cursor: pointer;
                    color: #ffffff;
                    background: #0a2540;
                }

                button:disabled {
                    cursor: not-allowed;
                    opacity: 0.65;
                }

                .secondary {
                    width: 100%;
                    margin-top: 14px;
                    color: #0a2540;
                    background: #e8eef7;
                }

                @media (max-width: 520px) {
                    .invite-card {
                        padding: 24px;
                    }

                    .name-grid,
                    .invite-summary {
                        grid-template-columns: 1fr;
                    }
                }
            `}</style>
        </>
    );
}
