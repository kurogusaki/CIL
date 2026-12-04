import { useEffect, useState } from "react";
import StatusCard from "./StatusCard.jsx";

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error("The local API returned an unreadable response. Restart the app and retry.");
  }
  if (!response.ok) {
    const error = new Error(data.error || "The admin request could not be completed.");
    error.status = response.status;
    throw error;
  }
  return data;
}

export default function AdminPage() {
  const [status, setStatus] = useState(null);
  const [password, setPassword] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [error, setError] = useState("");

  const checkSession = async () => {
    try {
      const data = await requestJson("/api/admin/status");
      setStatus(data);
      setAuthenticated(true);
      setError("");
    } catch (requestError) {
      setAuthenticated(false);
      setStatus(null);
      if (requestError.status !== 401) setError(requestError.message);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    checkSession();
  }, []);

  const signIn = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await requestJson("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password })
      });
      setPassword("");
      await checkSession();
    } catch (loginError) {
      setError(loginError.message);
    } finally {
      setSubmitting(false);
    }
  };

  const signOut = async () => {
    try {
      await requestJson("/api/admin/logout", { method: "POST" });
      setAuthenticated(false);
      setStatus(null);
      setError("");
    } catch (logoutError) {
      setError(logoutError.message);
    }
  };

  const reconnectDatabase = async () => {
    setReconnecting(true);
    setError("");
    try {
      await requestJson("/api/admin/database/reconnect", { method: "POST" });
      await checkSession();
    } catch (reconnectError) {
      setError(reconnectError.message);
    } finally {
      setReconnecting(false);
    }
  };

  return (
    <section className="admin-page" id="admin" aria-labelledby="admin-title">
      {!authenticated ? (
        <div className="admin-login-card">
          <div className="admin-login-content">
            <p className="preview-kicker">Private area</p>
            <h2 id="admin-title">Admin</h2>
            {checking ? (
              <p>Checking your session…</p>
            ) : (
              <>
                <p>Sign in to view the system health and usage details.</p>
                <form className="admin-login-form" onSubmit={signIn}>
                  <label htmlFor="admin-password">Admin password</label>
                  <input
                    id="admin-password"
                    name="adminPassword"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                  <button className="primary-button" type="submit" disabled={submitting || !password}>
                    {submitting ? "Signing in…" : "Sign In"}
                  </button>
                </form>
                <p className="field-hint">
                  First time here? Set a unique ADMIN_PASSWORD of at least 12 characters in .env and restart the app.
                </p>
              </>
            )}
            {error && <p className="inline-error" role="alert">{error}</p>}
          </div>
        </div>
      ) : (
        <>
          <div className="admin-heading">
            <div className="admin-heading-copy">
              <p className="preview-kicker">Private area</p>
              <h2 id="admin-title">Admin Dashboard</h2>
              <p>System status and monthly usage. Keys themselves are never shown.</p>
            </div>
            <button className="secondary-button" type="button" onClick={signOut}>
              Sign Out
            </button>
          </div>
          {status && (
            <>
              <div className="hero admin-hero">
                <div className="hero-copy">
                  <p className="eyebrow">Admin view</p>
                  <h1>System overview</h1>
                  <p>This page is protected by your local admin password.</p>
                </div>
              </div>
              <section className="status-grid" aria-label="Private system status">
                <StatusCard title="API" value={status.api} detail="127.0.0.1 only" tone="good" />
                <StatusCard
                  title="Database"
                  value={status.database}
                  detail={status.mongodbConfigured ? "MongoDB URI configured" : "Set MONGODB_URI in .env"}
                  tone={status.database === "connected" ? "good" : "warning"}
                />
                <StatusCard
                  title="LLM provider"
                  value={status.model}
                  detail={status.providerConfigured ? `${status.provider} key configured` : "Add provider key to .env"}
                  tone={status.providerConfigured ? "good" : "warning"}
                />
                <StatusCard
                  title="Monthly usage"
                  value={`${status.usage.requests} / ${status.usage.limit}`}
                  detail={status.usage.unavailable ? "Waiting for database…" : "Requests this month"}
                  tone="neutral"
                />
                <StatusCard
                  title="GitHub access"
                  value={status.githubConfigured ? "Token configured" : "Not configured"}
                  detail="Read-only token status"
                  tone={status.githubConfigured ? "good" : "warning"}
                />
              </section>
              <div className="row admin-database-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={reconnectDatabase}
                  disabled={reconnecting || status.database === "connecting"}
                >
                  {reconnecting ? "Reconnecting…" : "Reconnect MongoDB"}
                </button>
                <span className="field-hint" aria-live="polite">
                  {status.database === "connected"
                    ? "Database is connected."
                    : "Start a connection attempt now instead of waiting for the retry interval."}
                </span>
              </div>
            </>
          )}
          {error && <p className="inline-error" role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}
