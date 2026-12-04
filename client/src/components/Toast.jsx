export default function Toast({ message, actionLabel = "Dismiss", onAction }) {
  return (
    <div className="toast" role="status" aria-live="polite">
      <span>{message}</span>
      <button className="btn" type="button" onClick={onAction}>{actionLabel}</button>
    </div>
  );
}
