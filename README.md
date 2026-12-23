# vdoc Markdown

**Stop reading walls of Markdown.**

Plain text in, rich UI out. **vdoc Markdown** is a lightweight Markdown extension that's easy for AI and humans to write and effortless to read—turning simple .vdocmd files into real browser UI like cards, tabs, collapsibles, trees, and charts. Install it once in a single click, then double-click any .vdocmd file to view it instantly. No servers, no setup, nothing uploaded: everything stays fast, offline-ready, and completely local.

[![CI](https://github.com/justengel/vdocmd/actions/workflows/ci.yml/badge.svg)](https://github.com/justengel/vdocmd/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/justengel/vdocmd)](https://github.com/justengel/vdocmd/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> ### 📖 [Read the full interactive README in the vdoc Markdown viewer](https://vdocmd.com/?src=github.com/justengel/vdocmd/blob/main/README.vdocmd)
>
> Syntax reference, install options, extensions, security model and development, as cards, tabs, searchable tables and collapsibles.

**Also see it live:** [the showcase sample, straight from GitHub](https://vdocmd.com/?src=github.com/justengel/vdocmd/blob/main/docs/samples/showcase.vdocmd)

[Full interactive README](https://vdocmd.com/?src=github.com/justengel/vdocmd/blob/main/README.vdocmd) · [vdocmd.com](https://vdocmd.com/) · [Editor](https://vdocmd.com/edit) · [Showcase](https://vdocmd.com/showcase.html) · [Cheat sheet](https://vdocmd.com/cheat-sheet.html) · [Viewer](https://vdocmd.com/vdocmd-viewer.html) · [Install](#install) · [Sharing](#share-a-document)

![The Mobile checkout sprint 14 document: the .vdocmd source on the left, the same file rendered in the viewer on the right as a callout, a kanban board, a timeline, a bar chart and a tree](docs/images/source-and-rendered.png)

## Why vdoc Markdown

- **Written like Markdown.** GitHub-Flavored Markdown plus `:::` blocks and `[text]{.word}` spans: easy for people and agents to write, read and diff.
- **Renders as real UI.** Cards, tabs, metric tiles, callouts, badges, filterable tables, timelines, trees and charts.
- **Nothing implied.** Values, numbers and dates are shown exactly as written. No automatic status colors, derived arrows or guessed titles.
- **Readable on GitHub.** Plain text stays readable; tables, lists and headings render normally.
- **Safe by design.** Documents never run code: raw HTML shows as text and all output is sanitized.
- **Prints cleanly.** Theme colors stay on the page, diagrams scale to the paper, and **Print / PDF** saves a PDF. Optional `print:` front matter sets letter or A4, orientation, margins and page numbers. Printables can use write-in lines, column fills, built-in icons and the playful theme.

```text
::: board
### To do
- Receipt email copy
- Tax rounding tests

### Doing
- Guest checkout flow [At risk]{.badge .yellow}
- Apple Pay sheet

### Done
- Address autocomplete
- Cart persistence
:::

::: timeline dir=across
### Sprint calendar
- 2026-12-08: Sprint start
- 2026-12-16: Code freeze
- 2026-12-19: Demo
:::

::: vd-chart kind=bar x=Week y=Web,iOS
### Guest checkout orders by week

| Week | Web | iOS |
|---|---|---|
| W3 | 1510 | 790 |
| W4 | 1760 | 980 |
:::
```

This becomes a kanban board, a horizontal sprint timeline and a bar chart, as in the picture above.

## Install

**Install the vdocmd.com web app. That's all most people need.**

1. Open [vdocmd.com/vdocmd-viewer.html](https://vdocmd.com/vdocmd-viewer.html) in Brave, Chrome or Edge on a computer.
2. Click **Install** in the address bar.
3. Double-click any `.vdocmd` file. The first time, allow the app to open files (Windows may ask which app to use: pick **vdoc Markdown**).

Prefer regular browser tabs over a separate window? Open `brave://apps` (or `chrome://apps`), right-click **vdoc Markdown**, and uncheck **Open as window**.

Files are read locally and never uploaded, pages re-render when you save, and it works offline after the first visit. On phones and tablets, add it to the home screen and use **+ Open**. In Firefox or Safari, use **+ Open** or drag and drop.

## Share a document

- **A file on GitHub or the web:** `https://vdocmd.com/?src=` followed by its address. GitHub links work as-is, with or without `https://`: `?src=github.com/OWNER/REPO/blob/main/doc.vdocmd` is fetched from `raw.githubusercontent.com`. Gists (`gist.github.com/USER/ID`) and `raw.githubusercontent.com` links load at once too. Any other public `https://` address shows a confirmation card first. External documents show an **External document from … — not hosted by vdocmd.com** banner and render as text only (no scripts, no HTML, no extension code).
- **The Share button** in the viewer toolbar copies the link for the document you're viewing (or opens your device's share sheet). A file opened from your computer stays on your device and is never uploaded.
- **Blocked:** non-HTTPS schemes, links with a user name or password, `localhost`, `.local` names and private or reserved IP addresses.

---

Printable examples: [chore chart](docs/samples/printables/chore-chart.vdocmd), [weekly schedule](docs/samples/printables/weekly-schedule.vdocmd), [sea otter info sheet](docs/samples/printables/sea-otters.vdocmd), [road-trip checklist](docs/samples/printables/road-trip.vdocmd).

Remote-image demo: [remote-images.vdocmd](docs/samples/unsafe-gate/remote-images.vdocmd).

Optional file app: [Install as a .md app](https://vdocmd.com/app/). The regular site install does not register file handlers. Installing the optional app adds vdoc Markdown to Open with for .md and .vdocmd; it becomes the default only if you choose it in the operating system.

**Full docs:** [README.vdocmd in the vdoc Markdown viewer](https://vdocmd.com/?src=github.com/justengel/vdocmd/blob/main/README.vdocmd) has the complete interactive documentation: syntax reference, offline opener, developer CLI, extensions, security model and development.

[MIT](LICENSE)
