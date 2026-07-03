import { ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

import { ApiError, api } from "../../api";
import type { SessionPayload } from "../../types";

type AuthScreenProps = {
  onSession: (session: SessionPayload) => void;
};

type GoogleCredentialResponse = {
  credential?: string;
};

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: { client_id: string; callback: (response: GoogleCredentialResponse) => void }) => void;
          renderButton: (element: HTMLElement, options: Record<string, string | number | boolean>) => void;
        };
      };
    };
  }
}

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";
const GOOGLE_SCRIPT_ID = "google-identity-services";

export function AuthScreen({ onSession }: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register">("register");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reviewPopup, setReviewPopup] = useState("");
  const googleButtonRef = useRef<HTMLDivElement | null>(null);
  const [form, setForm] = useState({
    company: "St. Luke's Medical Group",
    legal: "St. Luke's Medical Group",
    first: "Sarah",
    last: "Chen",
    email: "sarah.chen@stlukes.example",
    password: "StrongPass123!",
  });

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !googleButtonRef.current) return;

    let cancelled = false;
    const renderGoogleButton = () => {
      if (cancelled || !window.google || !googleButtonRef.current) return;
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response) => {
          void submitGoogleCredential(response.credential);
        },
      });
      googleButtonRef.current.innerHTML = "";
      window.google.accounts.id.renderButton(googleButtonRef.current, {
        theme: "outline",
        size: "large",
        width: 320,
        text: mode === "register" ? "signup_with" : "signin_with",
        shape: "rectangular",
      });
    };

    if (window.google) {
      renderGoogleButton();
    } else {
      let script = document.getElementById(GOOGLE_SCRIPT_ID) as HTMLScriptElement | null;
      if (!script) {
        script = document.createElement("script");
        script.id = GOOGLE_SCRIPT_ID;
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }
      script.addEventListener("load", renderGoogleButton);
      return () => {
        cancelled = true;
        script?.removeEventListener("load", renderGoogleButton);
      };
    }

    return () => {
      cancelled = true;
    };
  }, [mode, form.company, form.legal, form.first, form.last]);

  async function submitGoogleCredential(credential?: string) {
    if (!credential) {
      setError("Google sign-in did not return a credential.");
      return;
    }

    setBusy(true);
    setError("");
    setReviewPopup("");

    try {
      const session = await api.googleLogin({
        credential,
        ...(mode === "register"
          ? {
              workspace_name: form.company,
              display_name: form.company,
              legal_name: form.legal,
              company_type: "healthcare provider",
              agreement_accepted: true,
              training_acknowledged: true,
              purpose_acknowledged: true,
            }
          : {}),
      });
      if ((session.active_workspace?.company_status || "approved") !== "approved") {
        api.logout();
        setReviewPopup(
          mode === "register"
            ? "Company profile created from Google and sent for review. Login will be available after Aurus Admin approval."
            : "Company profile is under review. Login will be available after Aurus Admin approval.",
        );
        return;
      }
      onSession(session);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Google sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setReviewPopup("");

    try {
      if (mode === "login") {
        const session = await api.login(form.email, form.password);
        if ((session.active_workspace?.company_status || "approved") !== "approved") {
          api.logout();
          setReviewPopup("Company profile is under review. Login will be available after Django admin approval.");
          return;
        }
        onSession(session);
        return;
      }

      const result = await api.registerCompany({
        email: form.email,
        password: form.password,
        first_name: form.first,
        last_name: form.last,
        workspace_name: form.company,
        display_name: form.company,
        legal_name: form.legal,
        company_type: "healthcare provider",
        role_name: "client_admin",
        agreement_accepted: true,
        training_acknowledged: true,
        purpose_acknowledged: true,
      });

      if (result.company.status !== "approved") {
        api.logout();
        setReviewPopup("Company profile created and sent for review. Login will be available after Django admin approval.");
        return;
      }

      onSession(result.session);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <header className="auth-topbar">
        <div className="brand">
          <div className="brand-mark">DK</div>
          <div>
            <div className="brand-name">DoKrunch Provenza</div>
            <div className="brand-tag">Fax Automation - Pre-Authorization</div>
          </div>
        </div>
        <div className="env-badge">
          <span />
          Local secure workspace
        </div>
      </header>
      <section className="auth-body">
        <div className="lede">
          <div className="eyebrow">St. Luke's Medical Group</div>
          <h1>
            Healthcare fax intake for <em>pre-authorization</em> teams.
          </h1>
          <p>Register a company workspace, then manage QA Reviewer and Cerner access with clean role boundaries.</p>
          <div className="auth-meta">
            <div>
              <span>Pipeline</span>
              <strong>Ingestion - extraction - QA - Cerner - payer response</strong>
            </div>
            <div>
              <span>RBAC</span>
              <strong>Client Admin / QA Reviewer / Cerner</strong>
            </div>
          </div>
        </div>
        <form className="auth-panel" onSubmit={submit}>
          <div className="auth-tabs">
            <button type="button" className={mode === "register" ? "active" : ""} onClick={() => setMode("register")}>
              Create Company
            </button>
            <button type="button" className={mode === "login" ? "active" : ""} onClick={() => setMode("login")}>
              Login
            </button>
          </div>
          {mode === "register" && (
            <>
              <label>
                Company
                <input value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} />
              </label>
              <label>
                Legal Name
                <input value={form.legal} onChange={(event) => setForm({ ...form, legal: event.target.value })} />
              </label>
              <div className="two-col">
                <label>
                  First Name
                  <input value={form.first} onChange={(event) => setForm({ ...form, first: event.target.value })} />
                </label>
                <label>
                  Last Name
                  <input value={form.last} onChange={(event) => setForm({ ...form, last: event.target.value })} />
                </label>
              </div>
            </>
          )}
          {GOOGLE_CLIENT_ID && (
            <>
              <div className="google-auth-wrap" aria-disabled={busy}>
                <div ref={googleButtonRef} />
              </div>
              <div className="auth-divider">
                <span />
                <em>or use email</em>
                <span />
              </div>
            </>
          )}
          <label>
            Email
            <input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          </label>
          <label>
            Password
            <input
              type="password"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
            />
          </label>
          {error && <div className="notice error compact">{error}</div>}
          <button className="primary-btn" disabled={busy}>
            {busy ? "Working..." : mode === "register" ? "Create Profile" : "Login"}
          </button>
        </form>
      </section>
      {reviewPopup && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="review-popup-title">
          <div className="review-modal">
            <ShieldCheck size={32} />
            <h2 id="review-popup-title">Profile Under Review</h2>
            <p>{reviewPopup}</p>
            <button className="primary-btn" onClick={() => setReviewPopup("")}>
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
