import { useEffect, useState } from "react";
import { requestJson } from "../api.js";

export default function Settings() {
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    requestJson("/api/config")
      .then((data) => {
        if (active) setContent(data.content);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const saveConfig = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      await requestJson("/api/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content })
      });
      setSaved(true);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <h1>Settings</h1>
        <p>Edit the app’s local config file. API keys and other secrets belong in .env.</p>
      </div>
      {error && <p className="inline-error" role="alert">{error}</p>}
      <form className="block" onSubmit={saveConfig}>
        <label htmlFor="config-yaml">config.yaml</label>
        <textarea
          id="config-yaml"
          className="config-editor"
          name="config"
          value={content}
          onChange={(event) => {
            setContent(event.target.value);
            setSaved(false);
          }}
          disabled={loading || saving}
          rows={24}
          spellCheck="false"
          required
        />
        <p className="field-hint">Changes are checked as YAML and saved to config.yaml. Restart the app for host or port changes.</p>
        <div className="row-between">
          <span className="save-status" role="status">{loading ? "Loading config…" : saved ? "Config saved." : ""}</span>
          <button className="primary-button" type="submit" disabled={loading || saving || !content.trim()}>
            {saving ? "Saving…" : "Save config"}
          </button>
        </div>
      </form>
    </>
  );
}
