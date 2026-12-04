# Career Showcase Assistant

A local, human-approved CV and LinkedIn drafting assistant for Windows.

## Project status

See [PROGRESS.md](PROGRESS.md) for completed work and a resumable todo list.

## Add a project

1. Start the app with `npm run dev`.
2. Open `http://127.0.0.1:5173`.
3. Paste a GitHub repository URL in Projects.
4. Review the repository summary, draft an optional AI contribution, and edit it to match your work.
5. Choose which project context AI may use, draft a contribution if desired, and choose outputs before finalizing.
6. Mark the project finalized when the summary is accurate.

The GitHub reader fetches README, language statistics, file paths, commit messages, and media paths. It does not fetch source files. A read-only token is needed for private repositories.
Settings lets you edit `config.yaml`; API keys stay in `.env`.
The CV page downloads a formatted CV containing your profile, education, selected projects, skills, and languages, and lets you restore a prior saved version. Entries can be rewritten with AI after reviewing the exact privacy-filtered input; every generated bullet is fact-checked and must be reviewed before saving. Personal details live in the ignored `data/cv-profile.json` file and are not committed.
The server also provides privacy-previewed LinkedIn draft generation, editing, media checklist, and history endpoints under `/api/posts`. The Posts page is still a placeholder; the drafting UI remains to be completed.

Repository Copilot skills in `.github/skills/` describe the UI theme and backend conventions for future changes.

## First run

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Configure `MONGODB_URI`.
5. Add the active provider's API key to the matching variable in `.env` (the current config uses `GEMINI_API_KEY`).
6. If `data/cv-profile.json` does not exist, copy `server/data/cv-profile.example.json` to that path and fill in your CV details.
7. Run `npm run dev`.
8. Open `http://127.0.0.1:5173`.

The Express API runs on `http://127.0.0.1:3001`.
It binds to `127.0.0.1` only.
If Atlas is unreachable at startup, the API remains available and retries the database connection every 30 seconds.

## Admin page

Open `http://127.0.0.1:5173/admin` directly for the password-protected admin page; it is intentionally not linked in the top navigation. Set a unique `ADMIN_PASSWORD` with at least 16 characters in `.env`, then restart the app. The login uses an expiring 12-hour HttpOnly, SameSite cookie, revokes it on sign-out, and limits repeated failed attempts. Sessions are held in memory and reset on server restart. The password itself is never returned to the browser or stored in MongoDB.

## Safety

- Secrets stay in `.env` and are never returned by API routes.
- Optional AI contribution drafts use only the repository context enabled in the project’s privacy settings; source files are never sent.
- The app does not publish or change approved CV content automatically.
- Free provider tiers may have request limits and different data-use terms; review the provider's policy before sending project context.

