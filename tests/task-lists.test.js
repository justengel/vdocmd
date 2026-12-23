import { describe, it, expect } from 'vitest';
import { render, fmt } from '../src/index.js';

describe('markdown task lists', () => {
  it('renders [ ] and [x] as decorative checks, not inputs', () => {
    const html = render('- [ ] Milk\n- [x] Eggs\n- Plain\n').html;
    expect(html).toMatch(/<li class="vd-task" data-checked="false">/);
    expect(html).toMatch(/<span class="vd-check" data-checked="false"/);
    expect(html).toMatch(/data-checked="true"/);
    expect(html).toContain('Milk');
    expect(html).toContain('Eggs');
    expect(html).not.toMatch(/<input/i);
    expect(html).toMatch(/<li>Plain<\/li>/);
  });
  it('renders a table cell that is only [ ] as a decorative check', () => {
    const html = render('| Day |\n|---|\n| [ ] |\n| [x] |\n').html;
    expect(html).toMatch(/vd-check-cell/);
    expect(html).not.toMatch(/<input/i);
  });
  it('fmt leaves task lists unchanged', () => {
    const src = '- [ ] Milk\n- [x] Eggs\n';
    expect(fmt(src)).toBe(src);
  });
});
