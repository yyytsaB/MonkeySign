// Page measurements for the accessibility checks (M5): interactive target sizes and text contrast, both computed
// from what the browser renders (getComputedStyle / getBoundingClientRect). No dependency.
import type { Page } from '@playwright/test';

export interface TargetFailure {
  target: string;
  width: number;
  height: number;
}
export interface ContrastFailure {
  element: string;
  fg: string;
  bg: string;
  ratio: number;
  needed: number;
}

/**
 * Interactive targets under `min` px. A checkbox or radio is measured by its label (the clickable area), not the
 * small box. Inline links inside a sentence are exempt (WCAG 2.5.8 inline exception) and are listed in `skipped`.
 */
export const smallTargets = (page: Page, min = 44) =>
  page.evaluate((limit) => {
    const describe = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40)}"`;
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };
    const failures: { target: string; width: number; height: number }[] = [];
    const skipped: string[] = [];
    const selector = 'button, [role="button"], a[href], summary, select, textarea, input:not([type="hidden"]), [tabindex]:not([tabindex="-1"])';
    for (const el of Array.from(document.querySelectorAll(selector))) {
      if (!visible(el)) continue;
      let box: Element = el;
      if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
        box = el.closest('label') ?? (el.id ? document.querySelector(`label[for="${el.id}"]`) : null) ?? el;
      }
      if (el instanceof HTMLAnchorElement && el.closest('p, li')?.textContent?.trim() !== el.textContent?.trim()) {
        skipped.push(describe(el));
        continue;
      }
      const r = box.getBoundingClientRect();
      if (r.height < limit - 0.5 || r.width < limit - 0.5) failures.push({ target: describe(box), width: Math.round(r.width), height: Math.round(r.height) });
    }
    return { failures, skipped };
  }, min);

/**
 * Text whose colour against its effective background is below the WCAG ratio: `normal` for ordinary text,
 * `large` for large text (24 px, or 18.66 px bold). Disabled controls are exempt and listed in `disabled`.
 * The background is found by walking up to the first non-transparent one (white if none); text over images,
 * video or canvas is not measurable this way and is listed in `unmeasured`.
 */
export const lowContrast = (page: Page, normal: number, large: number) =>
  page.evaluate(
    ([needNormal, needLarge]) => {
      const parse = (c: string): [number, number, number, number] => {
        const m = /rgba?\(([^)]+)\)/.exec(c);
        if (!m) return [0, 0, 0, 0];
        const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
        return [r, g, b, a];
      };
      const over = (top: number[], under: number[]): [number, number, number] => [
        top[0] * top[3] + under[0] * (1 - top[3]),
        top[1] * top[3] + under[1] * (1 - top[3]),
        top[2] * top[3] + under[2] * (1 - top[3]),
      ];
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const effectiveBackground = (el: Element): { color: [number, number, number]; image: boolean } => {
        const layers: number[][] = [];
        let image = false;
        for (let n: Element | null = el; n; n = n.parentElement) {
          const s = getComputedStyle(n);
          if (s.backgroundImage !== 'none') image = true;
          const c = parse(s.backgroundColor);
          if (c[3] > 0) {
            layers.push(c);
            if (c[3] === 1) break;
          }
        }
        let color: [number, number, number] = [255, 255, 255];
        for (const layer of layers.reverse()) color = over(layer, color);
        return { color, image };
      };
      const describe = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''} "${(el.textContent ?? '').trim().slice(0, 40)}"`;
      const failures: { element: string; fg: string; bg: string; ratio: number; needed: number }[] = [];
      const disabled: string[] = [];
      const unmeasured: string[] = [];
      const seen = new Set<Element>();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const el = node.parentElement;
        if (!el || seen.has(el) || !(node.textContent ?? '').trim()) continue;
        seen.add(el);
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) continue;
        if (el.closest('script, style, noscript')) continue;
        if (el.closest(':disabled')) {
          disabled.push(describe(el));
          continue;
        }
        const bg = effectiveBackground(el);
        if (bg.image || el.closest('video, canvas')) {
          unmeasured.push(describe(el));
          continue;
        }
        const fgRaw = parse(s.color);
        const fg = over(fgRaw, bg.color);
        const size = parseFloat(s.fontSize);
        const bold = Number(s.fontWeight) >= 700;
        const isLarge = size >= 24 || (bold && size >= 18.66);
        const [hi, lo] = [lum(fg), lum(bg.color)].sort((a, b) => b - a);
        const ratio = (hi + 0.05) / (lo + 0.05);
        const needed = isLarge ? needLarge : needNormal;
        if (ratio < needed) {
          failures.push({ element: describe(el), fg: s.color, bg: `rgb(${bg.color.map(Math.round).join(', ')})`, ratio: Math.round(ratio * 100) / 100, needed });
        }
      }
      return { failures, disabled, unmeasured };
    },
    [normal, large] as const,
  );
