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

  it('keeps JSON strings containing a colon whole', () => {
    const out = highlight('{"url": "http://x.com", "t": "a:b"}', 'json');
    expect(out.match(/<span class="tok-key">/g)).toHaveLength(2);
    expect(out).toContain('<span class="tok-key">&quot;url&quot;</span>');
    expect(out).toContain('<span class="tok-key">&quot;t&quot;</span>');
    expect(out).toContain('<span class="tok-str">&quot;http://x.com&quot;</span>');
    expect(out).toContain('<span class="tok-str">&quot;a:b&quot;</span>');
    expect(out.match(/<span/g)).toHaveLength(4);
  });

  it('does not shorten non-key identifiers in css, yaml and html', () => {
    expect(highlight('a:hover { color: red }', 'css')).toContain('<span class="tok-key">color</span>');
    expect(highlight('abc def', 'yaml')).not.toContain('tok-key');
    expect(highlight('<a hrefx>', 'html')).not.toContain('tok-key');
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

  it('stays fast on a 100 KB word-like run in every language', () => {
    const langs = ['json', 'js', 'shell', 'python', 'css', 'html', 'svg', 'sql', 'yaml', 'go', 'diff'];
    const run = 'a'.repeat(100_000);
    const path = 'M10-20.5L3,4'.repeat(8_000);
    for (const lang of langs) {
      for (const code of [run, path]) {
        const t = performance.now();
        highlight(code, lang);
        const ms = performance.now() - t;
        expect(ms, `${lang} ${code.slice(0, 4)}`).toBeLessThan(300);
      }
    }
  });
});
