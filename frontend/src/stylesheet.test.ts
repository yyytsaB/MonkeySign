import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The production build's CSS minifier keeps only one of `transform` and the individual `translate` / `rotate` /
// `scale` properties when a rule sets both: the VS badge lost its centring that way, in the hosted build only
// (user review, Dec 1). Each rule moves an element with one or the other, never both.
const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('styles.css', () => {
  it('never sets transform and an individual translate, rotate or scale in the same rule', () => {
    const mixed = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .map(([, selector, body]) => ({ selector: selector.trim(), props: new Set([...body.matchAll(/(?:^|;)\s*(transform|translate|rotate|scale)\s*:/g)].map((m) => m[1])) }))
      .filter(({ selector, props }) => !/^(from|to|[\d.]+%)/.test(selector) && props.has('transform') && props.size > 1)
      .map(({ selector }) => selector);
    expect(mixed).toEqual([]);
  });
});
