import EmptyState from "../components/EmptyState.jsx";

export default function Projects() {
  return (
    <>
      <div className="page-head">
        <h1>Projects</h1>
        <p>Paste a GitHub link, answer the contribution form, then finalize.</p>
      </div>
      <EmptyState title="No projects yet." pipMessage="No repositories added.">
        <p>The GitHub reader and Finalize stepper arrive in Phase 3.</p>
      </EmptyState>
    </>
  );
}
