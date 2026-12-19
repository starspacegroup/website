# Layout and readability test

`tests/e2e/layout.spec.ts` renders every public page in a headless browser at seven widths
(320, 375, 768, 900, 1024, 1280, 1440 px), in light and dark, and fails on:

- **overflow**: the page scrolls sideways
- **overlap**: two pieces of text share space (compared line by line)
- **clipped**: text is cut off by its own box with no ellipsis
- **padding**: text sits under 4 px from the edge of the filled or bordered box that holds it
- **contrast**: text is under WCAG AA (4.5:1, or 3:1 for large text) on what is behind it

The audit itself is `tests/helpers/layout-audit.ts`. It runs inside the page.

Run it: `bun run test:e2e` (all E2E), or `bunx playwright test tests/e2e/layout.spec.ts`.
It is headless, so nothing opens on a screen. If Playwright's own browser is not installed,
point it at one you have: `PW_CHROMIUM_PATH=/path/to/chrome-headless-shell`.

## Adding a page

Add its path to `ROUTES` in the spec. A page that redirects or errors is skipped, not failed.

## Known limits

Text over a gradient or an image has no single background colour, so contrast skips it.
Visually hidden content (`sr-only`) is ignored. Disabled controls are exempt, as in WCAG.
Tap-target size is not checked. If a finding is a false positive, fix the audit, not the
page; if it is real but cannot be fixed yet, add a pattern to `KNOWN` in the spec with a
dated reason, so a new finding still fails.

## Why it exists

The Tide app drew its RAM pill over its tabs in a narrow window (2026-12-19). A test that
renders at many widths and checks for collisions catches that class of bug before anyone sees it.
