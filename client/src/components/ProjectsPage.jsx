import { useEffect, useRef, useState } from "react";
import Mascot from "./Mascot.jsx";

const STEPS = ["Link", "Review", "Contribution", "Outputs", "Finalize"];
const CONTEXT_FIELDS = [
  ["readme", "README"],
  ["fileTree", "File tree"],
  ["languages", "Languages"],
  ["commitMessages", "Commit messages"],
  ["contributionAnswers", "My contribution answers"]
];

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(
      response.status >= 500
        ? "The local API did not return a response. Check that the Express server is running."
        : "The API returned an unreadable response. Retry or check the server."
    );
  }
  if (!response.ok) {
    const error = new Error(data.error || "The request could not be completed.");
    error.code = data.code;
    throw error;
  }
  return data;
}

function projectId(project) {
  return project?._id;
}

export default function ProjectsPage() {
  const [projects, setProjects] = useState([]);
  const [selectedProject, setSelectedProject] = useState(null);
  const [repoUrl, setRepoUrl] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [preview, setPreview] = useState(null);
  const [showPreview, setShowPreview] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [streamConnected, setStreamConnected] = useState(false);
  const saveQueue = useRef(Promise.resolve());

  const saveProject = (snapshot) => {
    const id = projectId(snapshot);
    if (!id) return Promise.resolve(false);
    const task = saveQueue.current.catch(() => false).then(async () => {
      setSaving(true);
      try {
        await requestJson(`/api/projects/${id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contribution: snapshot.contribution,
            tags: snapshot.tags,
            selectedOutputs: snapshot.selectedOutputs,
            aiContext: snapshot.aiContext,
            currentStep: snapshot.currentStep
          })
        });
        setError("");
        return true;
      } catch (saveError) {
        setError(saveError.message);
        return false;
      } finally {
        setSaving(false);
      }
    });
    saveQueue.current = task;
    return task;
  };

  const loadProjects = async () => {
    try {
      const data = await requestJson("/api/projects");
      setProjects(data.projects || []);
    } catch (loadError) {
      setError(loadError.message);
    }
  };

  useEffect(() => {
    loadProjects();
  }, []);

  useEffect(() => {
    if (!selectedProject || !["draft", "failed"].includes(selectedProject.status)) return undefined;
    const timer = window.setTimeout(() => {
      saveProject(selectedProject);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [selectedProject]);

  useEffect(() => {
    const id = projectId(selectedProject);
    if (!id || selectedProject.status !== "finalizing") return undefined;
    const source = new EventSource(`/api/projects/${id}/events`);
    source.onopen = () => setStreamConnected(true);
    source.onmessage = (event) => {
      try {
        const progress = JSON.parse(event.data);
        setSelectedProject((current) => current && projectId(current) === id
          ? {
              ...current,
              status: progress.status || current.status,
              pipeline: progress
            }
          : current);
        if (progress.phase === "ready" || progress.phase === "error") {
          source.close();
          setStreamConnected(false);
          loadProjects();
        }
      } catch {
        setError("Pip received an unreadable progress update. Refresh the project to continue.");
        source.close();
        setStreamConnected(false);
      }
    };
    source.onerror = () => setStreamConnected(false);
    return () => {
      source.close();
      setStreamConnected(false);
    };
  }, [projectId(selectedProject), selectedProject?.status]);

  const updateProject = (patch) => {
    setSelectedProject((current) => current ? { ...current, ...patch } : current);
  };

  const createProject = async (event) => {
    event.preventDefault();
    setCreating(true);
    setError("");
    try {
      const data = await requestJson("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repoUrl })
      });
      setRepoUrl("");
      setSelectedProject(data.project);
      setProjects((current) => [data.project, ...current]);
      setShowPreview(false);
      setPreview(null);
    } catch (createError) {
      setError(createError.message);
    } finally {
      setCreating(false);
    }
  };

  const selectProject = async (project) => {
    if (selectedProject && ["draft", "failed"].includes(selectedProject.status)) {
      await saveProject(selectedProject);
    }
    try {
      const data = await requestJson(`/api/projects/${projectId(project)}`);
      setSelectedProject(data.project);
      setShowPreview(false);
      setPreview(null);
      setError("");
    } catch (selectError) {
      setError(selectError.message);
    }
  };

  const updateContribution = (patch) => {
    if (!selectedProject) return;
    updateProject({
      contribution: { ...selectedProject.contribution, ...patch }
    });
  };

  const updateAiContext = async (field, checked) => {
    if (!selectedProject) return;
    const next = {
      ...selectedProject,
      aiContext: { ...selectedProject.aiContext, [field]: checked }
    };
    setSelectedProject(next);
    if (await saveProject(next)) {
      try {
        const data = await requestJson(`/api/projects/${projectId(next)}/ai-preview`);
        setPreview(data.payload);
      } catch (previewError) {
        setError(previewError.message);
      }
    }
  };

  const openPrivacyPreview = async () => {
    if (!selectedProject) return;
    setPreviewBusy(true);
    setError("");
    try {
      if (!await saveProject(selectedProject)) return;
      const data = await requestJson(`/api/projects/${projectId(selectedProject)}/ai-preview`);
      setPreview(data.payload);
      setShowPreview(true);
    } catch (previewError) {
      setError(previewError.message);
    } finally {
      setPreviewBusy(false);
    }
  };

  const finalizeProject = async () => {
    if (!selectedProject) return;
    setError("");
    const snapshot = { ...selectedProject, currentStep: 4 };
    setSelectedProject(snapshot);
    if (!await saveProject(snapshot)) return;
    try {
      const data = await requestJson(`/api/projects/${projectId(snapshot)}/finalize`, {
        method: "POST"
      });
      setSelectedProject(data.project);
      setProjects((current) => current.map((project) =>
        projectId(project) === projectId(data.project) ? data.project : project
      ));
    } catch (finalizeError) {
      setError(finalizeError.message);
    }
  };

  const goToStep = async (step) => {
    if (!selectedProject || !["draft", "failed"].includes(selectedProject.status)) return;
    const snapshot = { ...selectedProject, currentStep: step };
    setSelectedProject(snapshot);
    await saveProject(snapshot);
  };

  const currentStep = selectedProject?.currentStep || 0;
  const contribution = selectedProject?.contribution || {};
  const canEdit = selectedProject && ["draft", "failed"].includes(selectedProject.status);
  const mediaText = Array.isArray(contribution.media) ? contribution.media.join("\n") : "";

  return (
    <section className="projects-page" id="projects" aria-labelledby="projects-title">
      <div className="section-heading">
        <div>
          <p className="preview-kicker">Projects</p>
          <h1 id="projects-title">Add a project Pip can help you showcase</h1>
          <p>Only repository notes and your answers are collected. Source files are not read or sent.</p>
        </div>
        <span className="section-feather" aria-hidden="true">✦</span>
      </div>

      <form className="repo-form" onSubmit={createProject}>
        <label htmlFor="repo-url">GitHub repository URL</label>
        <div className="repo-form-row">
          <input
            id="repo-url"
            name="repoUrl"
            type="url"
            autoComplete="off"
            placeholder="https://github.com/owner/repository…"
            value={repoUrl}
            onChange={(event) => setRepoUrl(event.target.value)}
            required
          />
          <button className="primary-button" type="submit" disabled={creating || !repoUrl.trim()}>
            {creating ? "Reading…" : "Read Repository"}
          </button>
        </div>
        <p className="field-hint">Private repositories need a read-only GitHub token in the server’s .env file.</p>
      </form>

      {error && <p className="inline-error" role="alert">{error}</p>}

      {projects.length > 0 && (
        <div className="project-list" aria-label="Saved projects">
          {projects.map((project) => (
            <button
              className={`project-list-item ${projectId(selectedProject) === projectId(project) ? "selected" : ""}`}
              key={projectId(project)}
              type="button"
              onClick={() => selectProject(project)}
            >
              <span className="project-list-main">
                <strong>{project.repository?.fullName || project.repoUrl}</strong>
                <span>{project.status}</span>
              </span>
              <span className="project-list-action">
                {project.status === "draft" ? "Resume" : "Open"}
              </span>
            </button>
          ))}
        </div>
      )}

      {!selectedProject && projects.length === 0 && (
        <div className="project-empty">
          <Mascot state="idle" message="I’m ready to read a repository." />
          <div>
            <h3>No projects added yet</h3>
            <p>Paste a GitHub URL above. Pip will bring back repository facts for you to check.</p>
          </div>
        </div>
      )}

      {selectedProject && (
        <div className="project-workflow">
          <ol className="stepper" aria-label="Project finalization steps">
            {STEPS.map((label, index) => (
              <li key={label}>
                <button
                  type="button"
                  className={index === currentStep ? "current" : index < currentStep ? "complete" : ""}
                  aria-current={index === currentStep ? "step" : undefined}
                  disabled={!canEdit}
                  onClick={() => goToStep(index)}
                >
                  <span>{index < currentStep ? "✓" : index + 1}</span>
                  {label}
                </button>
              </li>
            ))}
          </ol>

          <div className="project-step-panel">
            <div className="project-step-content">
              {currentStep <= 1 && (
                <div className="repo-review">
                  <div className="repo-title-row">
                    <div>
                      <p className="preview-kicker">Repository summary</p>
                      <h3>{selectedProject.repository.fullName}</h3>
                      {selectedProject.repository.description && (
                        <p>{selectedProject.repository.description}</p>
                      )}
                    </div>
                    <span className="repo-privacy">
                      {selectedProject.repository.isPrivate ? "Private" : "Public"}
                    </span>
                  </div>
                  <div className="summary-grid">
                    <div>
                      <h4>Languages</h4>
                      <div className="tag-row">
                        {Object.keys(selectedProject.repository.languages || {}).length
                          ? Object.entries(selectedProject.repository.languages).map(([name, bytes]) => (
                              <span className="tag-chip" key={name}>
                                {name} · {Math.round(bytes / Object.values(selectedProject.repository.languages).reduce((a, b) => a + b, 0) * 100)}%
                              </span>
                            ))
                          : <span className="field-hint">No language data found.</span>}
                      </div>
                    </div>
                    <div>
                      <h4>Commit messages</h4>
                      {selectedProject.repository.commitMessages?.length
                        ? <ul className="compact-list">{selectedProject.repository.commitMessages.slice(0, 8).map((commit, index) => <li key={`${commit}-${index}`}>{commit}</li>)}</ul>
                        : <p className="field-hint">No commit history found.</p>}
                    </div>
                    <div>
                      <h4>Repository media</h4>
                      <p className="field-hint">
                        {selectedProject.repository.media?.screenshots?.length || 0} image(s),{" "}
                        {selectedProject.repository.media?.videos?.length || 0} video(s) found.
                      </p>
                      <ul className="compact-list">
                        {[...(selectedProject.repository.media?.screenshots || []), ...(selectedProject.repository.media?.videos || [])]
                          .slice(0, 10).map((path) => <li key={path}>{path}</li>)}
                      </ul>
                    </div>
                    <div>
                      <h4>File tree</h4>
                      <ul className="compact-list file-tree-list">
                        {(selectedProject.repository.fileTree || []).slice(0, 12).map((entry) => (
                          <li key={entry.path}>{entry.type === "directory" ? "▸ " : "· "}{entry.path}</li>
                        ))}
                      </ul>
                      {selectedProject.repository.treeTruncated && (
                        <p className="field-hint">Showing the first 500 repository paths.</p>
                      )}
                    </div>
                  </div>
                  <div className="readme-preview">
                    <h4>README excerpt</h4>
                    <pre>{selectedProject.repository.readme || "This repository has no README."}</pre>
                  </div>
                </div>
              )}

              {currentStep === 2 && (
                <div className="contribution-form">
                  <p className="preview-kicker">Your work matters most</p>
                  <h3>What did you personally contribute?</h3>
                  <p className="form-intro">Pip won’t infer your role from the repository. Tell Pip what you did.</p>
                  <label htmlFor="contribution-role">Your role</label>
                  <input
                    id="contribution-role"
                    name="contributionRole"
                    autoComplete="off"
                    maxLength={160}
                    value={contribution.role || ""}
                    onChange={(event) => updateContribution({ role: event.target.value })}
                    disabled={!canEdit}
                    placeholder="e.g. Backend developer…"
                  />
                  <label htmlFor="team-status">Was this solo or team-based?</label>
                  <select
                    id="team-status"
                    name="teamStatus"
                    autoComplete="off"
                    value={contribution.isTeam || ""}
                    onChange={(event) => updateContribution({ isTeam: event.target.value })}
                    disabled={!canEdit}
                  >
                    <option value="">Choose one…</option>
                    <option value="solo">Solo project</option>
                    <option value="team">Team project</option>
                  </select>
                  <label htmlFor="contribution-details">What did you personally build or do?</label>
                  <textarea
                    id="contribution-details"
                    name="contributionDetails"
                    autoComplete="off"
                    maxLength={4000}
                    rows={5}
                    value={contribution.details || ""}
                    onChange={(event) => updateContribution({ details: event.target.value })}
                    disabled={!canEdit}
                    placeholder="Describe your specific work, decisions, or responsibilities…"
                  />
                  <label htmlFor="project-results">Results or metrics <span>(optional)</span></label>
                  <textarea
                    id="project-results"
                    name="projectResults"
                    autoComplete="off"
                    maxLength={2000}
                    rows={3}
                    value={contribution.results || ""}
                    onChange={(event) => updateContribution({ results: event.target.value })}
                    disabled={!canEdit}
                    placeholder="Add real results, measurements, or outcomes…"
                  />
                  <label htmlFor="project-media">Extra screenshots or demo links <span>(optional, one per line)</span></label>
                  <textarea
                    id="project-media"
                    name="projectMedia"
                    autoComplete="off"
                    rows={3}
                    value={mediaText}
                    onChange={(event) => updateContribution({
                      media: event.target.value.split(/\r?\n/).slice(0, 10)
                    })}
                    disabled={!canEdit}
                    placeholder="https://example.com/demo…"
                  />
                  <label htmlFor="project-tags">Tags <span>(comma separated)</span></label>
                  <input
                    id="project-tags"
                    name="projectTags"
                    autoComplete="off"
                    value={(selectedProject.tags || []).join(", ")}
                    onChange={(event) => updateProject({
                      tags: [...new Set(event.target.value.split(",").map((tag) => tag.trim()).filter(Boolean))].slice(0, 12)
                    })}
                    disabled={!canEdit}
                    placeholder="web, security, architecture…"
                  />
                  <p className="save-status" aria-live="polite">
                    {saving ? "Saving your answers…" : "Your answers save automatically."}
                  </p>
                </div>
              )}

              {currentStep === 3 && (
                <div className="outputs-step">
                  <p className="preview-kicker">Choose what to prepare</p>
                  <h3>Which outputs should this project be considered for?</h3>
                  <div className="output-options">
                    <label className="output-choice">
                      <input
                        type="checkbox"
                        name="selectedOutputs"
                        checked={(selectedProject.selectedOutputs || []).includes("cv")}
                        disabled={!canEdit}
                        onChange={(event) => updateProject({
                          selectedOutputs: event.target.checked
                            ? [...new Set([...(selectedProject.selectedOutputs || []), "cv"])]
                            : (selectedProject.selectedOutputs || []).filter((item) => item !== "cv")
                        })}
                      />
                      <span><strong>CV project entry</strong><small>Evaluate fit and suggest a concise entry.</small></span>
                    </label>
                    <label className="output-choice">
                      <input
                        type="checkbox"
                        name="selectedOutputs"
                        checked={(selectedProject.selectedOutputs || []).includes("linkedin")}
                        disabled={!canEdit}
                        onChange={(event) => updateProject({
                          selectedOutputs: event.target.checked
                            ? [...new Set([...(selectedProject.selectedOutputs || []), "linkedin"])]
                            : (selectedProject.selectedOutputs || []).filter((item) => item !== "linkedin")
                        })}
                      />
                      <span><strong>LinkedIn draft</strong><small>Prepare a post draft and media checklist.</small></span>
                    </label>
                  </div>

                  <div className="privacy-preview">
                    <div className="privacy-heading">
                      <div>
                        <h3>What could be sent to an AI provider?</h3>
                        <p>Nothing is sent in Phase 3. These choices control a future request.</p>
                      </div>
                      <button type="button" className="secondary-button" onClick={openPrivacyPreview} disabled={previewBusy}>
                        {previewBusy ? "Preparing…" : "Preview Exact Payload"}
                      </button>
                    </div>
                    <div className="privacy-options">
                      {CONTEXT_FIELDS.map(([field, label]) => (
                        <label key={field}>
                          <input
                            type="checkbox"
                            name={`aiContext-${field}`}
                            checked={selectedProject.aiContext?.[field] !== false}
                            disabled={!canEdit}
                            onChange={(event) => updateAiContext(field, event.target.checked)}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                    {showPreview && (
                      <pre className="payload-preview">{JSON.stringify(preview || {}, null, 2)}</pre>
                    )}
                  </div>
                </div>
              )}

              {currentStep === 4 && (
                <div className="finalize-step">
                  <p className="preview-kicker">Pip repeats back</p>
                  <h3>Does this summary sound right?</h3>
                  <blockquote>
                    You were {contribution.role || "in a role you haven’t described"} on a{" "}
                    {contribution.isTeam || "not-yet-selected"} project. Your contribution:{" "}
                    {contribution.details || "not provided yet"}.
                    {contribution.results ? ` Your stated result: ${contribution.results}` : ""}
                  </blockquote>
                  <p className="selected-output-summary">
                    Selected outputs: {(selectedProject.selectedOutputs || []).map((output) =>
                      output === "cv" ? "CV entry" : "LinkedIn draft"
                    ).join(" and ") || "none"}.
                  </p>
                  <p>Review the summary, contribution, and chosen outputs before marking the project finalized.</p>
                  {selectedProject.status === "finalizing" && (
                    <div className="pipeline-progress" role="status" aria-live="polite">
                      <div className="progress-track">
                        <span style={{ width: `${Math.min(100, ((selectedProject.pipeline?.completed || 0) / 3) * 100)}%` }} />
                      </div>
                      <p>{selectedProject.pipeline?.message || "Pip is working…"} {streamConnected ? "" : "(reconnecting…)"}</p>
                    </div>
                  )}
                  {selectedProject.status === "finalized" && (
                    <div className="success-note">
                      <span aria-hidden="true">✓</span>
                      <p>{selectedProject.pipeline?.message || "Project finalized and saved."}</p>
                    </div>
                  )}
                  {canEdit && (
                    <button className="primary-button finalize-button" type="button" onClick={finalizeProject}>
                      {selectedProject.status === "failed" ? "Retry Finalization" : "Mark as Finalized"}
                    </button>
                  )}
                  <p className="field-hint">This saves the finalized project only. CV and LinkedIn generation will be added in later phases.</p>
                </div>
              )}
            </div>

            {currentStep < 4 && (
              <div className="step-actions">
                {currentStep > 1 && (
                  <button className="secondary-button" type="button" onClick={() => goToStep(currentStep - 1)}>
                    Back
                  </button>
                )}
                <button className="primary-button" type="button" onClick={() => goToStep(currentStep + 1)}>
                  Continue
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
