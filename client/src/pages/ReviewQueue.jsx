import EmptyState from "../components/EmptyState.jsx";

export default function ReviewQueue() {
  return (
    <>
      <div className="page-head">
        <h1>Review queue</h1>
        <p>CV swaps and LinkedIn drafts wait here until you approve, edit or reject them.</p>
      </div>
      <EmptyState title="Nothing to review." pipMessage="Queue is empty.">
        <p>Add a finalized project on the Projects page. Proposals and drafts appear here.</p>
      </EmptyState>
    </>
  );
}
