import { useState } from "react";
import Mascot from "../components/Mascot.jsx";
import StatusCard from "../components/StatusCard.jsx";
import Toast from "../components/Toast.jsx";
import { useStatus } from "../useStatus.js";

const pipStates = [
  "idle", "reading_repo", "thinking", "payload_preview", "needs_correction",
  "fact_check_warning", "celebrating", "error", "offline"
];

export default function Admin() {
  const { loading, health, settings, usage } = useStatus();
  const [pip, setPip] = useState("idle");
  const [showToast, setShowToast] = useState(false);

  return (
    <>
      <div className="page-head">
        <h1>Admin</h1>
        <p>System status. Secrets are never shown here, only whether they are set.</p>
      </div>

      <section className="status-grid" aria-label="System status">
        <StatusCard title="API" value={health?.ok ? "Running locally" : loading ? "Checking..." : "Unavailable"} detail="127.0.0.1 only" tone={health?.ok ? "good" : "warning"} />
        <StatusCard title="Database" value={health?.database || "Checking..."} detail="MongoDB" tone={health?.database === "connected" ? "good" : "neutral"} />
        <StatusCard title="LLM provider" value={settings?.model || "Loading..."} detail={settings?.providerConfigured ? "Key configured" : "Add OPENAI_API_KEY to .env"} tone={settings?.providerConfigured ? "good" : "warning"} />
        <StatusCard title="GitHub token" value={settings?.githubConfigured ? "Configured" : "Not set"} detail="Read-only token" tone={settings?.githubConfigured ? "good" : "neutral"} />
        <StatusCard title="Monthly usage" value={usage ? `${usage.requests} / ${usage.limit}` : "Loading..."} detail="Requests this month" tone={usage?.blocked ? "warning" : "neutral"} />
      </section>

      <section className="block">
        <h2>Pip states</h2>
        <p>Review every pose here. Each state also shows a text message.</p>
        <div className="row" role="group" aria-label="Pip state">
          {pipStates.map((s) => (
            <button key={s} className="btn" type="button" aria-pressed={pip === s} onClick={() => setPip(s)}>{s}</button>
          ))}
        </div>
        <Mascot state={pip} />
        <button className="btn" type="button" onClick={() => setShowToast(true)}>Show toast</button>
      </section>

      {showToast && (
        <Toast message="Toast preview: this is how confirmations look." onAction={() => setShowToast(false)} />
      )}
    </>
  );
}
