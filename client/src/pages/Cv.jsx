import { useCallback, useEffect, useState } from "react";
import { requestJson } from "../api.js";
import ConfirmDialog from "../components/ConfirmDialog.jsx";

function Reasons({ reasons }) {
  return (
    <ul className="compact-list">
      {(reasons || []).map((r) => (
        <li key={r.key}><strong>{r.points}/{r.max}</strong> {r.label}: {r.detail}</li>
      ))}
    </ul>
  );
}

function versionChanges(changes = []) {
  const rows = Array.isArray(changes) ? changes : [];
  return {
    added: rows.filter((change) => change.type === "add").map((change) => change.text),
    removed: rows.filter((change) => change.type === "remove").map((change) => change.text)
  };
}

export default function Cv() {
  const emphasis = "software";
  const [base, setBase] = useState(null);
  const [finalized, setFinalized] = useState([]);
  const [proposals, setProposals] = useState([]);
  const [versions, setVersions] = useState([]);
  const [evaluation, setEvaluation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [b, p, v, pr] = await Promise.all([
        requestJson(`/api/cv/base?emphasis=${emphasis}`),
        requestJson("/api/cv/proposals"),
        requestJson("/api/cv/versions"),
        requestJson("/api/projects")
      ]);
      setBase(b);
      setProposals(p.proposals || []);
      setVersions(v.versions || []);
      setFinalized((pr.projects || []).filter((x) => x.status === "finalized"));
      setError("");
    } catch (loadError) {
      setError(loadError.message);
    }
  }, [emphasis]);

  useEffect(() => { load(); }, [load]);

  const call = async (url, body, method = "POST") => {
    setBusy(true);
    try {
      const data = await requestJson(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      setError("");
      return data;
    } catch (callError) {
      setError(callError.message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const checkFit = async (projectId) => {
    setEvaluation(null);
    const data = await call("/api/cv/proposals", { projectId, emphasis });
    if (data) { setEvaluation(data.evaluation); load(); }
  };

  const setCvIncluded = async (projectId, included) => {
    if (await call(`/api/cv/projects/${projectId}`, { included, emphasis }, "PUT")) load();
  };

  const decide = async (id, decision) => {
    if (await call(`/api/cv/proposals/${id}/decision`, { decision })) load();
  };

  const revertVersion = async (version) => {
    if (await call(`/api/cv/versions/${version._id}/revert`, {})) load();
  };

  const downloadCvPdf = async () => {
    setDownloadingPdf(true);
    setError("");
    try {
      const response = await fetch("/api/cv/download");
      if (!response.ok) {
        let data = {};
        try {
          data = await response.json();
        } catch {
          data = {};
        }
        throw new Error(data.error || "The CV PDF could not be generated.");
      }

      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "career-cv.pdf";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      setError(downloadError.message);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const pending = proposals.filter((p) => p.status === "pending");

  return (
    <>
      <div className="page-head row-between">
        <div>
          <h1>CV</h1>
          <p>Choose which finalized projects appear on your CV. Fit suggestions are optional and never change it without your approval.</p>
        </div>
        <button className="primary-button" type="button" onClick={downloadCvPdf} disabled={downloadingPdf}>
          {downloadingPdf ? "Preparing PDF…" : "Download CV PDF"}
        </button>
      </div>

      {error && <p className="inline-error" role="alert">{error}</p>}

      <section className="block">
        <h2>On your CV now</h2>
        {!base ? <p>Loading…</p> : (
          <ul className="score-list">
            {base.projects.map((p) => (
              <li key={p.id}>
                <details>
                  <summary><span className="score-pill">{p.score}</span> {p.name}</summary>
                  <Reasons reasons={p.reasons} />
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="block">
        <h2>Choose projects for your CV</h2>
        {finalized.length === 0 ? (
          <p>No finalized projects yet. Finalize one on the Projects page.</p>
        ) : (
          <ul className="score-list">
            {finalized.map((project) => {
              const included = Boolean(base?.projects.some((entry) => entry.id === project._id));
              return (
                <li key={project._id} className="row-between">
                  <span>{project.repository?.fullName || project.repoUrl}</span>
                  <div className="row cv-project-actions">
                    <button
                      className="btn"
                      type="button"
                      aria-pressed={included}
                      disabled={busy || !base}
                      onClick={() => setCvIncluded(project._id, !included)}
                    >
                      {included ? "Remove from CV" : "Add to CV"}
                    </button>
                    {!included && (
                      <button className="btn" type="button" disabled={busy} onClick={() => checkFit(project._id)}>
                        Check fit
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {evaluation && !evaluation.shouldSwap && (
          <div className="proposal-card">
            <div className="row-between">
              <h3>No swap suggested</h3>
              <button
                className="secondary-button"
                type="button"
                onClick={() => setEvaluation(null)}
              >
                Close
              </button>
            </div>
            <p>{evaluation.summary}</p>
            <Reasons reasons={evaluation.candidate.reasons} />
          </div>
        )}
      </section>

      <section className="block">
        <h2>Pending proposals</h2>
        {pending.length === 0 ? <p>Nothing waiting for approval.</p> : pending.map((p) => (
          <div className="proposal-card" key={p._id}>
            <h3>Add {p.candidate?.name} (score {p.fitScore})</h3>
            <p>{p.summary}</p>
            <Reasons reasons={p.reasons} />
            <div className="row">
              <button className="btn" type="button" disabled={busy} onClick={() => decide(p._id, "approve")}>Approve</button>
              <button className="btn" type="button" disabled={busy} onClick={() => decide(p._id, "reject")}>Reject</button>
            </div>
          </div>
        ))}
      </section>

      <section className="block">
        <h2>Version history</h2>
        {versions.length === 0 ? <p>No approved versions yet. Your base CV is the starting point.</p> : (
          <div className="version-history-list">
            {versions.map((v) => {
              const changes = versionChanges(v.diffFromPrevious);
              return (
                <div className="version-change-block" key={v._id}>
                  <div className="version-change-lines">
                    {changes.added.map((name, index) => (
                      <span className="version-change-line version-change-added" key={`add-${index}`}>+ {name}</span>
                    ))}
                    {changes.removed.map((name, index) => (
                      <span className="version-change-line version-change-removed" key={`remove-${index}`}>- {name}</span>
                    ))}
                  </div>
                  <button
                    className="version-revert-button"
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmation({
                      title: "Revert to this CV version?",
                      message: `This will replace the current CV with "${v.label}". A new history entry will be created.`,
                      confirmLabel: "Revert CV",
                      danger: true,
                      onConfirm: () => {
                        setConfirmation(null);
                        void revertVersion(v);
                      }
                    })}
                  >
                    Revert
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
      {confirmation && (
        <ConfirmDialog
          {...confirmation}
          onCancel={() => setConfirmation(null)}
        />
      )}
    </>
  );
}
