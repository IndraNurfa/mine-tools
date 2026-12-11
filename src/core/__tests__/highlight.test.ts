import { describe, it, expect } from 'vitest';
import { highlight, normalizeLang } from '../markdown/highlight.ts';

describe('highlight', () => {
  it('colours a JavaScript keyword, string and number', () => {
    const out = highlight('const a = "x" + 1', 'js');
    expect(out).toContain('<span class="tok-kw">const</span>');
    expect(out).toContain('<span class="tok-str">&quot;x&quot;</span>');
    expect(out).toContain('<span class="tok-num">1</span>');
  });

  it('escapes HTML in every language', () => {
    expect(highlight('<b>&</b>', 'nope')).toBe('&lt;b&gt;&amp;&lt;/b&gt;');
  });

  it('does not colour inside strings or comments', () => {
    expect(highlight('// const x', 'js')).not.toContain('tok-kw');
    expect(highlight('"const"', 'js')).not.toContain('tok-kw');
  });

  it('covers each supported language', () => {
    const samples: Record<string, string> = {
      json: '{"a": 1, "b": true}',
      shell: 'echo "hi" # note',
      python: 'def f(x):\n  return 1 # c',
      css: 'a { color: #fff; margin: 0 }',
      html: '<div class="a">hi</div>',
      sql: "SELECT * FROM t WHERE a = 'x'",
      yaml: 'key: value\n# c',
      go: 'func main() { return 1 }',
      diff: '+added\n-removed\n@@ -1 +1 @@',
    };
    for (const [lang, code] of Object.entries(samples)) {
      expect(highlight(code, lang), lang).toContain('tok-');
    }
  });

  it('normalizes aliases', () => {
    expect(normalizeLang('TSX')).toBe('js');
    expect(normalizeLang('yml')).toBe('yaml');
    expect(normalizeLang('klingon')).toBeNull();
  });

  it('is linear on large input', () => {
    const line = 'const a = "x" + 1; // c\n';
    const big = line.repeat(Math.ceil(500_000 / line.length));
    const t = performance.now();
    highlight(big, 'js');
    expect(performance.now() - t).toBeLessThan(500);
  });
});
