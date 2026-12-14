# Kalemlique Canvas — LLM Authoring & Diagram Generation Specification

> **Audience:** AI assistants & coding agents generating or editing Kalemlique `.canvas` files.  
> **Format:** JSON Canvas 1.0 superset (UTF-8 JSON on disk; also editable in YAML/JSON via in-app Source Mode).  
> **Live Reload:** Any `.canvas` file written inside a Vault folder is automatically detected and rendered by Kalemlique.

---

## 1. File Contract & Top-Level Schema

Save files with the `.canvas` extension anywhere inside the Vault (e.g., `Architecture.canvas` or `Design/User Flow.canvas`).  
**On disk, `.canvas` MUST be valid JSON** (no comments, no trailing commas).

```json
{
  "nodes": [],
  "edges": [],
  "strokes": []
}
```

| Root Key | Type | Required | Description |
| --- | --- | --- | --- |
| `nodes` | `CanvasNode[]` | Yes | Visual cards, shapes, sticky notes, frames, embedded notes, links, and images. |
| `edges` | `CanvasEdge[]` | Yes | Directed, bidirectional, or undirected Bezier connectors between nodes. |
| `strokes` | `CanvasStroke[]` | Optional | Freehand pen/highlighter vector strokes. Omit or leave `[]` for structured diagrams. |

---

## 2. Coordinate System & Rendering Rules

- **Origin & Axes:** Infinite 2D Euclidean plane. `+X` points right, `+Y` points down. Units are CSS pixels at `100%` zoom.
- **Node Anchor:** `(x, y)` is the **top-left corner** of the node's bounding box; `(x + width, y + height)` is the bottom-right corner. Always use **integers** (`Math.round`).
- **Z-Order (Layering):**
  1. All `type: "group"` nodes ALWAYS render **behind** all non-group nodes.
  2. Within groups, later items in `nodes[]` render in front of earlier groups.
  3. Within non-group nodes, later items in `nodes[]` render in front of earlier nodes.
  4. **Rule:** Place parent `group` frames first in `nodes[]`, followed by their child nodes.
- **Auto-Containment:** Any node whose center `(x + width/2, y + height/2)` lies inside a `group` node's rectangle automatically moves together with that group when dragged by the user.
- **Initial Camera:** When opened, Kalemlique auto-fits all nodes to the viewport. Starting layouts near `(0, 0)` keeps coordinates clean and readable.

---

## 3. Node Types & Exact Field Reference

Every node MUST have unique `id`, `type`, `x`, `y`, `width`, `height`.

```ts
type CanvasNodeType = 'text' | 'file' | 'group' | 'shape' | 'link' | 'image';
type CanvasShapeKind = 'rect' | 'rounded' | 'diamond' | 'pill' | 'circle';
type CanvasColorCode = 'default' | '1' | '2' | '3' | '4' | '5' | '6';
```

### 3.1 Node Variants

| Visual Element | `type` | Extra Required / Key Fields | Recommended Size (`w × h`) | Best Use Case |
| --- | --- | --- | --- | --- |
| **Text (Miro Style)** | `"text"` | `text: string` (Markdown). `color: "default"` = **transparent (no background/outline)**; `"1".."6"` = flat tinted fill. | `220×76` to `340×220` | Floating headings, labels, notes, bullet lists, checklists, wikilinks. |
| **Sticky Note** | `"text"` | `sticky: true`, `text: string`, `color: "1".."6"` | `190×190` (or `210×170`) | Brainstorming, pros/cons, retrospective notes, quick callouts. |
| **Diagram Shape (Flat)** | `"shape"` | `shape: CanvasShapeKind`, `text: string` (short, centered). Renders **flat & outlineless** (Miro style); `"diamond"` renders a true diamond polygon. | `180×96` (pill: `160×64`, circle: `110×110`) | Flowcharts, state machines, architecture nodes, UI buttons. |
| **Frame / Group** | `"group"` | `label: string` (rendered as top-left pill above frame) | Encloses children + padding | Swimlanes, service boundaries, Figma-style screen mockups, phases. |
| **Embedded Vault Note** | `"file"` | `file: string` (relative POSIX note ID, e.g. `"Projects/Spec.md"`) | `270×165` | Linking live Vault `.md` documents directly into a board. |
| **Web Link Card** | `"link"` | `url: string` (`https://...`), `label?: string` | `250×96` | External docs, Figma/GitHub links, references. |
| **Image Card** | `"image"` | `src: string` (Vault asset relative path), `caption?: string`, `crop?: {x,y,w,h}` | Match aspect ratio (`max 380×340`) | Screenshots, assets already saved in Vault. |

### 3.2 Shape Kinds (`type: "shape"`)

| `shape` | Visual Form | Semantic Convention |
| --- | --- | --- |
| `"rounded"` | Rounded rectangle (`12px` radius) | Standard process step, service, component, screen block. |
| `"rect"` | Sharp card (`4px` radius) | Rigid container, table/entity header, UI wireframe block. |
| `"diamond"` | Decision badge card (with diamond icon) | Conditional branch (`if/else`, approval gate). |
| `"pill"` | Full capsule (`9999px` radius) | Start / End terminal, trigger event, status badge, CTA button. |
| `"circle"` | Circle (`width === height`) | Connector hub, actor/node, state dot. |

### 3.3 Rich Markdown Supported Inside `text`

`text` fields (on `text`, `sticky`, and `shape` nodes) are parsed by Kalemlique's Markdown/TipTap engine:
- Headings: `# Title`, `## Section`, `### Sub`
- Formatting: `**bold**`, `*italic*`, `` `inline code` ``, `~~strike~~`
- Lists & Checklists: `- item`, `1. step`, `- [ ] todo`, `- [x] done`
- Links & Graph references: `[[Page Name]]`, `@handle`, `#tag`, `[label](https://...)`
- Code fences: ```` ```ts ... ``` ````

> **Sizing rule for `text`:** Cards scroll vertically if content overflows, but for clean visual diagrams, size cards so all text is visible without scrolling:
> - Base vertical chrome: `28px` padding (`36px` on sticky notes).
> - Each paragraph/bullet line (~34 chars per `240px` width): `~20px`.
> - Headings (`##`): `~28px`.
> - Formula: `height = Math.max(96, 36 + estimatedLines * 22)`.
> - For `shape` nodes, keep `text` to **1–3 short lines** (centered automatically).

---

## 4. Color Semantics (`color`)

Use ONLY the canonical color codes below (they automatically adapt to Dark/Light themes). Do NOT invent arbitrary hex strings for `node.color` or `edge.color`.

| `color` | Theme Swatch | Sticky Paper Tone | Recommended Semantic Role |
| --- | --- | --- | --- |
| `"default"` | Neutral slate/surface | Post-it Yellow | Neutral card, standard frame, default connector. |
| `"1"` | Red / Crimson | Rose Pink | Error path, blocker, risk, destructive action, "No" branch. |
| `"2"` | Orange / Terracotta | Warm Apricot | Warning, external dependency, user action, WIP. |
| `"3"` | Yellow / Ochre | Classic Yellow | Decision, highlight, sticky idea, pending review. |
| `"4"` | Green / Sage | Mint Green | Success, start/complete, approved, "Yes" branch, healthy service. |
| `"5"` | Blue | Sky Blue | Core process, backend/API, primary flow, UI primary screen. |
| `"6"` | Purple | Soft Lavender | AI/automation, storage/database, async event, meta note. |

---

## 5. Connectors (`edges`) & Routing Rules

```ts
interface CanvasEdge {
  id: string;                     // unique, e.g. "edge-1"
  fromNode: string;               // must match an existing node.id
  fromSide?: 'top' | 'right' | 'bottom' | 'left';
  fromEnd?: 'none' | 'arrow';     // default: "none"
  toNode: string;                 // must match an existing node.id
  toSide?: 'top' | 'right' | 'bottom' | 'left';
  toEnd?: 'none' | 'arrow';       // default: "arrow"
  color?: CanvasColorCode;
  label?: string;                 // auto-sized pill centered on curve
  dashed?: boolean;               // true = async, optional, or weak relation
}
```

### Edge Best Practices for LLMs
1. **Always specify `fromSide` and `toSide` explicitly** so Bezier curves exit/enter cleanly:
   - Left-to-right flow: `fromSide: "right"`, `toSide: "left"`.
   - Top-to-bottom flow: `fromSide: "bottom"`, `toSide: "top"`.
   - Loop-back / retry edge: exit `"bottom"` or `"top"` and return to `"bottom"` or `"top"` so it arcs around without crossing forward arrows.
2. **Arrowhead patterns:**
   - Directed flow: `fromEnd: "none"`, `toEnd: "arrow"`.
   - Bidirectional sync / two-way API: `fromEnd: "arrow"`, `toEnd: "arrow"`.
   - Association / grouping line: `fromEnd: "none"`, `toEnd: "none"`.
3. **Edge labels:** Keep `label` concise (`1–3` words, max ~24 chars), e.g., `"Yes"`, `"HTTP POST"`, `"On Click"`, `"Retry"`.
4. **Never connect to a `group` unless intentionally linking whole zones** — prefer connecting concrete child nodes inside groups.

---

## 6. Deterministic Layout Recipes (Zero-Overlap Math)

Always calculate coordinates on a clean grid (`gapX` = `48..80`, `gapY` = `40..72`).

### 6.1 Enclosing Group / Frame Bounding Box Formula
Given child nodes with bounding box `[minX, minY, maxX, maxY]`:
```
padLeft   = 32
padRight  = 32
padTop    = 44   // extra room for group title pill
padBottom = 32

group.x      = minX - 32
group.y      = minY - 44
group.width  = (maxX - minX) + 64
group.height = (maxY - minY) + 76
```
Separate sibling groups by at least `64px` horizontally or vertically.

### 6.2 Pattern Selection Matrix

| User Request | Primary Structure | Node Types | Flow Axis | Spacing (`gapX × gapY`) |
| --- | --- | --- | --- | --- |
| **Flowchart / Algorithm** | Layered DAG | `shape` (`pill`, `rounded`, `diamond`) | Left→Right or Top→Bottom | `80 × 64` |
| **System Architecture** | Grouped Layers / Zones | `group` frames + `shape` (`rounded`) + `text` + `file` | Left→Right (Client → API → Data) | Inner `48×36`, Groups `72` |
| **UI / App Wireframe Prototype** | Figma-Style Screen Frames | `group` (360×640 mobile or 640×420 desktop) + nested `shape`/`text` blocks + flow `edges` | Left→Right per screen | Screen gap `120` |
| **Mind Map / Concept Map** | Central Hub + Radial Branches | Center `shape` (`pill`/`rounded`) + left/right `text` columns | Bidirectional (`left` & `right`) | `100 × 32` |
| **Comparison / Matrix / Kanban** | Uniform Grid Columns | Column `group` frames + equal-width `text` or `sticky` cards | Columns Left→Right | Card gap `24`, Col gap `48` |
| **ERD / Domain Model** | Entity Cards + Relations | `text` cards (`## Entity` + field bullets) + labeled `edges` (`1:N`, `N:M`) | 2–3 column grid | `100 × 80` |
| **Roadmap / Timeline** | Phase Columns | Phase `group` frames (Q1, Q2, Q3) + stacked `text`/`sticky` cards + milestone `edges` | Left→Right | Card gap `24`, Phase gap `56` |

### 6.3 Exact Grid Placement Formula
For an `R × C` grid starting at `(originX, originY)` with uniform item size `(W, H)` and gaps `(gapX, gapY)`:
```
node(r, c).x = originX + c * (W + gapX)
node(r, c).y = originY + r * (H + gapY)
```
For vertically centering a single node of height `H1` relative to a column of total height `H_col` starting at `Y0`:
```
node.y = Math.round(Y0 + (H_col - H1) / 2)
```

---

## 7. Canonical Ready-to-Use Blueprints

### Blueprint A: Decision Flowchart (Left-to-Right)

```json
{
  "nodes": [
    {
      "id": "n-start",
      "type": "shape",
      "shape": "pill",
      "x": 0,
      "y": 116,
      "width": 150,
      "height": 64,
      "color": "4",
      "text": "**Start Request**"
    },
    {
      "id": "n-auth",
      "type": "shape",
      "shape": "diamond",
      "x": 230,
      "y": 100,
      "width": 180,
      "height": 96,
      "color": "3",
      "text": "**Valid Token?**"
    },
    {
      "id": "n-process",
      "type": "shape",
      "shape": "rounded",
      "x": 500,
      "y": 20,
      "width": 200,
      "height": 96,
      "color": "5",
      "text": "**Execute Handler**\nReturn `200 OK`"
    },
    {
      "id": "n-reject",
      "type": "shape",
      "shape": "rounded",
      "x": 500,
      "y": 180,
      "width": 200,
      "height": 96,
      "color": "1",
      "text": "**Reject Request**\nReturn `401`"
    }
  ],
  "edges": [
    {
      "id": "e-1",
      "fromNode": "n-start",
      "fromSide": "right",
      "toNode": "n-auth",
      "toSide": "left",
      "fromEnd": "none",
      "toEnd": "arrow"
    },
    {
      "id": "e-2",
      "fromNode": "n-auth",
      "fromSide": "right",
      "toNode": "n-process",
      "toSide": "left",
      "fromEnd": "none",
      "toEnd": "arrow",
      "color": "4",
      "label": "Yes"
    },
    {
      "id": "e-3",
      "fromNode": "n-auth",
      "fromSide": "right",
      "toNode": "n-reject",
      "toSide": "left",
      "fromEnd": "none",
      "toEnd": "arrow",
      "color": "1",
      "label": "No",
      "dashed": true
    }
  ],
  "strokes": []
}
```

### Blueprint B: Figma-Style UI Prototyping Flow (Nested Screen Frames)

> Use `group` frames as screens and nest `shape`/`text` nodes inside them to represent headers, inputs, cards, and CTAs. Connect interactive buttons directly to the destination screen frame or target component.

```json
{
  "nodes": [
    {
      "id": "scr-login",
      "type": "group",
      "label": "1. Login Screen",
      "x": 0,
      "y": 0,
      "width": 324,
      "height": 396,
      "color": "default"
    },
    {
      "id": "scr-home",
      "type": "group",
      "label": "2. Dashboard",
      "x": 444,
      "y": 0,
      "width": 384,
      "height": 396,
      "color": "5"
    },
    {
      "id": "login-header",
      "type": "text",
      "x": 32,
      "y": 44,
      "width": 260,
      "height": 76,
      "color": "default",
      "text": "## Sign In\nEnter your workspace email."
    },
    {
      "id": "login-fields",
      "type": "text",
      "x": 32,
      "y": 140,
      "width": 260,
      "height": 116,
      "color": "default",
      "text": "- **Email:** `name@team.com`\n- **OTP Code:** `6-digit input`\n- [x] Remember device"
    },
    {
      "id": "login-cta",
      "type": "shape",
      "shape": "pill",
      "x": 32,
      "y": 284,
      "width": 260,
      "height": 64,
      "color": "5",
      "text": "**Continue →**"
    },
    {
      "id": "home-nav",
      "type": "shape",
      "shape": "rect",
      "x": 476,
      "y": 44,
      "width": 320,
      "height": 64,
      "color": "default",
      "text": "**Top Bar:** Search · Inbox · Profile"
    },
    {
      "id": "home-kpi-1",
      "type": "text",
      "x": 476,
      "y": 132,
      "width": 148,
      "height": 100,
      "color": "4",
      "text": "### Active\n**18** tasks"
    },
    {
      "id": "home-kpi-2",
      "type": "text",
      "x": 648,
      "y": 132,
      "width": 148,
      "height": 100,
      "color": "2",
      "text": "### Review\n**4** PRs"
    },
    {
      "id": "home-feed",
      "type": "text",
      "x": 476,
      "y": 256,
      "width": 320,
      "height": 108,
      "color": "default",
      "text": "### Recent Activity\n- Updated [[Roadmap]]\n- Commented on #design"
    }
  ],
  "edges": [
    {
      "id": "flow-login-home",
      "fromNode": "login-cta",
      "fromSide": "right",
      "toNode": "scr-home",
      "toSide": "left",
      "fromEnd": "none",
      "toEnd": "arrow",
      "color": "5",
      "label": "On Submit"
    }
  ],
  "strokes": []
}
```

### Blueprint C: System Architecture with Vault Notes & Async Events

```json
{
  "nodes": [
    {
      "id": "grp-client",
      "type": "group",
      "label": "Client Layer",
      "x": 0,
      "y": 0,
      "width": 304,
      "height": 332,
      "color": "5"
    },
    {
      "id": "grp-edge",
      "type": "group",
      "label": "Edge & Sync Layer",
      "x": 384,
      "y": 0,
      "width": 304,
      "height": 332,
      "color": "6"
    },
    {
      "id": "c-app",
      "type": "shape",
      "shape": "rounded",
      "x": 32,
      "y": 44,
      "width": 240,
      "height": 96,
      "color": "5",
      "text": "**Desktop App**\nElectron + React + Yjs"
    },
    {
      "id": "c-vault",
      "type": "text",
      "x": 32,
      "y": 168,
      "width": 240,
      "height": 132,
      "color": "default",
      "text": "### Local Vault\n- `.md` notes\n- `.base` tables\n- `.canvas` boards"
    },
    {
      "id": "e-worker",
      "type": "shape",
      "shape": "rounded",
      "x": 416,
      "y": 44,
      "width": 240,
      "height": 96,
      "color": "6",
      "text": "**Cloudflare Worker**\nAuth + Routing"
    },
    {
      "id": "e-do",
      "type": "shape",
      "shape": "rounded",
      "x": 416,
      "y": 168,
      "width": 240,
      "height": 132,
      "color": "4",
      "text": "**Durable Object**\nCRDT Room + Snapshot"
    }
  ],
  "edges": [
    {
      "id": "arch-1",
      "fromNode": "c-app",
      "fromSide": "bottom",
      "toNode": "c-vault",
      "toSide": "top",
      "fromEnd": "arrow",
      "toEnd": "arrow",
      "label": "FS Watch"
    },
    {
      "id": "arch-2",
      "fromNode": "c-app",
      "fromSide": "right",
      "toNode": "e-worker",
      "toSide": "left",
      "fromEnd": "arrow",
      "toEnd": "arrow",
      "color": "5",
      "label": "WebSocket"
    },
    {
      "id": "arch-3",
      "fromNode": "e-worker",
      "fromSide": "bottom",
      "toNode": "e-do",
      "toSide": "top",
      "fromEnd": "none",
      "toEnd": "arrow",
      "color": "6",
      "dashed": true,
      "label": "CRDT Delta"
    }
  ],
  "strokes": []
}
```

---

## 8. Editing an Existing `.canvas` File Safely

When modifying an existing `.canvas` file:
1. **Read the entire JSON first.** Never overwrite existing `nodes`, `edges`, or `strokes` unintentionally.
2. **Preserve all existing IDs** — edges reference `fromNode`/`toNode` by exact `id`.
3. **Preserve `strokes`** untouched unless explicitly asked to clear drawings.
4. **Place new structures in empty space:** Compute `maxX = Math.max(...nodes.map(n => n.x + n.width))` and place new additions starting at `x = maxX + 120` (or below `maxY + 120`) to guarantee zero overlap with existing user work.
5. **Embed real Vault notes safely:** For `type: "file"`, verify the exact relative POSIX path (e.g., `"Notes/Spec.md"`) exists in the Vault before referencing it.

---

## 9. Pre-Output Validation Checklist

Before finalizing any `.canvas` JSON, verify all 8 invariants:

1. **Valid JSON:** Root object has `nodes: []`, `edges: []`, and optional `strokes: []`.
2. **Unique IDs:** Every `node.id` and `edge.id` is unique and non-empty (e.g., `n-*`, `grp-*`, `e-*`).
3. **Referential Integrity:** Every `edge.fromNode` and `edge.toNode` exists in `nodes[]`, and `fromNode !== toNode`.
4. **Integer Geometry:** All `x`, `y`, `width`, `height` are finite integers; `width >= 110`, `height >= 64`.
5. **Zero Unintended Overlaps:** No two non-group sibling nodes intersect (`!(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y)`).
6. **Group Containment & Ordering:** All `type: "group"` nodes appear before their children in `nodes[]`, and each group's bounds enclose its children with at least `32px` left/right/bottom and `44px` top padding.
7. **Valid Enums:** `type`, `shape`, `color`, `fromSide`, `toSide`, `fromEnd`, `toEnd` strictly match Section 3–5 enums.
8. **Readable Text Density:** `shape` nodes have concise centered text (1–3 lines); long lists/details use `text` cards sized generously enough to avoid clipping.
