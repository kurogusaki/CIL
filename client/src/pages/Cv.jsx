import EmptyState from "../components/EmptyState.jsx";

export default function Cv() {
  return (
    <>
      <div className="page-head">
        <h1>CV</h1>
        <p>Current CV, version history, side-by-side diffs, and the Software Engineering / Cybersecurity switch.</p>
      </div>
      <EmptyState title="No base CV loaded." pipMessage="Waiting for a CV source.">
        <p>Place the LaTeX source in data/base_cv/. The CV engine arrives in Phase 4.</p>
      </EmptyState>
    </>
  );
}
