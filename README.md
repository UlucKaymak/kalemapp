<p align="center">
  <img src="public/kalem-icon.svg" alt="Kalemlique Logo" width="64" height="64" />
</p>

<h1 align="center">Kalemlique</h1>

<p align="center">
  <strong>Local-First Collaborative Workspace</strong><br />
  Disk-native <code>.md</code> notes, structured <code>.base</code> databases, infinite <code>.canvas</code> boards, and real-time <strong>Yjs CRDT Teamspaces</strong> in one desktop app.
</p>

---

## Core Architecture

- **Zero Lock-In:** Everything lives on your disk as standard `.md` (YAML 1.2 frontmatter), `.base` (YAML database schemas), and `.canvas` ([JSON Canvas 1.0](https://jsoncanvas.org/)) files with atomic writes and `chokidar` live watching.
- **Real-Time Teamspaces:** Concurrent note editing via **Yjs CRDT**, live multi-user Canvas cursors/presence, and background disk sync.
- **Passwordless Ed25519 Identity & RBAC:** Device-generated Ed25519 keys stored in the OS keychain (`safeStorage`), portable Recovery Key, and `Owner` / `Admin` / `Editor` / `Viewer` roles with `Invite Only`, `Request Approval`, or `Open` join policies.
- **Self-Hostable Homeserver:** Federated `!spc_<id>:<host>` addressing lets teams deploy [`workers/auth-api`](workers/auth-api/README.md) on their own Cloudflare Workers + D1 + Durable Objects stack.

## Capabilities

- **Block Editor & Knowledge Network:** `/` command menu, bidirectional `[[Wikilink]]`s (auto-updated on rename), `@` mentions, `#tags`, draggable blocks, callouts, toggles, multi-column layouts, embedded Bases, 35+ language syntax highlighting, raw Markdown source toggle, and **The Met Open Access** cover gallery.
- **Bases (`.base`):** Manage Vault or folder `.md` records in **Table, Kanban Board, Gallery, List, and Calendar** views with 22 property types, 19 column aggregations, a CSP-safe AST formula engine, `Relation`, `Rollup`, and column freezing.
- **Infinite Canvas (`.canvas`):** Cards, sticky notes, shapes, frames, embedded notes, cubic Bézier connectors, Align / Distribute / Tidy Up / Array tools, mini-map, and live team cursors.
- **Document Ink Overlay (`⇧⌘D`):** Pressure-sensitive `perfect-freehand` drawing and highlighting across Notes, Side Peek, Bases, Graph, and Canvas—saved cleanly in `.kalem/ink/<hash>.json` sidecars.
- **Graph & Search:** `d3-force` Barnes-Hut ($O(N \log N)$) Global/Local Graph View and typo-tolerant `MiniSearch` full-text search (`⌘K` / `⌘P`).
- **Desktop Workspace:** Multi-tab Split View, Side Peek, Inspector (Backlinks, Outgoing Links, Outline), Bottom Panel (Tasks, Scratchpad, Vault Health), Light/Dark/System themes, in-place `app.asar.gz` updater, and English/Turkish UI.

## Project & Vault Structure

```text
Kalemlique/
├── electron/          # Electron main process, IPC, atomic Vault & Teamspace sync, updater
├── shared/            # Shared types, YAML 1.2 frontmatter, AST Base engine, RBAC & addressing
├── workers/auth-api/  # Self-hostable Cloudflare Workers + D1 + Durable Objects Homeserver
├── src/
│   ├── components/    # editor, database (Bases), canvas, graph, team, search, common, vscode shell
│   ├── lib/           # yjsCollabProvider, canvasPresenceProvider, inkEngine, searchEngine, markdown, i18n, themeEngine
│   └── styles/        # Theme and syntax highlighting styles
├── public/ & build/   # App icons (SVG, PNG, macOS .icns)
└── tests/             # Vitest unit & integration tests
```

**Vault Files:** `*.md` (notes) · `*.base` (databases) · `*.canvas` (boards) · `.kalem/members.json` & `.kalem/team.json` (team config) · `.kalem/ink/<hash>.json` (ink sidecars) · `_assets/` (local attachments)

## Development

**Prerequisites:** Node.js 20+ and npm.

```bash
npm install          # Install dependencies
npm run dev          # Run desktop app in dev mode (Vite + Electron)
npm run dev:renderer # Run browser-only renderer preview
npm run typecheck    # TypeScript type check
npm test             # Run Vitest suite
npm run build        # Production build (Electron + Renderer)
npm run package      # Package desktop app (electron-builder)
```

## Self-Hosting a Teamspace Homeserver

Teams can run their own federated Homeserver on **Cloudflare Workers + D1 + Durable Objects** (`workers/auth-api`):

1. **Create a D1 database & update config:**
   ```bash
   cd workers/auth-api
   npm install
   npx wrangler d1 create kalemlique-auth-db
   ```
   In [`workers/auth-api/wrangler.jsonc`](workers/auth-api/wrangler.jsonc), set `d1_databases[0].database_id` to the returned ID and `vars.PUBLIC_HOST` to your Worker hostname or custom domain.
2. **Apply migrations & deploy:**
   ```bash
   npm run db:migrate:remote
   npm run deploy
   ```
3. **Connect the desktop app:** Open **Settings → Profile → Identity & Recovery → Homeserver** and enter your deployed Worker URL (`https://<your-host>`).

For local Worker testing (`http://localhost:8787`), run `npm run db:migrate:local && npm run dev`. See [`workers/auth-api/README.md`](workers/auth-api/README.md) for endpoints and architecture details.

## Key Shortcuts

| macOS (`Win/Linux`) | Action |
|---|---|
| `⌘P` / `⌘K` (`Ctrl+P` / `Ctrl+K`) | Quick Open & Fuzzy Search |
| `⇧⌘P` (`Ctrl+Shift+P`) | Command Palette |
| `⌘N` (`Ctrl+N`) | New Tab / Note |
| `1` / `2` / `3` *(Start Page)* | New Page / Canvas / Base |
| `⌘\` (`Ctrl+\`) | Split Editor Right |
| `⇧⌘D` (`Ctrl+Shift+D`) | Toggle Ink Mode |
| `P` / `H` / `E` / `Esc` *(Ink Mode)* | Pen / Highlighter / Eraser / Exit |
| `⌘B` (`Ctrl+B`) | Bold (in editor) · Toggle Sidebar (outside) |
| `⌘J` (`Ctrl+J`) | Toggle Bottom Panel |
| `⌘,` (`Ctrl+,`) | Settings |

## Open-Source Licenses & Notices

Kalemlique uses only **permissive** open-source dependencies (`MIT`, `ISC`, `Apache-2.0`, `BSD-3-Clause`):

- **Core Runtime & UI (`MIT` / `ISC`):** Electron, React, Yjs (`y-prosemirror`, `y-protocols`, `lib0`), `ws`, TipTap & ProseMirror, `perfect-freehand`, `d3-force`, `MiniSearch`, `yaml`, `lowlight`, `marked`, `chokidar`, `lucide-react`, Tailwind CSS, Vite, esbuild, Vitest.
- **Apache-2.0:** `material-symbols` (`material-symbols-rounded.woff2` bundled in production builds) and TypeScript (dev).
- **BSD-3-Clause (`highlight.js` via `lowlight`):**
  > Copyright (c) 2006, Ivan Sagalaev. All rights reserved. Redistribution and use in source and binary forms, with or without modification, are permitted provided that the copyright notice, list of conditions, and disclaimer are retained, and neither the name of highlight.js nor the names of its contributors may be used to endorse or promote derived products without prior written permission.
- **Public Domain (`CC0 1.0`):** Cover gallery artworks from [The Met Open Access](https://www.metmuseum.org/about-the-met/policies-and-documents/open-access).
- **Open Spec:** `.canvas` files follow [JSON Canvas Spec 1.0](https://jsoncanvas.org/).
