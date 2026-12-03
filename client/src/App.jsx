import { useEffect, useState } from "react";

export default function App() {
  const [health, setHealth] = useState(null);
  const [settings, setSettings] = useState(null);
  const [usage, setUsage] = useState(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/health").then((response) => response.json()),
      fetch("/api/settings/status").then((response) => response.json()),
      fetch("/api/usage").then((response) => response.json())
    ]).then(([healthData, settingsData, usageData]) => {
      setHealth(healthData);
      setSettings(settingsData);
      setUsage(usageData);
    }).catch(() => {
      setHealth({ ok: false, database: "disconnected" });
    });
  }, []);

  return (
    <main>
      <section className="hero">
        <div className="pip pip-idle" role="img" aria-label="Pip the parrot, idle">
          <span className="pip-crest">◆</span>
          <span className="pip-eye left" />
          <span className="pip-eye right" />
          <span className="pip-beak" />
        </div>
        <div>
          <p className="eyebrow">Career Showcase Assistant</p>
          <h1>Ready when you are.</h1>
          <p>Pip is perched while the foundation is prepared.</p>
        </div>
      </section>

      <section className="cards">
        <article>
          <h2>API</h2>
          <p>{health?.ok ? "Running locally" : "Unavailable"}</p>
        </article>
        <article>
          <h2>Database</h2>
          <p>{health?.database || "Checking…"}</p>
        </article>
        <article>
          <h2>LLM provider</h2>
          <p>{settings?.model || "Loading…"}</p>
          <small>{settings?.providerConfigured ? "Key configured" : "Add key to .env"}</small>
        </article>
        <article>
          <h2>Monthly usage</h2>
          <p>{usage ? `${usage.requests} / ${usage.limit}` : "Loading…"}</p>
        </article>
      </section>

      <p className="safety">
        No CV or LinkedIn action is approved or sent automatically.
      </p>
    </main>
  );
}

