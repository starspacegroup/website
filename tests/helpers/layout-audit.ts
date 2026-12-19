/**
 * Layout audit: runs inside the page (page.evaluate) and reports what a person would see
 * as a layout bug. Self-contained on purpose, because Playwright serialises the function.
 *
 * Findings, each with a selector and the text involved:
 *  - overflow   the page scrolls sideways
 *  - overlap    two pieces of text share space
 *  - clipped    text is cut off by its own box (no ellipsis)
 *  - padding    text sits closer than `minPad` px to the edge of the box that holds it
 *  - contrast   text is under WCAG AA (4.5:1, or 3:1 for large text) on what is behind it
 *
 * Known limits, stated so nobody trusts it further than it goes: text over a gradient or an
 * image has no single background colour, so contrast skips it; text hidden by scrolling is
 * not checked; disabled controls are exempt, as WCAG exempts them.
 */
export type Finding = { kind: string; where: string; detail: string };

export function auditLayout(opts: { minPad: number }): Finding[] {
	const out: Finding[] = [];
	const { minPad } = opts;
	const doc = document.documentElement;

	const sel = (el: Element): string => {
		const id = (el as HTMLElement).id ? `#${(el as HTMLElement).id}` : '';
		const cls =
			typeof (el as HTMLElement).className === 'string' && (el as HTMLElement).className.trim()
				? '.' + (el as HTMLElement).className.trim().split(/\s+/).slice(0, 2).join('.')
				: '';
		return `${el.tagName.toLowerCase()}${id}${cls}`;
	};

	// ---- colour helpers: let the browser normalise any CSS colour (oklch, color-mix, hsl) ----
	const cv = document.createElement('canvas');
	cv.width = cv.height = 1;
	const g = cv.getContext('2d', { willReadFrequently: true })!;
	const toRGBA = (css: string): [number, number, number, number] => {
		g.clearRect(0, 0, 1, 1);
		g.fillStyle = '#000';
		g.fillStyle = css;
		g.fillRect(0, 0, 1, 1);
		const d = g.getImageData(0, 0, 1, 1).data;
		return [d[0], d[1], d[2], d[3] / 255];
	};
	const over = (top: number[], bot: number[]): [number, number, number, number] => {
		const a = top[3] + bot[3] * (1 - top[3]);
		if (a === 0) return [0, 0, 0, 0];
		return [0, 1, 2]
			.map((i) => (top[i] * top[3] + bot[i] * bot[3] * (1 - top[3])) / a)
			.concat(a) as [number, number, number, number];
	};
	const lum = (c: number[]) => {
		const f = (v: number) => {
			v /= 255;
			return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
		};
		return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
	};
	const ratio = (a: number[], b: number[]) => {
		const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
		return (hi + 0.05) / (lo + 0.05);
	};

	// ---- visibility ----
	const rendered = (el: Element): boolean => {
		for (let e: Element | null = el; e; e = e.parentElement) {
			const cs = getComputedStyle(e);
			if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse')
				return false;
			if (parseFloat(cs.opacity) === 0) return false;
			if (e.getAttribute('aria-hidden') === 'true' && !(e as HTMLElement).closest('[role=dialog]'))
				return false;
		}
		return true;
	};
	/** Clipped away by an ancestor's overflow (scroll containers, sr-only, collapsed menus). */
	const clippedAway = (el: Element, r: DOMRect): boolean => {
		// visually-hidden containers (sr-only tables, skip links): a 1px box with overflowing children
		for (let p: Element | null = el; p; p = p.parentElement) {
			const pr = p.getBoundingClientRect();
			const ps = getComputedStyle(p);
			if (pr.width <= 1.5 && pr.height <= 1.5 && ps.position === 'absolute') return true;
			if (ps.position === 'absolute' && (ps.clip !== 'auto' || /inset\(\s*50%/.test(ps.clipPath))) return true;
			if (typeof (p as HTMLElement).className === 'string' && /\b(sr-only|visually-hidden)\b/.test((p as HTMLElement).className))
				return true;
		}
		for (let p = el.parentElement; p; p = p.parentElement) {
			const cs = getComputedStyle(p);
			if (/(hidden|clip|auto|scroll)/.test(cs.overflowX + cs.overflowY)) {
				const pr = p.getBoundingClientRect();
				if (
					r.right <= pr.left + 1 ||
					r.left >= pr.right - 1 ||
					r.bottom <= pr.top + 1 ||
					r.top >= pr.bottom - 1
				)
					return true;
				if (pr.width <= 1 || pr.height <= 1) return true; // visually-hidden
			}
		}
		return false;
	};

	// ---- 1. sideways scroll ----
	if (doc.scrollWidth > window.innerWidth + 1) {
		out.push({
			kind: 'overflow',
			where: 'html',
			detail: `page is ${doc.scrollWidth}px wide in a ${window.innerWidth}px window`
		});
	}

	// ---- collect visible text runs ----
	type Run = { el: Element; text: string; r: DOMRect; lines: DOMRect[] };
	const runs: Run[] = [];
	const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	for (let n = walker.nextNode(); n; n = walker.nextNode()) {
		const text = (n.nodeValue || '').replace(/\s+/g, ' ').trim();
		const el = n.parentElement;
		if (!text || !el) continue;
		if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|OPTION)$/.test(el.tagName)) continue;
		if (!rendered(el)) continue;
		const range = document.createRange();
		range.selectNodeContents(n);
		const rects = [...range.getClientRects()].filter((q) => q.width > 1 && q.height > 1);
		if (!rects.length) continue;
		const r = range.getBoundingClientRect();
		if (clippedAway(el, r)) continue;
		runs.push({ el, text, r, lines: rects });
	}

	// ---- 2. text over text ----
	// Compare line by line (getClientRects), never the loose bounding box of a wrapped
	// paragraph: a link in the middle of a sentence sits inside that box without touching text.
	const shared = (a: DOMRect, b: DOMRect) => {
		const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
		const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
		if (w <= 3 || h <= 4) return false;
		return (w * h) / Math.min(a.width * a.height, b.width * b.height) > 0.2;
	};
	for (let i = 0; i < runs.length; i++) {
		for (let j = i + 1; j < runs.length; j++) {
			if (runs[i].el === runs[j].el) continue;
			// reject cheaply on the loose boxes first
			const A = runs[i].r;
			const B = runs[j].r;
			if (A.right <= B.left || B.right <= A.left || A.bottom <= B.top || B.bottom <= A.top) continue;
			if (runs[i].lines.some((a) => runs[j].lines.some((b) => shared(a, b)))) {
				out.push({
					kind: 'overlap',
					where: `${sel(runs[i].el)} / ${sel(runs[j].el)}`,
					detail: `"${runs[i].text.slice(0, 40)}" over "${runs[j].text.slice(0, 40)}"`
				});
			}
		}
	}

	// ---- 3. clipped text ----
	const seenClip = new Set<Element>();
	for (const { el, text } of runs) {
		const h = el as HTMLElement;
		const cs = getComputedStyle(h);
		if (seenClip.has(h) || !/(hidden|clip)/.test(cs.overflowX)) continue;
		seenClip.add(h);
		if (h.scrollWidth > h.clientWidth + 1 && cs.textOverflow !== 'ellipsis') {
			out.push({ kind: 'clipped', where: sel(h), detail: `"${text.slice(0, 50)}" is cut off` });
		}
	}

	// ---- 4. padding: text close to the edge of a box that has a fill or a border ----
	const seenPad = new Set<Element>();
	for (const { el, text, r } of runs) {
		// nearest ancestor (or self) that draws a box
		let box: Element | null = el;
		while (box && box !== document.body) {
			const cs = getComputedStyle(box);
			const fill = toRGBA(cs.backgroundColor)[3] > 0.05;
			const border =
				parseFloat(cs.borderLeftWidth) > 0 &&
				cs.borderLeftStyle !== 'none' &&
				toRGBA(cs.borderLeftColor)[3] > 0.05;
			if (fill || border) break;
			box = box.parentElement;
		}
		if (!box || box === document.body || seenPad.has(box)) continue;
		const bs = getComputedStyle(box);
		if (/(inline)$/.test(bs.display) && box === el) continue; // bare inline highlight (e.g. <mark>)
		const br = box.getBoundingClientRect();
		if (br.width < 24 || br.height < 16) continue;
		// text wider than its box is the "clipped"/"overflow" case, reported elsewhere
		const left = r.left - br.left;
		const right = br.right - r.right;
		if (left < -1 || right < -1) continue;
		// only boxes that wrap a single run get a verdict: a card with many runs is judged run by run
		if (left < minPad - 0.5 || right < minPad - 0.5) {
			seenPad.add(box);
			out.push({
				kind: 'padding',
				where: sel(box),
				detail: `"${text.slice(0, 40)}" is ${Math.round(Math.min(left, right))}px from the edge (min ${minPad})`
			});
		}
	}

	// ---- 5. contrast ----
	const seenContrast = new Set<string>();
	for (const { el, text } of runs) {
		const h = el as HTMLElement;
		if ((h as HTMLButtonElement).disabled || h.closest('[disabled],[aria-disabled=true]')) continue;
		const cs = getComputedStyle(h);
		// background: give up on images/gradients that sit in front of the first opaque layer
		let unknown = false;
		const chain: Element[] = [];
		for (let e: Element | null = h; e; e = e.parentElement) chain.push(e);
		for (const e of chain) {
			const s = getComputedStyle(e);
			if (s.backgroundImage && s.backgroundImage !== 'none') {
				unknown = true;
				break;
			}
			if (toRGBA(s.backgroundColor)[3] >= 0.999) break; // opaque: nothing behind it shows
		}
		if (unknown) continue;
		// composite from the outermost layer inward
		let base: [number, number, number, number] = [255, 255, 255, 1]; // canvas default
		const cs0 = getComputedStyle(document.documentElement);
		const rootBg = toRGBA(cs0.backgroundColor);
		if (rootBg[3] > 0) base = over(rootBg, base);
		const bodyBg = toRGBA(getComputedStyle(document.body).backgroundColor);
		if (bodyBg[3] > 0) base = over(bodyBg, base);
		let acc = base;
		for (const e of chain.slice().reverse()) {
			if (e === document.documentElement || e === document.body) continue;
			const c = toRGBA(getComputedStyle(e).backgroundColor);
			if (c[3] > 0) acc = over(c, acc);
		}
		let opacity = 1;
		for (const e of chain) opacity *= parseFloat(getComputedStyle(e).opacity);
		const fg0 = toRGBA(cs.color);
		const fg = over([fg0[0], fg0[1], fg0[2], fg0[3] * opacity], acc);
		const px = parseFloat(cs.fontSize);
		const bold = parseInt(cs.fontWeight, 10) >= 700;
		const large = px >= 24 || (px >= 18.66 && bold);
		const need = large ? 3 : 4.5;
		const got = ratio(fg, acc);
		if (got + 0.005 < need) {
			const key = `${sel(h)}|${cs.color}|${acc.join(',')}`;
			if (seenContrast.has(key)) continue;
			seenContrast.add(key);
			out.push({
				kind: 'contrast',
				where: sel(h),
				detail: `"${text.slice(0, 40)}" ${got.toFixed(2)}:1 (needs ${need}:1) ${cs.color} on rgb(${acc
					.slice(0, 3)
					.map(Math.round)
					.join(',')})`
			});
		}
	}

	return out;
}
