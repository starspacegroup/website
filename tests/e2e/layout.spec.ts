import { expect, test } from '@playwright/test';
import { auditLayout, type Finding } from '../helpers/layout-audit';

/**
 * Layout and readability gate. Every public page, five window widths, light and dark:
 * no sideways scroll, no text over text, no clipped text, text keeps room inside its box,
 * and text reads (WCAG AA). Headless, like every Playwright run: nothing opens on a screen.
 *
 * Born from the Tide header bug (2026-12-19), where controls were drawn over the tabs at
 * a narrow width. David's rule: every app gets a test like this, NebulaKit first.
 *
 * A page that redirects (sign-in) or errors is skipped, not failed: this test judges
 * layout, other tests judge routing. Add a route to ROUTES when a new public page ships.
 */
const ROUTES = [
	'/',
	'/guide',
	'/contact',
	'/privacy',
	'/terms',
	'/projects',
	'/projects/submit',
	'/stats'
];
const WIDTHS = [320, 375, 768, 900, 1024, 1280, 1440];
const THEMES = ['light', 'dark'] as const;
const MIN_PAD = 4;

/** Findings already known and tracked in tasks/layout-findings.md; the test fails on anything new. */
const KNOWN: RegExp[] = [];

for (const theme of THEMES) {
	test.describe(`layout · ${theme}`, () => {
		test.use({ colorScheme: theme });

		for (const route of ROUTES) {
			test(`${route}`, async ({ page }) => {
				await page.addInitScript((t) => {
					try {
						localStorage.setItem('theme-preference', t);
					} catch {
						/* storage blocked: the colour-scheme emulation still applies */
					}
				}, theme);

				const failures: string[] = [];
				for (const width of WIDTHS) {
					await page.setViewportSize({ width, height: 900 });
					const res = await page.goto(route, { waitUntil: 'networkidle' });
					const landed = new URL(page.url()).pathname;
					if (!res || res.status() >= 400 || landed !== route) {
						test.info().annotations.push({
							type: 'skipped',
							description: `${route} at ${width}px: ${res?.status() ?? 'no response'}, landed on ${landed}`
						});
						break;
					}
					// the theme store sets data-theme after hydration; wait for it to settle
					await page
						.waitForFunction(
							(t) => document.documentElement.getAttribute('data-theme') === t,
							theme,
							{ timeout: 5000 }
						)
						.catch(() => {});
					await page.waitForTimeout(250);

					const found: Finding[] = await page.evaluate(auditLayout, { minPad: MIN_PAD });
					for (const f of found) {
						const line = `${width}px ${f.kind} ${f.where}: ${f.detail}`;
						if (!KNOWN.some((k) => k.test(line))) failures.push(line);
					}
				}
				expect(failures, failures.slice(0, 400).join('\n')).toEqual([]);
			});
		}
	});
}
