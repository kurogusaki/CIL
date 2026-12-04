import { useOutletContext } from "react-router-dom";

export default function Settings() {
  const { theme, setTheme } = useOutletContext();
  return (
    <>
      <div className="page-head">
        <h1>Settings</h1>
        <p>Your preferences. System health, keys and usage live on the Admin page.</p>
      </div>
      <section className="block">
        <h2>Appearance</h2>
        <p>Current theme: {theme}.</p>
        <div className="row">
          <button className="btn" type="button" onClick={() => setTheme("light")} aria-pressed={theme === "light"}>Light</button>
          <button className="btn" type="button" onClick={() => setTheme("dark")} aria-pressed={theme === "dark"}>Dark</button>
        </div>
      </section>
      <section className="block">
        <h2>Targets (from config.yaml)</h2>
        <dl className="kv">
          <dt>Roles</dt><dd>Software Engineering, Cybersecurity</dd>
          <dt>Locations</dt><dd>Egypt, UAE, Remote</dd>
          <dt>Post tone</dt><dd>natural, personal, specific; English; at most 1 emoji</dd>
        </dl>
        <p>Editing these in the app arrives with onboarding in Phase 7.</p>
      </section>
    </>
  );
}
