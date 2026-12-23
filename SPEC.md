# vdoc Markdown V1.3 specification

**vdoc Markdown** (**vdoc md** for short) is GitHub-Flavored Markdown plus a small set of blocks for standard browser UI components: cards, tabs, callouts, metrics, filter tables, timelines and more. Files use the `.vdocmd` extension. The folder, package and CLI are called `vdocmd`.

This document specifies version 1.3 of the format: the syntax, how each construct renders, the canonical spacing written by `vdocmd fmt`, lint codes, themes and named styles. Section 1 lists the implicit behaviours of the first version and what V1.3 does with each; the rules themselves are in sections 2 to 13. How V1.3 changed between design revisions is recorded in [CHANGELOG.md](CHANGELOG.md). The design decisions behind the rules, with their rationale and rejected alternatives, are recorded in [`decisions/`](decisions/).

**The rule:** nothing changes meaning unless the author wrote it explicitly, or it is standard Markdown practice. Values, numbers and dates are shown exactly as written.

## The design test

The author's goal: *"Easy text based formatting for normal standard UI browser components."* vdoc Markdown *"should be a general use case tool that extends markdown and makes markdown more readable in a browser."*

**Every feature, existing or proposed, must pass all five checks.**

| # | Check | In the author's words |
|---|---|---|
| T1 | **The text file stays readable.** The raw `.vdocmd` reads well in a text editor and on GitHub. | "If we make the text file unreadable then we are failing." |
| T2 | **The UI items people expect in a browser are supported**: badges, colors, tabs, cards, KPI tiles, tables and so on. | "If we can't support general use case expected UI items then we are failing." |
| T3 | **No clutter.** The syntax is as small as the job allows. | "If we clutter the text file making it unreadable then we are failing." |
| T4 | **No conventions or assumptions that give unexpected results.** | "If we make conventions and assumptions that a user doesn't want and has some unexpected result then we are failing." |
| T5 | **Nothing happens automatically unless it is established standard practice.** General functionality comes before guesswork. | "Just doing something automatically if it is not a standard practice is not something I want. I want general functionality before some guess work." |

How we apply it:

- **The renderer never guesses meaning.** If text changes how something looks or behaves, the author wrote it explicitly, or the behaviour is standard practice in other Markdown tools. Every audit verdict below cites which tools.
- **Tools may repair input.** `vdocmd fmt` and `vdocmd lint` may rewrite sloppy input or suggest fixes. The author sees the diff, so nothing happens silently. Input tolerance (accepting case, spacing and aliases that have exactly one meaning) is also fine. Old V1 syntax is not carried forward; `fmt` only offers trivial rewrites for it.
- **Layout is not meaning.** Responsive layout (column count, mobile stacking) is presentation. Browsers and CSS already do it, and it never changes what the text says.

---

## 0. Changes from earlier versions

The tables that record how V1.3 changed from the prototype and through its design revisions are in [CHANGELOG.md](CHANGELOG.md).

---

## 1. Audit: every implicit or inferred behaviour

This audit lists every behaviour of the first working version (the prototype) that decided something the author did not write, and records what V1.3 does with it.

The **Standard?** column names tools that do the same thing, or says "ours" if we invented it. The verdicts are:

- **KEEP**: the behaviour is input tolerance or standard practice.
- **EXPLICIT**: the feature stays, but only when the author writes it.
- **STANDARD**: the behaviour is replaced by the established form.
- **DROP**: the behaviour is removed.

| # | Behaviour | Where today | Standard? | Verdict | V1.3 rule |
|---|---|---|---|---|---|
| A1 | A paragraph made only of `Key: Value` lines renders as property chips | `parseMetaParagraph`, `inferRule` | **Ours.** The nearest standards are all explicit: YAML front matter, Dataview/Logseq `key:: value` (double colon, plugins) and definition lists (Pandoc, PHP Markdown Extra, markdown-it-deflist, MyST). | **EXPLICIT** | `::: props` block (§7.5). Outside it, `Owner: Ops` is just a paragraph. |
| A2 | The status words Done, In progress, Open, At risk and Blocked are auto-colored in table cells, single-word list items and property values | `matchStatus` | **Ours.** GitHub, Jira and Notion labels are all chosen explicitly. | **DROP** | Use a badge (`[Done]{.badge .green}`) or a value rule the author writes (§10.2). |
| A3 | `fmt` Title-cases property keys and normalizes status words (`done` → `Done`) | fmt | A tool action | **DROP** | Nothing is left to normalize once A1 and A2 are gone. |
| A4 | `YYYY-MM-DD` is shown as `Dec 20, 2026`; timeline `YYYY-MM` is shown as `Feb 2027` | `formatDate`, `formatMonth` | **Ours**, and the result depends on the reader's locale. | **DROP** | The text is shown exactly as written. A `<time datetime>` attribute may still be added: it is invisible and standard HTML. |
| A5 | In metrics, a trailing `(…)` is read as the delta | `renderMetrics` regex | **Ours.** the author rejected it. | **DROP** | Write the delta as a span, `[+8%]{.up .green}` (§8). Parentheses are just text. |
| A6 | The trend arrow comes from the delta's sign | `trendOf` | Partly standard. Streamlit `st.metric` and Evidence BigValue take the sign of a **typed number**. Reading a sign out of free text is ours. Explicit precedents: Tremor `deltaType="increase"`, Streamlit `delta_arrow="up"\|"down"\|"off"`. | **EXPLICIT** | The span words `.up`, `.down` and `.flat` |
| A7 | `good=up\|down` colors the trend | metrics opener | Prior art: Evidence `down_is_good`, Streamlit `delta_color="inverse"`, Tremor `isIncreasePositive`. It is explicit, but the color is still *computed* from the direction. | **DROP** (rev 3) | The author writes the color on the delta: `[-0.4%]{.down .green}`. Nothing is computed. |
| A8 | Number formatting (`1250000` → `1.25M`, with exceptions for years, ZIP codes and leading zeros) | `formatMetricValue` | **Ours**, and it is a heuristic | **DROP** | The value is shown verbatim. |
| A9 | Progress reads `60%`, `3/5` or a bare number of 100 or less | `progressValue` | `%` and `a/b` are unambiguous inside an explicit `::: progress` block, and render as the native `<progress>` element. A bare number is a guess. | **KEEP** `%` and `a/b`; **DROP** the bare number | A bare number shows as text with no bar, and gets W211. |
| A10 | Timeline: the label is the "when", the value is the event | timeline block | The block is explicit | **KEEP** | The label is shown verbatim. |
| A11 | Steps: a `-` list is numbered | steps block | The block is explicit | **KEEP** | |
| A12 | Child titles come from headings (the first heading's level) | rev 1 §3 | **Standard.** Quarto `::: {.panel-tabset}` and R Markdown `{.tabset}` make each heading a tab. Pandoc derives the slide level from headings. Explicit-marker tools also exist: MkDocs Material `=== "Tab"`, MyST `{tab-item} Label`, Docusaurus `<TabItem label>`. | **KEEP** | With `+++ Label` as the explicit marker (§4). |
| A13 | A heading on the first body line of a panel block is its title | rev 1 §3.1 | **Standard.** In Quarto callouts, a heading as the first element becomes the callout title. | **KEEP** | §4.1 |
| A14 | Content before the first child renders as an intro | rev 1 §3.4 | Deterministic, and nothing is lost | **KEEP** | |
| A15 | `cols=auto` (1–3 children → that many columns, 4 → 2, 5–6 → 3, 7+ → 4) | `autoCols` | Presentation only. Responsive grids that fit children to the width are normal CSS practice. sphinx-design asks for explicit columns. | **KEEP** as a layout default | `cols=N` always wins. The rule is documented so the result is predictable. |
| A16 | Mobile layout switches by container width | viewer CSS | **Standard** responsive design (media and container queries) | **KEEP** | `mobile=` sets it explicitly. |
| A17 | A bare block name: `::: cards` | opener | **Standard.** Pandoc `fenced_divs` treats a single unbraced word as a class. markdown-it-container, Docusaurus `:::tip` and VitePress `::: tip` work the same way. | **KEEP** | |
| A18 | A bare callout tone: `::: callout warning` | opener | **Standard.** Docusaurus `:::warning`, VitePress `::: warning`, MkDocs `!!! warning`, GitHub `> [!WARNING]`, Obsidian `> [!warning]` | **KEEP** (canonical, decided) | |
| A19 | Tone aliases: `::: warning` = callout warning; `alert` and `admonition` = callout | opener | The same precedent as A18 | **KEEP** (input tolerance) | `fmt` rewrites them to `::: callout warning`. |
| A20 | Other bare values resolve to the one option that accepts them (`::: cards carousel` → `mobile=carousel`) | rev 1 §1.2 | **Ours.** It guesses which option a word belongs to. | **DROP** from the renderer | The word is ignored with W208 ("write key=value"). `fmt` may rewrite it. |
| A21 | Bare flags: `search`, `collapse`, `open` | opener | **Standard** HTML boolean attributes (`<details open>`) | **KEEP** | |
| A22 | No tone gives a plain note | callout | Decided. GitHub, Docusaurus and VitePress all have a neutral `note`. | **KEEP** | |
| A23 | Forgiving parser: case, spacing, `:::{x}`, `key: value` → `key=value` | SPEC rule 1 | Input tolerance; each form has exactly one meaning | **KEEP** | `fmt` canonicalizes. |
| A24 | Out-of-range values are clamped (`cols=6` → 4); unknown options are dropped | SPEC rule 4 | Tolerance with a visible lint | **KEEP** | The viewer's warnings panel lists it. |
| A25 | Auto-recovery: an unclosed block closes before the next `#`/`##` heading (rev 1: before a heading above the child level) | SPEC rule 3, rev 1 §3.5 | **Ours.** In CommonMark, an unclosed code fence runs to the end of its container or the document. markdown-it-container does the same. | **STANDARD** | It closes at the parent's closer or at end of file, with W101 and a warning banner at the top of the page (decided). `vdocmd fmt` inserts the closer before the next `#`/`##` heading as a reviewable fix. |
| A26 | Bold is never a title | SPEC rule 4 | This is anti-inference | **KEEP** | |
| A27 | Setext headings are never child titles | rev 1 §3.2 | Deterministic | **KEEP** | |
| A28 | `uses: theme=NAME` on line 1 sets the theme | SPEC header | **Ours**, and it is exactly the "a Key: Value line does something" pattern. Front matter is the standard: Jekyll, Hugo, Pandoc, Quarto, MyST, Docusaurus and Obsidian Properties use it, and GitHub renders it as a small table. | **STANDARD** | Front matter `theme: NAME` or a `::: theme` block (open decision O9). `uses:` is not read; W105 and `fmt` rewrite it. |
| A29 | Tooltip: `[term](# "definition")` | `inferRule` | **Standard** CommonMark link title, which browsers show natively on hover. It is explicit for each use. | **KEEP** | We do **not** adopt markdown-it-abbr's `*[OLTP]:`, because it applies to every occurrence automatically. |
| A30 | Footnotes with hover preview | markdown-it-footnote | **Standard** GFM footnotes; the preview is presentation | **KEEP** | |
| A31 | ` ```mermaid ` fences render diagrams | viewer | **Standard** on GitHub, GitLab, Obsidian, Docusaurus and Quarto | **KEEP** | |
| A32 | Bare URLs become links (`linkify: true`) | `render.js` | **Standard** GFM autolink extension | **KEEP** | |
| A33 | Legacy forms (`--- Label`, `:::{x} Title`) are still read | rev 1 | Deprecated input with exactly one meaning | **DROP** from the renderer (decided: pre-release, no deprecation paths) | They render as plain text (or are ignored on the opener), with W303 and W206. `fmt` rewrites them, because those are trivial fixes. |
| A34 | Unknown blocks render as a container with an "unknown block" chip | plugin | Visible, and nothing is guessed | **KEEP** | |
| A35 | A theme name that isn't installed falls back to the default theme | viewer | Visible in the warnings panel | **KEEP** | |
| A36 | `highlight=Value:color` on a table opener | rev 1 §7.4 | Ours, but **explicit**: a rule about named values, like spreadsheet conditional formatting or Notion's per-option colors | **REPLACED** (rev 3) | The author: "it is doing too much." Value styles become named YAML styles in front matter (§10.2, decided in revision 4). Only listed values are styled. |
| A37 | Board: bullets are the items; steps: list → numbered steps | blocks | The block is explicit | **KEEP** | |

Net effect: six behaviours are dropped (A2, A4, A5, A7, A8, A33). Four become explicit or standard (A1, A6, A25, A28), and one is replaced (A36). A20 leaves the renderer. Everything kept is either input tolerance, presentation, or standard in at least one major Markdown tool.

---

## 2. Openers: every option is key=value

### 2.1 The implicit first key is `block` (decided)

`::: cards mobile=carousel cols=3` is exactly `::: block=cards mobile=carousel cols=3`.

`block` was chosen because the author already uses the word ("`:::` is a block"), and so do the lint messages (W201) and the code (`BLOCKS` in `src/schema.js`). `type` is overloaded: GitHub calls `[!WARNING]` a type. `kind` is vague. No block has an option named `block`, so the key can never collide. Nobody needs to write `block=` in practice. It exists only so that the grammar is uniform.

### 2.2 Bare words on the opener

1. **The first bare word is the block.** This is Pandoc's "single unbraced word" rule, and the same as markdown-it-container.
2. A known **flag** for that block becomes `flag=true`. The flags are `search`, `collapse` and `open`.
3. **Callout only:** a bare tone word is the tone, as in `::: callout warning`. This form is **canonical**.
4. Anything else is **ignored** and gets lint **W208** ("bare value; write key=value"). The renderer does not guess which option was meant. `vdocmd fmt` may rewrite `carousel` to `mobile=carousel` when exactly one option accepts it. The author sees that change in the diff.

### 2.3 Spelling

- The canonical opener is `::: cards`, with one space. `:::cards`, `:::{cards}` and `::: {Cards}` are accepted, and `fmt` normalizes them.
- Values with spaces or commas use double quotes: `filter="Due date",Owner`.
- `key: value` is accepted as `key=value` for known keys.
- **Long opener lines are acceptable.** `fmt` never wraps them, and there is no multi-line options form.

### 2.4 What goes on the opener

| On the opener (formatting) | Never on the opener |
|---|---|
| the block name, the callout tone | titles, captions, labels |
| layout: `cols=`, `mobile=`, `dir=`, `width=`, `density=` | any text that renders on the page |
| theme scope: `theme=` (section only); named styles: `style=name`, `style=a,b`, `style=name:Column` (§10.2) | CSS, classes, inline `style="…"`, hex colors |
| behaviour: `search`, `collapse`, `open`, `sort=`, `filter=`, `limit=` | |
| column visibility: `hide=` | style definitions (they live in front matter, §10.2) |

**Nothing written on the opener is rendered as text.** Titles move into the body. The old `:::{x} Title` form is not read: the words are ignored with W206, and `fmt` moves the title. In a panel block, the title becomes a heading on the first body line. In a child block, it becomes a heading above the block, one level higher than the child titles.

---

## 3. Ordinary Markdown inside blocks

`-`, `*` and `+` are the standard **unordered** list markers. `1.` and `1)` mark **ordered** lists. Inside a block, everything is ordinary GFM except four kinds of line: the opener, the closer, `+++` markers and title headings (§4).

| Block | Accepted body | Canonical (`fmt`) |
|---|---|---|
| metrics, progress, timeline, props | list items with any marker, or bare `Label: value` lines | `- Label: value` |
| metrics (tile form) | `+++ Label` tiles (§8.3) | `+++ Label`, then the value line |
| steps | a `1.` list or a `-` list | a `1.` list |
| tree | nested bullets | `-` |
| board | a heading or `+++` per column; list items are the cards | `-` items |
| any block | everything else is plain GFM | unchanged |

`Label: value` is read as a label and a value **only inside a block that declares it** (metrics, progress, timeline, props). Everywhere else it is just text.

### 3.1 Blank lines: canonical spacing per component

The author's preferred style is set component by component. Short blocks are **compact**: the opener, title heading, body and closer sit on consecutive lines.

```text
::: callout warning
### Freeze window
Don't deploy on Friday. The billing freeze starts Dec 18.
:::
```

**What the Markdown rules allow** (CommonMark 0.31 and the GFM spec, checked against markdown-it 15.0.3 in `node_modules`):

| Construct | Needs a blank line? | Source |
|---|---|---|
| ATX heading (`### X`) after a paragraph, or a paragraph after a heading | **No.** A heading interrupts a paragraph and ends on its own line. | CommonMark §4.2; markdown-it `heading` is in the `paragraph` terminator chain |
| Bullet list after a paragraph | **No.** It interrupts the paragraph. An ordered list does so only if it starts at `1.`. | CommonMark §5.3 |
| A paragraph line after a list | **Yes.** Without a blank line the text is a *lazy continuation* of the last item. | CommonMark §5.2 |
| `---` after a paragraph | **Yes.** Without a blank line, `---` turns the paragraph into a setext H2. | CommonMark §4.3 |
| Two paragraphs | **Yes.** Otherwise they merge into one paragraph. | CommonMark §4.8 |
| GFM table after a paragraph | **No in GFM or markdown-it.** markdown-it 15's `table` rule lists `paragraph` in its alt chain, so a table interrupts a paragraph. Some renderers (Pandoc's table extensions) expect a blank line, so we keep one for portability. | GFM spec §4.10; `node_modules/markdown-it` |
| A line after a GFM table | **Yes, on GitHub.** A table ends only at a blank line or at another block start. A plain line straight after it, such as `:::`, becomes an extra row. | GFM spec §4.10 ("broken at the first empty line…") |
| Fenced code after a paragraph | No | CommonMark §4.5 |
| vdoc Markdown opener, closer, `+++` | **No in vdoc Markdown.** The scanner is line-based. Openers interrupt paragraphs, lists and blockquotes (`src/plugin.js:431`), and each block's body is tokenized only within its own lines (`tokenizeRange`), so a closer right after a paragraph or list is never swallowed. | `src/scan.js`, `src/plugin.js` |

One cost to know about: plain GitHub doesn't know `:::`. In the compact form GitHub shows the closer as trailing ` :::` text at the end of the last paragraph. The raw file reads exactly as written, and the vdoc Markdown viewer renders it correctly. We accept this, because the raw text is the primary surface (T1).

**Canonical spacing that `vdocmd fmt` writes:**

| Component | Canonical spacing | Why |
|---|---|---|
| callout, details | **Compact.** Opener, title heading, body and closer on consecutive lines. | The author's preferred form. Short blocks read as one unit. |
| props, progress, timeline, steps, tree | **Compact.** Opener, title heading, list and closer on consecutive lines. | A list is already line-per-item. Blank lines add height and no meaning. |
| metrics (list form) | **Compact** | Same as the other list blocks |
| metrics (tile form), cards, tabs, compare, board | Opener directly followed by the first child title. **One blank line before each later child title** (`###` or `+++`). Each child's body is compact. The closer follows the last child directly. | Children are the unit people scan for, and the blank line is the visual divider. An intro (content before the first child) gets a blank line after it too. |
| table | Opener, optional `style` fence (§10.3) and title heading compact. **One blank line before the table** if text precedes it, and **one blank line after the last row**, before the closer. | GFM: a line after a table becomes a row on GitHub. The blank line before is for Pandoc portability. |
| figure | **Compact.** Image line, then the caption paragraph. | When the image and the caption touch, they are one paragraph, which is our figure rule |
| section | One blank line after the opener's title heading, around each nested block, and before the closer | A section holds long prose and other blocks. Blank lines keep the nesting visible. |
| Inside any body | Blank lines are kept wherever Markdown needs them: between paragraphs, after a list before text, before `---`, and around tables | They carry meaning (table above) |
| Around a top-level block | One blank line before the opener and after the closer | Separates the block from surrounding prose on GitHub, and keeps a paragraph from absorbing the opener there |
| Front matter (`theme:`, `styles:`) | No blank line inside. One blank line after. | Front-matter convention |

**Rules for `fmt`:**

- `fmt` only adds or removes blank lines **next to vdoc Markdown syntax lines**: openers, closers, `+++` and title headings. It never touches blank lines between ordinary Markdown blocks.
- It applies a spacing change only if the rendered HTML is unchanged. Otherwise it leaves that spot alone and reports a lint.
- Spacing is never required for **meaning** beyond what CommonMark already requires. Compact and spaced input render the same, and `fmt` only normalizes the style.

---

## 4. Children and titles from headings

### 4.1 Two kinds of block

- **Child blocks** (cards, tabs, compare, board) hold several titled children. A metrics block becomes one when it uses `+++` tiles (§8.3).
- **Panel blocks** (everything else) are a single panel. A heading on the **first body line** is the panel's title. This is the same rule as Quarto callouts, where a heading as the first element becomes the callout title. Later headings are content.
- **Section columns.** `::: section cols=2` (or 3, 4) puts the section's direct children side by side, in source order: the first child is on the left, the next one to its right, and a child after the last column starts a new row. Children are usually nested blocks (each nested `::: section` keeps its own title with its content); a paragraph, list or code block directly in the section is one child too. The section's title spans every column. `cols=auto` fits as many columns as the width allows. `cols=1` and no `cols=` render the section as one column, as before. Out-of-range numbers are clamped like cards (`cols=6` becomes 4, W203); anything else is ignored (W204). On narrow screens (720px and below) the columns stack into one. `cols=` is the option name cards and metrics already use; no new syntax.

### 4.2 The rule for child blocks

1. Look only at the block's own top-level lines. Skip anything inside nested `:::` blocks, code fences, lists and blockquotes.
2. If any `+++` line exists there, the block is in **marker mode**. Each `+++ Label` starts a child, and **every heading is content**.
3. Otherwise the block is in **heading mode**. The level of the **first ATX heading** is the child level. Each heading at that level starts a child, and deeper headings are content.
4. A heading that is higher than the child level and appears after the first child is content, with W402.
5. Setext headings are never titles (W403).

### 4.3 Is this standard practice? Yes.

| Tool | How tabs or panels get their titles |
|---|---|
| **Quarto** `::: {.panel-tabset}` | Each heading inside the div becomes a tab (the docs show `##`). This is the closest match to vdoc Markdown: a fenced div plus headings. |
| **R Markdown** `## Results {.tabset}` | The subheadings one level down become tabs. |
| **Pandoc** slides | The slide level is inferred from the document's headings. |
| **MkDocs Material** content tabs | An explicit marker line: `=== "Tab 1"`. This is the precedent for `+++ Label`. |
| **MyST / sphinx-design** | An explicit directive: `:::{tab-item} Label`. |
| **Docusaurus** | A JSX attribute: `<TabItem value="a" label="A">`. |

Making children from headings is therefore established in the Pandoc/Quarto family. An explicit marker (`+++`) is established in MkDocs Material. vdoc Markdown supports both, and they never mix within one block. We still recommend `###` for child titles.

The "first heading" rule (rather than "largest heading") stays, for this reason. In the author's Build/QA/`## sub heading` example, the "largest heading" rule would give one card titled "sub heading". The "first heading" rule gives the two cards he meant. One caveat: Quarto's docs show the heading-based form, but we have not confirmed that Quarto uses exactly the "first heading level" rule. Ours is documented and pinned by a test (D3).

### 4.4 Edge cases

| Case | Result |
|---|---|
| Content before the first title | An intro, rendered full-width above the children |
| Bare `+++` | An untitled child |
| `###` titles with `####` inside | The `####` heading is content |
| `###` titles, then a `##` later | The `##` heading is content, with W402 |
| `+++` markers and headings in the same block | Marker mode: every heading is content |
| A nested block's headings | Belong to the nested block. Nesting is at most 2 levels. |
| `**Bold**` as the first line | Never a title (W401) |
| No headings and no markers | One untitled child (W404) |
| V1 `--- Label` | Plain text, with W303; `fmt` rewrites it to `+++ Label` |

### 4.5 Unclosed blocks (changed, decided)

Previously, the **renderer** guessed that an unclosed block ended before the next `#` or `##` heading. That rule is ours, and it is a guess. It also depended on knowing the child level.

V1.3 follows CommonMark's rule for unclosed fences, which markdown-it-container also uses. **An unclosed block runs to its parent's closer, or to the end of the file.** The HTML viewer shows a **warning banner at the top of the page** ("1 block is not closed: line 42", linking to the line), and W101 in the warnings panel, so the problem is visible, not silent. `vdocmd fmt` proposes the closer at the most likely place (before the next `#` or `##` heading outside a fence), and the author reviews that change as part of the diff.

---

## 5. `---` stays a horizontal rule; `+++` is the child marker

**Decided:** `+++` is the child marker.

`---`, `***` and `___` are standard CommonMark thematic breaks (hrs) everywhere, including inside children. A `---` line directly under text turns that text into a setext H2. `--- Label` was V1's child marker. It is no longer read, because it looks like a hr: it renders as text with W303, and `fmt` rewrites it to `+++ Label`.

Revision 1 compared the candidates (`++`, `===`, `@@`, `>>>`, `%%%`, `::`). `+++ Label` collides with no GFM construct. It reads as a label on GitHub, and it matches MkDocs Material's explicit `=== "Tab"` marker in spirit. The rejected candidates collide with a setext H1 (`===`), with nested blockquotes (`>>>`), with Obsidian and Mermaid comments (`%%`), with diff hunk headers (`@@`), or with a one-character typo of `:::` (`::`). A bare `+++` is an untitled child. A `+++` line is recognized whether or not blank lines surround it, the same as openers and closers. `fmt` writes the spacing from §3.1.

Known overlaps outside GFM: Hugo uses `+++` lines to fence TOML front matter at the top of a file, and MyST uses `+++` as a notebook block break. vdoc Markdown reads `+++` only inside a `:::` block, so neither meaning applies there.

---

## 6. Callouts

- The name is `callout`. `alert` and `admonition` are accepted, and `fmt` rewrites them.
- **The tone is optional.** `::: callout warning` is **canonical**. `::: callout tone=warning` also works, and `::: warning` is an alias. `error` and `critical` are aliases of `danger` (`::: error`, `::: critical`, `::: callout error`, `::: callout critical`, `tone=error`, `tone=critical`); `fmt` writes `::: callout danger`. With **no tone**, the callout is a plain note in neutral colors with no tone icon.
- The tones are `note`, `info`, `tip`, `success`, `warning` and `danger`. This set matches GitHub alerts plus Docusaurus and VitePress.
- The title is a heading on the first body line, or `+++ Title`, the same as Quarto callouts. With no title, the callout shows only the body.
- `collapse` makes the title a click-to-expand summary. With no title, the summary is the tone name, or "Note" if there is no tone.

Precedent for the bare tone: Docusaurus `:::warning`, VitePress `::: warning`, MkDocs `!!! warning`, GitHub `> [!WARNING]` and Obsidian `> [!warning]`.

---

## 7. Badges, color, highlight and properties

### 7.1 What people already write

| Syntax | Used by | Plain-text readability | Problems | Verdict |
|---|---|---|---|---|
| `[Done]{.badge .green}` (bracketed span) | **Pandoc** `bracketed_spans`, **Djot**, **Quarto** (`[x]{.mark}`, Bootstrap badge classes), markdown-it-attrs / markdown-it-bracketed-spans, MyST `attrs_inline`; kramdown has a similar IAL | Good: the text is in brackets, the formatting after it | GitHub shows it literally, but it is still legible | **Chosen** |
| `` {bdg-success}`Done` `` | MyST / sphinx-design badges | Fair | Tied to one ecosystem; role syntax plus backticks | Reject (cited as prior art) |
| `==Done==` | Obsidian, Typora, iA Writer, markdown-it-mark, Pandoc `+mark`; Djot uses `{=x=}` | Very good | Highlight only: no color, not a badge. Not GFM; GitHub shows it literally. | Reject (revision 6) |
| `[[Done]]` (the author's idea) | It is a **wiki-link** in Obsidian, Foam, Logseq, MediaWiki and GitLab wikis | Good | Means "link to page Done" in the tools vdoc Markdown users also use | Reject |
| `$$$Done$$$` (the author's idea) | `$`/`$$` is **math** on GitHub, GitLab, Obsidian, Pandoc, MyST and Quarto | Fair | The math renderer would consume it | Reject |
| `:::badge text=Done style=green:::` (the author's idea) | Nobody uses it inline | Poor | `:::` is a block fence; the text sits on the opener; 30 characters of syntax per word | Reject |
| `$\color{green}{\text{Done}}$` | GitHub and GitLab math | Poor | Misuses math, so it fails T1 and T3 | Reject |
| `` `#00FF00` `` color chips | GitLab (shows a swatch next to inline-code colors) | Good | Implicit: it guesses from code content (T5) | Reject |
| `![status](https://img.shields.io/…)` | shields.io in READMEs | Poor | Needs the network (vdoc Markdown makes no requests), and the "text" is a URL | Reject |
| `🟢 Done` (Unicode emoji) | Everywhere | Very good | Not a styled pill | **Already works**; no syntax needed |
| `[.green]#Done#` | AsciiDoc roles | Fair | Not Markdown | Prior art only |
| ANSI color escapes | Terminals | Unreadable | | Reject |

### 7.2 Recommendation: one span syntax for badges and color

Use the Pandoc/Djot **bracketed span**, `[text]{words}` (decided).

**Built-in class words.** The built-in class words are `badge`, the color names, `bold`, `highlight`, `up`, `down` and `flat`. Themes may add more class words (§9.3). Style values may list only built-in class words or theme-defined class words (§10.2).

```text
[Done]{.badge .green}        a green pill badge
[Draft]{.badge}              a neutral (gray) badge
[over budget]{.red}          red text
[+8%]{.up .green}            green text with an up arrow (a metric delta, §8)
[really important]{.highlight}   highlighted text, a marker background colored by the theme
```

**A badge is its own line.** It is not a value after a label. In a card, write

```text
[Done]{.badge .green}
```

not `Status: [Done]{.badge .green}`. The badge text already says what it is, so a `Status:` label is clutter (T3). If a label really is needed, that is a key/value pair and belongs in `::: props`.

**`.badge`: the pill.** `.badge` renders as a small rounded **pill** around the text. Its look comes entirely from theme tokens, so a theme can change every badge in a document without the document changing:

| Token | Built-in default | What a theme can set |
|---|---|---|
| `badge-shape` | `pill` (fully rounded) | `pill`, `rounded` (small radius), `square` |
| `badge-style` | `outline`: a 1px border and text in the color, on a faint tint of it | `outline`, `soft` (tinted fill, no border), `solid` (filled, with white or black text chosen by the contrast floor) |
| `badge-size` | `sm` (0.8em text, tight padding) | `xs`, `sm`, `md` |
| `badge-weight` | `600` | any font weight |
| `badge-case` | `none` | `none`, `upper` (small caps, as on GitHub labels) |

The author asked: "I'm assuming .badge means the rounded outline?" Yes. The built-in default is a rounded outline, and themes may switch to soft or solid fills. With no color word, a badge uses `gray`.

**Color names (decided in revision 6):** any standard CSS named color is a valid class word, for example `.tomato` or `.teal`.

- **Core set:** `.red`, `.green`, `.yellow`, `.blue`, `.purple` and `.gray` map to theme tokens, so they adapt to light and dark. `amber` is accepted as an alias of `yellow`; it is harmless because it only names the same token.
- **Other CSS names** pass through as literal CSS colors. They do not adapt to dark mode, and the contrast floor still applies.
- **Hex never appears in the document.** Themes can define class words with hex values (for example `.brand`, §9.3).

- Each word is its own **palette token** in the theme (`red`, `red-bg`, `green`, `green-bg`…).
- The built-in theme points each one at the matching semantic token: red → `danger`, green → `success`, yellow → `warning`, blue → `info`, purple → `tip`, gray → `neutral`. A theme can recolor `.green` without changing what "success" looks like in callouts, and the reverse.
- Dark mode and the contrast floor apply to every palette token. `yellow` text is drawn as a dark amber on light themes, because pure yellow text fails contrast.

**Direction words:** `.up`, `.down` and `.flat` put an arrow (▲, ▼ or –) before the span's text.

- The arrow is decorative (`aria-hidden`), and visually hidden text ("up", "down" or "no change") is added for screen readers.
- Direction **never sets a color**. `[+8%]{.up}` is neutral, and `[+8%]{.up .green}` is green. The words work anywhere a span works, so prose can use them too: "Signups are [12%]{.up .green} this week."

**Named styles.** A span may also name a style defined under `styles:` in front matter: `[Blocked]{.status}` is an explicit lookup of the span's text in the style `status` (exact, case-sensitive) and applies the class words listed for that value. If the style has no entry for that text, the span stays plain and lint W216 reports it. A name that is also a built-in word (`badge`, a color, a direction, `highlight`) is never read as a style name. See §10.2.

**These are vdoc Markdown words, not CSS classes.** Only the built-in class words, CSS color names, theme-defined class words and names of defined styles have any effect. Any other word, `#id` or `key=value` is ignored with lint **W209**. The output uses `vd-`-prefixed classes after sanitizing, so the "no CSS from documents" rule (§9) still holds.
- **Why this one:** it is the only inline-attribute syntax shared across several Markdown ecosystems (Pandoc, Djot, Quarto, markdown-it plugins, MyST). It keeps the visible text first and in brackets (T1). It uses one mechanism for badges, colors and highlights (T3). And nothing happens unless the author writes the braces (T5).
- **Cost:** on GitHub the braces show literally. They read as annotation after the bracketed text, which is acceptable.

### 7.3 Highlight: `[text]{.highlight}` (decided in revision 6)

Highlight is the built-in class word `highlight`:

```text
Budget is 12% over plan; [finance must sign off by Jan 8]{.highlight}.
```

It renders as a marker background, colored by the theme.

`==text==` is **rejected**. It is not GFM, and GitHub shows `==text==` literally. `[text]{.highlight}` uses the same span syntax as badges and colors, so there is one mechanism (T3). `{.mark}` is no longer read.

### 7.4 Colors in tables, without auto-magic

The author's point: a span in every cell makes a raw table unreadable. Badges and colors in tables therefore come from **named styles defined once in front matter** and applied with `style=` (§10.2, decided in revision 4). The cells stay plain words.

- **Per cell:** a span such as `| [Blocked]{.badge .red} |` or `| [Blocked]{.status} |` still works. Use it for one-off cells.
- **Per value:** a named style maps values to class words, for example `Done: badge green`. It applies only where a block says `style=`, or inline where a span names it. Nothing is styled unless it is listed. There is no built-in meaning for values, and no numeric conditions; a formula language is a non-goal.
- `highlight=` is **removed**, with no migration (pre-release). On an opener it is an unknown option, dropped with W202.

### 7.5 Properties (replaces the automatic Key: Value chips)

```text
::: props
- Owner: Platform team
- Reviewers: Data, SRE, Security
- Decision due: 2027-01-15
:::
```

A status badge does not need a `Status:` row. Put `[In progress]{.badge .blue}` on its own line above the block.

- An explicit block, so a plain `Owner: Ops` paragraph elsewhere stays a paragraph.
- Each item's text up to the first `: ` is the key, and the rest is the value. The value is ordinary inline Markdown, so badges, links and code work. Values are shown verbatim: there is no date formatting and no status coloring.
- It renders as a `<dl>` of key/value chips. On GitHub it is a readable bullet list.
- The block name `props` is **decided**.
- **Definition lists are `::: props` only (decided in revision 6).** Standard definition lists (`Term` / `: definition`) are not supported and stay plain text.

---

## 8. Metrics

The author asked: "Is there a metrics standard we should follow that exists already? … I don't know what people expect when using it." This section answers that first (§8.1), then builds the block on bracketed spans (§8.2–§8.4).

### 8.1 What people expect from a KPI tile

| Tool | How a tile is written | Delta | Arrow | Good/bad color | Extras |
|---|---|---|---|---|---|
| **Quarto dashboards** | `::: {.valuebox icon="pencil" color="primary"}`. The first body line is the title, the next paragraph is the value. | None | None | `color=` per box, set explicitly | Bootstrap icon |
| **Evidence.dev** `<BigValue>` | `title=`, `value=`, `comparison=`, `comparisonTitle=`, `sparkline=` | A separate field | From the sign of the typed number | `downIsGood` flips the colors | Sparkline; comparison title ("vs last year") |
| **Streamlit** `st.metric` | `label`, `value`, `delta`, `delta_color`, `delta_arrow`, `help`, `border`, `chart_data` | A separate field | From the sign, unless `delta_arrow="up"\|"down"\|"off"` | `delta_color="normal"\|"inverse"\|"off"` | Help tooltip, border, sparkline |
| **Grafana** stat panel | Panel settings (JSON or GUI) | Optional percent change | From the data | Thresholds map values to colors; color mode tints the value or the background | Sparkline (graph mode) |
| **Tremor** | `<Card>` + `<Metric>` + `<BadgeDelta deltaType="increase">` | A separate badge | Explicit `deltaType` (increase, moderateIncrease, unchanged, moderateDecrease, decrease) | Derived from `deltaType` and `isIncreasePositive` | The delta sits in a pill |
| **shadcn/ui** dashboards | Hand-built `Card`: small title, big value, a small line such as "+20.1% from last month". Newer blocks put the delta in a `Badge` with a trend icon. | Free text | Icon chosen by the author | Classes chosen by the author | Footer description |
| **Notion, Coda** | No KPI syntax. People build tiles from callouts or columns with big text, or use database views. | | | Per-option colors in databases | |
| **GitHub READMEs** | shields.io badges: a two-part pill, `coverage │ 92%` | | | Color set in the image URL | Needs the network |
| **Docusaurus / MDX, Markdoc** | Nothing built in. Sites write their own `<Stat>` component or `{% stat %}` tag. | Whatever the component defines | | | |

**Which fields are common and which are rare:**

| Field | How common | vdoc Markdown form |
|---|---|---|
| Label | Every tool | `- Label:` or `+++ Label` |
| Value | Every tool. Most tools format numbers; we show the value as written. | The value text, verbatim |
| Delta | Most tools (not Quarto) | A span: `[+8%]{…}` |
| Direction arrow | Every tool that has a delta | `.up`, `.down`, `.flat` |
| Good/bad color | Every tool that has a delta, always through an explicit setting (`downIsGood`, `delta_color`, `isIncreasePositive`) | A color word on the delta span |
| Comparison text ("vs Q3", "from last month") | Common (Evidence, shadcn, Streamlit inside the delta text) | Plain text after the delta |
| Footnote or description | Common in hand-built cards | Extra lines in the tile form |
| Help tooltip | Streamlit | The standard link title: `[Churn](# "Customers lost / customers at start")` |
| Icon | Quarto, Tremor, shadcn | An emoji in the label |
| Tile color | Quarto (explicit), Grafana (computed from thresholds) | A color word on a value span. Thresholds are computation, so they are a non-goal. |
| Sparkline | Evidence, Streamlit, Grafana, Tremor | Not in V1.3. It needs a data series; a later `sparkline` line with numbers is possible. |

**Is there a standard? No.** CommonMark, GFM, Pandoc, Djot, MyST and Markdoc have no KPI element, and each dashboard tool has its own component or API. What the tools share is a **data model**: label, value, optional delta, explicit direction or good/bad switch, optional comparison text. The nearest thing to a *text* convention is the two-part README badge, and that is an image URL. So there is no syntax to copy. vdoc Markdown follows the shared model and reuses syntax it already has: a block, list items, `+++` children and bracketed spans.

### 8.2 The delta is a span

The author asked: "Should we just make `[+8%]{.trend-up .green}` instead?" Yes. A delta is a bracketed span with a direction word and a color word:

```text
[+8%]{.up .green}       up arrow, green
[-0.4%]{.down .green}   down arrow, green (a drop that is good, such as churn)
[+3 ms]{.up .red}       up arrow, red (a rise that is bad, such as latency)
[0%]{.flat}             dash, neutral
[+8%]{.green}           no arrow, green
[+8%]{.badge .up .green}  the delta in a pill, as Tremor and shadcn show it
```

- **Direction sets only the arrow. The color word sets only the color.** Neither is derived from the other or from the `+`/`-` sign (T5). **Decided in revision 6:** the arrow is not derived from the `+`/`-` sign.
- The same span works anywhere: in a metric tile, in a card, in a table cell, in prose.

Which words? **Decided in revision 6:** `.up`, `.down` and `.flat`.

| Option | Example | For | Against |
|---|---|---|---|
| **`.up` `.down` `.flat`** (decided) | `[+8%]{.up .green}` | Shortest. The same words as Streamlit's `delta_arrow="up"\|"down"`. Reads as English. | `.flat` is less obvious than "unchanged" |
| `.trend-up` `.trend-down` `.trend-flat` | `[+8%]{.trend-up .green}` | Self-describing | Longer. "Trend" suggests a time series. Hyphenated words would be a new pattern in the vocabulary. |
| `.increase` `.decrease` `.unchanged` | Tremor's `deltaType` | Precise | Long. In Tremor the word sets both the arrow and the color, which is what we are avoiding. |
| `.pos` `.neg` | | Short | Reads as a sign, which invites a derived color |
| Type the arrow (`▲ +8%`) | | No syntax at all | Hard to type, no screen-reader text, not themeable. It still works as plain text. |

### 8.3 The metrics block

The author: "I think I'm completely fine making a metrics block." The block gives the standard tile layout: small label, large value, a small detail line, in an even grid. It has two forms.

**One-line form.** Each list item is one tile:

```text
::: metrics
### Quarter
- Revenue: $1.25M [+8%]{.up .green} vs Q3
- New customers: 312 [+14%]{.up .green} vs Q3
- Churn: 2.1% [-0.4%]{.down .green} vs Q3
- Uptime: 99.95%
:::
```

| Part | Rule |
|---|---|
| Label | The text before the first `: ` |
| Value | The text after `: ` up to the first bracketed span, or to the end. Shown verbatim and large. |
| Detail line | The first span and everything after it, shown small under the value. Spans keep their own styling; the rest is plain text. |

- An item with no span has no detail line.
- If a span comes straight after `: `, the value is empty and the item gets W213, which points to the tile form (where the value line itself may be a span).
- Parentheses are ordinary text: `- Revenue: 1250000 (+8%)` shows `1250000 (+8%)` as the value.
- On GitHub the item reads `Revenue: $1.25M [+8%]{.up .green} vs Q3`, which is explicit and legible.

**Multi-line (tile) form.** For anyone who wants more than one line per tile, each tile is a `+++ Label` child:

```text
::: metrics cols=3
### Quarter
+++ Revenue
$1.25M
[+8%]{.up .green} vs Q3
Target was $1.2M

+++ Churn
2.1%
[-0.4%]{.down .green} vs Q3

+++ Uptime
99.95%
[SLA met]{.badge .green}
:::
```

| Line in a tile | Shown as |
|---|---|
| `+++ Label` | The tile label |
| The first line after it | The value, large. It may contain spans: `[$1.25M]{.green}` colors the value. |
| Every later line | A detail line, small. **Each source line is its own row**, the same as list items in the one-line form. The lines hold inline Markdown: spans, badges, links. |

- The block follows the child-block rules (§4.2). If any `+++` line exists, it is in tile form, and content before the first tile (here `### Quarter`) is the intro above the tiles.
- Tiles hold inline content only. Anything bigger, such as a list or a table, belongs in cards (§8.4).
- "Each source line is its own row" is a rule of this block, not of Markdown in general, where a single line break is a space. It is decided in revision 6; the rejected alternative was to require a blank line between the value and the details.
- Options: `cols=auto|2|3|4` and `mobile=stack|scroll`, nothing else. `good=` is gone because each delta carries its own color.
- On phones (narrow containers) `cols=` is a maximum: tiles wrap at most 2 per row (`cols=1`, from `cols=auto` with one tile, stays 1). Cards follow the same rule. The viewer never switches to a carousel on its own. `mobile=scroll` (metrics and cards) shows one sideways-scrolling row with scroll snap instead. On wide screens `mobile=` has no effect.

**Not in the block, on purpose:** number formatting (A8), computed deltas, thresholds that pick a color from the value, and `good=` or `down_is_good` switches. Each one is the renderer computing meaning the author did not write.

### 8.4 Your own tiles: spans inside cards

Because the delta is an ordinary span, anyone can build a tile in any layout with plain cards:

```text
::: cards cols=3
### Revenue
**$1.25M**

[+8%]{.up .green} vs Q3

### Pipeline
**$4.2M**

[+$0.3M]{.badge .up .green} since Monday
- 14 deals in legal review
:::
```

The difference from the metrics block is layout only: cards don't enlarge the value, and they allow any Markdown (lists, links, tables, a mermaid chart). Both use the same span words, so a delta looks the same everywhere. Use `::: metrics` for a row of numbers, and cards when a tile needs more.

---

## 9. Themes

### 9.1 Documents name a theme; they never supply CSS

**A document can name a theme. It can never supply CSS.** Document-supplied CSS can overlay fake UI, hide text, exfiltrate data through `url()`, and break the contrast floor.

| Tier | What | Loaded by | Safety |
|---|---|---|---|
| **Token theme** (V1.3, decided) | A theme file of token values (§9.2), optionally with `callout-style` and allowlisted `styles` (§9.2) | The CLI or build, from a file next to the document; the viewer (Settings → Import theme); the extension settings | Values are validated as colors, lengths, font names and enum words, and compile to `[data-vd-theme="NAME"]` variables. The contrast floor applies. |
| **CSS skin pack** (later, not V1.3) | A token theme plus `skin.css` | Only the build or a configured extension | Trusted like an npm package |

### 9.2 Token themes, and the simplest way to make one

The author's requirement: it must be easy for a person or an agent to create and include their own theme, with no hassle.

**Tokens.** Every token is optional. Anything a theme leaves out comes from the built-in theme.

| Group | Tokens |
|---|---|
| Page | `bg`, `surface`, `text`, `muted`, `accent`, `font`, `mono-font`, `radius`, `density`, `dark`, `check-shape`, `check-size`, `heading-font`, `heading-weight`, `base-size`, `line-height`, `content-width` |

**Density** (`compact`, `comfortable`, `spacious`; `comfortable` is the default) uses the same three names for a theme's `density` token, a section's `density=` option and the reader's Density setting in the viewer. It follows established design-system practice: the Material 3 density scale changes spacing in 4px steps, and Carbon and Fluent likewise offer compact spacing. All component paddings, margins and gaps come from one spacing scale on a 4px base, and density changes that scale rather than individual rules. Compact tightens vertical padding and gaps the most, tightens horizontal padding moderately (for example 16px to 12px) and page side margins (24px to 12px on desktop), and uses a line height of about 1.45. Spacious is the inverse. Font size does not change with density; text size is a separate viewer setting. Interactive controls such as tabs and toggles keep a tap target of about 44px at every density. A section without `density=` has no density of its own: it follows the density of an enclosing section, its own or the document's theme, or the reader's Density setting, and is never forced to a default. An invalid value (for example `density=cozy`) is a W204 warning and the section likewise inherits. The earlier name `cozy` is not read (pre-release, no alias).

| Semantic (callouts, warnings) | `info`, `tip`, `success`, `warning`, `danger`, `neutral`, each with a `-bg` pair |
| Palette (span color words) | `red`, `green`, `yellow`, `blue`, `purple`, `gray`, each with a `-bg` pair |
| Badge | `badge-shape`, `badge-style`, `badge-size`, `badge-weight`, `badge-case` (§7.2) |
| Callout | `callout-style`: `stripe` (default, the 4px left bar), `outline` (a uniform 1px border, the same color on every side), `soft` (no border, tinted background only) |

**The simplest path:**

1. **Write one file next to the document**, named `NAME.theme.json`. A complete, valid theme can be three lines:

   ```json
   {
     "accent": "#0b6bcb",
     "green": "#1a7f37",
     "badge-style": "solid"
   }
   ```

2. **Name it in the document** with `theme: ocean`, or a relative path `theme: ./themes/ocean` (decided; §9.3).
3. **Render.** `vdocmd render report.vdocmd` finds `ocean.theme.json` in the document's folder. `--theme ./ocean.theme.json` names a file directly. `node scripts/build-viewer.js --theme ./ocean.theme.json` inlines it into the single HTML viewer, so the theme travels with the file. In the viewer, add the file once with **Settings > Import theme**, or drop it on the page; it is stored in the browser, and every document that names `ocean` uses it. An imported file is refused as a whole if validation would ignore anything in it, and a built-in theme name (or alias) is refused; Settings lists imported themes with **Remove**.

- For agents: the whole format is the token table above, and `vdocmd lint --theme FILE` reports unknown tokens, bad values and contrast failures. Copy a sample theme such as `docs/samples/ocean.theme.json` to start your own.
- Looking up `NAME.theme.json` is not a guess. It resolves a name the author wrote, the same way Quarto finds the `theme:` file named in its front matter.
- Loading a theme from the document's folder is covered by the inclusion rules in §9.3.

#### Style overrides in a theme file

A theme file may restyle document blocks without raw CSS. Two optional keys do this, and both may also appear inside the `light`, `dark` and `print` sections. `print` compiles inside `@media print`. Markdown task lists (`- [ ]` and `- [x]`) render as `li.vd-task` with a decorative `.vd-check` span, never a form input.

- `callout-style`: `stripe`, `outline` or `soft`, as in the table above.
- `styles`: a map from a selector to an object of properties:

  ```json
  {
    "callout-style": "outline",
    "styles": {
      ".vd-callout[data-tone=\"danger\"] > .vd-title::before": { "content": "!!" },
      ".vd-child": { "border-radius": "14px", "box-shadow": "0 2px 6px rgba(0,0,0,.15)" },
      "blockquote": { "border-left": "none" }
    }
  }
  ```

**Nothing in `styles` is copied into the page as CSS.** Each selector and each value is parsed against a fixed grammar and written out again from the parsed parts. Anything that does not fit is dropped with W217, and **Settings > Import theme** refuses the whole file.

- **Selectors** name document content only: document block classes (`.vd-callout`, `.vd-child`, `.vd-table`, `.vd-metric`, `.vd-tabs`, `.vd-badge`, `.vd-task`, `.vd-check`, theme class words `.vd-cw-NAME`, …), document elements (`h1`–`h6`, `p`, `a`, `blockquote`, `table`, `th`, `td`, `code`, `pre`, …), exact attribute matches (`[data-tone="danger"]`, `[data-block="cards"]`, `[data-checked="true"]`, `[open]`), `:first-child`, `:last-child`, `:hover`, `:focus`, `:nth-child(odd|even)`, and `::before`, `::after` or `::marker`. `.vd-doc` alone targets the document root. Combinators are descendants and `>`. Viewer chrome (toolbar, dialogs, settings, the external-document banner) and the in-document warning notices cannot be named.
- **Scope.** Every compiled rule applies only inside the themed document, or inside a section that names the theme, and never inside a nested section that uses a different theme. It cannot reach the toolbar, dialogs or anything else outside `.vd-doc`.
- **Properties** are visual only: `color`, `background`, `background-color`, `border` and its side, width, style and color parts, `border-radius`, `box-shadow`, `padding`, `margin`, `gap`, `font-family`, `font-size`, `font-weight`, `font-style`, `line-height`, `letter-spacing`, `text-transform`, `text-decoration`, `text-decoration-color`, `text-align`, `text-indent`, `text-shadow`, `text-wrap`, `white-space`, `hyphens`, `font-variant-numeric`, `max-width`, `width`, `min-width`, `height`, `min-height`, `aspect-ratio`, `vertical-align`, `list-style-type`, `list-style-position`, `border-collapse`, `border-spacing`, `table-layout`, `outline`, `outline-offset`, `accent-color`, `object-fit`, `opacity` (0.4 to 1), `break-before`, `break-after`, `break-inside`, `orphans` and `widows`. `display` (`none`, `inline`, `inline-block`, `block`) and `content` (a plain string of at most 8 characters, written out as CSS escapes) are allowed only on `::before`, `::after` or `::marker`.
- **Values** are colors (`#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()`, `rgba()`, CSS color names, `transparent`, `currentcolor`), `var(--vd-NAME)` of a theme color token, `var(--tone)` or `var(--tone-bg)`, lengths within fixed limits, simple `linear-gradient()` or `radial-gradient()` of colors, and simple shadows. `var()` fallbacks, `calc()`, `color-mix()` and other functions are not accepted.
- **Never allowed:** `url()`, `image-set()`, `@import` and other at-rules, `expression()`, `attr()`, escapes, comments, `;`, `{`, `}`, `position`, `z-index`, `inset`, `top`/`right`/`bottom`/`left`, `pointer-events`, `cursor`, `filter`, `transform`, `clip-path`, `visibility`, and writing custom properties. Text cannot be hidden: `display: none` works only on `::before`/`::after`/`::marker`, `opacity` cannot go below 0.4, and `font-size` cannot go below 9px, 0.6em or 60%.
- **Contrast.** The contrast floor still applies to token colors and class-word colors. Colors set in `styles` are not adjusted, so a theme author who sets custom colors there is responsible for keeping text readable.
- Style overrides load exactly like the rest of a theme file: from a file next to the document, imported in Settings, or embedded by the build. An external document opened with `?src=` still never loads a theme file from another site.

### 9.3 Theme-defined class words and including a theme (decided in revision 6)

The author asked how people make their own themes, how a one-off look works, and whether hosts such as GitHub could support this. The author wants capability without lock-in, but nothing cluttered, and themes that are generic and reusable. The author decided this proposal in revision 6.

**Themes can define new class words** (for example `.brand`), usable in spans (`[Launch]{.brand}`) and in style values. Each new class word sets only a fixed property set:

| Property | Meaning |
|---|---|
| `color` | Text color |
| `background` | Background color |
| `border` | Border color and width |
| `radius` | Corner radius |
| `icon` | An icon from a built-in icon set, by name |
| `weight` | Font weight |

There is **no raw CSS**. Values are validated like tokens, and the contrast floor applies.

```json
{
  "accent": "#0b6bcb",
  "classes": {
    "brand": { "color": "#ffffff", "background": "#0b6bcb", "radius": "4px", "weight": "600" }
  }
}
```

**A one-off look is a small local theme file next to the document**, not new syntax in the document. The document stays generic; the look lives in a reusable file.

**Including a theme is one front-matter line:**

```yaml
---
theme: brand
---
```

or

```yaml
---
theme: ./themes/brand
---
```

- `theme: brand` is a bare name. It resolves `brand.theme.json` in the document's folder, then the built-in themes.
- `theme: ./themes/brand` is a relative path, resolved like an image path, to `./themes/brand.theme.json`.
- **Front matter is used, not a `::: theme` block.** `::: theme` is rejected because GitHub collapses the lines of a `:::` block into one paragraph.
- **Hosts such as GitHub** could allow same-repo relative themes. If a theme is missing or the host doesn't support themes, the document falls back to the default theme. Unknown class words render plain, with a lint warning.
- **Extensions** load themes the same way: same folder, relative path, or built-in.
- A relative path stays inside the document's folder tree, and nothing is fetched cross-origin.

Either way:

- A section names its own theme with `::: section theme=ocean`.
- The cascade is: built-in < document < section, unless the reader picks a theme in the viewer Settings, which then applies to the whole page. The contrast floor still applies.

### 9.4 Appearance mode and themes are independent

**Appearance (Auto, Light or Dark) is the reader's choice. A theme supplies colors for both light and dark, and the theme always applies.** This is the approach used by documentation sites such as Material for MkDocs, Docusaurus and GitHub: the color scheme follows the reader (`prefers-color-scheme` or a toggle), and each theme defines its colors for both schemes. Choosing Dark never replaces the document's theme or a section's theme with one built-in dark theme.

- Every built-in theme (`clean`, `slate`, `warm`, `dark`) has a light variant and a dark variant.
- A `NAME.theme.json` file may add optional `light` and `dark` sections with the same token and class-word keys:

  ```json
  {
    "accent": "#0b6bcb",
    "light": { "bg": "#f4f8fb" },
    "dark": { "bg": "#0d1b2a", "accent": "#7cc4ff" }
  }
  ```

- If a theme gives only one set of colors, the other variant is derived automatically. Neutral surfaces, text and borders come from the built-in palette of that mode (`dark` for a derived dark variant, `clean` for a derived light variant). The accent, semantic and palette colors keep their hue and move to a tone that reads on that mode's background. A theme that sets its own page background also tints the derived surfaces lightly with its accent, so a themed section stays distinct from the page in both modes. Documents still never contain CSS, and derivation uses only the built-in palette.
- A section that names a theme uses that theme's variant for the current mode, so a themed section stays distinct in both light and dark.
- The viewer sets `data-vd-scheme="light"` or `data-vd-scheme="dark"` on the page for the resolved mode, and theme CSS defines custom properties per theme and mode.
- `"dark": true` in a theme file still means that the theme's own colors are dark colors.
- There is no separate "dark theme" setting. A reader picks one theme and one appearance.
- **What Auto means** (decided from the author's stated expectation): Auto shows the active theme as it was designed. If the reader picked a theme in Settings or the document names one, Auto uses that theme's own scheme (`clean`, `slate` and `warm` are light, `dark` is dark, a file theme uses its own colors). Only when no theme is picked anywhere (no Settings choice, and no `theme:` or `theme: default` in the document) does Auto follow the system light or dark setting. Light and Dark force that variant of the active theme. Section themes follow the page's resolved mode.
- The Settings menu shows the result in plain words, for example `Theme: Clean (you picked) · Light (the theme's own)` or `Theme: Clean (default) · Dark (from your system)`.
- The prototype's line-1 `uses: theme=ocean` is no longer read (we are pre-release). `vdocmd fmt` rewrites it to the chosen header, with W105.
- The CSP stays `default-src 'none'`.

---

## 10. Filter tables

### 10.1 Options

| Option | Meaning |
|---|---|
| `search` | A search box that covers the visible columns |
| `filter=Col,Col` | One dropdown per listed column. An optional preset, such as `filter=Status:Open\|Blocked,Area`, starts with those values selected. |
| `sort=Col` / `sort=Col:desc` | The initial sort. Every visible header can be clicked to sort. |
| `hide=Col,Col` | Hides the column. A "2 hidden columns" toggle reveals it. |
| `limit=N` | Shows the first N rows, then "Show all M" |
| `mobile=scroll\|cards` | Unchanged |

`highlight=` and `exclude=` do not exist. We are pre-release, so there is no migration: either one on an opener is an unknown option, dropped with W202 like any other.

Rows are never permanently hidden. Use a preset filter, which always shows "N of M · Clear", or `limit=`.

### 10.2 Named styles (decided in revision 4, simplified in revision 5)

The author: "that badge format in a table just means the table is no longer readable by humans in raw text format. Too much clutter." The author suggested styling "at the top of the file or in each block … not CSS". After revision 3 laid out seven options, including the author's `;;;` style line, the author decided: **"Yeah lets do the YAML styles."**

**Define styles once, in standard YAML front matter** at the top of the file, delimited by `---`, under a `styles:` key. No `$` prefix.

```yaml
---
styles:
  status:
    Done: badge green
    Blocked: badge red
    On hold: badge yellow
  risk:
    High: red bold
    Low: gray
---
```

- Each style is a **name** and a map from a **value** to **class words**. Values may list **only built-in class words** (listed once in §7.2) or class words defined by the theme (§9.3). There is no `icon:` or any other visual property in a style; all visuals come from themes. One value can list several words (`Done: badge green`), so separate badge variants are not needed. A style cannot reference another style. Unknown words are ignored with W214.
- The match is the **whole text of a table cell**, **exact and case-sensitive**, with surrounding whitespace trimmed. `done` does not match `Done`. Values with spaces need no quotes in YAML when they are plain scalars; quote them if they contain `:` or `#`.
- **Nothing is styled unless it is listed** (T5). There is no built-in status vocabulary.
- Themes decide what each color and badge looks like, so styles compose with themes.

**Apply a style with `style=` on any block opener** (a table, or a block that contains tables). Matching runs only where a block opts in with `style=`, and only against a table cell's whole text:

```text
::: table style=status
```

- `style=status,risk` applies several styles; this is the only kind of chaining. If two define the same value, **the later one wins**.
- `style=status:Status` optionally limits the style to one table column. The header match is exact. Other columns stay plain.
- In a table, a cell whose whole text matches a key gets the classes. **Cells stay plain words in the raw text.**
- A span written in a cell (`| [Shipped]{.badge .blue} |`) still works for one-offs and wins over the style.
- An undefined style name is ignored with a lint warning (W214; decided in revision 6).

**Inline:** `[Blocked]{.status}` is an explicit lookup of the value "Blocked" in the style `status`, anywhere in the document, with the same exact, case-sensitive match. A one-off still works as `[Done]{.badge .green}`.

**Nothing is applied automatically.** A style defined in front matter does nothing until a block says `style=` or a span names it.

**Prior art.** YAML front matter is standard (Jekyll, Hugo, Pandoc, Quarto, Obsidian Properties). Value-to-color maps defined once, outside the cells, are how Notion, Airtable, GitHub Projects and spreadsheets color values. Named class lists are how Pandoc and Djot spans work. The combination is ours, but every piece is familiar.

**GitHub view.** GitHub renders front matter as a small table at the top; the style names and values stay readable there. `style=` on an opener shows as part of the opener line.

### 10.3 Block-local styles: a fenced `style` block (decided)

A **fenced code block with the info string `style`** inside a block defines styles for that block only. This is the same pattern as ```mermaid: a fence whose info string says what it holds.

````text
::: table style=status
```style
Late: badge red
```

| Task | State |
|---|---|
| Docs | Late |
:::
````

- **Inside a block, the fence is a flat value map with no style name.** It applies to that block **automatically**: no `style=` on the opener is needed to opt in.
- It acts as if **appended to the end of that block's `style=` list**, so its rules win conflicts with the named styles.
- It is placed as the first thing inside the block, and it applies only to that block.
- A `style` fence is only read inside a block. File-level styles go in front matter under `styles:` (§10.2).
- On GitHub a fenced block keeps its lines, so the YAML stays readable.
- Rejected: requiring `style=name` on the opener to opt in to a local fence, and a `::: style` block (YAML inside `:::` collapses into one paragraph on GitHub, because single line breaks are spaces in Markdown).

---

## 11. Adopting pinned-decision-tests (pdt)

**Decided: adopt pdt.** Decision records go in `decisions/*.toml`, with constraints in words and decisions pinned by vitest tests that must fail when the rejected alternative is applied. The author confirms each record with `pdt confirm`, and `pdt check --gate` runs in `npm test`. Records land in batches of 5 or fewer. Records marked *pending* are written once the open decision closes.

| # | Decision | Status | Rejected | Pin |
|---|---|---|---|---|
| D1 | The implicit opener key is `block` | Decided | `type`, `kind` | `::: block=cards` == `::: cards` |
| D2 | Titles never go on the opener | Adopted | `:::{x} Title` | Opener text never renders |
| D3 | Child level = the first ATX heading's level | Adopted | The largest heading | Build/QA example gives 2 cards |
| D4 | The child marker is `+++ Label`; V1's `--- Label` is not read | Decided | `--- Label`, `===`, `%%%`, `@@`, `>>>` | `+++ QA` starts a child; `--- QA` renders as text with W303 |
| D5 | Marker mode makes every heading content | Adopted | Mixing | `+++ A` then `## In` gives 1 card |
| D6 | `---`, `***` and `___` are plain hrs | Adopted | `***` as a divider | `<hr>` inside a card |
| D7 | Callout tone is optional; the bare tone is canonical | Decided | `tone=` required | `::: callout` renders a neutral note |
| D8 | No automatic status colors | Adopted | The status vocabulary | `\| Done \|` renders as plain text |
| D9 | Properties only inside `::: props` | Decided | Key: Value paragraph chips; `properties`, `meta` | `Owner: Ops` paragraph renders as `<p>` |
| D10 | Badges and colors use a bracketed span with a fixed vocabulary; badge look comes from theme tokens | Decided | `[[x]]`, `$$$x$$$`, an inline `:::badge` | `[Done]{.badge .green}` gives a pill; `{.foo}` gives W209 and no class |
| D11 | Metric values are verbatim; the delta is a span; no arrow or color is derived | Decided | Parentheses parsing, number formatting, `good=` | `(+8%)` stays text; `[+8%]{.up}` is not green |
| D12 | Dates are shown verbatim | Adopted | Locale date formatting | `2026-12-20` renders as `2026-12-20` |
| D13 | An unclosed block runs to its parent's closer or EOF, with W101 and a banner at the top of the page | Decided | Close at the next `#`/`##` heading | Unclosed callout + `## Next` → the H2 is inside the callout; the banner is shown |
| D14 | Bare non-flag values are ignored (W208) | Adopted | Resolve to the unique option | `::: cards carousel` keeps the default mobile layout |
| D15 | `exclude=` and `highlight=` do not exist; `hide=` hides columns with a reveal toggle | Decided | Migration paths | `exclude=Notes` gives W202 and the column shows |
| D16 | Documents never supply CSS; token themes only, loadable from a file next to the document | Decided | `<style>`, `css=`, theme URLs, CSS packs in V1.3 | `style` stripped; no fetch; `ocean.theme.json` found by the CLI |
| D17 | Theme-defined class words and theme inclusion by name or relative path in front matter | Decided (rev 6) | `::: theme` block; viewer-only installation | `theme: ./themes/brand` loads `./themes/brand.theme.json`; a missing theme falls back to the default |
| D18 | `fmt` writes per-component spacing and never changes the rendered HTML | Decided | One spacing rule for everything | A spaced callout formats to the compact form with identical HTML; `fmt` is idempotent |
| D19 | Named styles in YAML front matter (`styles:`), applied with `style=` on openers and `[x]{.name}` inline | Decided (rev 4) | The `;;;` style line; spans in every cell | A listed value renders as a pill; an unlisted value stays plain; a style applies only where named |
| D20 | A `style` fence inside a block is a flat value map, applies to that block automatically, and wins conflicts | Decided | Requiring `style=name` to opt in; a `::: style` block | A `style` fence in a table styles matching cells with no `style=` on the opener |

Constraints: no raw HTML (`html: false`); DOMPurify on all output; no network except `?src=`; nesting at most 2 levels; `fmt` never deletes text; nothing on the opener renders as text; **the renderer never infers meaning that the author did not write** (the design test, T5).

---

## 12. How vdoc Markdown is built

- **Our own small library.** It is not a fork of Markdeep, MyST or Quarto. The format is called vdoc Markdown; the folder, package and CLI use the name `vdocmd`.
- **Core:** markdown-it (`html: false`, `linkify: true`, `typographer: false`), markdown-it-footnote, and our plugin (`src/scan.js`, `src/plugin.js`) and the span rule (`src/spans.js`). DOMPurify sanitizes everything, and Mermaid renders ` ```mermaid ` fences.
- **Delivery:** esbuild builds one self-contained HTML viewer (`dist/vdocmd-viewer.html`). A page can embed its document in `<script type="text/vdocmd">`.
- **Viewing, without Node:** the Windows bundle (`vdocmd.cmd`, `vdocmd.ps1`), `vdocmd.sh` on macOS and Linux, and the installable web app at [vdocmd.com](https://vdocmd.com/vdocmd-viewer.html). See the README.
- **CLI (Node, for development):** `node bin/vdocmd.js fmt | lint | render | open`.
- **What changed in the code for V1.3:**
  - **Removed** from the first version's inference code and the scanner: `matchStatus` auto-pills, `parseMetaParagraph` chips, `formatMetricValue`, `formatDate`/`formatMonth` display, `trendOf`, the `(…)` delta regex, the heading-based auto-close, reading `uses:` and `--- Label`, and `exclude=`.
  - **Added:** a span rule with the fixed word list; the `props` block; metrics list and tile parsing; front matter `styles:` parsing, `style=` on openers, `[x]{.name}` lookup and the block-local `style` fence; the unclosed-block banner in the viewer; per-component spacing in `fmt`; token-theme loading from `NAME.theme.json`.

---

## 13. V1.3 one-page grammar

```text
VDOCMD V1.3 (vdocmd; files end in .vdocmd) - GitHub Markdown + blocks. Anything not listed is plain GFM.
RULE     nothing changes meaning unless written explicitly or standard Markdown practice
THEME    optional: front matter --- / theme: NAME  or  theme: ./path/NAME / ---
OPEN     ::: BLOCK key=value key="two words" flag      one line, formatting only
KEY      BLOCK is the implicit first key: ::: cards == ::: block=cards
BARE     after BLOCK only flags (search collapse open) or a callout tone
CLOSE    :::   bare line; closes the innermost block
UNCLOSED runs to the parent's closer or end of file: W101 + warning banner at the top of the page
CHILD    cards|tabs|compare|board: first heading's level = child level;
         each heading at that level starts a child; deeper headings are content
MARKER   +++ Label starts a child or a metrics tile (bare +++ = untitled); any +++ => all headings content
PANEL    other blocks: a heading (or +++ Label) on the first body line is the title
HR       --- *** ___ are ordinary horizontal rules everywhere
SPACING  set per component by fmt: callout, details and list blocks compact; one blank
         line before each later child; blank line before and after a table; nesting max 2
STYLES   front matter --- / styles: /   name: /     Value: class words / ---
PRINT    optional: front matter print: size letter|a4, orientation portrait|landscape,
         margins normal|narrow|wide, page-numbers true|false, theme keep|light
         apply: style=name opts a block in; matches whole table cells only, exact, case-sensitive
         style=a,b (later wins); style=name:Column (optional, exact header); values: built-in words only
         inline: [Blocked]{.status}; one-off: [Done]{.badge .green}; cells stay plain
         block-local: ```style fence inside a block, flat map, automatic, wins conflicts
BLOCKS   name      options                                    body
callout   [note|info|tip|success|warning|danger] collapse    title heading + Markdown
cards     cols=auto|1-4 mobile=stack|carousel|scroll         heading/+++ children
tabs      mobile=accordion|tabs                              heading/+++ children
compare   mobile=stack|tabs                                  2-3 children
board     mobile=scroll|stack                                child = column, bullets = items
metrics   cols=auto|2|3|4 mobile=stack|scroll                - Label: value [+8%]{.up .green} vs Q3
                                                             or +++ Label / value line / detail lines
progress  (none)                                             - Label: 60%  or  3/5
timeline  dir=down|across                                    - WHEN: event   (verbatim)
props     (none)                                             - Key: value
steps     (none)                                             1. 2. 3. list
tree      collapse                                           nested bullets
table     search filter=Col,Col:V|V sort=Col:desc hide=Col limit=N mobile=scroll|cards
                                                             one pipe table
details   open                                               title heading = summary
figure    width=normal|wide|full                             ![alt](src) + caption
section   cols=auto|1-4 theme=NAME density=compact|comfortable|spacious style=NAME
                                                             scopes theme; style= opts in table cells inside;
                                                             no density= = inherits document/theme/viewer density;
                                                             cols= puts direct children side by side (title spans)
pagebreak (none)                                             page break: dashed divider on screen, new page on paper
lines     rows=1-12                                          ruled writing box; default 3 lines
PHONES   cards and metrics: cols= is a maximum, at most 2 per row; mobile=scroll = one swipeable row;
         section cols= stacks to one column
ALIASES  ::: note|info|tip|success|warning|danger = callout X; error|critical = callout danger; alert|admonition = callout
BADGE    [Done]{.badge .green}   [Draft]{.badge}    its own line, no "Status:" label; look = theme tokens
COLOR    [text]{.red}   COLOR = any CSS named color; core red|green|yellow|blue|purple|gray = theme tokens (amber = yellow)
BUILTIN  badge, the color names, bold, highlight, line, fill, icon, up, down, flat (plus theme-defined class words)
LINE     []{.line}  []{.line .short}  []{.line .long}     write-in underline
FILL     [Sat]{.fill .yellow}   header tints the column; body cell tints that cell; prose is a highlight
ICON     []{.icon .sun}         decorative built-in icon, aria-hidden
DELTA    [+8%]{.up .green}  [-0.4%]{.down .green}  [0%]{.flat}   arrow and color both explicit
MARK     [really important]{.highlight}
TOOLTIP  [term](# "definition")      FOOTNOTE text[^1] ... [^1]: Source
DIAGRAM  ```mermaid fenced block
FORMAT   vdocmd fmt: "::: name", key=value, quotes, per-component spacing, proposes closers,
         rewrites V1 forms (--- Label -> +++ Label, uses: -> theme header, opener titles)
DON'T
- no HTML, scripts, style=, CSS classes, hex colors in documents
- no titles on the opener; no bold-as-title; no Key: label in front of a badge
- no highlight= or exclude=; no spans in every table cell (use a named style)
- values, numbers and dates are never reformatted; no automatic colors or arrows
```

### Lint codes changed in V1.3

| Code | Meaning | Change |
|---|---|---|
| W101 | Unclosed block; runs to the parent's closer or EOF | Now also shown as a banner at the top of the page |
| W105 | `uses:` header is not read; `fmt` rewrites it to the theme header | New |
| W202 | Unknown option dropped | Now also covers `exclude=` and `highlight=` |
| W206 | Words on the opener are not rendered; `fmt` moves a title into the body | New |
| W208 | Bare value; write key=value | New |
| W209 | Unknown span word | New |
| W211 | Progress value is not `%` or `a/b` | New |
| W213 | Metric item has an empty value (a span straight after `: `) | New |
| W214 | A style can't be read: bad YAML under `styles:`, unknown class word, or `style=` names an undefined style | Changed in rev 4 |
| W216 | `[x]{.name}` names an undefined style, or the style has no entry for that text | New in rev 4 |
| W215 | A value rule matches no cell in its scope (catches typos such as `Blokced`) | New |
| W303 | `--- Label` is not a child marker (renders as text); `fmt` rewrites it to `+++ Label` | Changed: no longer read |
| W401 | Bold first line looks like a title; hint: use `### Title` or `+++ Title` | Hint changed |
| W402 | Heading larger than the child level | New |
| W403 | Setext heading inside a block | New |
| W404 | Child block with no titles | New |
| W502 | A local image referenced by the document (`vdocmd lint`) is not in the document's folder | New |
| W218 | A `print:` setting can't be read; the default is used | New |
| W219 | `allow-unsafe` is obsolete and ignored | New |
| W220 | Front matter after other content is ignored | New |

Dropped: W207 (`exclude=`; now plain W202), W210 (unknown metric key; there are no metric keys), W212 (`(…)` hint; the old form is not carried forward).

---

## 14. Extension blocks (V2, stages 1 and 2)

Implemented in stages 1 and 2. Stage 2 adds local extensions (`vdocmd ext` and `vdocmd open`, always in frame mode), the table view (14.9) and the name rule (14.8, W607).

### 14.1 Names

A `:::` block whose name contains a hyphen is an **extension block**: the name matches `[a-z][a-z0-9]*(-[a-z0-9]+)+`, like an HTML custom element. A name without a hyphen that isn't a built-in block is still W201. The first segment is the namespace; `vd-` and `vdocmd-` are reserved for extensions in the vdoc Markdown repo.

```text
::: vd-chart kind=line y=Margin
### Margin trend

| Quarter | Margin |
|---|---|
| Q1 | 12% |
| Q2 | 14% |
:::
```

### 14.2 Props

Opener options are `key=value` props, checked against the schema the extension declares (`string` with an optional pattern, `integer`, `number`, `boolean`, `enum`) **before any extension code runs**. Unknown props give W202, bad values W204 (default used), out-of-range numbers W203 (clamped). A bare word turns on a boolean prop; other bare words give W206. `vdocmd fmt` keeps every prop, so a missing extension never loses data.

### 14.3 Placeholder

The core always renders the block's body as ordinary sanitized Markdown, with a heading on the first body line as the title. When the extension is missing, that is the whole block: a dashed card with a chip such as "acme-chart: extension not installed". When it is installed, the viewer replaces the body with the extension's output only after it has rendered successfully.

### 14.4 What an extension receives

Plain data only (strings, numbers, booleans), and only the parts its manifest asks for: `props` (typed), `title`, `table` (`{ head, rows }` of cell text, first table), `list` (item text, first list), `children` (`{ title, text }` per `+++` marker), `markdown` (the sanitized HTML of the body), plus `mode` (light or dark), `theme` and `api`.

### 14.5 Lint codes

| Code | Meaning |
|---|---|
| W601 | Extension not installed (or incubating and not turned on); shown as plain content |
| W602 | Extension failed, or took longer than 2 s for that block; shown as plain content |
| W603 | No longer used (replaced by W607) |
| W607 | Name collision: an extension uses a name already taken by a built-in or another installed extension; the one already there is kept and a warning card shows above the block (one name, one syntax) |
| W604 | Extension needs a different vdocmd API version |
| W605 | Local extensions are turned off on this viewer (stage 2) |
| W606 | Local extension file changed since it was added (stage 2) |
| W503 | (viewer) Diagram shown as code: the lite viewer has no diagram support |
| W608 | (describe output only) An extension manifest has no description or example |

W602 comes from the viewer at render time; the others come from `vdocmd lint` as well. In Node, `lint` and `render` know the built-in extensions.

### 14.6 Where code comes from, and how it runs

- **Never from a document**, a link, a URL parameter (`?src=` or any other) or an upload (dropped or opened file). A document only names a block.
- **Installed by the person** (hosted viewer only, decided by Justin, Dec 16, 2026): **Settings > Extensions > Install extension** takes a package file (`NAME.vdocmd-ext.json`, from `vdocmd ext pack`), checks it like `vdocmd ext add`, and stores it in the site's localStorage with its SHA-256 only after a dialog that warns "Extensions can run JavaScript code. vdoc Markdown runs them in a sandboxed frame that cannot read your files or this page, but only install extensions you wrote yourself or fully trust." and names the extension and its blocks. A name the viewer already has is refused with W607. Installed extensions always run in frame mode inside `vdocmd-ext-frame.html`, a static page of the viewer's folder with its own CSP (no network; loader and bootstrap by hash; `unsafe-eval` only there), framed with `sandbox="allow-scripts"`; the code arrives with the render message. The hash is checked before each use (W606). The viewer page's CSP only gains `frame-src` for that one URL. They can be turned off, on or removed in Settings.
- **Built-ins** (`extensions/*` in this repo, currently `vd-chart`) and **operator extensions** (`node scripts/build-viewer.js --extension DIR`) are bundled at build time. The single-file viewer stores each as inert text whose SHA-256 is in the page CSP. Hosted builds (`--site-url URL`) and the split viewer use `ext/vdocmd-ext-NAME.js` in the viewer's own folder, allowed by exact URL with Subresource Integrity (hosted) or `file:` (split). Code is evaluated only when a document contains its block.
- **Shadow mode** (default): output built with `ui.h()` and `ui.svg()` (in an inert document) is sanitized in place by DOMPurify and placed in a closed shadow root. Extension CSS applies only inside it and may not load anything.
- **Frame mode** (`"isolation": "frame"`): an `<iframe sandbox="allow-scripts">` with an opaque origin and its own CSP (`default-src 'none'`, so no network). Data goes in once by `postMessage`; only a clamped height comes back.
- The page CSP stays hash-only: no `unsafe-inline`, no `unsafe-eval` (hosted pages add `frame-src` for the frame page only).

### 14.7 Operator settings

`--local-themes on|off` and `--local-extensions opt-in|off|on` (or `allowLocalThemes` and `allowLocalExtensions` in `--config vdocmd.config.json`) write `<meta name="vdocmd-local-themes">` and `<meta name="vdocmd-local-extensions">` into the page head. With local themes off, *Import theme* is hidden and themes stored in the browser are ignored. Without a setting, pages opened from disk behave as `on` and hosted pages as `opt-in`; vdoc Markdown's own Pages site is built with `opt-in`. On hosted pages, installing an extension in Settings is the opt-in for that extension; with `off`, Install extension is hidden and installed extensions don't run.

### 14.8 One name, one syntax (decided by Justin, Dec 15, 2026)

An extension never replaces a built-in or another installed extension with the same name. The one already there is kept (built-in, then the viewer's own, then local; within one source the first one), the newcomer is left out, and the viewer shows a warning card above the block with **W607**. Custom versions use their own names (for example `acme-chart`); themes handle restyling. `vdocmd ext add` refuses a different extension under an installed name unless `--replace` is given.

### 14.9 Table view

A manifest may name a boolean prop in `tableView` (vd-chart: `table`, default `true`). A block whose body has a table then gets a small **Show table** button in its top-right corner, which becomes **Show chart** while the table is shown; the table view is the viewer's own filterable table built from the body, never from extension output. `table=false` shows only the extension's output.

### 14.10 Hidden header (decided by Justin, Dec 15, 2026)

A document may start with exactly `<!-- vdocmd: VALUE -->` on the first non-blank line (VALUE without spaces, quotes or angle brackets; usually the format guide URL). It is read as metadata and never output; GitHub hides it as an HTML comment, like markdownlint and prettier directive comments. Blank lines may sit before that header and between the header and front matter. Front matter after other content is ignored and lint reports W220. Anything else, including the same comment after body text, stays escaped HTML (W501).

## Decided

The labels in brackets, such as (rev 4), name the design revision in which a decision was made; see [CHANGELOG.md](CHANGELOG.md).

| The author's # | Decision |
|---|---|
| 6 | The properties block is named `props`. |
| 10 | An unclosed block runs to its parent's closer or to the end of the file, **and** the HTML viewer shows a visible warning banner at the top of the page (plus W101 in the warnings panel). |
| 11 | `+++` is the child marker. |
| 12 | `block` is the implicit first key on the opener. |
| 13 | We are pre-release: `exclude=` is removed entirely, with no migration. The spec carries no deprecation paths for old V1 syntax; `fmt` keeps only trivial rewrites (`--- Label`, `uses:`, opener titles). |
| 14 | Token themes, not CSS packs, in V1.3. Making and including your own theme must be easy: one `NAME.theme.json` next to the document (§9.2). |
| 15 | Adopt pinned-decision-tests. Installation happens separately. |
| (rev 2) | Callout tone is optional. `::: callout warning` is canonical, `tone=warning` works, and no tone gives a plain note. |
| (rev 3) | A badge is its own line, with no `Status:` label. `.badge` is a rounded pill whose look comes from theme tokens. |
| (rev 3) | `highlight=` is dropped. Value styling moves out of the opener and out of the cells. |
| (rev 4) | Named styles in YAML front matter under `styles:`; `style=` on openers (`style=a,b`, later wins; `style=name:Column` for tables); `[x]{.name}` inline. |
| (rev 4) | A `style` fence inside a block is a flat value map with no style name; it applies to that block automatically and wins conflicts. (Unchanged in revision 5.) |
| (rev 5) | Style values list only built-in class words (`badge`, colors, `bold`, `up`/`down`/`flat`); no `icon:` or other visual properties. All visuals come from themes. |
| (rev 5) | Matching runs only where a block opts in with `style=`, and only against a table cell's whole text: exact, case-sensitive, trimmed. Prose matching is removed. |
| (rev 5) | Inline `[Done]{.status}` is an explicit lookup. |
| (rev 5) | The column filter `style=status:Status` is optional, and its header match is exact. |
| (rev 5) | Styles cannot reference other styles; chaining is only `style=a,b`, later wins. One value may list several words. |
| (rev 3) | Blank-line style is set per component; callouts are compact (§3.1). |
| (rev 3) | There will be a metrics block, built on spans, with no `change=`, `trend=` or `good=`. |
| (rev 3) | The format, library and CLI are called vdocmd; files end in `.vdocmd`. |
| (rev 6) 1 | Badge and color syntax is the bracketed span: `[Done]{.badge .green}`, `[text]{.red}`. |
| (rev 6) 2 | Highlight is `[really important]{.highlight}`, a marker background colored by the theme. `==text==` is rejected (not GFM; GitHub shows it literally). |
| (rev 6) 3 | Any standard CSS named color is a valid class word. The core set red, green, yellow, blue, purple, gray maps to theme tokens; `amber` stays an alias of yellow. Other CSS names pass through as literal CSS colors. Hex never appears in the document; themes may define class words with hex values. |
| (rev 6) 4 | Delta words are `.up`, `.down` and `.flat`. |
| (rev 6) 5 | The arrow is not derived from the `+`/`-` sign. |
| (rev 6) 6 | An undefined style name is ignored, with a lint warning. |
| (rev 6) 7 | Themes may define class words from a fixed property set (color, background, border, radius, icon, weight), with no raw CSS. A one-off look is a local theme file. `theme: brand` resolves `brand.theme.json` in the same folder, then the built-ins; `theme: ./themes/brand` is a relative path inside the document's folder tree. Nothing is fetched cross-origin. A missing theme falls back to the default; unknown class words render plain with a lint warning. Extensions load themes the same way. `::: theme` is rejected. |
| (rev 6) 8 | Definition lists are `::: props` only. |
| (rev 6) 9 | Each source line of a metric tile is its own row. |
| (rev 6) 10 | Content before the first child renders as an intro above the children. |

## Current open decisions

None.

---

## 15. Printing and PDF

The viewer prints the rendered document. Documents never supply CSS. Optional front matter `print:` names paper setup; the viewer compiles those names to `@page` rules.

```yaml
---
print:
  size: letter          # letter (default) or a4
  orientation: portrait # portrait (default) or landscape
  margins: normal       # normal (0.55in), narrow (0.32in) or wide (0.85in)
  page-numbers: false   # true writes the page number in the bottom margin
  theme: keep           # keep (default) prints theme colors; light is ink-saver paper
---
```

Defaults apply when `print:` is omitted: US Letter, portrait, normal margins, no page numbers, keep theme colors. Invalid keys or values warn W218 and the default is used.

Print colour: the viewer sets `print-color-adjust: exact` so the active theme's backgrounds print, including a dark theme. **Settings → Print style** chooses **Keep colors** or **Ink-saver** (light paper). `print.theme: light` selects ink-saver for that document unless the reader overrides it. **Settings → Orientation** is Auto, Portrait or Landscape; Auto follows `print.orientation`.

`::: pagebreak` (closed with `:::`) is a thin dashed divider on screen and `break-after: page` when printing. Headings stay with the following content. Cards, callouts, figures, tables, steps and Mermaid or chart blocks avoid splitting across pages. Diagrams, SVG, images and wide tables scale to the printable width; tall diagrams are capped so they stay on the page.

The viewer and `/edit` toolbars include **Print / PDF**, which applies the active print settings and opens the browser print dialog (Save as PDF).

Fill-in lines: `[]{.line}` draws a write-in underline; `.short` and `.long` change the width. `::: lines rows=N` draws a ruled writing box with N lines (1 to 12).

`[text]{.fill .yellow}` tints a table header's whole column, a body cell, or a prose highlight. Named `style=` maps may use the same `fill` word.

`[]{.icon .sun}` draws a decorative built-in icon (`aria-hidden`). The icon set is a small Lucide subset (ISC); documents never supply SVG.

Themes may set `heading-font: rounded` or `font: friendly` to use the bundled OFL faces Fredoka and Nunito. `vdocmd open --font FILE` and `node scripts/build-viewer.js --font FILE` embed a local font file in the built HTML.

Remote images are always blocked until the reader allows them. The warnings panel lists each URL under **Safety**, with **Load this one**, **Load all** and **Ignore all**. Approval lasts only for the current view unless **Remember for this document** is checked, or Settings **Always allow remote resources** is on. The obsolete front matter key `allow-unsafe` is ignored with W219.

Everyday printable samples live in [`docs/samples/printables/`](docs/samples/printables/): a kids' chore chart, a landscape weekly schedule, a sea otter info sheet and a two-page road-trip checklist.

The remote-image demo lives in [`docs/samples/unsafe-gate/remote-images.vdocmd`](docs/samples/unsafe-gate/remote-images.vdocmd).

---

## Cheat sheet examples (V1.3)

<!-- sample: cards -->
```text
::: cards cols=2 mobile=carousel
### Build
[Done]{.badge .green}

All services compile on the release branch.

### QA
[Blocked]{.badge .red}
#### Waiting on
- Staging database refresh
:::
```
<!-- end -->

<!-- sample: cards-marker -->
```text
::: cards cols=2
+++ Build
## Compile
All services compile on the release branch.

+++ QA
## Waiting on
- Staging database refresh
:::
```
<!-- end -->

<!-- sample: tabs -->
```text
::: tabs mobile=accordion
### Schema
No schema change. We add a `sync_version` column.

### Replication
Logical replication slots per region.

---

Slots older than 24 hours page the on-call engineer.

### Rollback
Keep the old primary writable for 7 days.
:::
```
<!-- end -->

<!-- sample: metrics -->
```text
::: metrics
### Quarter
- Revenue: $1.25M [+8%]{.up .green} vs Q3
- New customers: 312 [+14%]{.up .green} vs Q3
- Churn: 2.1% [-0.4%]{.down .green} vs Q3
- Uptime: 99.95%
:::
```
<!-- end -->

<!-- sample: metrics-multiline -->
```text
::: metrics cols=3
### Quarter
+++ Revenue
$1.25M
[+8%]{.up .green} vs Q3
Target was $1.2M

+++ Churn
2.1%
[-0.4%]{.down .green} vs Q3

+++ p95 latency
182 ms
[+12 ms]{.up .red} vs last week
:::
```
<!-- end -->

<!-- sample: metrics-diy -->
```text
::: cards cols=2
### Revenue
**$1.25M**

[+8%]{.up .green} vs Q3

### Pipeline
**$4.2M**

[+$0.3M]{.badge .up .green} since Monday
- 14 deals in legal review
:::
```
<!-- end -->

<!-- sample: callout -->
```text
::: callout warning
### Freeze window
Don't deploy on Friday. The billing freeze starts Dec 18.
:::

::: callout
A plain note: no tone, neutral colors.
:::
```
<!-- end -->

<!-- sample: filter-table -->
```text
---
styles:
  status:
    Done: badge green
    Blocked: badge red
    On hold: badge yellow
---

::: table search filter=Status:Open|Blocked,Area sort=Due hide=Notes limit=20 style=status:Status
### Open questions

| Question | Area | Owner | Status | Due | Notes |
|---|---|---|---|---|---|
| Replication lag target | Product | Priya | Done | 2026-12-05 | 2 s agreed |
| Encryption keys | Security | Lena | Blocked | 2027-01-08 | waiting on KMS quota |
| Read replica sizing | Data | Sam | Open | 2027-01-12 | none |
| Export format | Data | Sam | On hold | 2027-02-01 | after cutover |
| Cost alerts | SRE | Marco | Shipped | 2026-12-10 | none |

:::
```
<!-- end -->

<!-- sample: named-styles -->
```text
---
styles:
  status:
    Done: badge green
    Blocked: badge red
    On hold: badge yellow
  risk:
    High: red bold
    Low: gray
---

::: table style=status
### Open questions

| Question | Owner | Status |
|---|---|---|
| Replication lag target | Priya | Done |
| Encryption keys | Lena | Blocked |
| Export format | Sam | On hold |

:::

The KMS quota is [Blocked]{.status} until January.

::: table style=status,risk
### Risks

| Item | Level |
|---|---|
| Vendor delay | High |
| Docs | Low |
| Keys | Blocked |

:::
```
<!-- end -->

<!-- sample: style-fence -->
````text
::: table style=status
```style
Late: badge red
```

| Task | State |
|---|---|
| Docs | Late |
| Build | Done |

:::
````
<!-- end -->

<!-- sample: details -->
```text
::: details
### Rejected alternative: stay on the current store
Sharding by customer buys about six months, but every report needs a fan-out query.
:::
```
<!-- end -->

<!-- sample: tree -->
```text
::: tree collapse
### Affected services
- billing
  - ledger-writer
  - invoice-api
- sync
  - sync-worker
:::
```
<!-- end -->

<!-- sample: steps -->
```text
::: steps
### Cutover procedure
1. Enable dual writes behind the `ledger_pg` flag
2. Backfill history and compare checksums
3. Switch reads region by region
4. Disable writes to the old primary
:::
```
<!-- end -->

<!-- sample: mermaid -->
````text
```mermaid
graph LR
  Billing[Billing service] --> Primary[(Postgres primary)]
  Primary -->|replication| EU[(EU replica)]
  Primary -->|replication| US[(US replica)]
```
````
<!-- end -->

<!-- sample: compare -->
```text
::: compare mobile=tabs
### PostgreSQL 17
- Mature logical replication
- Team already runs it

### CockroachDB
- Horizontal writes across regions
- Higher licence cost
:::
```
<!-- end -->

<!-- sample: board -->
```text
::: board mobile=scroll
### To do
- Failover runbook
- Cost alerts

### Doing
- Load test harness [At risk]{.badge .yellow}

### Done
- Benchmarks
- Schema review
:::
```
<!-- end -->

<!-- sample: progress -->
```text
::: progress
### Readiness
- Benchmarks: 100%
- Runbooks: 60%
- Security review: 3/5
:::
```
<!-- end -->

<!-- sample: timeline -->
```text
::: timeline dir=across
### Milestones
- 2026-12-01: Review opened
- 2026-12-18: Billing freeze
- 2027-01-15: Decision
- 2027-02: Cutover
:::
```
<!-- end -->

<!-- sample: figure -->
```text
::: figure width=wide
![Request flow from billing to the regional replicas](images/flow.png)
Figure 1. Writes go to the primary; reads are served by the nearest replica.
:::
```
<!-- end -->

<!-- sample: badges-color -->
```text
[In progress]{.badge .blue}

::: props
- Owner: Platform team
- Reviewers: Data, SRE, Security
- Decision due: 2027-01-15
:::

The release is [Blocked]{.badge .red} until the KMS quota lands.
Budget is [12% over plan]{.red}; [finance must sign off by Jan 8]{.highlight}.
Signups are [12%]{.up .green} this week; support tickets are [8%]{.down .green}.
Plain text works too: 🟢 Benchmarks · 🟡 Runbooks · 🔴 Security review
```
<!-- end -->

<!-- sample: inline -->
```text
The primary is an [OLTP](# "Online transaction processing: many small, concurrent reads and writes") database close to its write ceiling.

Replication lag breaks the 2 second target on busy days[^1].

[^1]: Measured over the last 30 days on the production primary.
```
<!-- end -->

<!-- sample: theme-selection -->
```text
---
theme: brand
---

# Q4 Launch

[New]{.brand}

Decided: a bare name loads brand.theme.json from the
same folder, then the built-in themes. theme: ./themes/brand loads
./themes/brand.theme.json by a relative path. If the theme is missing or not
supported, the default theme applies; unknown class words render plain with a
lint warning.
```
<!-- end -->

<!-- sample: section -->
```text
::: section theme=warm density=compact
### Finance sign-off

Finance needs the cost model before the decision meeting.

::: callout tip
### Budget
The 2027 budget already includes $10K per month for ledger storage.
:::

:::
```
<!-- end -->

<!-- sample: section-cols -->
```text
::: section cols=2
::: section
### Option A: managed Postgres

Less to run; $4K per month.

:::

::: section
### Option B: self-hosted

Full control; needs one more on-call engineer.

:::

:::
```
<!-- end -->

<!-- sample: pagebreak -->
```text
::: pagebreak
:::
```
<!-- end -->

<!-- sample: lines -->
```text
Name: []{.line .long}

::: lines rows=3
:::
```
<!-- end -->

<!-- sample: print-front-matter -->
```text
---
print:
  size: letter
  orientation: landscape
  margins: narrow
  page-numbers: true
  theme: keep
---
```
<!-- end -->
