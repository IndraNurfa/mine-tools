// Small in-house syntax highlighter for fenced code blocks in the Markdown
// previewer. One combined alternation regex per language, walked with a global
// match loop, so earlier rules win and spans never nest.

type Cls = 'tok-kw' | 'tok-str' | 'tok-num' | 'tok-com' | 'tok-name' | 'tok-key';
interface Rule {
  cls: Cls;
  /** Regex source. Must not contain capturing groups. */
  src: string;
}
interface Lang {
  rules: Rule[];
  flags: string;
}

const words = (list: string) => `\\b(?:${list.split(' ').join('|')})\\b`;

const DQ = '"(?:[^"\\\\\\n]|\\\\.)*"?';
const SQ = "'(?:[^'\\\\\\n]|\\\\.)*'?";
const NUM = '\\b(?:0[xX][\\da-fA-F]+|\\d+\\.?\\d*(?:[eE][+-]?\\d+)?)n?\\b';
const CALL = '\\b[A-Za-z_$][\\w$]*(?=\\()';
const HASH_COM = '#[^\\n]*';
const C_COM = '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)';

const LANGS: Record<string, Lang> = {
  js: {
    flags: 'g',
    rules: [
      { cls: 'tok-com', src: C_COM },
      { cls: 'tok-str', src: `${DQ}|${SQ}|\`(?:[^\`\\\\]|\\\\[\\s\\S])*\`?` },
      { cls: 'tok-num', src: NUM },
      {
        cls: 'tok-kw',
        src: words(
          'const let var function return if else for while do switch case break continue new class extends import export from default async await try catch finally throw typeof instanceof in of this super null undefined true false interface type enum implements public private protected readonly as void yield static',
        ),
      },
      { cls: 'tok-name', src: CALL },
    ],
  },
  json: {
    flags: 'g',
    rules: [
      { cls: 'tok-key', src: '"(?:[^"\\\\\\n]|\\\\.)*"(?=\\s*:)' },
      { cls: 'tok-str', src: DQ },
      { cls: 'tok-num', src: '-?\\b\\d+\\.?\\d*(?:[eE][+-]?\\d+)?\\b' },
      { cls: 'tok-kw', src: words('true false null') },
    ],
  },
  shell: {
    flags: 'g',
    rules: [
      { cls: 'tok-com', src: `(?:^|(?<=\\s))${HASH_COM}` },
      { cls: 'tok-str', src: `${DQ}|${SQ}` },
      { cls: 'tok-name', src: '\\$(?:\\{[^}\\n]*\\}|\\w+)' },
      { cls: 'tok-num', src: NUM },
      {
        cls: 'tok-kw',
        src: words(
          'if then else elif fi for while until do done case esac in function return exit export local echo cd source set unset read',
        ),
      },
    ],
  },
  python: {
    flags: 'g',
    rules: [
      { cls: 'tok-com', src: HASH_COM },
      {
        cls: 'tok-str',
        src: `"""[\\s\\S]*?(?:"""|$)|'''[\\s\\S]*?(?:'''|$)|${DQ}|${SQ}`,
      },
      { cls: 'tok-num', src: NUM },
      {
        cls: 'tok-kw',
        src: words(
          'def class return if elif else for while in not and or is import from as with try except finally raise pass break continue lambda yield None True False global nonlocal async await del assert',
        ),
      },
      { cls: 'tok-name', src: CALL },
    ],
  },
  css: {
    flags: 'g',
    rules: [
      { cls: 'tok-com', src: '\\/\\*[\\s\\S]*?(?:\\*\\/|$)' },
      { cls: 'tok-str', src: `${DQ}|${SQ}` },
      { cls: 'tok-kw', src: '@[\\w-]+' },
      { cls: 'tok-key', src: '(?<![\\w-])[\\w-]+(?=\\s*:(?!:))' },
      {
        cls: 'tok-num',
        src: '#[\\da-fA-F]{3,8}\\b|-?(?:\\d*\\.)?\\d+(?:px|em|rem|%|vh|vw|ms|s|deg|fr)?',
      },
      { cls: 'tok-name', src: '[.#][A-Za-z_][\\w-]*' },
    ],
  },
  html: {
    flags: 'g',
    rules: [
      { cls: 'tok-com', src: '<!--[\\s\\S]*?(?:-->|$)' },
      { cls: 'tok-kw', src: '<[!?\\/]?[A-Za-z][\\w:-]*|\\/?>' },
      { cls: 'tok-str', src: `${DQ}|${SQ}` },
      { cls: 'tok-key', src: '(?<![\\w:@.-])[\\w:@.-]+(?=\\s*=)' },
    ],
  },
  sql: {
    flags: 'gi',
    rules: [
      { cls: 'tok-com', src: '--[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)' },
      { cls: 'tok-str', src: "'(?:[^']|'')*'?" },
      { cls: 'tok-num', src: NUM },
      {
        cls: 'tok-kw',
        src: words(
          'select from where and or not insert into values update set delete create table drop alter add index join left right inner outer full on as group by order having limit offset distinct union all null is in like between exists case when then else end primary key foreign references default asc desc count sum avg min max',
        ),
      },
    ],
  },
  yaml: {
    flags: 'g',
    rules: [
      { cls: 'tok-com', src: `(?:^|(?<=\\s))${HASH_COM}` },
      { cls: 'tok-key', src: '(?<![\\w.-])[\\w.-]+(?=[ \\t]*:(?:[ \\t]|$))' },
      { cls: 'tok-str', src: `${DQ}|${SQ}` },
      { cls: 'tok-num', src: '-?\\b\\d+\\.?\\d*\\b' },
      { cls: 'tok-kw', src: words('true false null yes no') },
    ],
  },
  go: {
    flags: 'g',
    rules: [
      { cls: 'tok-com', src: C_COM },
      { cls: 'tok-str', src: `${DQ}|${SQ}|\`[^\`]*\`?` },
      { cls: 'tok-num', src: NUM },
      {
        cls: 'tok-kw',
        src: words(
          'func package import return if else for range switch case default break continue go defer select chan map struct interface type var const nil true false fallthrough goto',
        ),
      },
      { cls: 'tok-name', src: CALL },
    ],
  },
  diff: {
    flags: 'gm',
    rules: [
      { cls: 'tok-com', src: '^(?:\\+\\+\\+|---|diff|index)[^\\n]*' },
      { cls: 'tok-name', src: '^@@[^\\n]*' },
      { cls: 'tok-str', src: '^\\+[^\\n]*' },
      { cls: 'tok-kw', src: '^-[^\\n]*' },
    ],
  },
};

const ALIASES: Record<string, string> = {
  js: 'js', jsx: 'js', javascript: 'js', mjs: 'js', cjs: 'js',
  ts: 'js', tsx: 'js', typescript: 'js',
  json: 'json', jsonc: 'json', json5: 'json',
  sh: 'shell', bash: 'shell', zsh: 'shell', shell: 'shell', console: 'shell',
  py: 'python', python: 'python',
  css: 'css',
  html: 'html', xml: 'html', svg: 'html',
  sql: 'sql',
  yml: 'yaml', yaml: 'yaml',
  go: 'go', golang: 'go',
  diff: 'diff', patch: 'diff',
};

export function normalizeLang(lang: string): string | null {
  return ALIASES[lang.trim().toLowerCase()] ?? null;
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ESC[c]);

const compiled = new Map<string, { re: RegExp; classes: Cls[] }>();

function compile(name: string) {
  let c = compiled.get(name);
  if (!c) {
    const lang = LANGS[name];
    c = {
      re: new RegExp(lang.rules.map((r) => `(${r.src})`).join('|'), lang.flags),
      classes: lang.rules.map((r) => r.cls),
    };
    compiled.set(name, c);
  }
  return c;
}

export function highlight(code: string, lang: string): string {
  const name = normalizeLang(lang);
  if (!name) return escapeHtml(code);
  const { re, classes } = compile(name);
  re.lastIndex = 0;
  let out = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code))) {
    if (m[0] === '') {
      re.lastIndex++;
      continue;
    }
    let g = 1;
    while (m[g] === undefined) g++;
    out += escapeHtml(code.slice(last, m.index));
    out += `<span class="${classes[g - 1]}">${escapeHtml(m[0])}</span>`;
    last = m.index + m[0].length;
  }
  return out + escapeHtml(code.slice(last));
}
