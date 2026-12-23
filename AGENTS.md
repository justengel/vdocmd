# AGENTS.md

Notes for coding agents working in this repository.

- Build: `npm run build` (viewer pages in dist/). Tests: `npm test`. Decision records: `pdt check`.
- docs/vdocmd-for-agents.md and the managed section below are generated: run `node scripts/build-agent-docs.js` after changing blocks, options, warning codes or built-in extensions (tests fail when they are stale).
- Never commit personal information, secrets or tokens.

<!-- vdocmd:start (managed by vdocmd init; edits inside are replaced) -->
## Writing .vdocmd documents

Decision and review documents in this project are vdoc Markdown files (.vdocmd): GitHub Markdown plus ::: blocks. Full guide: https://vdocmd.com/vdocmd-for-agents.md

- Open a block with "::: NAME key=value flag" on one line and close it with ":::" alone.
- Blocks: callout (note|info|tip|success|warning|danger), cards, tabs, compare, board, metrics, progress, timeline, props, steps, tree, table, details, figure, section, pagebreak, lines.
- Titles go in the body as "### Title" or "+++ Title", never on the opener.
- Spans: [Done]{.badge .green}, [12% over plan]{.red}, [+8%]{.up .green}, [key point]{.highlight}, []{.line}, [Sat]{.fill .yellow}, []{.icon .sun}.
- Charts: "::: vd-chart kind=bar|line|area|scatter|stacked|pie x=Col y=Col,Col" around a plain Markdown table.
- No HTML, CSS, style= or hex colors. Values and dates are never reformatted.
- Start each document with the hidden line <!-- vdocmd: https://vdocmd.com/vdocmd-for-agents.md --> (optional; hidden on GitHub and in the viewer).
- Developer extra (Node): "vdocmd check FILE" lists warnings with a fix each.
<!-- vdocmd:end -->
