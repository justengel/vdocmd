// The optional hidden first line <!-- vdocmd: URL --> (Justin's decision, Dec 15, 2026).
import { describe, it, expect } from 'vitest';
import { lint, render, fmt, scan } from '../src/index.js';
import { GUIDE_URL } from '../src/site.js';

const H = '<!-- vdocmd: ' + GUIDE_URL + ' -->';

describe('hidden header <!-- vdocmd: URL -->', () => {
  it('is metadata on line 1: never rendered, no warning, kept by fmt', () => {
    const src = H + '\n# Hi\n\nText.\n';
    expect(scan(src).header).toEqual({ line: 1, value: GUIDE_URL });
    expect(lint(src)).toEqual([]);
    expect(render(src).html).not.toMatch(/vdocmd:|&lt;!--|<!--/);
    expect(fmt(src).startsWith(H + '\n\n# Hi')).toBe(true);
    const withFm = H + '\n---\ntheme: slate\n---\n\n# Hi\n';
    expect(lint(withFm)).toEqual([]);
    expect(render(withFm).html).not.toMatch(/theme: slate|vdocmd:/);
    const blanky = '\n' + H + '\n\n---\ntheme: playful\nprint:\n  margins: narrow\n---\n\n# Hi\n';
    expect(render(blanky).theme).toBe('playful');
    expect(render(blanky).print.margins).toBe('narrow');
    expect(render(blanky).html).not.toMatch(/theme: playful|vdocmd:/);
  });
  it('warns W220 when front matter appears after other content', () => {
    const src = '# Hi\n\n---\ntheme: playful\n---\n\nText.\n';
    expect(render(src).theme).toBe(null);
    expect(lint(src).map((w) => w.code)).toContain('W220');
  });
  it('only the exact form on line 1 is read; anything else stays escaped HTML (W501)', () => {
    for (const bad of ['<!-- vdocmd: x"><script>alert(1)<\/script> -->', '<!--vdocmd: x-->', '<!-- VDOCMD: x -->', '<!-- vdocmd: a b -->', '<!-- other -->']) {
      const r = render(bad + '\n\n# Hi\n');
      expect(r.html, bad).not.toMatch(/<script|<!--/);
      expect(r.html, bad).toContain('&lt;!--');
      expect(lint(bad + '\n\n# Hi\n').map((w) => w.code), bad).toEqual(['W501']);
    }
    expect(render('# Hi\n' + H + '\n').html).toContain('&lt;!-- vdocmd:');
  });
});
