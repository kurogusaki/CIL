---
name: backend-patterns
description: Keep Career Showcase Assistant APIs, persistence, LLM integrations, privacy controls, and error handling consistent with existing backend patterns.
---

# Backend and API guidance

Use this skill whenever adding or changing server routes, models, services, LLM calls, or tests.

## Existing architecture

- Read the relevant route, service, model, and test before implementing. Preserve the existing Express 5, ES module, Mongoose, and dependency-injection patterns.
- Put domain logic in a focused `server/services/` module when it is reusable; put persistence shapes in `server/models/`; mount routers in `server/app.js`.
- Inject models and external effects (`chat`, GitHub readers, providers) so behavior can be tested without MongoDB or network access.
- Validate request bodies and identifiers at the route boundary. Return explicit, stable error codes and useful status codes; do not swallow unexpected errors.

## AI, privacy, and usage

- Every new provider call must use the configured `callChat`/`getProviderConfig` path and reserve monthly usage through `UsageGuard` before sending.
- Build provider payloads with `buildPrivacyPayload`; respect the user's per-project `aiContext` choices and existing truncation limits. Never send source files, credentials, or unrelated profile data.
- For new generation flows, expose the exact user data/prompt to the user before the separate, explicit generation action. Do not call a provider while rendering a preview.
- Count returned token usage with `addTokens`. Surface provider errors; never return a success-shaped fallback for malformed model output.
- Treat repository content and model output as untrusted. Parse and validate structured output, bound text lengths, and fact-check claims where the feature supports it.

## Persistence and tests

- Persist user-visible drafts and approved CV changes using the established Mongoose models. Keep generation separate from user approval/application.
- Add focused tests for validation, privacy filtering, usage-limit blocking, provider failure/malformed output, persistence, and successful flows.
- Prefer injected in-memory fakes in route tests. Do not require live credentials, MongoDB, or external network access for tests.
- Run `npm test`, `npm run build` when UI changes are included, and `git diff --check`.
