const F = '```';

export const SAMPLE = `# Markdown preview

Write on the left, read on the right. Text can be **bold**, *italic*, ~~struck~~ or \`inline code\`, and a [link](https://example.com) opens in a new tab.

## Lists

1. First step
2. Second step

- Fruit
  - Apple
  - Pear
- Vegetables

### Task list

- [x] Write it
- [ ] Ship it

## Table

| Name  | Type   | Count |
| ----- | :----- | ----: |
| alpha | string |    12 |
| beta  | number |     7 |

> A blockquote with a <kbd>Ctrl</kbd> + <kbd>K</kbd> shortcut.

---

<details>
<summary>More detail</summary>

Hidden until opened.

</details>

![Remote image](https://placehold.co/240x80/png)

## Code

${F}js
const sum = (a, b) => a + b;
console.log(sum(1, 2)); // 3
${F}

${F}json
{ "name": "demo", "count": 3, "ok": true }
${F}

${F}sh
npm install && npm run build
${F}

${F}python
def greet(name):
    return f"Hello, {name}"
${F}

${F}css
a:hover { color: #00d992; margin: 0 4px; }
${F}

${F}html
<a href="/docs" class="link">Docs</a>
${F}

${F}sql
SELECT id, name FROM users WHERE active = 1;
${F}

${F}yaml
name: demo
steps: [build, test]
${F}

${F}go
func main() {
    fmt.Println("hi")
}
${F}

${F}
plain text, no language
${F}

${F}diff
- old line
+ new line
${F}
`;
