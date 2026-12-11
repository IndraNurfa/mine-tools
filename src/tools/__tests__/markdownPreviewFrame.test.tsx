import { describe, expect, it } from 'vitest';
import { PreviewFrame } from '../markdown/MarkdownTool.tsx';

// No DOM environment is available, so the remount guarantee is tested at the
// React element level: React replaces (not updates) a child whose key changed.
describe('PreviewFrame', () => {
  it('uses a new element key for every document, so each is a fresh iframe', () => {
    const a = PreviewFrame({ srcDoc: '<p>a</p>' });
    const b = PreviewFrame({ srcDoc: '<p>b</p>' });
    const a2 = PreviewFrame({ srcDoc: '<p>a</p>' });
    expect(a.type).toBe('iframe');
    expect(a.key).not.toBeNull();
    expect(a.key).not.toBe(b.key);
    expect(a.key).toBe(a2.key);
  });
});
