import Mascot from "./Mascot.jsx";

export default function EmptyState({ title, children, pip = "idle", pipMessage }) {
  return (
    <section className="block empty-state" aria-label={title}>
      <Mascot state={pip} message={pipMessage} />
      <div>
        <h2>{title}</h2>
        {children}
      </div>
    </section>
  );
}
