---
name: ui-theme
description: Keep new or changed Career Showcase Assistant UI consistent with its glassmorphism theme, existing React patterns, accessibility, and responsive behavior.
---

# UI theme and component guidance

Use this skill whenever adding, restyling, or reviewing a page or component in `client/`.

## Match the existing interface

- Read the surrounding page/component and `client/src/styles.css` before editing. Reuse its layout patterns, CSS variables, buttons, panels, and shared components.
- The app uses translucent glass panels over a violet/cyan/pink gradient, rounded surfaces, soft shadows, and pill-shaped controls. Preserve that visual language; do not introduce a second design system or unrelated colors.
- Use theme variables such as `--ink`, `--mid`, `--accent`, `--accent2`, `--glass`, `--glass-strong`, `--glass-line`, `--bad`, and `--warn`. Check both light and dark themes.
- Keep styles scoped to the feature where practical. Avoid broad selectors or one-off inline styles when a reusable class is clearer.

## Behavior and accessibility

- Prefer existing semantic HTML and controls (`button`, `label`, `details`, `summary`, `fieldset`, and `aria-live`) over clickable generic elements.
- Every input needs a connected label; every icon-only action needs an accessible name; keyboard focus must remain visible.
- Expose loading, disabled, empty, success, and error states. Do not silently hide request failures.
- Keep open/close interactions reversible and do not discard unsaved text without an explicit confirmation.
- Review the layout at narrow widths; flex/grid content must wrap and long user-provided strings must not overflow.
- Match existing React conventions and request helpers. Keep user-generated text escaped by React; do not inject HTML.

## Verification

- Run the smallest relevant test and `npm run build`.
- Check `git diff --check`.
- If browser tooling is available, inspect the changed page in both themes and at a narrow viewport.
