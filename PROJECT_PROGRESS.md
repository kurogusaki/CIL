# Career Showcase Assistant — Progress & Handoff

**Last updated:** 2026-12-03  
**Workspace:** `C:\Users\ASUS\Desktop\CIL`  
**Status:** Paused by Yahia; resume with the private GitHub import issue.

## Project goal and guardrails

This is a local Windows dashboard to help Yahia prepare CV updates and LinkedIn drafts for software engineering and cybersecurity opportunities. Nothing should change on the CV, be published, or be submitted without Yahia's explicit approval. Do not invent project facts. Never expose or request credentials in chat; secrets belong only in the root `.env`.

Read [`.github/copilot-instructions.md`](./.github/copilot-instructions.md) for the full product brief and decisions before continuing implementation.

## Completed

### Phase 1 — Local app foundation

- Python local dashboard and SQLite database; runs at `http://127.0.0.1:8000`.
- YAML configuration and `.env`-based secret lookup.
- OpenAI-compatible provider client configured for OpenAI with Gemini fallback; Ollama is an optional local provider.
- Monthly request limit, 429 backoff, and protections against showing credentials.
- Windows duplicate-port protection and startup instructions in [README.md](./README.md).

### Phase 2 — GitHub Projects workflow

- Projects screen accepts GitHub repository URLs, including private repositories through `GITHUB_TOKEN`.
- Reader requests repository metadata, README, language totals, file tree, image paths, and recent commit messages. It does **not** fetch source files.
- The contribution form requires Yahia's role/contribution and team/solo status before finalization; results, tags, and media are optional.
- Project finalization does not itself change the CV or publish anything.

### Phase 3 — CV workflow

- Role emphasis is switchable between Software Engineering, Cybersecurity, and Other CSEN.
- Deterministic role-fit scoring produces reviewable swap proposals.
- CV proposals require approval; claims are checked against supplied project evidence before approval.
- Approved versions preserve the base LaTeX master and save dated `.tex`, PDF, and `.diff` files. ReportLab is used for PDF export because a LaTeX compiler was not available.
- The CV preview is collapsed by default.

### UI theme and tests

- Applied the friendly anthropomorphic theme: CSS-drawn mascot, warm colors, rounded components, clearer active navigation, and visible focus/hover states.
- Latest complete test run: **18 tests passed** (`python -m unittest discover -s tests`).
- The themed UI was covered by route tests; a live browser visual check was not completed.

## Current saved data

Checked the SQLite database on 2026-12-03:

- Projects: 1 finalized — `kurogusaki/NAT-Type-2`.
- CV proposals: 2 approved, 1 pending, 1 rejected.
- CV versions: 1 Cybersecurity and 1 Software Engineering.
- The attempted `kurogusaki/Musimon` import did not persist as a project.

Preserve the current database, CV versions, and any project data while troubleshooting.

## Known issues and unfinished work

### 1. Private GitHub import — investigate first

Yahia says the GitHub token was replaced. Importing the private repository [kurogusaki/Musimon](https://github.com/kurogusaki/Musimon) times out or reports trouble accessing it. Public repository import worked previously. The precise dashboard error and elapsed wait were not recorded, so the cause is **not yet known**.

Facts from the current reader implementation:

- `src/github_reader.py` uses a 20-second timeout **per request**.
- A repository import performs several sequential GitHub API requests: repository metadata, README, languages, recursive file tree, and commits. Total wait can therefore exceed 20 seconds.
- Current errors distinguish some HTTP statuses, but a connection/timeout error does not identify which request failed.
- Fine-grained token access should include the target repository and the permissions required to read repository metadata and contents. Do not paste the token into chat or put it in a source file.

Next investigation should capture the exact safe dashboard error and determine which request fails before changing timeout behavior. Do not print, log, or request the token value.

### 2. LLM request failure and incomplete integration

- A previous OpenAI test returned HTTP 400; the exact provider detail was not saved here. Current configured model is `gpt-5-mini`, but do not assume the model or request parameter is the cause without the provider's error response.
- The LLM client currently has a test endpoint, but LLM-backed CV rewriting and LinkedIn drafting are not integrated into the project workflow.
- A payload-validation helper exists, but an exact preview of outbound project data is not currently surfaced as a user review step in the dashboard.
- Keep the required privacy rule: cloud requests may contain only README, file tree, languages, commit messages, and Yahia's contribution answers—not private source code.

### 3. Remaining Version 1 features

- Generate a LinkedIn draft for each finalized project: hook, project details, challenge, learning, closing, and a few hashtags.
- Include a media checklist from repository screenshots and user-provided links.
- Add draft editing and approve/reject actions to the Review Queue.
- Complete the explicit outbound-data preview and fact-check flow before relying on LLM output.
- Publishing adapters are later in V1; keep dry-run as the default and require explicit approval.

### 4. Version 2 and hosting

Version 2 has **not** started. It is planned to cover internship discovery, tailored CVs and cover letters, visible browser form filling with Yahia pressing Submit, application tracking, and read-only Gmail matching. Do not implement mass submissions, captcha bypass, or automatic submission.

Online hosting is also not set up. The current app binds to `127.0.0.1`; do not expose it publicly without designing authentication, HTTPS, and persistent storage. Visible browser automation may still require a local Windows component.

## Decisions and environment to retain

- Windows laptop; Python 3.15 was present when tested.
- CV master is `data/base_cv/cv.tex`; do not overwrite it when approving a role-specific version.
- PDF generation currently uses ReportLab.
- OpenAI is configured as primary and Gemini as fallback. The OpenAI key belongs to a friend; Yahia should ask them to set an account spending cap. User-facing setup must remain safe and must not echo keys.
- Ollama was installed but no model was installed at the last hardware check; do not assume local inference is ready.
- Tone for LinkedIn: English, natural, personal and specific, minimal emojis (zero is fine), no corporate fluff, and vary post structure.
- Do not overwrite or reset existing database state.

## Suggested next prompt

> Continue the Career Showcase Assistant. First read `.github/copilot-instructions.md` and `PROJECT_PROGRESS.md`. Investigate the private GitHub import failure for `https://github.com/kurogusaki/Musimon` before starting other features. The token was replaced and must stay private: do not ask me to paste it, print it, or log it. Ask me for the exact dashboard error text and roughly how long it waited if needed. Determine which GitHub API request fails, make the smallest safe fix, add a focused regression test, and preserve the current database and CV versions. Then report what you found and stop for my review.

When resuming, provide the next AI with the exact error text shown by the dashboard (with any secrets removed), the approximate wait time, and whether the fine-grained token includes `kurogusaki/Musimon` with read access to repository metadata and contents. Never provide the token itself.
