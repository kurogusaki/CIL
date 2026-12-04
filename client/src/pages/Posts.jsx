import EmptyState from "../components/EmptyState.jsx";

export default function Posts() {
  return (
    <>
      <div className="page-head">
        <h1>Posts</h1>
        <p>LinkedIn drafts, media checklists, and publisher status.</p>
      </div>
      <EmptyState title="No drafts yet." pipMessage="No drafts written.">
        <p>Drafts appear after you finalize a project. Publishing stays disabled until the adapter is connected in Phase 8.</p>
      </EmptyState>
    </>
  );
}
