# Career Showcase Assistant

A local, human-approved CV and LinkedIn drafting assistant for Windows.

## Project status

See [PROGRESS.md](PROGRESS.md) for completed work and a resumable todo list.

## Add a project

1. Start the app with `npm run dev`.
2. Open `http://127.0.0.1:5173`.
3. Paste a GitHub repository URL in Projects.
4. Review the repository summary, add your own contribution, and choose outputs.
5. Inspect and edit the AI-context preview. Phase 3 does not send an AI request.
6. Mark the project finalized when the summary is accurate.

The GitHub reader fetches README, language statistics, file paths, commit messages, and media paths. It does not fetch source files. A read-only token is needed for private repositories.

## First run

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Configure `MONGODB_URI`.
5. Add the API key supplied by your friend as `OPENAI_API_KEY`.
6. Run `npm run dev`.
7. Open `http://127.0.0.1:5173`.

The Express API runs on `http://127.0.0.1:3001`.
It binds to `127.0.0.1` only.
If Atlas is unreachable at startup, the API remains available and retries the database connection every 30 seconds.

## Admin page

The Pip welcome panel and API/database/provider/usage cards are under the password-protected Admin section. Set a unique `ADMIN_PASSWORD` with at least 16 characters in `.env`, then restart the app. The login uses an expiring 12-hour HttpOnly, SameSite cookie, revokes it on sign-out, and limits repeated failed attempts. Sessions are held in memory and reset on server restart. The password itself is never returned to the browser or stored in MongoDB.

## Safety

- Secrets stay in `.env` and are never returned by API routes.
- Cloud prompts are limited to README, file tree, languages, commit messages and contribution answers.
- The app does not publish or change approved CV content automatically.
- Ask the key owner to set a spending cap on the friend's OpenAI account.

