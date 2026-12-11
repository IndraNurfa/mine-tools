# Markdown Previewer: design

Status: approved by the user in conversation on 2026-12-11 (with the two changes marked **Changed**).

## Intent

A tool in the Text group for pasting Markdown and seeing it rendered while typing. The user did not say what they will paste into it; it is treated as a general-purpose previewer.

## Goals

- Live preview: the right side updates as the user types, with no button.
- Markdown on one side, preview on the other from 1024 px up; a Write / Preview switch below that (smallest supported width is 768 px).
- Supports headings, bold, italic, strikethrough, inline code, fenced code blocks, quotes, nested and numbered lists, task lists, tables, links, rules and line breaks.
- **Changed:** code blocks have syntax colours.
- **Changed:** raw HTML pasted into the Markdown is rendered, not shown as text.
- Opens with a sample; input is saved like every other tool; has a Reset button.
- Sample, Paste, Clear, Upload and Copy buttons, as in the other text tools.

## Non-goals

- Exporting to HTML or PDF.
- Scroll syncing between the two sides.
- Extended syntax (footnotes, math, diagrams, emoji shortcodes).

## Anti-goals (failure even if it works)

- Pasted content running script or reading the app's data.
- A network request the user did not ask for: remote images, stylesheets, fonts or navigation on load.
- A new runtime dependency (the project parses in-house).

## Constraints

- 100% client-side, no network requests of our own (`CLAUDE.md`).
- Follows `DESIGN.md`: shared components, 28 px controls, names on inputs, tinted switches, one primary action.
- Core logic is pure and tested in `src/core/`; the tool is added to the smoke-test list.

## Approaches considered

1. **In-house renderer to an HTML string, shown in a locked-down frame (chosen).** The renderer escapes everything it generates and passes raw HTML through. The preview is a sandboxed `iframe` (`srcdoc`, no scripts, no same-origin) with a Content-Security-Policy that blocks every load. Safe even if the pass-through misses something. Costs: the preview cannot use the app's fonts and needs its own copy of the typography styles.
2. **In-house renderer to React elements, with an HTML sanitiser.** Fits the app's styling, but rendering arbitrary pasted HTML safely needs a sanitiser, which is either a new dependency or a large piece of security-critical code to write and maintain.
3. **A Markdown library plus DOMPurify.** Least code, but two new runtime dependencies, one of them security-critical, against the project's in-house rule.

Approach 1 was chosen because it is the only one where "render pasted HTML" is safe by construction, not by filtering.

## Design

**Files**

- `src/core/markdown/render.ts`: `renderMarkdown(source, options) → string` (HTML).
- `src/core/markdown/highlight.ts`: `highlight(code, lang) → string` (HTML with `<span class="tok-…">`).
- `src/core/markdown/frame.ts`: `buildFrame(bodyHtml, { images }) → string`, a full document with the preview styles and the policy.
- `src/tools/markdown/MarkdownTool.tsx` and a registry entry (`id: 'markdown'`, group `Text`, `resettable: true`).
- Tests in `src/core/__tests__/markdown.test.ts` and a smoke-test entry.

**Rendering rules**

- Everything generated from text is HTML-escaped. Link and image URLs are allowed only for `http:`, `https:`, `mailto:` and relative or `#` targets; `javascript:` and `data:` links are dropped.
- Raw HTML blocks and inline tags pass through. A pre-pass removes `script`, `iframe`, `object`, `embed`, `base`, `meta`, `link`, `form` and `on*=` attributes as a second layer of defence; the frame is the real boundary.
- A Markdown image becomes a link labelled with its alt text unless **Load images** is on. A raw `<img>` is blocked by the policy unless **Load images** is on.

**The frame**

- `sandbox="allow-popups allow-popups-to-escape-sandbox"`: no scripts, no same-origin, no forms. Links open in a new tab.
- Policy: `default-src 'none'; style-src 'unsafe-inline'; img-src data:` and, only when **Load images** is on, `img-src data: https: http:`.
- The frame document is rebuilt on every change (debounced through `useDeferredValue`, so large documents do not block typing).

**Syntax colours**

- Small regex tokenisers for JavaScript/TypeScript, JSON, shell, Python, CSS, HTML/XML, SQL, YAML, Go and diff. Unknown languages render plain.
- Colours: keywords `primary`, strings amber, numbers `primary-soft`, comments `mute` italic, names and types blue; a "Syntax colours" note goes into `DESIGN.md`.

**Tool**

- Left: Markdown editor (plain `textarea`, monospace) with the standard pane header. Right: the preview frame, with a **Load images** switch.
- Below 1024 px a Write / Preview `Segmented` switch replaces the two panes.
- Persisted keys: `markdown:input`, `markdown:images` (default off), `markdown:view`.

## Left to the builder

- Exact preview typography (sizes follow `DESIGN.md`'s scale scaled for reading).
- Which edge cases of nested lists and tables to cover beyond the common ones.
- Test sample set.
