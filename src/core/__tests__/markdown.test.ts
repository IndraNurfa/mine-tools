import { describe, it, expect } from 'vitest';
import { renderMarkdown, isSafeUrl } from '../markdown/render.ts';

describe('markdown blocks', () => {
  it('renders headings, rules and quotes', () => {
    expect(renderMarkdown('# A')).toContain('<h1>A</h1>');
    expect(renderMarkdown('###### F')).toContain('<h6>F</h6>');
    expect(renderMarkdown('---')).toContain('<hr>');
    expect(renderMarkdown('> q')).toMatch(/<blockquote>[\s\S]*q[\s\S]*<\/blockquote>/);
  });

  it('renders nested and ordered lists', () => {
    const out = renderMarkdown('- a\n  - b');
    expect(out).toMatch(/<ul>\s*<li>a\s*<ul>\s*<li>b<\/li>\s*<\/ul>\s*<\/li>\s*<\/ul>/);
    const ol = renderMarkdown('1. a\n2. b');
    expect(ol).toContain('<ol>');
    expect(ol).toContain('<li>b</li>');
  });

  it('renders task list checkboxes', () => {
    const out = renderMarkdown('- [x] done\n- [ ] todo');
    expect(out).toContain('<input type="checkbox" disabled checked>');
    expect(out).toContain('<input type="checkbox" disabled>');
    expect(out).toContain('done');
  });

  it('renders tables with alignment, padding and escaped pipes', () => {
    const out = renderMarkdown('| a | b |\n|---|--:|\n| 1 | 2 |\n| x \\| y |');
    expect(out).toContain('<table>');
    expect(out).toContain('<thead>');
    expect(out).toContain('<tbody>');
    expect(out).toMatch(/<th align="right"[^>]*>b<\/th>/);
    expect(out).toMatch(/<td>x \| y<\/td>\s*<td[^>]*><\/td>/);
  });

  it('renders paragraphs and hard breaks', () => {
    expect(renderMarkdown('a\n\nb')).toBe('<p>a</p>\n<p>b</p>');
    expect(renderMarkdown('a  \nb')).toContain('a<br>b');
  });
});

describe('markdown inline', () => {
  it('renders emphasis, strike and code', () => {
    const out = renderMarkdown('**b** *i* ~~s~~ `c<d>` _u_');
    expect(out).toContain('<strong>b</strong>');
    expect(out).toContain('<em>i</em>');
    expect(out).toContain('<del>s</del>');
    expect(out).toContain('<code>c&lt;d&gt;</code>');
    expect(out).toContain('<em>u</em>');
  });

  it('renders links and autolinks', () => {
    const out = renderMarkdown('[t](https://x.test) and https://y.test.');
    expect(out).toContain('<a href="https://x.test" rel="noopener noreferrer">t</a>');
    expect(out).toContain('<a href="https://y.test" rel="noopener noreferrer">https://y.test</a>.');
  });

  it('escapes literal text', () => {
    expect(renderMarkdown('a < b & "c"')).toContain('a &lt; b &amp; &quot;c&quot;');
  });
});

describe('markdown code', () => {
  it('highlights known languages', () => {
    const out = renderMarkdown('```js\nconst a = 1\n```');
    expect(out).toContain('<pre><code class="lang-js">');
    expect(out).toContain('tok-');
  });

  it('keeps unknown languages as plain escaped text', () => {
    const out = renderMarkdown('```zzz\n<b>&\n```');
    expect(out).toContain('&lt;b&gt;&amp;');
    expect(out).not.toContain('tok-');
  });

  it('runs an unclosed fence to the end', () => {
    const out = renderMarkdown('```\nabc\n\ndef');
    expect(out).toMatch(/<pre><code>abc\n\ndef\n?<\/code><\/pre>/);
  });
});

describe('markdown raw HTML', () => {
  it('passes safe HTML through', () => {
    expect(renderMarkdown('<b>x</b>')).toContain('<b>x</b>');
    const d = '<details><summary>s</summary>t</details>';
    expect(renderMarkdown(d)).toContain(d);
  });

  it('drops script and friends', () => {
    expect(renderMarkdown('<script>alert(1)</script>')).not.toMatch(/<script/i);
    for (const t of ['iframe', 'object', 'embed', 'base', 'meta', 'link', 'form']) {
      const out = renderMarkdown(`<${t} src="https://a.test"></${t}>\n\n<${t.toUpperCase()}/>`);
      expect(out.toLowerCase()).not.toContain(`<${t}`);
      expect(out.toLowerCase()).not.toContain(`</${t}`);
    }
    expect(renderMarkdown('hi <script>x</script> there')).not.toMatch(/<script/i);
  });

  it('drops on* attributes', () => {
    expect(renderMarkdown('<img src=x onerror=alert(1)>')).not.toMatch(/onerror/i);
    expect(renderMarkdown('<p ONCLICK="x()">a</p>')).not.toMatch(/onclick/i);
  });

  it('drops unsafe URL attributes', () => {
    expect(renderMarkdown('<a href="javascript:alert(1)">x</a>')).not.toContain('javascript:');
    expect(renderMarkdown('<a href="&#106;avascript:alert(1)">x</a>')).not.toContain('avascript');
    expect(renderMarkdown('<a href="jav&#x09;ascript:alert(1)">x</a>')).not.toMatch(/script:/);
    expect(renderMarkdown('<img src="data:text/html,x">')).not.toContain('data:text');
    expect(renderMarkdown('<form action="javascript:x"><button formaction="javascript:y">z</button></form>')).not.toContain('javascript');
    expect(renderMarkdown('<svg><a xlink:href="javascript:x">z</a></svg>')).not.toContain('javascript');
    expect(renderMarkdown('<a href="https://ok.test">x</a>')).toContain('href="https://ok.test"');
  });

  it('keeps data:image sources', () => {
    expect(renderMarkdown('<img src="data:image/png;base64,AAAA">')).toContain('src="data:image/png;base64,AAAA"');
  });

  it('escapes an unclosed tag and keeps rendering', () => {
    const out = renderMarkdown('<div\n\nnext **para**');
    expect(out).toContain('&lt;div');
    expect(out).not.toMatch(/<div/);
    expect(out).toContain('<strong>para</strong>');
  });
});

describe('isSafeUrl', () => {
  it('accepts http, https, mailto, relative and anchors', () => {
    for (const u of ['https://a', 'http://a', 'mailto:a@b', '/p', '#h', 'a/b.png', './x', '?q=1']) {
      expect(isSafeUrl(u), u).toBe(true);
    }
  });

  it('rejects other schemes and obfuscation', () => {
    for (const u of [
      'javascript:x',
      'data:text/html,x',
      'vbscript:x',
      '  javascript:x',
      '\tJaVaScRiPt:x',
      'java\tscript:x',
      'java\nscript:x',
      '&#106;avascript:x',
      '&#x6A;avascript:x',
      'jav&Tab;ascript:x',
      '\u0001javascript:x',
      'file:///etc/passwd',
    ]) {
      expect(isSafeUrl(u), JSON.stringify(u)).toBe(false);
    }
  });
});

describe('markdown images and unsafe links', () => {
  it('shows images as links unless enabled', () => {
    const src = '![alt](https://x.test/a.png)';
    const off = renderMarkdown(src);
    expect(off).not.toContain('<img');
    expect(off).toContain('>alt</a>');
    expect(renderMarkdown(src, { images: false })).toBe(off);
    const on = renderMarkdown(src, { images: true });
    expect(on).toContain('<img src="https://x.test/a.png" alt="alt">');
  });

  it('never renders an unsafe image or link', () => {
    for (const images of [true, false]) {
      const out = renderMarkdown('![a](javascript:alert(1)) [x](javascript:alert(1))', { images });
      expect(out).not.toContain('<img');
      expect(out).not.toContain('javascript:');
    }
  });
});

describe('markdown robustness', () => {
  it('returns empty output for blank input', () => {
    expect(renderMarkdown('')).toBe('');
    expect(renderMarkdown('  \n ')).toBe('');
  });

  it('treats CRLF like LF', () => {
    const src = '# T\r\n\r\n- a\r\n- b\r\n\r\n```js\r\nx\r\n```\r\n';
    expect(renderMarkdown(src)).toBe(renderMarkdown(src.replace(/\r\n/g, '\n')));
  });

  it('renders 1 MB quickly', () => {
    const chunk = '# Title\n\nSome *text* with [link](https://x.test) and `code`.\n\n- a\n  - b\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```js\nconst a = 1;\n```\n\n';
    const doc = chunk.repeat(Math.ceil(1_000_000 / chunk.length));
    const t = performance.now();
    renderMarkdown(doc);
    expect(performance.now() - t).toBeLessThan(1000);
  });

  it('stays fast on pathological lines', () => {
    for (const unit of ['<a ', '[', '*a ', '`', '![', '<div ']) {
      const t = performance.now();
      renderMarkdown(unit.repeat(20000));
      expect(performance.now() - t, unit).toBeLessThan(1000);
    }
  });

  it('does not go quadratic on unterminated raw tags', () => {
    for (const unit of ['<a/x=', '<a x="', "<a x='", '<a x=1 ']) {
      const doc = unit.repeat(20000) + ' ">';
      const t = performance.now();
      renderMarkdown(doc);
      renderMarkdown('<div>\n' + doc);
      expect(performance.now() - t, unit).toBeLessThan(1000);
    }
  });

  it('does not go quadratic when trimming closing parentheses of an autolink', () => {
    const t = performance.now();
    renderMarkdown('https://x' + ')'.repeat(20000));
    expect(performance.now() - t).toBeLessThan(200);
  });
});

describe('markdown extra scrubbing', () => {
  it('drops SVG animation elements', () => {
    for (const t of ['animate', 'set', 'animateTransform', 'animateMotion']) {
      const out = renderMarkdown(`<svg><a><${t} attributeName="href" values="javascript:alert(1)"/></a></svg>`);
      expect(out.toLowerCase()).not.toContain(`<${t.toLowerCase()}`);
      expect(out).not.toContain('javascript');
    }
  });

  it('drops srcset, poster and background attributes', () => {
    const out = renderMarkdown('<img srcset="https://x.test/a.png 2x" alt="k"> <video poster="https://x.test/p.png"></video> <table background="https://x.test/b.png"></table>');
    expect(out).not.toMatch(/srcset|poster|background/);
    expect(out).toContain('alt="k"');
  });

  it('drops style attributes that can load or run things', () => {
    expect(renderMarkdown('<p style="background:url(https://x.test/a)">a</p>')).not.toContain('style=');
    expect(renderMarkdown('<p style="background:URL&#40;https://x.test/a)">a</p>')).not.toContain('style=');
    expect(renderMarkdown('<p style="width:expression(alert(1))">a</p>')).not.toContain('style=');
    expect(renderMarkdown('<p style="color:red">a</p>')).toContain('style="color:red"');
  });

  it('removes @import and url() from style elements', () => {
    const out = renderMarkdown('<style>@import url(https://x.test/a.css);\np{color:red}</style>');
    expect(out).not.toMatch(/@import|url\(/i);
    expect(out).toContain('p{color:red}');
    expect(renderMarkdown('<style>p{background:url(https://x.test/a)}</style>')).not.toMatch(/url\(/i);
    expect(renderMarkdown('x <style>@import "https://x.test/a.css";</style>')).not.toMatch(/<style/i);
  });

  it('gates raw img src on the images option', () => {
    const img = '<img src="https://x.test/a.png" alt="hi">';
    const off = renderMarkdown(img);
    expect(off).not.toContain('src=');
    expect(off).toContain('alt="hi"');
    expect(renderMarkdown(img, { images: true })).toContain('src="https://x.test/a.png"');
    expect(renderMarkdown('<img src="data:image/png;base64,AAAA">')).toContain('src="data:image/png;base64,AAAA"');
    expect(renderMarkdown('<svg><image href="https://x.test/a.png"/></svg>')).not.toContain('href=');
  });

  it('hardens raw anchors', () => {
    const out = renderMarkdown('<a href="https://x.test" target="_blank" rel="opener">x</a>');
    expect(out).not.toContain('target');
    expect(out).not.toContain('opener"');
    expect(out).toContain('rel="noopener noreferrer"');
  });

  it('marks task items for styling, in tight and loose lists', () => {
    const tight = renderMarkdown('- [x] a\n- b\n- [ ] c');
    expect(tight.match(/<li class="task-list-item">/g)).toHaveLength(2);
    const loose = renderMarkdown('- Veg\n\n- [x] Write\n- [ ] Ship');
    expect(loose.match(/<li class="task-list-item">/g)).toHaveLength(2);
    expect(loose).toContain('<li>');
  });

  it('is linear on repeated unclosed comment openers', () => {
    const t = performance.now();
    renderMarkdown('a <!-- '.repeat(14_000) + '>');
    expect(performance.now() - t).toBeLessThan(500);
  });

  it('treats <area> like <a>: forced rel, no target, no ping', () => {
    const out = renderMarkdown('<map name="m"><area href="https://x.test" target="_self" ping="https://t.test" rel="opener"></map>');
    expect(out).toContain('<area');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).not.toContain('target=');
    expect(out).not.toContain('ping');
    expect(out).not.toContain('opener"');
    const a = renderMarkdown('<a href="https://x.test" ping="https://t.test">x</a>');
    expect(a).not.toContain('ping');
  });
});
