export default function StatusCard({ title, value, detail, tone = "neutral" }) {
  return (
    <article className="status-card">
      <div className="status-card-head">
        <h2>{title}</h2>
        <span className={`status-dot ${tone}`} aria-hidden="true" />
      </div>
      <p className="status-card-value">{value}</p>
      <p className="status-card-detail">{detail}</p>
    </article>
  );
}
