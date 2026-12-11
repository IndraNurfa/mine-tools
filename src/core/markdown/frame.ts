// The preview document shown in a sandboxed iframe (srcdoc). Its
// Content-Security-Policy is the last line of defence: it must stay the first
// element of <head>, and the body markup only ever goes inside <body>.

export const FRAME_SANDBOX = 'allow-popups allow-popups-to-escape-sandbox';

const POLICY_BASE = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";
const POLICY_IMAGES = `${POLICY_BASE} https: http:`;

const SANS =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace";

const STYLE = `
:root { color-scheme: dark; }
* { box-sizing: border-box; }
html, body { margin: 0; background: #101010; }
body { padding: 24px 28px; color: #f2f2f2; font: 15px/1.65 ${SANS}; overflow-wrap: anywhere; }
body > :first-child { margin-top: 0; }
h1, h2, h3, h4, h5, h6 { margin: 1.6em 0 0.6em; line-height: 1.25; font-weight: 600; color: #f2f2f2; }
h1 { font-size: 2em; padding-bottom: 0.3em; border-bottom: 1px solid #3d3a39; }
h2 { font-size: 1.5em; padding-bottom: 0.25em; border-bottom: 1px solid #3d3a39; }
h3 { font-size: 1.25em; }
h4 { font-size: 1.05em; }
h5 { font-size: 0.95em; }
h6 { font-size: 0.9em; color: #9ca3af; }
p, ul, ol, pre, table, blockquote, details, dl { margin: 0 0 1em; }
a { color: #00d992; text-decoration: underline; text-underline-offset: 2px; }
a:hover { text-decoration-thickness: 2px; }
ul, ol { padding-left: 1.6em; }
li + li { margin-top: 0.25em; }
li > ul, li > ol { margin: 0.25em 0 0; }
li.task-list-item, li:has(> input[type="checkbox"]) { list-style: none; }
li > input[type="checkbox"] { margin: 0 0.5em 0 -1.4em; vertical-align: middle; accent-color: #00d992; }
hr { border: 0; border-top: 1px solid #3d3a39; margin: 1.6em 0; }
img { max-width: 100%; height: auto; }
blockquote { padding: 0.1em 1em; border-left: 3px solid #00d992; color: #c9c9c9; background: rgba(255, 255, 255, 0.03); }
blockquote > :last-child { margin-bottom: 0; }
code, kbd, samp { font-family: ${MONO}; font-size: 0.9em; }
code { padding: 0.15em 0.4em; border-radius: 4px; background: #1b1b1b; border: 1px solid #3d3a39; }
pre { padding: 14px 16px; overflow: auto; border-radius: 6px; background: #181818; border: 1px solid #3d3a39; line-height: 1.5; }
pre code { padding: 0; border: 0; background: none; font-size: 0.875em; white-space: pre; }
kbd { padding: 0.1em 0.45em; border-radius: 4px; border: 1px solid #3d3a39; border-bottom-width: 2px; background: #1b1b1b; }
details { padding: 0.5em 0.9em; border: 1px solid #3d3a39; border-radius: 6px; }
details[open] > summary { margin-bottom: 0.5em; }
summary { cursor: pointer; font-weight: 600; }
table { border-collapse: collapse; display: block; max-width: 100%; overflow: auto; }
th, td { padding: 6px 13px; border: 1px solid #3d3a39; text-align: left; }
thead th, th { background: rgba(0, 217, 146, 0.08); font-weight: 600; }
.tok-kw { color: #00d992; }
.tok-str { color: #fbbf24; }
.tok-num { color: #2fd6a1; }
.tok-com { color: #9ca3af; font-style: italic; }
.tok-name { color: #60a5fa; }
.tok-key { color: #00d992; }
`;

export function buildFrame(bodyHtml: string, options: { images: boolean }): string {
  const policy = options.images ? POLICY_IMAGES : POLICY_BASE;
  return (
    '<!doctype html><html><head>' +
    `<meta http-equiv="Content-Security-Policy" content="${policy}">` +
    '<base target="_blank">' +
    '<meta charset="utf-8">' +
    `<style>${STYLE}</style></head><body>${bodyHtml}</body></html>`
  );
}
