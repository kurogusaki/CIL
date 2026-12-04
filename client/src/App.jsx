import { useEffect, useState } from "react";
import Mascot from "./components/Mascot.jsx";
import StatusCard from "./components/StatusCard.jsx";
import Toast from "./components/Toast.jsx";

export default function App() {
  const [health, setHealth] = useState(null);
  const [settings, setSettings] = useState(null);
  const [usage, setUsage] = useState(null);
  const [theme, setTheme] = useState(() =>
    localStorage.getItem("career-theme") === "dark" ? "dark" : "light"
  );
  const [showToast, setShowToast] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    localStorage.setItem("career-theme", theme);
  }, [theme]);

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
    <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="topbar">
        <a className="brand" href="/" aria-label="Career Showcase Assistant home">
          <span className="brand-mark" aria-hidden="true">P</span>
          <span>Career Assistant</span>
        </a>
        <nav aria-label="Primary navigation">
          <a className="nav-link active" href="/">Home</a>
          <a className="nav-link" href="#projects">Projects</a>
          <a className="nav-link" href="#cv">CV</a>
          <a className="nav-link" href="#posts">Posts</a>
          <a className="nav-link" href="#settings">Settings</a>
        </nav>
        <button
          className="theme-button"
          type="button"
          aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
          onClick={() => setTheme((current) => current === "light" ? "dark" : "light")}
        >
          {theme === "light" ? "☾" : "☀"}
        </button>
      </header>

      <main id="main-content">
        <section className="hero" aria-labelledby="page-title">
          <Mascot
            state="idle"
            message="No review items yet. Pip is perched and ready."
          />
          <div className="hero-copy">
            <p className="eyebrow">Foundation ready</p>
            <h1 id="page-title">Ready when you are.</h1>
            <p>Pip is keeping watch while the project tools are prepared.</p>
          </div>
        </section>

        <section className="status-grid" aria-label="System status">
          <StatusCard
            title="API"
            value={health?.ok ? "Running locally" : "Unavailable"}
            detail="127.0.0.1 only"
            tone={health?.ok ? "good" : "warning"}
          />
          <StatusCard
            title="Database"
            value={health?.database || "Checking…"}
            detail="MongoDB"
            tone={health?.database === "connected" ? "good" : "neutral"}
          />
          <StatusCard
            title="LLM provider"
            value={settings?.model || "Loading…"}
            detail={settings?.providerConfigured ? "Key configured" : "Add key to .env"}
            tone={settings?.providerConfigured ? "good" : "warning"}
          />
          <StatusCard
            title="Monthly usage"
            value={usage ? `${usage.requests} / ${usage.limit}` : "Loading…"}
            detail="Requests this month"
            tone="neutral"
          />
        </section>

        <section className="preview-grid" aria-label="Upcoming design previews">
          <article className="preview-card" id="projects">
            <p className="preview-kicker">Projects</p>
            <h2>Add a finalized project</h2>
            <p>Paste a GitHub link, review what Pip found, and add your contribution.</p>
            <button
              className="secondary-button"
              type="button"
              onClick={() => setShowToast(true)}
            >
              Preview Pip
            </button>
          </article>
          <article className="preview-card" id="cv">
            <p className="preview-kicker">CV</p>
            <h2>Compare every CV change</h2>
            <p>Side-by-side diffs will keep every approval explicit and reversible.</p>
          </article>
          <article className="preview-card" id="posts">
            <p className="preview-kicker">Posts</p>
            <h2>Write before publishing</h2>
            <p>LinkedIn drafts and media checklists will stay in the review queue.</p>
          </article>
        </section>
      </main>

      <div id="settings" className="settings-anchor" aria-hidden="true" />
      {showToast && (
        <Toast
          message="Pip says: let's review the repository together."
          actionLabel="Dismiss"
          onAction={() => setShowToast(false)}
        />
      )}
    </>
  );
}

