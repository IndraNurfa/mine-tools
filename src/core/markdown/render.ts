import { highlight, normalizeLang } from './highlight.ts';

export interface RenderOptions {
  images: boolean;
}

interface Ctx {
  images: boolean;
}

const MAX_BLOCK_DEPTH = 24;
const MAX_INLINE_DEPTH = 6;
const MAX_TAG = 32768;
const MAX_LINK = 1000;
const MAX_URL = 2000;

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ESC[c]);
// Raw HTML text and attribute values keep well-formed entities, but never a bare `&`, `<`, `>`.
const escRawText = (s: string) => s.replace(/&(?!#?[a-z0-9]+;)|[<>]/gi, (c) => ESC[c]);
const escRawAttr = (s: string) => s.replace(/&(?!#?[a-z0-9]+;)|[<>"]/gi, (c) => ESC[c]);

// ---------- URL safety ----------

const NAMED_ENTITIES: Record<string, string> = {
  colon: ':', tab: '\t', newline: '\n', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  lpar: '(', rpar: ')', sol: '/', num: '#', excl: '!', period: '.', comma: ',', semi: ';',
  nbsp: '\u00a0',
};

function decodeEntities(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&#x([0-9a-f]{1,6});?|&#(\d{1,7});?|&([a-z][a-z0-9]{1,31});/gi, (m, hex, dec, name) => {
    if (name) return NAMED_ENTITIES[name.toLowerCase()] ?? m;
    const cp = hex ? parseInt(hex, 16) : parseInt(dec, 10);
    return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '\ufffd';
  });
}

// Whitespace, control and invisible characters that browsers drop while resolving a URL scheme.
const URL_NOISE = new RegExp('[\\u0000-\\u0020\\u007f-\\u00a0\\u1680\\u180e\\u2000-\\u200f\\u2028-\\u202f\\u205f-\\u2064\\u3000\\ufeff]', 'g');

function cleanUrl(url: string): string {
  return decodeEntities(url).replace(URL_NOISE, '');
}

export function isSafeUrl(url: string): boolean {
  const u = cleanUrl(url);
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(u);
  if (!m) return true; // relative path, anchor, query or protocol-relative
  const scheme = m[1].toLowerCase();
  return scheme === 'http' || scheme === 'https' || scheme === 'mailto';
}

function isSafeImageData(url: string): boolean {
  return /^data:image\//i.test(cleanUrl(url));
}

// ---------- raw HTML scrubbing ----------

const DROP_TAGS = new Set([
  'script', 'iframe', 'object', 'embed', 'base', 'meta', 'link', 'form',
  // SVG animation can rewrite href to a javascript: URL
  'animate', 'set', 'animatetransform', 'animatemotion',
]);
// Attributes dropped outright: they load remote resources or carry URL lists.
const LINK_TAGS = new Set(['a', 'area']);
const DROP_ATTRS = new Set(['srcset', 'poster', 'background', 'ping']);
// Elements whose `href` loads a resource, so it is gated like `src`.
const RESOURCE_HREF_TAGS = new Set(['image', 'use', 'feimage']);
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'xlink:href']);
const INLINE_TAGS = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'data', 'del', 'dfn', 'em', 'font', 'i',
  'img', 'ins', 'kbd', 'label', 'mark', 'q', 's', 'samp', 'small', 'span', 'strike', 'strong',
  'sub', 'sup', 'time', 'tt', 'u', 'var', 'wbr',
]);

interface TagOptions {
  images: boolean;
  /** Keep <style> elements (only the block scrubber can also clean their content). */
  style: boolean;
}

const DEFAULT_TAG_OPTIONS: TagOptions = { images: false, style: false };

interface ParsedTag {
  end: number;
  html: string;
  name: string;
}

const isWs = (c: string) => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f';
const isAlpha = (c: string | undefined) => c !== undefined && /[A-Za-z]/.test(c);
const isNameChar = (c: string | undefined) => c !== undefined && /[A-Za-z0-9-]/.test(c);

/** Parses and rebuilds one tag starting at s[i] === '<'. Returns null when it is not a complete tag. */
function parseTag(s: string, i: number, lastGt: number, lastClose: number, opts: TagOptions = DEFAULT_TAG_OPTIONS): ParsedTag | null {
  if (i > lastGt) return null;
  let p = i + 1;
  if (s.startsWith('!--', p)) {
    if (p + 3 > lastClose) return null; // no closer anywhere ahead: O(1) instead of a scan per candidate
    const e = s.indexOf('-->', p + 3);
    return e < 0 ? null : { end: e + 3, html: '', name: '!--' };
  }
  let closing = false;
  if (s[p] === '/') {
    closing = true;
    p++;
  }
  if (!isAlpha(s[p])) return null;
  const nameStart = p;
  while (isNameChar(s[p])) p++;
  const name = s.slice(nameStart, p).toLowerCase();
  const after = s[p];
  if (after !== undefined && after !== '>' && after !== '/' && !isWs(after)) return null;

  const attrs: string[] = [];
  let selfClosing = false;
  for (;;) {
    while (p < s.length && isWs(s[p])) p++;
    if (p >= s.length || p - i > MAX_TAG) return null;
    const c = s[p];
    if (c === '>') {
      p++;
      break;
    }
    if (c === '/') {
      if (s[p + 1] === '>') {
        selfClosing = true;
        p += 2;
        break;
      }
      p++;
      continue;
    }
    const aStart = p;
    while (p < s.length && !isWs(s[p]) && !'=>/"\'<'.includes(s[p])) p++;
    if (p === aStart) return null; // stray quote or '<' inside a tag
    const aName = s.slice(aStart, p).toLowerCase();
    let q = p;
    while (q < s.length && isWs(s[q])) q++;
    let value: string | null = null;
    if (s[q] === '=') {
      q++;
      while (q < s.length && isWs(s[q])) q++;
      const quote = s[q];
      if (quote === '"' || quote === "'") {
        const stop = Math.min(s.length, i + MAX_TAG);
        let e = q + 1;
        while (e < stop && s[e] !== quote) e++;
        if (e >= stop) return null;
        value = s.slice(q + 1, e);
        p = e + 1;
      } else {
        const vStart = q;
        while (q < s.length && q - i <= MAX_TAG && !isWs(s[q]) && s[q] !== '>' && s[q] !== '<') q++;
        if (q - i > MAX_TAG || s[q] === '<') return null;
        value = s.slice(vStart, q);
        p = q;
      }
    }
    if (closing || aName.startsWith('on') || DROP_ATTRS.has(aName)) continue;
    if (LINK_TAGS.has(name) && (aName === 'target' || aName === 'rel')) continue;
    if (value === null) {
      attrs.push(` ${aName}`);
    } else if (URL_ATTRS.has(aName)) {
      const decoded = decodeEntities(value);
      const isSrc = aName === 'src' || (aName === 'href' && RESOURCE_HREF_TAGS.has(name));
      if (isSrc && !opts.images) {
        // remote images stay off until enabled; inline data images are always fine
        if (isSafeImageData(decoded)) attrs.push(` ${aName}="${esc(decoded)}"`);
      } else if (isSafeUrl(decoded) || (isSrc && isSafeImageData(decoded))) {
        attrs.push(` ${aName}="${esc(decoded)}"`);
      }
    } else if (aName === 'style') {
      if (!/url\(|@import|expression\(|\\/i.test(decodeEntities(value))) {
        attrs.push(` style="${escRawAttr(value)}"`);
      }
    } else {
      attrs.push(` ${aName}="${escRawAttr(value)}"`);
    }
  }
  if (DROP_TAGS.has(name) || (name === 'style' && !opts.style)) return { end: p, html: '', name };
  if (LINK_TAGS.has(name) && !closing) attrs.push(' rel="noopener noreferrer"');
  return {
    end: p,
    html: `<${closing ? '/' : ''}${name}${attrs.join('')}${selfClosing ? ' /' : ''}>`,
    name,
  };
}

/** Scrubs a chunk of raw HTML: unsafe tags and on* attributes are dropped, stray `<` is escaped. */
function scrubHtml(s: string, images: boolean): string {
  const lastGt = s.lastIndexOf('>');
  const lastClose = s.lastIndexOf('-->');
  const opts: TagOptions = { images, style: true };
  let lower: string | undefined;
  let out = '';
  let last = 0;
  let i = s.indexOf('<');
  while (i >= 0) {
    out += escRawText(s.slice(last, i));
    const t = parseTag(s, i, lastGt, lastClose, opts);
    if (t) {
      out += t.html;
      last = t.end;
      if (t.name === 'style' && t.html && !t.html.startsWith('</')) {
        // raw-text element: clean the CSS and stop before the closing tag
        lower ??= s.toLowerCase();
        const close = lower.indexOf('</style', last);
        const end = close < 0 ? s.length : close;
        let css = s.slice(last, end).replace(/@import[^;]*;?/gi, '');
        if (/url\(|expression\(|\\/i.test(css)) css = '';
        out += css;
        last = end;
      }
    } else {
      out += '&lt;';
      last = i + 1;
    }
    i = s.indexOf('<', last);
  }
  return out + escRawText(s.slice(last));
}

// ---------- inline ----------

const PUNCT = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~';
const isAlnum = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
const unescapeMd = (s: string) => s.replace(/\\([!-/:-@[-`{-~])/g, '$1');

interface LinkMatch {
  text: string;
  url: string;
  title: string | null;
  end: number;
}

/** Parses `[text](url "title")` starting at s[open] === '['. Scans are bounded. */
function parseLinkAt(s: string, open: number): LinkMatch | null {
  const limit = Math.min(s.length, open + MAX_LINK);
  let depth = 0;
  let p = open;
  for (; p < limit; p++) {
    const ch = s[p];
    if (ch === '\\') {
      p++;
    } else if (ch === '[') {
      depth++;
    } else if (ch === ']') {
      depth--;
      if (depth === 0) break;
    }
  }
  if (p >= limit || s[p] !== ']' || s[p + 1] !== '(') return null;
  let q = p + 2;
  while (q < s.length && isWs(s[q])) q++;
  let url: string;
  if (s[q] === '<') {
    const e = s.indexOf('>', q);
    if (e < 0 || e - q > MAX_URL) return null;
    url = s.slice(q + 1, e);
    if (url.includes('\n')) return null;
    q = e + 1;
  } else {
    const st = q;
    let d = 0;
    while (q < s.length && q - st < MAX_URL) {
      const ch = s[q];
      if (isWs(ch)) break;
      if (ch === '\\') {
        q += 2;
        continue;
      }
      if (ch === '(') d++;
      else if (ch === ')') {
        if (d === 0) break;
        d--;
      }
      q++;
    }
    url = s.slice(st, q);
  }
  while (q < s.length && isWs(s[q])) q++;
  let title: string | null = null;
  const t = s[q];
  if (t === '"' || t === "'" || t === '(') {
    const close = t === '(' ? ')' : t;
    const e = s.indexOf(close, q + 1);
    if (e < 0 || e - q > MAX_LINK) return null;
    title = s.slice(q + 1, e);
    q = e + 1;
    while (q < s.length && isWs(s[q])) q++;
  }
  if (s[q] !== ')') return null;
  return { text: s.slice(open + 1, p), url: unescapeMd(url), title, end: q + 1 };
}

const anchor = (url: string, inner: string, title?: string | null) =>
  `<a href="${esc(url)}"${title ? ` title="${esc(title)}"` : ''} rel="noopener noreferrer">${inner}</a>`;

function renderInline(s: string, ctx: Ctx, depth: number, inLink = false): string {
  if (depth > MAX_INLINE_DEPTH) return esc(s);
  const n = s.length;
  const lastGt = s.lastIndexOf('>');
  const lastClose = s.lastIndexOf('-->');
  const failed = new Set<string>();
  let out = '';
  let start = 0;
  let i = 0;
  const flush = (to: number) => {
    if (to > start) out += esc(s.slice(start, to));
  };

  while (i < n) {
    const c = s[i];
    if (c === '\\') {
      const next = s[i + 1];
      if (next === '\n') {
        flush(i);
        out += '<br>';
        i += 2;
        start = i;
      } else if (next !== undefined && PUNCT.includes(next)) {
        flush(i);
        start = i + 1;
        i += 2;
      } else {
        i++;
      }
    } else if (c === '\n') {
      let e = i;
      while (e > start && s[e - 1] === ' ') e--;
      flush(e);
      out += i - e >= 2 ? '<br>' : '\n';
      i++;
      while (s[i] === ' ') i++;
      start = i;
    } else if (c === '`') {
      let run = 1;
      while (s[i + run] === '`') run++;
      const key = '`' + run;
      let found = -1;
      if (!failed.has(key)) {
        let p = i + run;
        for (;;) {
          const q = s.indexOf('`', p);
          if (q < 0) break;
          let r = 1;
          while (s[q + r] === '`') r++;
          if (r === run) {
            found = q;
            break;
          }
          p = q + r;
        }
        if (found < 0) failed.add(key);
      }
      if (found < 0) {
        i += run;
      } else {
        flush(i);
        let code = s.slice(i + run, found).replace(/\n/g, ' ');
        if (code.length > 2 && code[0] === ' ' && code[code.length - 1] === ' ' && code.trim() !== '') {
          code = code.slice(1, -1);
        }
        out += `<code>${esc(code)}</code>`;
        i = found + run;
        start = i;
      }
    } else if (c === '*' || c === '_' || c === '~') {
      let run = 1;
      while (s[i + run] === c) run++;
      const valid = c === '~' ? run === 2 : run <= 3;
      const next = s[i + run];
      const openOk =
        valid &&
        next !== undefined &&
        !isWs(next) &&
        (c !== '_' || i === 0 || !isAlnum(s[i - 1]));
      const key = c + run;
      let q = -1;
      if (openOk && !failed.has(key)) {
        let p = i + run;
        for (;;) {
          const f = s.indexOf(c, p);
          if (f < 0) break;
          let r = 1;
          while (s[f + r] === c) r++;
          if (r === run && s[f - 1] !== '\\' && !isWs(s[f - 1]) && (c !== '_' || !isAlnum(s[f + r]))) {
            q = f;
            break;
          }
          p = f + r;
        }
        if (q < 0) failed.add(key);
      }
      if (q < 0) {
        i += run;
      } else {
        flush(i);
        const inner = renderInline(s.slice(i + run, q), ctx, depth + 1, inLink);
        if (c === '~') out += `<del>${inner}</del>`;
        else if (run === 1) out += `<em>${inner}</em>`;
        else if (run === 2) out += `<strong>${inner}</strong>`;
        else out += `<em><strong>${inner}</strong></em>`;
        i = q + run;
        start = i;
      }
    } else if (c === '[' || (c === '!' && s[i + 1] === '[')) {
      const image = c === '!';
      const m = image || !inLink ? parseLinkAt(s, image ? i + 1 : i) : null;
      if (!m) {
        i++;
        continue;
      }
      flush(i);
      const safe = isSafeUrl(m.url);
      if (image) {
        const alt = esc(unescapeMd(m.text));
        if (!safe) out += alt;
        else if (ctx.images) out += `<img src="${esc(m.url)}" alt="${alt}"${m.title ? ` title="${esc(m.title)}"` : ''}>`;
        else out += anchor(m.url, alt || esc(m.url), m.title);
      } else {
        const inner = renderInline(m.text, ctx, depth + 1, true);
        out += safe ? anchor(m.url, inner, m.title) : inner;
      }
      i = m.end;
      start = i;
    } else if (c === '<') {
      const t = parseTag(s, i, lastGt, lastClose, { images: ctx.images, style: false });
      if (t) {
        flush(i);
        out += t.html;
        i = t.end;
        start = i;
      } else if (!inLink && (s.startsWith('<http://', i) || s.startsWith('<https://', i))) {
        const e = s.indexOf('>', i);
        const url = e > 0 && e - i < MAX_URL ? s.slice(i + 1, e) : '';
        if (url && !/\s/.test(url)) {
          flush(i);
          out += anchor(url, esc(url));
          i = e + 1;
          start = i;
        } else {
          i++;
        }
      } else {
        i++;
      }
    } else if (c === 'h' && !inLink && (s.startsWith('http://', i) || s.startsWith('https://', i)) && (i === 0 || !isAlnum(s[i - 1]))) {
      let e = i;
      while (e < n && s.charCodeAt(e) > 32 && s[e] !== '<' && s[e] !== '>') e++;
      let open = 0;
      let close = 0;
      for (let k = i; k < e; k++) {
        if (s[k] === '(') open++;
        else if (s[k] === ')') close++;
      }
      let end = e;
      while (end > i) {
        const last = s[end - 1];
        if ('.,;:!?\'"*_~'.includes(last)) {
          end--;
        } else if (last === ')' && open < close) {
          close--;
          end--;
        } else break;
      }
      const url = s.slice(i, end);
      if (url.length > (url.startsWith('https') ? 8 : 7)) {
        flush(i);
        out += anchor(url, esc(url));
        i += url.length;
        start = i;
      } else {
        i++;
      }
    } else {
      i++;
    }
  }
  flush(n);
  return out;
}

// ---------- blocks ----------

const isBlank = (line: string) => line.trim() === '';

function leadCols(line: string): number {
  let c = 0;
  for (let k = 0; k < line.length; k++) {
    const ch = line[k];
    if (ch === ' ') c++;
    else if (ch === '\t') c += 4 - (c % 4);
    else break;
  }
  return c;
}

function stripCols(line: string, cols: number): string {
  let c = 0;
  let k = 0;
  while (k < line.length && c < cols) {
    const ch = line[k];
    if (ch === ' ') {
      c++;
      k++;
    } else if (ch === '\t') {
      const w = 4 - (c % 4);
      if (c + w > cols) return ' '.repeat(c + w - cols) + line.slice(k + 1);
      c += w;
      k++;
    } else break;
  }
  return line.slice(k);
}

interface Fence {
  ch: string;
  len: number;
  indent: number;
  info: string;
}

function fenceOpen(line: string): Fence | null {
  let p = 0;
  while (p < 3 && line[p] === ' ') p++;
  const ch = line[p];
  if (ch !== '`' && ch !== '~') return null;
  let q = p;
  while (line[q] === ch) q++;
  if (q - p < 3) return null;
  const info = line.slice(q).trim();
  if (ch === '`' && info.includes('`')) return null;
  return { ch, len: q - p, indent: p, info };
}

function isFenceClose(line: string, f: Fence): boolean {
  let p = 0;
  while (p < 3 && line[p] === ' ') p++;
  let q = p;
  while (line[q] === f.ch) q++;
  return q - p >= f.len && line.slice(q).trim() === '';
}

function parseHeading(line: string): { level: number; text: string } | null {
  let p = 0;
  while (p < 3 && line[p] === ' ') p++;
  let q = p;
  while (line[q] === '#') q++;
  const level = q - p;
  if (level < 1 || level > 6) return null;
  if (q < line.length && line[q] !== ' ' && line[q] !== '\t') return null;
  let text = line.slice(q).trim();
  let e = text.length;
  while (e > 0 && text[e - 1] === '#') e--;
  if (e < text.length && (e === 0 || text[e - 1] === ' ' || text[e - 1] === '\t')) text = text.slice(0, e).trim();
  return { level, text };
}

function isHr(line: string): boolean {
  if (leadCols(line) >= 4) return false;
  const t = line.trim();
  const c = t[0];
  if (c !== '-' && c !== '*' && c !== '_') return false;
  let count = 0;
  for (let k = 0; k < t.length; k++) {
    const ch = t[k];
    if (ch === c) count++;
    else if (ch !== ' ' && ch !== '\t') return false;
  }
  return count >= 3;
}

function isQuoteLine(line: string): boolean {
  let p = 0;
  while (p < 3 && line[p] === ' ') p++;
  return line[p] === '>';
}

function stripQuote(line: string): string {
  let p = 0;
  while (p < 3 && line[p] === ' ') p++;
  p++; // '>'
  if (line[p] === ' ') p++;
  return line.slice(p);
}

interface Marker {
  ordered: boolean;
  ch: string;
  start: number;
  offset: number;
  text: string;
}

function listMarker(line: string): Marker | null {
  const indent = leadCols(line);
  if (indent >= 4) return null;
  let p = 0;
  while (line[p] === ' ' || line[p] === '\t') p++;
  const c = line[p];
  let ordered = false;
  let start = 0;
  let len: number;
  if (c === '-' || c === '*' || c === '+') {
    len = 1;
  } else if (c !== undefined && c >= '0' && c <= '9') {
    let q = p;
    while (q < line.length && line[q] >= '0' && line[q] <= '9') q++;
    if (q - p > 9 || (line[q] !== '.' && line[q] !== ')')) return null;
    ordered = true;
    start = parseInt(line.slice(p, q), 10);
    len = q - p + 1;
  } else {
    return null;
  }
  const after = p + len;
  if (after < line.length && line[after] !== ' ' && line[after] !== '\t') return null;
  const rest = line.slice(after);
  const sp = leadCols(rest);
  let text: string;
  let offset: number;
  if (rest.trim() === '') {
    text = '';
    offset = indent + len + 1;
  } else if (sp >= 5) {
    text = rest.slice(1);
    offset = indent + len + 1;
  } else {
    text = rest.trimStart();
    offset = indent + len + sp;
  }
  return { ordered, ch: ordered ? '.' : c, start, offset, text };
}

function htmlBlockStart(line: string): boolean {
  let p = 0;
  while (p < 3 && line[p] === ' ') p++;
  if (line[p] !== '<') return false;
  const next = line[p + 1];
  if (line.startsWith('<!--', p)) return true;
  if (!isAlpha(next) && !(next === '/' && isAlpha(line[p + 2]))) return false;
  const t = parseTag(line, p, line.lastIndexOf('>'), line.lastIndexOf('-->'));
  return t !== null && !INLINE_TAGS.has(t.name);
}

function splitRow(line: string): string[] {
  let t = line.trim();
  if (t.startsWith('|')) t = t.slice(1);
  const cells: string[] = [];
  let cur = '';
  let endedWithPipe = false;
  for (let k = 0; k < t.length; k++) {
    const ch = t[k];
    if (ch === '\\' && t[k + 1] === '|') {
      cur += '\\|';
      k++;
      endedWithPipe = false;
    } else if (ch === '|') {
      cells.push(cur.trim());
      cur = '';
      endedWithPipe = k === t.length - 1;
    } else {
      cur += ch;
      endedWithPipe = false;
    }
  }
  if (!endedWithPipe) cells.push(cur.trim());
  return cells;
}

type Align = '' | 'left' | 'right' | 'center';

function delimiterAligns(line: string): Align[] | null {
  if (!line.includes('-')) return null;
  const cells = splitRow(line);
  const aligns: Align[] = [];
  for (const raw of cells) {
    let c = raw;
    const l = c.startsWith(':');
    if (l) c = c.slice(1);
    const r = c.endsWith(':');
    if (r) c = c.slice(0, -1);
    if (c === '') return null;
    for (let k = 0; k < c.length; k++) if (c[k] !== '-') return null;
    aligns.push(l && r ? 'center' : r ? 'right' : l ? 'left' : '');
  }
  return aligns;
}

function tableAt(lines: string[], i: number): Align[] | null {
  const head = lines[i];
  if (i + 1 >= lines.length || !head.includes('|') || leadCols(head) >= 4) return null;
  const aligns = delimiterAligns(lines[i + 1]);
  if (!aligns || aligns.length !== splitRow(head).length) return null;
  return aligns;
}

function startsBlock(line: string): boolean {
  if (fenceOpen(line) || parseHeading(line) || isHr(line) || isQuoteLine(line) || htmlBlockStart(line)) return true;
  const m = listMarker(line);
  return m !== null && m.text !== '' && (!m.ordered || m.start === 1);
}

function renderTable(lines: string[], i: number, aligns: Align[], ctx: Ctx): { html: string; next: number } {
  const head = splitRow(lines[i]);
  const cols = aligns.length;
  const cell = (tag: string, text: string | undefined, a: Align) => {
    const attr = a ? ` align="${a}" style="text-align:${a}"` : '';
    return `<${tag}${attr}>${text ? renderInline(text, ctx, 0) : ''}</${tag}>`;
  };
  const row = (tag: string, cells: string[]) =>
    '<tr>' + aligns.map((a, c) => cell(tag, cells[c], a)).join('') + '</tr>';
  let html = `<table>\n<thead>\n${row('th', head.slice(0, cols))}\n</thead>`;
  let j = i + 2;
  const body: string[] = [];
  while (j < lines.length && !isBlank(lines[j]) && !startsBlock(lines[j])) {
    body.push(row('td', splitRow(lines[j]).slice(0, cols)));
    j++;
  }
  if (body.length) html += `\n<tbody>\n${body.join('\n')}\n</tbody>`;
  return { html: html + '\n</table>', next: j };
}

function renderList(lines: string[], i: number, ctx: Ctx, depth: number): { html: string; next: number } {
  const n = lines.length;
  const first = listMarker(lines[i]) as Marker;
  const items: string[][] = [];
  let loose = false;
  let cur = first;
  let j = i + 1;
  for (;;) {
    const itemLines = [cur.text];
    let blanks = 0;
    while (j < n) {
      const l = lines[j];
      if (isBlank(l)) {
        blanks++;
        j++;
        continue;
      }
      if (leadCols(l) >= cur.offset) {
        if (blanks) {
          loose = true;
          for (let b = 0; b < blanks; b++) itemLines.push('');
          blanks = 0;
        }
        itemLines.push(stripCols(l, cur.offset));
        j++;
        continue;
      }
      if (blanks === 0 && !startsBlock(l) && !listMarker(l) && !isBlank(itemLines[itemLines.length - 1])) {
        itemLines.push(l.trimStart()); // lazy continuation
        j++;
        continue;
      }
      break;
    }
    items.push(itemLines);
    const nextM = j < n && !isHr(lines[j]) ? listMarker(lines[j]) : null;
    if (nextM && nextM.ordered === first.ordered && (first.ordered || nextM.ch === first.ch) && leadCols(lines[j]) < cur.offset) {
      if (blanks) loose = true;
      cur = nextM;
      j++;
      continue;
    }
    j -= blanks;
    break;
  }

  const rendered = items.map((itemLines) => {
    let checkbox = '';
    const t = /^\[([ xX])\](?:[ \t]|$)/.exec(itemLines[0]);
    if (t) {
      checkbox = `<input type="checkbox" disabled${t[1] === ' ' ? '' : ' checked'}>`;
      itemLines = [itemLines[0].slice(t[0].length), ...itemLines.slice(1)];
    }
    let inner = renderBlocks(itemLines, ctx, depth + 1, !loose);
    if (checkbox) {
      inner = inner.startsWith('<p>') ? `<p>${checkbox} ${inner.slice(3)}` : `${checkbox} ${inner}`;
    }
    return checkbox ? `<li class="task-list-item">${inner}</li>` : `<li>${inner}</li>`;
  });
  const tag = first.ordered ? 'ol' : 'ul';
  const startAttr = first.ordered && first.start !== 1 ? ` start="${first.start}"` : '';
  return { html: `<${tag}${startAttr}>\n${rendered.join('\n')}\n</${tag}>`, next: j };
}

function renderBlocks(lines: string[], ctx: Ctx, depth: number, tight: boolean): string {
  if (depth > MAX_BLOCK_DEPTH) {
    const text = renderInline(lines.map((l) => l.trim()).join('\n').trim(), ctx, 0);
    return text ? (tight ? text : `<p>${text}</p>`) : '';
  }
  const out: string[] = [];
  const n = lines.length;
  let i = 0;
  while (i < n) {
    const line = lines[i];
    if (isBlank(line)) {
      i++;
      continue;
    }

    const fence = fenceOpen(line);
    if (fence) {
      const body: string[] = [];
      i++;
      while (i < n && !isFenceClose(lines[i], fence)) {
        body.push(fence.indent ? stripCols(lines[i], fence.indent) : lines[i]);
        i++;
      }
      i++; // closing fence (or past the end for an unclosed one)
      const code = body.length ? body.join('\n') + '\n' : '';
      const lang = fence.info.split(/\s+/)[0] ?? '';
      const cls = lang.toLowerCase().replace(/[^a-z0-9_+#.-]/g, '');
      const inner = normalizeLang(lang) ? highlight(code, lang) : esc(code);
      out.push(`<pre><code${cls ? ` class="lang-${cls}"` : ''}>${inner}</code></pre>`);
      continue;
    }

    const h = parseHeading(line);
    if (h) {
      out.push(`<h${h.level}>${renderInline(h.text, ctx, 0)}</h${h.level}>`);
      i++;
      continue;
    }

    if (isHr(line)) {
      out.push('<hr>');
      i++;
      continue;
    }

    if (isQuoteLine(line)) {
      const inner: string[] = [];
      while (i < n) {
        const l = lines[i];
        if (isQuoteLine(l)) inner.push(stripQuote(l));
        else if (inner.length && !isBlank(inner[inner.length - 1]) && !isBlank(l) && !startsBlock(l)) inner.push(l);
        else break;
        i++;
      }
      out.push(`<blockquote>\n${renderBlocks(inner, ctx, depth + 1, false)}\n</blockquote>`);
      continue;
    }

    if (listMarker(line)) {
      const r = renderList(lines, i, ctx, depth);
      out.push(r.html);
      i = r.next;
      continue;
    }

    if (line.trimStart().startsWith('<!--') && leadCols(line) < 4) {
      // HTML comment: dropped entirely
      while (i < n && !lines[i].includes('-->')) i++;
      i++;
      continue;
    }

    if (htmlBlockStart(line)) {
      const block: string[] = [];
      while (i < n && !isBlank(lines[i])) block.push(lines[i++]);
      const html = scrubHtml(block.join('\n'), ctx.images);
      if (html.trim()) out.push(html);
      continue;
    }

    const aligns = tableAt(lines, i);
    if (aligns) {
      const r = renderTable(lines, i, aligns, ctx);
      out.push(r.html);
      i = r.next;
      continue;
    }

    // paragraph
    const para = [line.trimStart()];
    i++;
    while (i < n && !isBlank(lines[i]) && !startsBlock(lines[i]) && !(lines[i].includes('|') && tableAt(lines, i))) {
      para.push(lines[i].trimStart());
      i++;
    }
    const text = renderInline(para.join('\n').trimEnd(), ctx, 0);
    out.push(tight ? text : `<p>${text}</p>`);
  }
  return out.join('\n');
}

/**
 * Renders Markdown (with raw HTML passed through a scrubber) to an HTML fragment.
 * The output is meant for a sandboxed frame, but every piece generated from the text is escaped.
 */
export function renderMarkdown(source: string, options?: RenderOptions): string {
  const ctx: Ctx = { images: options?.images ?? false };
  const text = source.replace(/^\ufeff/, '').replace(/\0/g, '\ufffd').replace(/\r\n?/g, '\n');
  return renderBlocks(text.split('\n'), ctx, 0, false);
}
