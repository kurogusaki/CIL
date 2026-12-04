export default function StatusCard({ title, value, detail, tone = "neutral" }) {
  const label = { good: "OK", warning: "CHECK", neutral: "INFO" }[tone];
  return (
    <article className={`status-card tone-${tone}`}>
      <div className="status-card-head">
        <h2>{title}</h2>
        <span className="status-flag">{label}</span>
      </div>
      <p className="status-card-value">{value}</p>
      <p className="status-card-detail">{detail}</p>
    </article>
  );
}
