# Markdown Previewer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Text-group tool that renders pasted Markdown (including pasted HTML) live, with syntax-coloured code blocks, safely.

**Architecture:** Pure functions in `src/core/markdown/` turn Markdown into an HTML string and wrap it in a locked-down document; the tool shows that document in a sandboxed `iframe` (`srcdoc`). Nothing in the pasted content can run script or load a resource.

**Tech Stack:** React 19, TypeScript, Tailwind, Vitest. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-11-markdown-previewer-design.md`

## Global Constraints

- No new runtime dependency; parse and highlight in-house.
- No network request of our own: the frame policy is `default-src 'none'; style-src 'unsafe-inline'; img-src data:`, and `img-src data: https: http:` only while **Load images** is on.
- Frame sandbox is exactly `allow-popups allow-popups-to-escape-sandbox` (no `allow-scripts`, no `allow-same-origin`, no `allow-forms`).
- Link and image URLs are allowed only for `http:`, `https:`, `mailto:`, relative paths and `#` anchors.
- Smallest supported width is 768 px; two panes from 1024 px, a Write / Preview `Segmented` switch below.
- Follow `DESIGN.md`: shared `TextBtn` / `Segmented` / `PaneHeader`, names on every input, one primary action, tinted switches.
- Tool id `markdown`, route `/markdown`, group `Text`, `resettable: true`; persisted keys `markdown:input`, `markdown:images` (default `false`), `markdown:view`.
- Add the tool to `src/tools/__tests__/smoke.test.tsx`.

## Review Focus

1. Pasted `<script>`, `<img onerror=…>`, `<a href="javascript:…">`, `<meta http-equiv="refresh">`, `<iframe>`: nothing executes or navigates; tested in Task 2 (render) and Task 3 (frame policy).
2. Empty input and whitespace-only input render an empty preview without throwing: Task 2.
3. An unclosed code fence or unclosed HTML tag does not swallow the rest of the page or throw: Task 2.
4. Windows line endings (`\r\n`) render the same as `\n`: Task 2.
5. A 1 MB document renders in under a second, so typing stays responsive: Task 2.

---

### Task 1: Syntax highlighter

**Files:**
- Create: `src/core/markdown/highlight.ts`
- Test: `src/core/__tests__/highlight.test.ts`

**Interfaces:**
- Produces: `highlight(code: string, lang: string): string` returns HTML-escaped code with `<span class="tok-kw|tok-str|tok-num|tok-com|tok-name|tok-key">` around tokens, and plain escaped text for an unknown language. `normalizeLang(lang: string): string | null` maps aliases (`js`, `jsx`, `ts`, `tsx`, `sh`, `bash`, `zsh`, `shell`, `py`, `yml`, `html`, `xml`, `golang`) to a canonical name, or `null`.

- [ ] **Step 1: Write the failing tests** in `highlight.test.ts`:
  - `colours a JavaScript keyword, string and number`: `highlight('const a = "x" + 1', 'js')` contains `<span class="tok-kw">const</span>`, `<span class="tok-str">&quot;x&quot;</span>` and `<span class="tok-num">1</span>`.
  - `escapes HTML in every language`: `highlight('<b>&</b>', 'nope')` equals `&lt;b&gt;&amp;&lt;/b&gt;`.
  - `does not colour inside strings or comments`: in `// const x` and `"const"` the word `const` has no `tok-kw` span.
  - `covers each supported language`: one short snippet each for json, shell, python, css, html, sql, yaml, go, diff produces at least one `tok-` span.
  - `normalizes aliases`: `normalizeLang('TSX')` is `'js'` (one canonical `js` covers JavaScript, TypeScript, JSX and TSX), `normalizeLang('yml')` is `'yaml'`, `normalizeLang('klingon')` is `null`.
  - `is linear on large input`: a 500 KB string highlights in under 500 ms.
- [ ] **Step 2: Run** `npx vitest run src/core/__tests__/highlight.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `highlight.ts`. One ordered list of `{ cls, re }` rules per canonical language (comments and strings first, then numbers, keywords, names), combined into one alternation regex per language and walked with a global match loop (not a per-character sticky scan, which is too slow for the 500 KB test), so earlier rules win and no span nests inside another. Canonical languages: js (JS/TS/JSX), json, shell, python, css, html (also xml), sql, yaml, go, diff.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git add src/core/markdown/highlight.ts src/core/__tests__/highlight.test.ts && git commit -m "feat: add a small syntax highlighter for the Markdown previewer"`

### Task 2: Markdown renderer

**Files:**
- Create: `src/core/markdown/render.ts`
- Test: `src/core/__tests__/markdown.test.ts`

**Interfaces:**
- Consumes: `highlight`, `normalizeLang` from Task 1.
- Produces: `interface RenderOptions { images: boolean }` and `renderMarkdown(source: string, options?: RenderOptions): string` (HTML fragment; `images` defaults to `false`). `isSafeUrl(url: string): boolean`.

- [ ] **Step 1: Write the failing tests** in `markdown.test.ts`:
  - Blocks: `# A` gives `<h1>A</h1>`; `---` gives `<hr>`; `> q` gives `<blockquote>`; nested `- a\n  - b` gives a `<ul>` inside an `<li>`; `1. a\n2. b` gives `<ol>`; `- [x] done` gives a disabled checked checkbox; a pipe table gives `<table>` with `<thead>` and a right-aligned column for `---:`; a ragged row is padded, and `\|` stays inside its cell.
  - Inline: `**b**`, `*i*`, `~~s~~`, `` `c<d>` `` (escaped), `[t](https://x.test)` gives an anchor with `rel="noopener noreferrer"`, and a bare `https://x.test` is linked.
  - Code: a ```` ```js ```` fence uses `highlight` output inside `<pre><code class="lang-js">`; an unknown language is plain escaped text.
  - Raw HTML passes through: `<b>x</b>` and `<details><summary>s</summary>t</details>` are present unchanged.
  - Safety: output of `<script>alert(1)</script>` has no `<script`; `<img src=x onerror=alert(1)>` has no `onerror`; `[x](javascript:alert(1))` has no `javascript:`; `<iframe`, `<object`, `<embed`, `<base`, `<meta`, `<link`, `<form` tags are removed; raw `<a href="javascript:alert(1)">` and `<img src="data:text/html,x">` lose the unsafe attribute (raw HTML `href`, `src`, `action`, `formaction` and `xlink:href` go through `isSafeUrl`, except `data:image/` in `src`); `isSafeUrl` accepts `https://a`, `mailto:a@b`, `/p`, `#h` and rejects `javascript:x`, `data:text/html,x`, `vbscript:x`, including with leading spaces, tabs or mixed case.
  - Images: `![alt](https://x.test/a.png)` renders as a link whose text is `alt` while `images` is `false`, and as `<img>` when `true`; an unsafe image URL is never an `<img>`.
  - Review focus: `renderMarkdown('')` and `renderMarkdown('  \n ')` return `''`; an unclosed fence renders the remaining text inside a code block; `<div` with no closing `>` is escaped as text and later paragraphs still render; `\r\n` input equals the `\n` output; a 1 MB document renders in under 1000 ms.
- [ ] **Step 2: Run** `npx vitest run src/core/__tests__/markdown.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `render.ts` as a line-based block parser (fences, headings, rules, quotes, lists with indentation levels, tables, raw HTML blocks, paragraphs) plus an inline pass over escaped text. Raw HTML blocks go through a tag-level scrub that drops the unsafe tags listed above and every `on*` attribute, and `isSafeUrl` guards every `href` and `src`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git add src/core/markdown/render.ts src/core/__tests__/markdown.test.ts && git commit -m "feat: render Markdown and pasted HTML to a safe HTML string"`

### Task 3: Frame document

**Files:**
- Create: `src/core/markdown/frame.ts`
- Test: `src/core/__tests__/markdownFrame.test.ts`

**Interfaces:**
- Produces: `FRAME_SANDBOX: string` (value from Global Constraints) and `buildFrame(bodyHtml: string, options: { images: boolean }): string`, a complete HTML document: a `<meta http-equiv="Content-Security-Policy">` first in `<head>`, the preview stylesheet, then the body.

- [ ] **Step 1: Write the failing tests** in `markdownFrame.test.ts`:
  - `blocks every load by default`: the policy in `buildFrame('x', { images: false })` is exactly `default-src 'none'; style-src 'unsafe-inline'; img-src data:`.
  - `allows images only when asked`: with `images: true` it contains `img-src data: https: http:` and nothing else changes.
  - `puts the policy before any content`: the policy meta appears before `</head>` and before the body markup, even when the body contains `<meta http-equiv="refresh">`.
  - `FRAME_SANDBOX has no script or same-origin`: it does not contain `allow-scripts` or `allow-same-origin`.
  - `styles every syntax class`: the stylesheet defines all six `tok-` classes, plus `pre`, `table`, `blockquote`, `code`.
- [ ] **Step 2: Run** `npx vitest run src/core/__tests__/markdownFrame.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `frame.ts`. Dark theme from `DESIGN.md` tokens (canvas `#101010`, ink `#f2f2f2`, primary `#00d992`, hairline `#3d3a39`); system font stack, because the sandboxed frame cannot load the app's fonts. Syntax colours: keyword primary, string `#fbbf24`, number `#2fd6a1`, comment `#9ca3af` italic, name and type `#60a5fa`, key primary.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git add src/core/markdown/frame.ts src/core/__tests__/markdownFrame.test.ts && git commit -m "feat: add the locked-down preview document"`

### Task 4: The tool

**Files:**
- Create: `src/tools/markdown/MarkdownTool.tsx`
- Modify: `src/registry.ts` (add the entry after `case`), `src/tools/__tests__/smoke.test.tsx` (add the tool to its list), `DESIGN.md` (add a "Syntax colours" note under Colors), `README.md` (one line in the tool list if the README lists tools)

**Interfaces:**
- Consumes: `renderMarkdown` (Task 2), `buildFrame` and `FRAME_SANDBOX` (Task 3).
- Produces: `export const MarkdownTool: React.FC`.

- [ ] **Step 1: Add the failing smoke test**: add `['markdown', () => import('../markdown/MarkdownTool.tsx'), 'MarkdownTool']` to the list in `smoke.test.tsx`. Run `npx vitest run src/tools/__tests__/smoke.test.tsx`. Expected: FAIL (module not found).
- [ ] **Step 2: Implement `MarkdownTool`.** Left pane: `PaneHeader` (title "Markdown", paste, clear, copy) with Sample and Upload (`FileButton`) in `extra`, and a `textarea` with `aria-label="Markdown"`. Right pane: `PaneHeader` "Preview" with a **Load images** `Check`, and the `iframe` (`title="Markdown preview"`, `sandbox={FRAME_SANDBOX}`, `srcDoc={buildFrame(renderMarkdown(useDeferredValue(input), { images }), { images })}`). From `lg` two panes side by side; below it a `Segmented` Write / Preview switch (`markdown:view`). Use a sample covering every supported element, a table, a code block per highlighted language group and one HTML `<details>`.
- [ ] **Step 3: Register** the tool: id `markdown`, name `Markdown Previewer`, description `Live preview of Markdown and HTML, with syntax-coloured code`, icon `FileText` from lucide-react, group `Text`, route `/markdown`, `resettable: true`.
- [ ] **Step 4: Run** `npm test` and `npm run build`. Expected: all tests pass (including the new smoke test and registry checks); build succeeds.
- [ ] **Step 5: Verify in the browser** (`preview_start`, then `/markdown`): typing updates the preview with no button; a pasted `<script>alert(1)</script>` and `<img src=x onerror=alert(1)>` do nothing; the console shows no policy-violation errors from the sample; Load images off shows a link in place of a remote image; at 768 px the Write / Preview switch appears and nothing is cut off.
- [ ] **Step 6: Commit** `git add src/tools/markdown src/registry.ts src/tools/__tests__/smoke.test.tsx DESIGN.md README.md && git commit -m "feat: add a live Markdown previewer tool"`
