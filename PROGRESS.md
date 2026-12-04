# Progress

Last updated: 2026-12-04

## Phase 1: Scaffold (code complete)

- [x] Windows and repository setup
- [x] Express + React project scaffold
- [x] MongoDB Atlas/local connection support
- [x] OpenAI-compatible provider adapter (retry/backoff on 429)
- [x] Privacy payload preview
- [x] Monthly usage guard
- [x] Automated tests: 10 passed (as of the last run before the Phase 2 redo)
- [x] API health and secret-safety smoke check

Open items:
- [ ] Verify `OPENAI_API_KEY` is the exact variable name in `.env` (status endpoint reported it unset)
- [ ] Ask the key owner to set an account-level spending cap
- [ ] Verify the model name in `config.yaml` against OpenAI's current model list
- [ ] Run the real OpenAI test call (`POST /api/llm/test`)

## Phase 2: Design system (redone, 2026-12-04)

Why: the first theme (red-primary, rounded) and the first Pip (looked like a chicken) were rejected, and the single page was split into one page per feature.

Changes:
- [x] Theme replaced with **Brutalism**: monospace type, grayscale palette, one yellow accent, 3px hard borders, zero radius, hard offset shadows, default-style buttons. Light and dark modes kept.
- [x] **Pip redesigned**: side-profile parrot built from hard-edged polygons: hooked beak, swept crest, long tail, two-tone wing, perched on a bar. Chicken cues removed (comb crest, short round beak, egg body).
- [x] Pip states kept: idle (dozing, eyelid), reading_repo (magnifier), thinking, payload_preview, needs_correction, fact_check_warning (alert block), celebrating, error, offline. Every state also shows a text message.
- [x] **Multi-page routing** with `react-router-dom`: `/` queue, `/projects`, `/cv`, `/posts`, `/settings`, `/admin`, 404.
- [x] **Admin page** (`/admin`): API, database, LLM provider, GitHub token and monthly usage status, Pip state previewer, toast preview. Secrets are never shown.
- [x] **Settings page** (`/settings`): theme switch and read-only targets from `config.yaml`.
- [x] Shared `EmptyState`, `StatusCard`, `Toast` components and a `useStatus` hook.
- [x] Reduced-motion support, skip link, visible focus states.
- [ ] Not yet run here: `npm install` in `client/` (new dependency `react-router-dom`), `npm run build`, and a visual check in the browser.
- [ ] Visual approval of the Brutalist theme and the new Pip.

Files touched: `client/package.json`, `client/index.html`, `client/src/main.jsx`, `client/src/App.jsx`, `client/src/styles.css`, `client/src/useStatus.js`, `client/src/components/*` (Mascot rewritten, EmptyState added), `client/src/pages/*` (new).

## Remaining phases

- [ ] **Phase 3: Projects.** GitHub reader, add-project flow, contribution form, Finalize stepper with SSE progress, "Pip repeats back", privacy preview panel.
- [ ] **Phase 4: CV engine.** Master CV and PDF compile on Windows, fit scoring, swap proposals, rewrite, fact check, versions and diffs, side-by-side view, SE/Cyber switch, cybersecurity-gap flag.
- [ ] **Phase 5: LinkedIn drafts.** Generator, media checklist, post preview, regenerate with feedback, tone control, draft history.
- [ ] **Phase 6: Review queue actions.** Approve/Edit/Reject with Undo, keyboard shortcuts, Ctrl+K command palette.
- [ ] **Phase 7: Onboarding and settings.** First-run wizard, editable settings, API key setup screen.
- [ ] **Phase 8: Publisher adapter.** Typefully or Metricool, dry-run first, connected last.
- [ ] **Phase 9: Polish.** Accessibility and responsive passes, error messages, README, start-up shortcut.

Phase 3 starts only after visual approval of Phase 2.

## Stop/resume note

MongoDB and provider credentials are intentionally not created or committed.
