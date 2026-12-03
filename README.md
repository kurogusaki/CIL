# Career Showcase Assistant

Local Windows dashboard for preparing CV updates and LinkedIn drafts while keeping approval and publishing under human control.

## Phase 1

- Local browser dashboard on `http://127.0.0.1:8000`
- SQLite application data
- Configurable OpenAI-compatible LLM providers
- OpenAI as the default, Gemini as fallback
- Optional Ollama local provider
- Monthly request guard and no-secret-exposure safeguards

## Phase 2

- Add a public or private GitHub repository from the Projects screen.
- Private repositories use an optional read-only `GITHUB_TOKEN` in `.env`.
- The reader fetches repository metadata, README, language totals, file paths, image paths, and recent commit messages. It does not fetch source files.
- Add your personal contribution, team/solo status, optional results, tags, and media links before finalizing.
- Finalizing stores a project for later processing; it does not modify the CV or publish anything.

## Phase 3

- The CV page switches emphasis between Software Engineering, Cybersecurity, and Other CSEN.
- Finalized projects receive transparent, deterministic keyword-fit scores against the active CV projects.
- Finalizing a project scores it for all target roles and creates reviewable swap proposals where it scores better. Nothing changes until you approve.
- The CV page shows active-project scores, pending proposals, and role-specific version history; its full-text preview is collapsed until opened.
- Proposed bullets are copied from your contribution/results answers and checked against project source material; unsupported edits block approval.
- Each approved swap saves a dated LaTeX source, PDF, and unified diff. The approved base CV master is not overwritten.
- No LaTeX compiler is installed by default. PDF exports use ReportLab while preserving the LaTeX master/source.
- Until the LLM setup is fixed, candidate bullets use your exact contribution wording rather than AI rewrites.

## Start

```powershell
Copy-Item .env.example .env
python src/main.py
```

Open `http://127.0.0.1:8000`.

Add your full OpenAI key on the `OPENAI_API_KEY=` line in `.env`. For private repository access, add a read-only GitHub token on the `GITHUB_TOKEN=` line. Keep real secrets in `.env`, not `.env.example`.

Keep the PowerShell window running while using the dashboard. Stop it with `Ctrl+C` in that same window before starting another copy. The app now takes exclusive ownership of its local port so another copy cannot silently serve stale code.
