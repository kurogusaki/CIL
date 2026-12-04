import { useCallback, useEffect, useState } from "react";
import { requestJson } from "../api.js";

const EMPHASES = [["software", "Software Engineering"], ["cyber", "Cybersecurity"]];

function Reasons({ reasons }) {
  return (
    <ul className="compact-list">
      {(reasons || []).map((r) => (
        <li key={r.key}><strong>{r.points}/{r.max}</strong> {r.label}: {r.detail}</li>
      ))}
    </ul>
  );
}

export default function Cv() {
  const [emphasis, setEmphasis] = useState("software");
  const [base, setBase] = useState(null);
  const [finalized, setFinalized] = useState([]);
  const [proposals, setProposals] = useState([]);
  const [versions, setVersions] = useState([]);
  const [evaluation, setEvaluation] = useState(null);
  const [busy, setBusy] = useState(false);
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
    const data = await call("/api/cv/proposals", { projectId, emphasis });
    if (data) { setEvaluation(data.evaluation); load(); }
  };

  const setCvIncluded = async (projectId, included) => {
    if (await call(`/api/cv/projects/${projectId}`, { included, emphasis }, "PUT")) load();
  };

  const decide = async (id, decision) => {
    if (await call(`/api/cv/proposals/${id}/decision`, { decision })) load();
  };

  const pending = proposals.filter((p) => p.status === "pending");

  return (
    <>
      <div className="page-head">
        <h1>CV</h1>
        <p>Choose which finalized projects appear on your CV. Fit suggestions are optional and never change it without your approval.</p>
      </div>

      {error && <p className="inline-error" role="alert">{error}</p>}

      <section className="block">
        <h2>Emphasis</h2>
        <div className="row" role="group" aria-label="CV emphasis">
          {EMPHASES.map(([value, label]) => (
            <button key={value} className="btn" type="button" aria-pressed={emphasis === value} onClick={() => setEmphasis(value)}>{label}</button>
          ))}
        </div>
        {base?.cyberGap && (
          <p className="gap-note" role="status">No project on your CV shows security work yet. A security project may strengthen this emphasis.</p>
        )}
      </section>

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
        {evaluation && (
          <div className="proposal-card">
            <h3>{evaluation.shouldSwap ? "Swap suggested" : "No swap suggested"}</h3>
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
        {versions.length === 0 ? <p>No approved versions yet. Your base CV is the starting point.</p> : versions.map((v) => (
          <div className="proposal-card" key={v._id}>
            <h3>{v.label} ({v.emphasis})</h3>
            <ul className="diff-list">
              {(v.diffFromPrevious || []).map((line, index) => (
                <li key={index} className={`diff-${line.type}`}>
                  <span aria-hidden="true">{line.type === "add" ? "+" : line.type === "remove" ? "-" : " "}</span>
                  <span className="sr-only">{line.type}: </span>{line.text}
                </li>
              ))}
            </ul>
          </div>
        ))}
        <p className="field-hint">PDF export and the side-by-side PDF preview arrive once the LaTeX source is in place.</p>
      </section>
    </>
  );
}
