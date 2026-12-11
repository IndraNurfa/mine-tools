import { describe, expect, it } from 'vitest';
import { FRAME_SANDBOX, buildFrame } from '../markdown/frame';
import { renderMarkdown } from '../markdown/render';

const policyOf = (html: string) =>
  /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html)?.[1];

describe('buildFrame', () => {
  it('blocks every load by default', () => {
    expect(policyOf(buildFrame('x', { images: false }))).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
    );
  });

  it('allows images only when asked', () => {
    const on = buildFrame('x', { images: true });
    expect(policyOf(on)).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; img-src data: https: http:",
    );
  });

  it('puts the policy before any content', () => {
    const html = buildFrame('<meta http-equiv="refresh" content="0;url=https://x.test">', {
      images: false,
    });
    const policy = html.indexOf('Content-Security-Policy');
    expect(policy).toBeGreaterThan(-1);
    expect(policy).toBeLessThan(html.indexOf('</head>'));
    expect(policy).toBeLessThan(html.indexOf('http-equiv="refresh"'));
    expect(policy).toBeLessThan(html.indexOf('<style'));
    expect(html.indexOf('</head>')).toBeLessThan(html.indexOf('http-equiv="refresh"'));
    expect(html.indexOf('<body>')).toBeLessThan(html.indexOf('http-equiv="refresh"'));
  });

  it('FRAME_SANDBOX has no script or same-origin', () => {
    expect(FRAME_SANDBOX).not.toContain('allow-scripts');
    expect(FRAME_SANDBOX).not.toContain('allow-same-origin');
    expect(FRAME_SANDBOX).toBe('allow-popups allow-popups-to-escape-sandbox');
  });

  it('styles every syntax class', () => {
    const html = buildFrame('', { images: false });
    for (const c of ['kw', 'str', 'num', 'com', 'name', 'key']) {
      expect(html).toContain(`.tok-${c}`);
    }
    for (const sel of ['pre', 'table', 'blockquote', 'code']) {
      expect(html).toContain(sel);
    }
  });

  it('opens links in a new tab via a single base target', () => {
    const html = buildFrame('<a href="https://x.test">x</a>', { images: false });
    const base = html.indexOf('<base target="_blank">');
    expect(base).toBeGreaterThan(html.indexOf('Content-Security-Policy'));
    expect(base).toBeLessThan(html.indexOf('<style'));
    expect(html.match(/<base/g)).toHaveLength(1);
  });

  it('defines the task-list styling', () => {
    expect(buildFrame('', { images: false })).toContain('.task-list-item');
  });
});

describe('render + frame pipeline', () => {
  const hostile = [
    '<script>alert(1)</script>',
    '<img src="x" onerror="alert(1)">',
    '[x](javascript:alert(1))',
    '<meta http-equiv="refresh" content="0;url=https://x.test">',
    '<base href="https://evil.test/">',
    '<iframe src="https://evil.test"></iframe>',
    '<svg><animate attributeName="href" values="javascript:alert(1)"/></svg>',
    '<div style="background:url(https://evil.test/a)">x</div>',
    '![i](https://evil.test/a.png)',
    '<img src="https://evil.test/a.png" onload="x()">',
  ];
  for (const input of hostile) {
    it(`keeps the document safe for ${input.slice(0, 30)}`, () => {
      const doc = buildFrame(renderMarkdown(input), { images: false });
      const head = doc.slice(doc.indexOf('<head>') + 6);
      expect(head.startsWith('<meta http-equiv="Content-Security-Policy"')).toBe(true);
      expect(doc.match(/Content-Security-Policy/g)).toHaveLength(1);
      expect(doc.match(/<base/g)).toHaveLength(1);
      const body = doc.slice(doc.indexOf('<body>'));
      expect(body).not.toMatch(/<script|<meta|<base|<iframe|\son\w+\s*=|javascript:/i);
    });
  }
});
