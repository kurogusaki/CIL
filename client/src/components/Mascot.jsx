const stateCopy = {
  idle: "Pip is dozing on the perch.",
  reading_repo: "Pip is reading the repository.",
  thinking: "Pip is thinking.",
  payload_preview: "Pip is showing what will leave this laptop.",
  needs_correction: "Pip wants to repeat the facts back.",
  fact_check_warning: "Pip found a claim that needs a source.",
  celebrating: "Pip is celebrating approval.",
  error: "Pip hit a problem.",
  offline: "Pip is offline."
};

export default function Mascot({ state = "idle", message }) {
  const text = message || stateCopy[state] || stateCopy.idle;

  return (
    <div className={`mascot-wrap mascot-${state}`}>
      <svg
        className="pip-mascot"
        viewBox="0 0 160 200"
        role="img"
        aria-labelledby="pip-title pip-description"
      >
        <title id="pip-title">Pip the parrot</title>
        <desc id="pip-description">{text}</desc>
        <rect className="pip-perch" x="6" y="172" width="148" height="10" />
        <polygon className="pip-tail" points="88,126 124,198 100,200 72,140" />
        <polygon className="pip-body" points="44,60 96,54 118,100 106,150 68,166 42,118" />
        <polygon className="pip-wing" points="72,70 106,78 114,132 92,160 66,120" />
        <polygon className="pip-wing-tip" points="92,160 114,132 124,170 102,182" />
        <rect className="pip-foot" x="60" y="158" width="12" height="16" />
        <rect className="pip-foot" x="82" y="158" width="12" height="16" />
        <polygon className="pip-head" points="36,30 84,22 100,52 90,76 48,72 34,52" />
        <polygon className="pip-crest" points="78,23 92,2 94,24 114,10 100,40 84,30" />
        <polygon className="pip-beak" points="36,34 10,42 8,62 18,72 24,58 38,54" />
        <polygon className="pip-beak-low" points="38,54 24,60 30,68 42,64" />
        <rect className="pip-eye" x="48" y="36" width="20" height="20" />
        <rect className="pip-pupil" x="52" y="40" width="9" height="11" />
        <rect className="pip-lid" x="48" y="36" width="20" height="14" />
        <g className="pip-magnifier">
          <rect x="0" y="82" width="26" height="26" />
          <polygon points="22,104 42,128 35,134 16,110" />
        </g>
        <g className="pip-alert">
          <rect x="120" y="14" width="30" height="40" />
          <text x="135" y="46" textAnchor="middle">!</text>
        </g>
      </svg>
      <div className="mascot-message" aria-live="polite">
        <p>{text}</p>
      </div>
    </div>
  );
}
