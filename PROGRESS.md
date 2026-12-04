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

## Phase 2: Design system (third pass, 2026-12-04)

History: red/rounded theme and illustrated mascots rejected, then Brutalist theme and geometric mascots rejected. Page split and admin page kept (approved).

- [x] Theme replaced with **Glassmorphism**: frosted translucent panels with backdrop blur, soft shadows, violet/cyan/pink neon tints over a blurred gradient background, pill buttons. Light and dark modes. Solid fallback where `backdrop-filter` is unsupported.
- [x] Mascot and its state controls removed from the interface.
- [x] Multi-page routing kept: `/`, `/projects`, `/cv`, `/posts`, `/settings`, `/admin`, 404.
- [x] `/admin` now renders the password-protected `AdminPage` (matches the server's admin auth). The old `pages/Admin.jsx` status page and `useStatus.js` called routes that now return 401/404; `useStatus.js` is unused and can be deleted.
- [x] `/settings` provides an editor for the local `config.yaml`.
- [ ] Visual approval of the glass theme.

## Phase 3: Projects (UI wired 2026-12-04)

- [x] Server: GitHub reader, project model, contribution validation, AI-context preview, SSE events, finalize pipeline (existing tests).
- [x] `/projects` now renders `ProjectsPage` (add, review, contribution form, editable AI suggestions, tags, outputs, privacy preview, and finalization progress).
- Note: the finalize pipeline is still a placeholder: it validates and saves, and sends nothing to an LLM.
- [ ] Browser check of the full flow against a real repo.

## Phase 4: CV engine (partly built 2026-12-04)

Built:
- [x] `server/services/fitScore.js`: explainable fit score (keywords, stack, contribution, results, material) for Software Engineering or Cybersecurity emphasis, swap proposal with margin, Cybersecurity-gap detection and bonus.
- [x] `server/services/factCheck.js`: checks numbers and technology terms in a bullet against README, commits and your answers; returns evidence or flags the claim.
- [x] `server/services/diff.js`, models `Proposal` and `CvVersion`, `server/data/baseCv.js` (the 4 current CV projects).
- [x] `server/routes/cv.js` (`/api/cv/base`, `/proposals`, `/proposals/:id/decision`, `/versions`) and the `/cv` page (emphasis switch, scores with reasons, gap notice, check fit, approve/reject, version history with diffs).
- [x] Tests: 10 new, passing (fit score, fact check, diff).

Still to do in Phase 4:
- [ ] Mount the router in `server/app.js`: `import { createCvRouter } from "./routes/cv.js";` and `app.use("/api/cv", createCvRouter());` before the `/api/events` route.
- [ ] Master CV: needs the LaTeX source in `data/base_cv/`, then PDF compile on Windows (MiKTeX or Tectonic) and an HTML-to-PDF fallback.
- [ ] LLM rewrite of the CV entry (privacy preview and usage guard first), then run `factCheck` on every bullet.
- [ ] Fact-check view in the UI, side-by-side diff with PDF preview, and Software Engineering vs Cybersecurity content switch.
- [ ] Tests for the cv routes (needs `npm install`).

## Remaining phases

- [ ] **Phase 5: LinkedIn drafts.** Generator, media checklist, post preview, regenerate with feedback, tone control, draft history.
- [ ] **Phase 6: Review queue actions.** Approve/Edit/Reject with Undo, keyboard shortcuts, Ctrl+K command palette.
- [ ] **Phase 7: Onboarding and settings.** First-run wizard, editable settings, API key setup screen.
- [ ] **Phase 8: Publisher adapter.** Typefully or Metricool, dry-run first, connected last.
- [ ] **Phase 9: Polish.** Accessibility and responsive passes, error messages, README, start-up shortcut.

## Stop/resume note

MongoDB and provider credentials are intentionally not created or committed.
