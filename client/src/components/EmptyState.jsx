export default function EmptyState({ title, children }) {
  return (
    <section className="block empty-state" aria-label={title}>
      <div>
        <h2>{title}</h2>
        {children}
      </div>
    </section>
  );
}
