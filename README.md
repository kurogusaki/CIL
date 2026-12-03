# Career Showcase Assistant

A local, human-approved CV and LinkedIn drafting assistant for Windows.

## Phase 1 status

See [PROGRESS.md](PROGRESS.md) for completed work and a resumable todo list.

## First run

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Configure `MONGODB_URI`.
5. Add the API key supplied by your friend as `OPENAI_API_KEY`.
6. Run `npm run dev`.
7. Open `http://127.0.0.1:5173`.

The Express API runs on `http://127.0.0.1:3001`.

## Safety

- Secrets stay in `.env` and are never returned by API routes.
- Cloud prompts are limited to README, file tree, languages, commit messages and contribution answers.
- The app does not publish or change approved CV content automatically.
- Ask the key owner to set a spending cap on the friend's OpenAI account.

