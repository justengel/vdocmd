# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/). The revision tables further down record how the format changed while V1.3 was designed.

## [Unreleased]

### Added

- Built-in `playful` theme for printable pages: pastel surfaces, rounded cards, tinted table headers and circular task-list checks, in light and dark. Theme files may set `check-shape`, `check-size`, `heading-font`, `heading-weight`, `base-size`, `line-height` and `content-width`, a `print` section, `::marker`, and more allowlisted style properties. Markdown `- [ ]` / `- [x]` lists render as decorative checks. Settings has a print Orientation override (Auto / Portrait / Landscape). Print keeps the active theme colors by default.

- First-class printing and PDF export. The viewer keeps theme colors on paper (`print-color-adjust: exact`) and Settings has a **Print style** choice: Keep theme colors, or Ink-saver / light paper. Optional front matter `print:` sets `size` (`letter` or `a4`), `orientation`, `margins` (`normal`, `narrow`, `wide`), `page-numbers` and `theme` (`keep` or `light`). `::: pagebreak` is a dashed divider on screen and a page break when printing. Mermaid diagrams, charts, images and wide tables scale to the page. The viewer and editor toolbars have a **Print / PDF** button. Four printable samples are in `docs/samples/printables/`.

## [0.4.0] - 2026-12-17

### Added

- Theme files (`NAME.theme.json`) can restyle document blocks. `"callout-style": "outline"` drops the thick left bar on callouts for a uniform thin border, and `"soft"` leaves only the tinted background (`"stripe"` is the default). A `"styles"` map sets allowlisted visual properties (colors, backgrounds, borders, radius, shadows, spacing, fonts, and a short `content` string for `::before`/`::after` icons) on document blocks and elements. Selectors and values are parsed and written out again, never copied as CSS; rules apply only inside the themed document (not inside a section with a different theme) and never reach the viewer toolbar or dialogs. `url()`, `@import`, positioning, and anything that hides document content are rejected with W217. `light` and `dark` sections may carry their own `callout-style` and `styles`.
- Callout tone aliases `error` and `critical` for `danger`: `::: error`, `::: critical`, `::: callout error`, `::: callout critical`, `::: callout tone=error` and `::: callout tone=critical` render the red danger callout with no warning, and `vdocmd fmt` writes `::: callout danger`.
- A live split-pane editor at [vdocmd.com/edit](https://vdocmd.com/edit): type vdoc Markdown on the left and the viewer renders it on the right as you type (250 ms after the last keystroke; files over 50 KB or renders slower than 120 ms switch to a manual **Render** button, Ctrl+Enter). Open and Save local files (in place where the browser allows), drop a file to open it, a resizable divider (Edit / Preview toggle on phones), a Light/Dark toggle and the live warnings panel. The draft is kept in this browser; everything runs client-side under the viewer's strict CSP and nothing is uploaded.
- A custom "Page not found" page (`404.html`) on vdocmd.com, in the clean light and dark look, with links to the viewer, the editor and GitHub. GitHub Pages serves it with HTTP 404 for unknown addresses.

### Changed

- `vd-chart`: the Chart | Table segmented toggle is replaced by one small, subtle **Show table** button in the top-right corner of the chart. It reads **Show chart** while the table is shown and stays in the same corner. With a chart title it sits in the title row; without one it sits in a slim strip above the chart or table, so it never covers the title, plot, legend or table tools. `table=false` still shows only the chart.
- Installed web app: each `.vdocmd` file opened by double-click now opens in its own tab or view (`launch_handler` `client_mode: "navigate-new"`) instead of replacing the document already open. The install hint no longer comes back after the app is installed, including when the app is set to open in browser tabs: installing it, or opening a file through it, is remembered in the browser. The Install docs explain how to switch the app from a separate window to browser tabs.
- README.vdocmd: the short example is now shown as **Source** and **Rendered** tabs, so readers can switch between the vdoc Markdown text and the board, timeline and chart it becomes.

## [0.3.0] - 2026-12-17

### Added

- Shareable links to documents on other sites: `https://vdocmd.com/?src=github.com/OWNER/REPO/blob/BRANCH/FILE` (with or without `https://`) is fetched from `raw.githubusercontent.com`; `raw.githubusercontent.com`, `gist.github.com/USER/ID` and `gist.githubusercontent.com` links also load at once. Any other public `https://` address shows a confirmation card ("Open external document from HOST?", **Load document**) before anything is fetched. External documents show an "External document from … — not hosted by vdocmd.com" banner with a link to the source, are fetched without cookies, and resolve relative images against the fetched file (relative links against the source page). `http:` and other schemes, credentials, `localhost`, `.local` and single-label names, and private, loopback, link-local and reserved IPv4/IPv6 addresses (including numeric and IPv4-mapped forms) are refused with the reason and no request. Extension code is never loaded from a link (decision `src-external-links`).
- `?src=` now wins over the page's own document, so it works on the homepage (`https://vdocmd.com/?src=...`) as well as on `vdocmd-viewer.html`.
- A **Share** button in the viewer toolbar (icon only on phones): copies the `?src=` or page link, with **Share…** where the device supports it. For a file opened from this computer it explains that the file is never uploaded, suggests sending the file itself, and builds a `?src=` link from a pasted GitHub or public `https://` address (same rules as above). The empty viewer offers the same link builder. Works offline in the single-file viewers.

### Fixed

- `docs/samples/showcase.vdocmd` used `::: section theme=ocean`, a theme file next to the sample: opened on its own (drop, **+ Open**, the web app or `?src=`) it showed W217. The section now uses the built-in `warm` theme; a test checks that no sample or page produces W217 and that hosted pages embed every theme file they name.

### Changed

- Installed web app: the manifest `start_url` is now `./vdocmd-viewer.html`, so opening the installed vdoc Markdown app goes straight to the clean viewer (**+ Open** or drop a file) instead of the homepage. `id` and `scope` stay `./`. The service worker now precaches only the lean viewer assets (the viewer, the extension frame page, the built-in chart extension, the manifest and the icons); the homepage, the sample pages, `llms.txt` and `vdocmd-for-agents.md` load from the network as usual. Mermaid is still cached on first use. The cache name changes with the build, so older installs drop the previously cached pages.
- Web app icons: the four PWA icons (192 and 512, regular and maskable) now use the tight dark border style, which fills more of the icon and stays crisp on light and dark backgrounds. They are also slightly smaller (about 159 KB to 126 KB together).
- Desktop file icons: `assets/vdocmd.png` (256 px) and `assets/vdocmd.ico` (16, 24, 32, 48, 64, 128 and 256 px) now use the same tight dark border style as the web app icons, so `.vdocmd` files show the matching icon in the file manager. The Windows download bundle ships the new `vdocmd.ico`.
- README: `README.md` on GitHub is now a short overview (intro, hero image, why vdoc Markdown, installing the web app, and sharing) that links to `README.vdocmd`, the full documentation written as a vdoc Markdown document and meant to be read in the viewer (`https://vdocmd.com/?src=github.com/justengel/vdocmd/blob/main/README.vdocmd`). The README hero image is now the Mobile checkout sprint 14 screenshot (board, timeline, bar chart and tree).

### Added

- vdocmd.com as an installable web app: a manifest with `file_handlers` for `.vdocmd`, icons, and a service worker for offline use. Double-clicking a `.vdocmd` file can open it in the vdocmd.com viewer through the installed app; the file is read locally and nothing is uploaded. Files opened by launch, **+ Open** (`showOpenFilePicker`) or drag and drop are re-read when they change, and the tab title is the file name. A dismissible install hint appears when the browser offers installation. The local opener is unchanged.
- A product homepage at `https://vdocmd.com/` ("Stop reading walls of Markdown."), written as a vdocmd document: `pages/index.vdocmd`, built by the hosted build into `dist/index.html` like a sample page (the viewer with the source embedded, so Settings > Show source toggles shows the text behind it, and a `.vdocmd` file dropped onto the page opens right there). Open Viewer and GitHub links, a drop-a-file box, a "what you write, what you get" demo with a live chart, four feature cards, links to every hosted sample, and how to install the desktop app. The README intro uses the same copy.
- A **View source** button in the top bar of the vdocmd.com homepage and the hosted sample pages switches the whole page between the rendered document and its plain `.vdocmd` text. It appears only on those website demo pages: not on the blank viewer or the single-file viewer, and it hides once a visitor opens their own file on a demo page.
- New app icon everywhere: the web app icons (including maskable icons on dark slate), `assets/vdocmd.png` and `assets/vdocmd.ico`.
- **Settings > Import theme**: pick (or drop) a `NAME.theme.json`; it is checked with the same theme validator and refused as a whole if anything would be ignored; built-in theme names are refused. Imported themes are kept in the browser, appear in the Theme selector on every page and are listed in Settings with **Remove** (decision `settings-import-theme`).
- **Settings > Extensions > Install extension** on the hosted viewer and its web app: pick a `NAME.vdocmd-ext.json` package (from `vdocmd ext pack`); a dialog warns that extensions can run JavaScript and names the extension and its blocks, and only **Install** stores it. Names the viewer already has are refused with W607. Installed extensions are kept in the browser with their SHA-256 (W606 when changed), can be turned off, on or removed, and run only in `vdocmd-ext-frame.html`, a sandboxed frame page with its own CSP and no network; the viewer page's CSP only gains `frame-src` for that URL. Documents, links, URL parameters, drops and **+ Open** never install or load extension code (decision `settings-installed-extensions`).

### Changed

- Display name: the project is now shown as "vdoc Markdown" in prose, headings, page titles and the web app name, and as "vdoc md" in tight UI (the viewer top bar and the web app short name). Technical names stay "vdocmd": the ".vdocmd" extension, the "vdocmd" command, the npm package, the repository and vdocmd.com.

- **Add theme file** in Settings is now **Import theme**, with the stricter check above.
- The package check for extensions (`checkPackage`) moved to the browser-safe `src/extensions.js`, shared by `vdocmd ext add` and the viewer.

## [0.2.0] - 2026-12-16

### Added

- Agent docs: `docs/vdocmd-for-agents.md` (the format guide, generated from the parser's schema and warning list by `scripts/build-agent-docs.js`), `/llms.txt` and the guide on the Pages site, `AGENTS.md`, the optional hidden first line `<!-- vdocmd: GUIDE_URL -->`, `window.vdocmd.describe()`, `?help` / `#help` and **Settings > Format guide** in the viewer, a static `#vdocmd-describe` JSON and `<link rel="help">` in built pages, and the developer extras `vdocmd check`, `vdocmd help` and `vdocmd init`. The site URL is one constant in `src/site.js`.
- Local extensions (stage 2): `vdocmd ext pack|add|list|remove`, embedded by `vdocmd open` with a SHA-256 in the page CSP; W606 for a changed file.
- `vd-chart`: kinds `area`, `scatter`, `stacked` and `pie`; `y=` takes several columns; a Chart / Table toggle on every chart (`table=false` turns it off). Manifest fields `tableView` and `example`.
- `vdocmd-viewer-lite.html`: the single-file viewer without Mermaid (diagrams show as code, W503).
- W607: an extension never replaces a built-in or another installed extension with the same name (one name, one syntax); the existing one is kept and a warning card shows.

### Changed

- **Renamed vdmd to vdocmd** (pre-release, no aliases): the library, package, CLI command (`vdocmd`), file extension (`.vdocmd`), launchers, installers, the hidden header `<!-- vdocmd: URL -->`, `window.vdocmd`, `#vdocmd-describe`, extension manifests (`vdocmd-extension.json`, field `vdocmdApi`) and the agent guide (`docs/vdocmd-for-agents.md`). The GitHub repository moves to `justengel/vdocmd` and the hosted site to `https://vdocmd.com/`.
- Hosted pages no longer embed Mermaid: `vdocmd-mermaid.js` is fetched from the same folder only when a document has a diagram (exact URL in the CSP, Subresource Integrity). Pages HTML went from about 5.9 MB to about 0.3 MB.
- Frame-mode extensions redraw when the reader switches light and dark.
- W603 is no longer used; name collisions are W607.
- The hosted site and its public links now use `https://vdocmd.com/` (HTTPS enforced) instead of `https://justengel.github.io/vdocmd/`.
- Release downloads use the `vdocmd` names: `vdocmd-windows.zip`, `vdocmd-unix.tar.gz`, `vdocmd-viewer.html`, `vdocmd-viewer-lite.html`, `install.ps1`, `install.sh` and `SHA256SUMS.txt`.
- The README's Windows download steps put the unzipped files in `%LOCALAPPDATA%\vdocmd`.

### Added in stage 1

- Extension blocks, stage 1 of the V2 extensions proposal (SPEC §14): `:::` blocks whose name has a hyphen, props validated against a declared schema before any extension code runs, a plain-Markdown placeholder when an extension is missing, and lint codes W601-W606.
- Built-in extension `vd-chart`: bar and line charts from the first table in the block, plus an Extensions sample page.
- Operator builds: `scripts/build-viewer.js --extension DIR`, `--exclude-extension`, `--enable-extension`, `--site-url`, `--local-themes`, `--local-extensions` and `--config`.

### Security

- Extension code comes only from the page's own build: inert text allowed by SHA-256 in the single-file viewer, or a file in the viewer's own folder allowed by exact URL with Subresource Integrity on the hosted site. The CSP keeps no `unsafe-inline` and no `unsafe-eval`.
- Shadow-mode output is sanitized in place into a closed shadow root and can't load anything. Frame-mode extensions run in `<iframe sandbox="allow-scripts">` with `default-src 'none'`. Each block has a 2 s render limit (W602).
- With `allowLocalThemes: false`, *Add theme file* is hidden and stored themes are ignored.

## [0.1.1] - 2026-12-15

Security hardening. No document format changes.

### Security

- Built viewer pages now use a hash-based Content Security Policy: only the viewer's own scripts and the bundled Mermaid can run (no `unsafe-inline`, no `unsafe-eval`), so even a sanitizer bypass could not run a script.
- The sanitizer adds an explicit URL allow-list (http, https, mailto, tel, in-page and relative links; raster data images), forces `rel="noopener noreferrer"` on links that open elsewhere, and refuses SVG, MathML, templates and frames in documents.
- Mermaid diagrams cannot change `htmlLabels`, `dompurifyConfig`, `themeCSS` or fonts through directives, and diagram CSS that would load anything is dropped.
- On pages opened from disk, images on a network path (`//host/...`) are not loaded.
- `vdocmd open` on Windows names the page with letters, digits, `_`, `.` and `-` only and percent-encodes cmd.exe syntax characters in the page URL; the Windows launchers check image paths again after unescaping.
- The viewer's `?src=` opens only documents on its own origin inside the viewer's folder (on the hosted site, `/vdocmd/`). Any other address is refused with a message before anything is fetched.

## [0.1.0] - 2026-12-15

First public release.

### Added

- vdocmd (`.vdocmd`): Markdown plus blocks for cards, tabs, callouts, sections, figures, metrics, tables and trees, with named styles and token themes.
- A single-file browser viewer with Settings for appearance (Auto, Light, Dark), theme, density and text size. Themes have light and dark variants.
- Command-line tools: `vdocmd fmt`, `vdocmd lint` and `vdocmd open`.
- Windows bundle with double-click through `vdocmd-open.exe`, built at install time by the C# compiler that ships with Windows. `vdocmd.sh` for macOS and Linux. No Node and no server are needed to view files.
- One-line installers: `install.ps1` (Windows) and `install.sh` (macOS/Linux).
- Downloads: `vdocmd-windows.zip`, `vdocmd-unix.tar.gz`, `vdocmd-viewer.html`, `install.ps1`, `install.sh`, and `SHA256SUMS.txt`.

## Design history

How the vdocmd format changed while V1.3 was designed. These tables were section 0 of [SPEC.md](SPEC.md); SPEC.md now describes only the current rules.

"Revision" numbers are the design rounds of the V1.3 draft. The "prototype" and "rev 1" are the first working version, before V1.3.

## Revision 2 → revision 3

| Feature | Revision 2 | Revision 3 | Why |
|---|---|---|---|
| Badge line in a card | `Status: [Done]{.badge .green}` | `[Done]{.badge .green}` | The author: the badge is the line. A `Status:` label repeats what the badge already says. |
| Badge look | "a pill" (undefined) | `.badge` is a rounded pill. Theme tokens set its shape, its look (outline, soft or solid) and its size. | The author: "Themes should be able to change the badge styling" |
| Color words | `.red .green .amber .blue .purple .gray`, mapped to the semantic tokens | Six words, each its own **palette token** in the theme: `.red .green .yellow .blue .purple .gray`. `amber` is still accepted as an alias of `yellow` (open decision O3). | Lets themes recolor `.green` without touching the success color |
| Metric delta | `change=+8% trend=up` | `[+8%]{.up .green}`: a bracketed span | The author: `change=` and `trend=` are weird. Spans are already the one inline mechanism. |
| Metric good/bad | `good=up` on the opener or the item | **Removed.** Each delta carries its own color word. | Direction and color are both explicit, so nothing is derived (T5) |
| Comparison text | inside `change="+8% vs Q3"` | Plain text after the delta: `[+8%]{.up .green} vs Q3` | Reads as English |
| Multi-line metric | (none) | `+++ Label` tiles with value, delta and footnote lines | The author: "what if someone wants multiline?" |
| Blank lines | Blank lines around everything | Set per component (§3.1). Callouts are compact: no blank lines between the opener, heading, body and closer. | The author's preferred style |
| `+++` spacing | "needs a blank line before and after" | Recognized on any line. `fmt` puts one blank line before each child after the first. | Nothing should depend on invisible whitespace (T4) |
| Table value colors | `highlight=Done:green,…` on the opener | **Removed.** Cells stay plain; named styles in front matter, applied with `style=` (§10.2; decided in revision 4). | The author: "highlight… is doing too much" |
| `exclude=` | Old behaviour for one version, with W207 | **Gone**, no migration. It is an unknown option (W202). | The author: pre-release, no deprecation paths |
| V1 forms (`--- Label`, `uses:`, opener titles) | Still read, with lints | **Not read.** `fmt` rewrites them (trivial fixes only). | Same |
| Unclosed block | W101 in the warnings panel | W101 **plus a warning banner at the top of the page** | The author's decision |
| Theme header | Front matter `theme:` | Open: front matter or a `::: theme` block (O9) | The author is leaning toward `::: theme` |
| Custom themes | `theme.json` added in the viewer | One `NAME.theme.json` next to the document, found by name (§9.2) | The author: easy to make and include, no hassle |
| Lints | W207, W210, W212 → `change=` | W207, W210 and W212 are dropped. New: W213, W214, W215. | Follows the metrics and table changes |
| Name | vdocmd | **vdocmd**; files end in `.vdocmd` | The author |

## Revision 3 → revision 4

| Feature | Revision 3 | Revision 4 | Why |
|---|---|---|---|
| Where value styles live | Seven options; `;;;` style line recommended (O7) | **Decided:** named styles in standard YAML front matter, under `styles:` | The author: "Yeah lets do the YAML styles" |
| Applying styles | `;;; badge=Done:green,… ;;;` | `style=status` on any block opener; `style=status,risk` for several (later wins); `style=status:Status` limits a table style to one column | One option, works on every block |
| Inline | (none) | `[Blocked]{.status}` looks the value up in the named style; `[Done]{.badge .green}` still works for one-offs | Same mechanism as spans |
| Style values | `Done:green` keys | `Done: badge green`: the same class words as spans | One vocabulary |
| Block-local styles | `;;;` inside a block | **Decided:** a fenced code block with info string `style` inside a block; a flat value map that applies to that block automatically and wins conflicts (§10.3) | Mermaid pattern; `::: style` rejected because YAML inside `:::` collapses into one paragraph on GitHub |
| Lints | W214 for `;;;` lines | W214 now covers style definitions and `style=` references; W216 for a `{.name}` that names no style | Follows the change |

## Revision 4 → revision 5

| Feature | Revision 4 | Revision 5 | Why |
|---|---|---|---|
| Style values | `badge`, colors, `bold`, `mark`, `up`/`down`/`flat` | Only built-in class words: `badge`, the color words, `bold`, `up`/`down`/`flat`. No `icon:` or other visual properties. | Decided: all visuals come from themes |
| Matching | Whole text, case-insensitive; prose matching in sections | Only table cells of a block that opts in with `style=`; whole cell text; exact and case-sensitive, surrounding whitespace trimmed. Prose matching (`::: section style=risk`) removed. | Decided |
| Column filter | `style=status:Status` | Unchanged, optional; the header match is exact too | Decided |
| Chaining | `style=a,b`, later wins | Unchanged. Styles cannot reference other styles; one value can list several words (`Done: badge green`). | Decided |
| Theme class words and inclusion | Token themes; header open (O9) | Recommended then; decided in revision 6: themes may define new class words with a fixed property set; `theme: brand` or `theme: ./themes/brand` in front matter (§9.3) | The author wants themes easy to include and not locked in |

## Revision 5 → revision 6

| Feature | Revision 5 | Revision 6 | Why |
|---|---|---|---|
| Badge and color syntax | Recommended: bracketed spans | **Decided:** `[Done]{.badge .green}`, `[text]{.red}` | The author |
| Highlight | `==text==` (recommended) | **Decided:** `[really important]{.highlight}`, a marker background colored by the theme. `==text==` is rejected. | `==` is not GFM and GitHub shows it literally |
| Color words | Six core words | **Decided:** any standard CSS named color (`.tomato`, `.teal`). The core set red, green, yellow, blue, purple, gray maps to theme tokens. Other CSS names are literal CSS colors. No hex in documents. | The author: standard CSS |
| Delta words | Recommended `.up .down .flat` | **Decided** | The author |
| Arrow from sign | Recommended no | **Decided:** no | The author |
| Undefined style name | Recommended: ignore with lint | **Decided:** ignored, with a lint warning | The author |
| Theme class words and inclusion | Recommended, open | **Decided:** §9.3 as proposed. `::: theme` is rejected. | The author |
| Definition lists | Leaning `::: props` | **Decided:** `::: props` only | The author |
| Metric tile rows | Recommended: each line its own row | **Decided** | The author |
| Content before first child | Recommended: intro | **Decided:** intro above the children | The author |

## Prototype → V1.3 (cumulative)

| Feature | Old (prototype / rev 1) | New (V1.3 rev 3) | Why |
|---|---|---|---|
| Status color | `Done`, `Blocked`… auto-colored anywhere | `[Done]{.badge .green}`, or a named style applied with `style=` (§10.2) | T5: auto status words are our invention |
| Properties | Any paragraph of `Key: Value` lines becomes chips | `::: props` block with `- Key: value` items | T4/T5: plain prose was silently turned into chips |
| Badge | (none) | `[Done]{.badge .green}` on its own line or inline | Pandoc/Djot/Quarto bracketed span |
| Colored text | (none) | `[over budget]{.red}` | Same span syntax |
| Highlight | (none) | `[really important]{.highlight}` (revision 6; `==text==` rejected) | Same span syntax as badges and colors |
| Metric value | `1250000` shown as `1.25M` | Shown exactly as written: write `$1.25M` | T5: number guessing (years, ZIPs) |
| Metric delta | `- Revenue: 1250000 (+8%)` | `- Revenue: $1.25M [+8%]{.up .green} vs Q3` | T4: parsing parentheses was our convention |
| Good/bad color | `good=up` on the opener, applied to the parsed sign | Gone. The color word on the delta span says it directly. | T5: no derived color |
| Dates | `2026-12-20` shown as `Dec 20, 2026` | Shown exactly as written | T5: locale guess |
| Progress | `60%`, `3/5`, or a bare `60` | `60%` or `3/5` only | A bare number was a guess |
| Bare option values | `::: cards carousel` → `mobile=carousel` | `::: cards mobile=carousel`. The bare word is ignored with W208, and `fmt` rewrites it. | Guess at which option a word belongs to |
| Callout tone | `::: callout tone=warning` canonical | `::: callout warning` canonical; `tone=warning` accepted; no tone gives a plain note | Decided; matches Docusaurus and VitePress |
| Unclosed block | Closes at the next `#`/`##` heading | Closes at its parent's closer or at the end of the file (CommonMark behaviour), with W101 and a warning banner at the top of the page. `fmt` offers the closer. | Renderer guessed where blocks end |
| Document theme | `uses: theme=ocean` on line 1 | Front matter `theme: ocean` or `theme: ./themes/ocean` (decided, §9.3). `uses:` is not read; `fmt` rewrites it. | `uses:` was the "Key: Value line does something" pattern |
| Table options | `exclude=` | `hide=`, with a reveal toggle; `exclude=` does not exist | Rows and columns are never silently lost |
| Child titles | `### Build` or `+++ Build` | Unchanged | Quarto and R Markdown tabsets use headings |
| Child marker | `--- Build` (V1) | `+++ Build` (decided). `--- Build` renders as text; `fmt` rewrites it. | `---` is a horizontal rule |
