const stateCopy = {
  idle: "Pip is perched.",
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
  const describedState = stateCopy[state] || stateCopy.idle;

  return (
    <div className={`mascot-wrap mascot-${state}`}>
      <svg
        className="pip-mascot"
        viewBox="0 0 160 180"
        role="img"
        aria-labelledby="pip-title pip-description"
      >
        <title id="pip-title">Pip the parrot</title>
        <desc id="pip-description">{message || describedState}</desc>
        <g className="pip-crest-feathers">
          <path d="M72 22c-8-16 5-20 14-7" />
          <path d="M88 19c2-17 16-15 16 1" />
          <path d="M104 24c12-12 21-4 13 8" />
        </g>
        <ellipse className="pip-body" cx="80" cy="104" rx="54" ry="61" />
        <path className="pip-wing" d="M35 102c-13 18-5 44 18 48 17 3 25-13 18-27-7-14-20-20-36-21Z" />
        <path className="pip-wing pip-wing-right" d="M125 102c13 18 5 44-18 48-17 3-25-13-18-27 7-14 20-20 36-21Z" />
        <ellipse className="pip-face" cx="80" cy="70" rx="43" ry="39" />
        <ellipse className="pip-eye" cx="61" cy="67" rx="13" ry="15" />
        <ellipse className="pip-eye" cx="99" cy="67" rx="13" ry="15" />
        <circle className="pip-pupil" cx="64" cy="70" r="5" />
        <circle className="pip-pupil" cx="96" cy="70" r="5" />
        <path className="pip-beak" d="M63 86c7-7 27-7 34 0-4 20-30 20-34 0Z" />
        <path className="pip-belly" d="M48 112c7-13 57-13 64 0 5 28-8 45-32 48-24-3-37-20-32-48Z" />
        <path className="pip-ruffle" d="M45 43c-12 1-17-5-18-12M115 43c12 1 17-5 18-12" />
      </svg>
      <div className="mascot-message" aria-live="polite">
        <span className="mascot-state" aria-hidden="true" />
        <p>{message || describedState}</p>
      </div>
    </div>
  );
}
