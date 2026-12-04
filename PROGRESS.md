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

## Phase 4: CV engine (complete 2026-12-04)

Built:
- [x] `server/services/fitScore.js`: explainable fit score (keywords, stack, contribution, results, material) for Software Engineering or Cybersecurity emphasis, swap proposal with margin, Cybersecurity-gap detection and bonus.
- [x] `server/services/factCheck.js`: checks numbers and technology terms in a bullet against README, commits, repository languages/file paths, and your answers; returns evidence or flags the claim.
- [x] `server/services/diff.js`, models `Proposal` and `CvVersion`, `server/data/baseCv.js` (the 4 current CV projects).
- [x] `server/routes/cv.js` (mounted at `/api/cv`; base, proposals, version restore, and PDF download) and the `/cv` page (scores, fit checks, approvals, compact added/removed history, confirmed restore, and PDF download).
- [x] Full master CV profile, education, skills, languages, and detailed project bullets in the PDF; personal details are stored in the ignored local `data/cv-profile.json`.
- [x] Privacy-filtered CV rewrite preview, monthly usage guard, fact-check results, explicit reviewed save/versioning, and side-by-side current bullets/PDF preview.
- [x] Fact-checks include evidence from repository languages and file paths as well as README, commits, and contribution answers.
- [x] Full automated suite: 42 tests passing (including fit scoring, fact checking, CV API/PDF, LinkedIn API/privacy, and existing application behavior).

## Phase 5: LinkedIn drafts (partly built 2026-12-04)

Built:
- [x] Persistent `LinkedInDraft` model and `/api/posts` list, exact-input preview, guarded generation/regeneration, editable draft save, and media checklist APIs.
- [x] Generation previews respect project AI-context selections, show tone/language/feedback, require a matching preview fingerprint before a provider call, and use monthly usage accounting.
- [x] API tests cover privacy, preview/generation boundaries, regeneration history, editable checklist persistence, and monthly limits.

Still to do in Phase 5:
- [ ] Replace the Posts page placeholder with project selection, explicit privacy preview, editable post preview, tone/feedback controls, media checklist, and draft history UI.
- [ ] Browser-check the complete drafting flow against a configured provider and MongoDB.

## Remaining phases

- [ ] **Phase 6: Review queue actions.** Approve/Edit/Reject with Undo, keyboard shortcuts, Ctrl+K command palette.
- [ ] **Phase 7: Onboarding and settings.** First-run wizard, editable settings, API key setup screen.
- [ ] **Phase 8: Publisher adapter.** Typefully or Metricool, dry-run first, connected last.
- [ ] **Phase 9: Polish.** Accessibility and responsive passes, error messages, README, start-up shortcut.

## Copilot skills

- [x] `.github/skills/ui-theme/SKILL.md`: glass theme, responsive layout, accessibility, and UI verification guidance.
- [x] `.github/skills/backend-patterns/SKILL.md`: API, persistence, privacy, LLM usage, and test guidance.

## Stop/resume note

MongoDB and provider credentials are intentionally not created or committed.

Work stopped here on 2026-12-04: Phase 4 is complete, and the Phase 5 LinkedIn draft API/model/tests are implemented. The Posts page UI is still a placeholder; its implementation was blocked by a runtime write-permission denial. The 42-test suite and production build passed. Changes are local, uncommitted, and have not been pushed. Resume by completing the Posts UI, validating it, then committing and pushing Phases 4–5.
