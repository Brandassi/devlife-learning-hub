# DevLife Icon Specification

Version 1.0 · Status: approved direction, pre-generation

This is the single source of truth for every icon in DevLife Learning Hub. It turns the approved visual identity map into rules a designer, a generator (Gemini) or a developer can follow without interpretation.

No SVG has been produced yet. Section 7 prepares the generation phase.

---

## 0. Foundations

### 0.1 The node-edge system

Every icon is built from five primitives. Nothing else is allowed.

| Primitive | Meaning | Used for |
|---|---|---|
| **Node** (circle) | A concept | Concepts, states, route steps |
| **Edge** (line) | A relationship or route | Graph, route, arrows, suggestions |
| **Arc** | Progress, memory, return | In-progress state, review loop |
| **Pip** (small filled dot) | Needs attention | Due review, weak spots |
| **Frame** (rounded rectangle) | A bounded set | Areas, controls, today's slice |

### 0.2 The four visual variables

These never change role, in any icon.

| Variable | Meaning |
|---|---|
| Dashed | Not yet, or suggested |
| Solid outline | Real, in progress |
| Filled | Achieved, or the active "you are here" element |
| Pip | Attention |

### 0.3 The concept ladder

```
Concept (1 node) → Knowledge (nodes in a boundary) → Graph (boundaries linked)
```

### 0.4 The state-node family

Concept state is the most repeated information in the app. It is drawn one way everywhere (route, graph legend, status in lists, mastery).

| State | Drawing | Colour role |
|---|---|---|
| Not started | Dashed ring | Neutral |
| In progress | Neutral track with a half arc | Active (the arc) |
| Learned | Full ring | Completed |
| Mastered | Full ring plus a large filled core | Completed |
| Due for review | Neutral ring with a gap and a pip | Attention (the pip) |

### 0.5 Naming

- Every icon has a stable ID of the form `dl-<name>`.
- An **alias** is a second use of an existing icon. It is never redrawn, which keeps one glyph per meaning.
- Total: **41 assets** (39 icons and 2 legend swatches). Today the app uses 28 generic lucide glyphs.

---

## 1. Complete icon inventory

Each entry gives name, concept, visual metaphor and relation to the node-edge system. Geometry for generation is in section 7.

### 1.1 Brand

| ID | Concept | Visual metaphor | Node-edge relation |
|---|---|---|---|
| `dl-logo` | A developer's trajectory, with the present marked | An angular route of three nodes (down, then right) forming an implicit "L". The last node is filled, the first two are hollow. | Parent of the family. It is a directed edge sequence with exactly one lit node. |
| `dl-favicon` | The logo reduced to survive 16px | A dark rounded tile holding one lit node and one hollow trailing node, joined by a short edge (at 16px the edge may be dropped). | The logo's last two nodes. The tile gives it its own background. |

### 1.2 Navigation and search

| ID | Concept | Visual metaphor | Node-edge relation |
|---|---|---|---|
| `dl-home` | The origin and today's position | A filled node with one short free-ended edge leaving it diagonally ("start here, going somewhere"). | The logo's first node, isolated. The open edge points at what Coach and Missions fill in. |
| `dl-knowledge` | Territories of knowledge (areas) | A large soft frame enclosing three loose nodes, with no edges. | Middle rung of the ladder: nodes with a boundary but no links. |
| `dl-concepts` | The atomic unit of learning | A ring with a small core dot. | The neutral base of the state-node family. |
| `dl-graph` | How concepts connect | An irregular mesh of four hollow nodes joined by five edges, undirected, with no lit node. | Top rung of the ladder. Logo opposite: no direction, no "you are here". |
| `dl-analytics` | Measurement over time | A line chart on an L-shaped baseline whose data points are small nodes, the last one filled. | The graph's time-based sibling: a line of nodes along one axis. |
| `dl-search` | Finding a node | A lens whose ring is a node (no core) and whose handle is a short edge. | Node plus edge. The missing core separates it from `dl-concepts`. |

### 1.3 State nodes

| ID | Concept | Visual metaphor | Node-edge relation |
|---|---|---|---|
| `dl-state-notstarted` | The concept has not begun | A dashed ring. | Dashed means "not yet". |
| `dl-state-progress` | The concept is underway | A neutral track ring with the right half drawn as an arc. | Arc means progress. |
| `dl-state-learned` | The concept is done | A full ring. | Solid and complete. |
| `dl-state-mastered` (alias `dl-mastery`) | The concept is fully known | A full ring plus a large filled core. | Saturated node: video, practice and review combined. |
| `dl-state-due` | The concept needs review | A full ring with a gap at the upper right and a pip in the gap. | Pip means attention. |

### 1.4 Review

| ID | Concept | Visual metaphor | Node-edge relation |
|---|---|---|---|
| `dl-review` | Coming back to something already visited | A small node at the centre with a clockwise open arc around it that ends in an arrowhead. | A self-loop: an edge from a node back to itself. |
| `dl-review-due` | A review that is waiting | `dl-review` plus a pip at the upper right. | Same loop with the attention pip. |

### 1.5 Coach

| ID | Concept | Visual metaphor | Node-edge relation |
|---|---|---|---|
| `dl-coach` | A suggestion for what to do next | A solid node, a dashed edge, then a hollow node. | A proposed edge. Dashed already means "suggested". |
| `dl-coach-resume` | Continue what is in progress | A half-filled node with a forward chevron to its right. | The in-progress state plus a direction. |
| `dl-coach-reinforce` | Strengthen something already known | A ring with a second partial outer arc. | A ring being traced again. |

The urgent-review recommendation uses `dl-review-due`.

### 1.6 Missions

| ID | Concept | Visual metaphor | Node-edge relation |
|---|---|---|---|
| `dl-missions` | Today's committed slice of the route | A small frame (bracket) around a short two-node segment. | Frame primitive around part of a route. It is "this window of the path today". |

Mission card badges use domain icons (`dl-coach*`, `dl-review*`, `dl-state-mastered`) on the badge tile. A completed mission uses `dl-state-learned`.

### 1.7 Analytics insights

| ID | Concept | Visual metaphor | Node-edge relation |
|---|---|---|---|
| `dl-concept-strongest` | The concept you know best | A rising edge ending at a node at the peak. | Position encodes strength. |
| `dl-concept-weakest` | The concept you know least | A falling edge ending at a node at the trough, with a pip. | Pip means attention. |
| `dl-area-strongest` | The strongest area | Same as `dl-concept-strongest`, with the end node replaced by a small frame holding a dot. | Frame for area. |
| `dl-area-weakest` | The weakest area | Same as `dl-concept-weakest`, end node replaced by a small frame, with a pip. | Frame plus attention. |
| `dl-pace` | Learning rhythm | Three evenly spaced dot nodes on a straight rising edge. | Even spacing is rhythm, slope is rate. |
| `dl-forecast` | Projected completion | A short solid route (two dot nodes) continuing as a dashed edge to a dashed hollow node. | Dashed future destination. |

The "next recommended concept" insight is `dl-coach`, and the "review target" insight is `dl-review-due`.

### 1.8 Graph controls

| ID | Concept | Visual metaphor | Node-edge relation |
|---|---|---|---|
| `dl-zoom-in` | Zoom in | A ring with a plus inside. | Node with a plus. |
| `dl-zoom-out` | Zoom out | A ring with a minus inside. | Node with a minus. |
| `dl-fit` | Fit everything on screen | Four corner brackets around a small core dot. | Frame corners around a node. |
| `dl-locate` | Recentre on the focused concept | A ring with four outward ticks and a core dot. | Focus on a single node. |
| `dl-reset-layout` | Put moved nodes back | A solid node, a curved edge with an arrowhead, and a dashed ring (the original position). | Solid node returning to a ghost position. Not a loop, so it can't be confused with review. |
| `dl-panel-collapse` | Collapse the side panel | A frame with a left rail and a left-pointing chevron. | Frame plus an edge chevron. |
| `dl-panel-expand` | Expand the side panel | The same frame with a right-pointing chevron. | Frame plus an edge chevron. |

### 1.9 Relations, arrows and empty states

| ID | Concept | Visual metaphor | Node-edge relation |
|---|---|---|---|
| `dl-related` | Related concepts | Two small hollow nodes joined by an edge. | The smallest graph. |
| `dl-connections` | How many connections a concept has | A ring with three short free-ended edges leaving it. | A node with its edges. |
| `dl-arrow-right` | Forward, next | A horizontal edge ending in an open chevron. | Edge with a chevron end. |
| `dl-arrow-left` | Back, previous | Mirror of `dl-arrow-right`. | Same. |
| `dl-arrow-external` | Open in another place | A diagonal edge ending in an open corner head. | Same. |
| `dl-arrow-both` | Bidirectional, cross-area | A horizontal edge with chevrons at both ends. | Same. |
| `dl-empty-video` | Content not available yet | A dashed frame holding a hollow node. | Dashed means "not yet". |

### 1.10 Legend swatches

| ID | Concept | Visual metaphor |
|---|---|---|
| `dl-edge-solid` | Same-area relation in the graph legend | A plain horizontal edge, 28×8 box |
| `dl-edge-dashed` | Cross-area relation in the graph legend | The same edge, dashed |

These two are not on the 24 grid. They keep the existing legend values: stroke 1.25, dash 4 on / 5 off, on the 28×8 box.

---

## 2. Icon hierarchy (size system)

Four sizes, all multiples of 2px. All icons are authored once on a 24×24 grid and scaled.

| Tier | Size | Container | Used for | Detail budget |
|---|---|---|---|---|
| **Badge** | 14px | 24px tile, radius 8 | Coach and mission badges, state nodes in lists and chips | 3 elements, no gap under 2 units |
| **Content** | 16px | none, or 28px tile for insight cards and the logo mark | Inline with text, search field, insight cards, related and connection counts | 4 elements |
| **Navigation** | 20px | none | Sidebar, icon buttons (graph controls, panel toggle), route markers | 5 elements |
| **Featured** | 24px | optional 48px tile | Empty states, "bank complete" confirmation | 7 elements |

Rules:

- No other sizes. The current 18, 28 and 32 are retired.
- Hit areas for icon buttons stay 36px regardless of icon size.
- The state nodes keep their meaning at all four sizes. At 14px the dashed ring may reduce to 6 dashes and the pip gets its full radius.
- The logo mark is 16px in a 28px tile. The favicon has its own 16 and 32 renditions.

---

## 3. Stroke system

All values are in 24-grid units. Authoring is stroke-based (not outlined) so stroke width can be set per size.

### 3.1 Stroke width

| Rendered size | Stroke (units) | Rendered weight |
|---|---|---|
| 14px | 1.75 | about 1.0px |
| 16px | 1.75 | about 1.2px |
| 20px | 1.5 | about 1.25px |
| 24px | 1.5 | about 1.5px |

Master artwork is drawn at 1.5.

### 3.2 Corner radius and geometry constants

| Element | Value |
|---|---|
| Frame, small (controls, bracket, empty frame) | radius 3 |
| Frame, large (territory boundary in `dl-knowledge`) | radius 6 |
| Tile (badge and insight containers) | 8px at 24px, 33%, same as today's chips |
| Node, large ring | radius 6, centred on (12,12) |
| Node, medium ring | radius 3 |
| Node, dot | radius 1.5 filled, or radius 2 hollow |
| Core, small | radius 1.5 filled |
| Core, large (mastered) | radius 2.75 filled |
| Pip | radius 2.25 filled |
| Chevron | 90° opening, arms 3.5 |
| Ring dash (not started) | 8 dashes, dash 2.2, gap 2.51 |
| Edge dash (forecast, coach) | dash 2, gap 3 |

### 3.3 Line cap and join

| Property | Value |
|---|---|
| Line cap | Round, everywhere (including dashes) |
| Line join | Round, everywhere |
| Miter | Never used |
| Fill | None, except lit nodes, cores and pips |

### 3.4 Layout rules

- **Live area:** 20×20, centred (2 units of padding).
- **Keylines:** circle Ø20, square 18×18, landscape 20×16, portrait 16×20.
- **Minimum gap** between any two strokes: 2 units (so they don't merge at 14px).
- **Pip clearance:** at least 1.5 units from every other stroke.
- **Edges:** angles in multiples of 15°, preferably 0°, 45° and 90°. Edges end on the outer edge of a node's stroke.
- **Grid snapping:** coordinates on a 0.25 grid.
- **Prohibited:** gradients, shadows, glows, masks, filters, opacity tricks, text, outlines around fills, and more than one colour-bearing element per icon.

---

## 4. Colour roles

Colour is state, never category. There are four roles.

| Role | Token | Value | Means | Typical use |
|---|---|---|---|---|
| **Neutral** | `currentColor` (`--text-secondary`) | `#A1A1AA` | Default, no state | All strokes by default |
| **Neutral, quiet** | `--text-quiet` | existing token | Track or inactive | State-node track, disabled (also at 40% opacity), the "not started" dashes |
| **Active** | `--accent` | `#0A84FF` | "You are here", in progress, selected | Lit node, progress arc, the active nav signal |
| **Completed** | `--success` | `#30D158` | Done, mastered | Full ring, mastered core |
| **Attention** | `--warning` | `#FF9F0A` | Needs action | The pip |

Rules:

- **Single-accent rule:** an icon has at most one colour-bearing element. Everything else stays neutral.
- **Never colour alone:** every state has a shape signal too (dashed, half, full, core, pip), so colour-blind users read the same meaning.
- **Hover** goes neutral → `--text-primary` (`#FFFFFF`). **Active navigation** turns the strokes `--text-primary` and the icon's signal element `--accent`.
- **Tiles** tint with the role colour at about 12% with a 30% border, as the coach chips already do.
- **No red** in icons. Urgency is the attention role plus a pip. The existing urgent colour `#FF6B5E` stays a text and chip colour only.

### 4.1 Which element carries colour

| Icon | Colour-bearing element | Role |
|---|---|---|
| `dl-logo`, `dl-favicon` | Last node | Active |
| `dl-home` | The filled node | Active |
| `dl-knowledge` | One of the three nodes (filled) | Active |
| `dl-concepts` | Core dot | Active |
| `dl-graph`, `dl-search` | None (neutral only) | None |
| `dl-analytics` | Last data node | Active |
| `dl-state-notstarted` | None (quiet dashes) | Neutral |
| `dl-state-progress` | The half arc | Active |
| `dl-state-learned`, `dl-state-mastered` | Ring (and core) | Completed |
| `dl-state-due`, `dl-review-due`, `dl-concept-weakest`, `dl-area-weakest` | The pip | Attention |
| `dl-review` | None | None |
| `dl-coach` | The solid node | Active |
| `dl-coach-resume` | The half fill | Active |
| `dl-coach-reinforce` | The outer arc | Active |
| `dl-concept-strongest`, `dl-area-strongest` | The end node | Completed |
| `dl-pace`, `dl-forecast` | The last node (`dl-forecast`: none, it is dashed) | Active |
| Controls, arrows, relations, empty video | None | None |

### 4.2 Reconciling the graph palette

The graph legend currently uses its own colours. These move to the roles above:

| Today (graph) | Becomes |
|---|---|
| `learned #5ED6A0` | Completed `#30D158` |
| `progress #4DA3FF` | Active `#0A84FF` |
| `review #FF9F0A` | Attention `#FF9F0A` (unchanged) |
| `fresh #8E8E96` | Neutral quiet |
| `connected`, `focus` | Stay graph-only (canvas data colours, not icon roles) |

---

## 5. Component mapping

Every icon in use today, mapped to its replacement. "Tier" is the size from section 2.

### 5.1 lucide icons

| File | Current | Replacement | Tier |
|---|---|---|---|
| `Sidebar.tsx` (logo) | `Waypoints` | `dl-logo` | Content, in 28px tile |
| `Sidebar.tsx` (nav) | `House` | `dl-home` | Navigation |
| `Sidebar.tsx` (nav) | `Columns2` | `dl-knowledge` | Navigation |
| `Sidebar.tsx` (nav) | `Hexagon` | `dl-concepts` | Navigation |
| `Sidebar.tsx` (nav) | `Waypoints` | `dl-graph` | Navigation |
| `Sidebar.tsx` (nav) | `ChartNoAxesColumn` | `dl-analytics` | Navigation |
| `SearchTrigger.tsx` | `Search` | `dl-search` | Content |
| `Graph.tsx` | `PanelLeftClose` | `dl-panel-collapse` | Navigation |
| `Graph.tsx` | `PanelLeftOpen` | `dl-panel-expand` | Navigation |
| `GraphCanvas.tsx` | `Minus` | `dl-zoom-out` | Navigation |
| `GraphCanvas.tsx` | `Plus` | `dl-zoom-in` | Navigation |
| `GraphCanvas.tsx` | `Maximize` | `dl-fit` | Navigation |
| `GraphCanvas.tsx` | `Locate` | `dl-locate` | Navigation |
| `GraphCanvas.tsx` | `RotateCcw` (reset layout) | `dl-reset-layout` | Navigation |
| `coachText.ts` | `RotateCcw` (urgent review) | `dl-review-due` | Badge |
| `coachText.ts` | `Play` (in progress) | `dl-coach-resume` | Badge |
| `coachText.ts` | `Compass` (next concept) | `dl-coach` | Badge |
| `coachText.ts` | `Dumbbell` (reinforcement) | `dl-coach-reinforce` | Badge |
| `LearningRouteCard.tsx` | `CircleCheck` | `dl-state-learned` | Navigation |
| `LearningRouteCard.tsx` | `CirclePlay` | `dl-state-progress` | Navigation |
| `LearningRouteCard.tsx` | `Circle` | `dl-state-notstarted` | Navigation |
| `missionText.ts` | `RotateCcw` (review mission) | `dl-review-due`; `dl-review` when nothing is due | Badge |
| `missionText.ts` | `Target` (mastery mission) | `dl-state-mastered` | Badge |
| `missionText.ts` | `Compass` (main fallback) | `dl-coach` | Badge |
| `missionText.ts` | `Check` (completed) | `dl-state-learned` | Badge |
| `insightCards.ts` | `Trophy` | `dl-concept-strongest` | Content |
| `insightCards.ts` | `Target` | `dl-concept-weakest` | Content |
| `insightCards.ts` | `Layers` | `dl-area-strongest` | Content |
| `insightCards.ts` | `TriangleAlert` | `dl-area-weakest` | Content |
| `insightCards.ts` | `Compass` | `dl-coach` | Content |
| `insightCards.ts` | `RotateCcw` | `dl-review-due` (or `dl-review` if the target is not due) | Content |
| `insightCards.ts` | `Gauge` | `dl-pace` | Content |
| `insightCards.ts` | `CalendarClock` | `dl-forecast` | Content |
| `ContinueLearningCard.tsx` | `Link2` | `dl-related` | Content |
| `ConceptExplorer.tsx` | `Link2` | `dl-connections` | Content |
| `LearningResourceCard.tsx` | `VideoOff` | `dl-empty-video` | Featured |
| `CoverageReport.tsx` | `CircleCheck` | `dl-state-learned` | Featured |

### 5.2 Non-lucide glyphs

| Where | Current | Replacement | Tier |
|---|---|---|---|
| `Graph.tsx` legend | Custom `Ring` ×4 | `dl-state-learned`, `dl-state-progress`, `dl-state-notstarted`, `dl-state-due` | Content |
| `Graph.tsx` legend | Two line swatches | `dl-edge-solid`, `dl-edge-dashed` | 28×8 |
| `StatusDot` (about 15 call sites) | Coloured 8px dot | `dl-state-*` at Badge size (see open decision 1) | Badge |
| `ContinueLearningCard.tsx` | text `↗` | `dl-arrow-external` | Content |
| `GraphMiniMap`, `GraphPreview` labels | text `→` | `dl-arrow-right` | Content |
| `Concept.tsx` | text `←` and `→` | `dl-arrow-left`, `dl-arrow-right` | Content |
| `KnowledgeArea.tsx` | text `→` | `dl-arrow-right` | Content |
| `ReviewSession.tsx` | text `→` (before → after score) | `dl-arrow-right` | Badge |
| `ConceptExplorer.tsx` | text `↔` | `dl-arrow-both` | Badge |
| `index.css` learning-path separator | CSS `→` | `dl-arrow-right`, neutral quiet | Badge |
| `public/favicon.svg` | Purple bolt | `dl-favicon` | 16 and 32 |

### 5.3 Not changed

`ProgressRing`, `ProgressBar` and the graph canvas drawing (nodes and edges as data) are not icons and stay as they are. `dl-missions` has no use today and is reserved for the first place that names the missions (navigation, search, headings).

---

## 6. Open decisions

1. **`StatusDot` replacement.** Moving about 15 call sites from an 8px dot to a 14px state node is the biggest visual change. It makes state read the same everywhere, but it adds weight in dense lists. If it proves too heavy, keep a dot-only micro variant for chips and search results only.
2. **`dl-concepts` versus `dl-state-mastered`.** Both are a ring with a core. They differ by core size (small neutral versus large green) and by colour. Test them side by side at 14px.
3. **`dl-home` as a filled node with an open edge.** It is a deliberate break from the house convention. If user testing finds it unclear, the fallback is a frame with one lit node.
4. **Three node-based nav icons** (`dl-home`, `dl-knowledge`, `dl-concepts`) must read as three distinct shapes at 20px. Review all five together at real size before approving the pack.

---

## 7. Gemini generation guide

Nothing has been generated yet. This section is the brief for the generation phase.

### 7.1 Working method

- Generate **one icon per request**, never a sheet. Multi-icon sheets drift in weight and size.
- Always send the **master prompt** (7.2) first in every session, then the **icon brief** (7.3).
- Generate in this order, because later icons reuse earlier geometry:
  1. Primitives reference sheet (for review only, not shipped)
  2. State nodes (5)
  3. Navigation and search (6)
  4. Review, coach and missions (7)
  5. Graph controls (7)
  6. Insights (6)
  7. Relations, arrows and empty video (7)
  8. Logo, favicon and legend swatches (last)
- After each batch, review at 14, 16, 20 and 24px on dark `#131316` and `#0A0A0C` before moving on.

### 7.2 Master prompt (send once per session)

> You are producing production SVG icons for DevLife, a developer learning tool. The visual language is closest to Linear, Raycast, Arc and Obsidian. It is geometric, quiet, precise and built from nodes and edges. It is not playful and not educational: no books, graduation caps, trophies, medals, stars, flames, fitness symbols, mascots or lightbulbs.
>
> Every icon is built only from these primitives: Node (circle), Edge (line), Arc, Pip (small filled dot), Frame (rounded rectangle). Use nothing else.
>
> Technical rules:
> - Canvas: 24×24, view box 0 0 24 24. Live area 20×20, centred (2 units of padding).
> - Stroke-based drawing. Stroke width 1.5. Round line caps, round line joins, no miter. Fill is none except for lit nodes, core dots and pips.
> - Constants: large node ring radius 6 centred at (12,12); medium ring radius 3; dot node radius 1.5 filled; small core radius 1.5; large core radius 2.75; pip radius 2.25; small frame corner radius 3; large frame corner radius 6; chevron 90° opening with arms 3.5; ring dashes: 8 dashes of 2.2 with gaps of 2.51; edge dashes: 2 on, 3 off.
> - Edges run at multiples of 15°, preferably 0°, 45° or 90°, and end on the outer edge of the node's stroke.
> - Minimum gap between any two strokes is 2 units. Keep a pip at least 1.5 units from every other stroke.
> - Coordinates on a 0.25 grid, at most 2 decimals. Use only M, L, H, V, A, C and Z in paths, plus circle and rect elements.
> - Optical balance: the visual centre of mass sits at (12,12). Do not centre by bounding box if that looks off-balance.
> - Forbidden: gradients, shadows, glows, filters, masks, clip paths, opacity, text, transforms, embedded images, outlined (expanded) strokes, more than one colour-bearing element.
>
> Colour roles: the root uses `currentColor` for all neutral strokes. A single element may carry a state class: `dl-active` (accent), `dl-complete` (success), `dl-attention` (warning), `dl-quiet` (muted track). Never use a hex colour.
>
> Output exactly one SVG per reply, nothing else: no explanation, no markdown fence commentary, no title element.

### 7.3 Icon brief template (send per icon)

```
ICON: <dl-id>
Meaning: <one sentence>
Metaphor: <what it looks like in words>
Composition: <primitives and their positions on the 24 grid>
Colour-bearing element: <which element gets which class, or "none">
Must not resemble: <the confusable icons>
Detail budget: <max elements>
```

### 7.4 Geometry recipes

These anchor points are starting positions. Gemini may adjust them by up to 0.5 units for optical balance, but must keep every constant from 7.2. Hollow nodes are rings; "dot" nodes are filled.

**State nodes** (all centred on (12,12), large ring radius 6)

| ID | Composition |
|---|---|
| `dl-state-notstarted` | Dashed ring, 8 dashes, `dl-quiet`. No core. |
| `dl-state-progress` | Full ring track in `dl-quiet`, plus the right half arc from (12,6) clockwise to (12,18) in `dl-active`. |
| `dl-state-learned` | Full ring in `dl-complete`. |
| `dl-state-mastered` | Full ring in `dl-complete` plus a large filled core (radius 2.75) in `dl-complete`. |
| `dl-state-due` | Neutral ring with a gap of about 40° centred at the upper right (-45°). A pip of radius 2.25 in `dl-attention` at about (16.5, 7.5). |

**Navigation and search**

| ID | Composition | Must not resemble |
|---|---|---|
| `dl-home` | Filled node radius 3.5 at (9,15) in `dl-active`. One free-ended edge from the node's outer edge toward (19,5), round cap, no head. | Arrows, `dl-connections` |
| `dl-knowledge` | Large frame about x 3 to 21, y 4 to 20, corner radius 6. Three loose small nodes (radius 1.75) at about (12,9), (8.5,15) and (15.5,15), no edges. One filled in `dl-active`. | `dl-graph` (it has edges), a folder or card |
| `dl-concepts` | Large ring at (12,12) plus a filled core dot of radius 1.5, with the core in `dl-active`. | `dl-state-mastered` (small core, no colour on the ring) |
| `dl-graph` | Four hollow nodes (radius 2.25) at about (6,7), (18,6), (8,18) and (18,17). Five edges: A–B, A–C, B–D, C–D, A–D. No lit node. | `dl-logo` (no direction, no filled node) |
| `dl-analytics` | L-shaped baseline from (3.5,3.5) down to (3.5,20.5) then right to (20.5,20.5). Dot nodes (radius 1.5) at about (7,16), (12,11), (16,14), (20,6.5) joined by a polyline. Last node filled in `dl-active`. | `dl-graph`, `dl-pace` |
| `dl-search` | Ring radius 6 at (10.5,10.5), no core. A handle edge from the ring's outer edge toward (20,20). | `dl-concepts` (no core) |

**Review, coach, missions**

| ID | Composition | Must not resemble |
|---|---|---|
| `dl-review` | Medium ring at (12,12), neutral. A clockwise open arc of radius 8 centred on (12,12) from about -60° round to about 220° (gap at the top), ending in an open chevron head tangent to the arc. | Generic refresh or undo arrows (the centre node is what makes it ours) |
| `dl-review-due` | `dl-review` plus a pip in `dl-attention` near (19,6), adjusting the arc start if the pip needs clearance. | `dl-state-due` |
| `dl-coach` | Solid node (radius 2.5, filled, `dl-active`) at about (6,17). A dashed edge (2 on, 3 off) from it toward a hollow node (radius 2.5) at about (18,7). | `dl-forecast` (that one has a solid segment first and a dashed destination ring) |
| `dl-coach-resume` | Ring radius 5 at (9,12), left half filled in `dl-active`. A forward chevron to its right at about x 17 to 21. | A play button |
| `dl-coach-reinforce` | Ring radius 5 at (12,12). A second arc of radius 8 around the upper right, about 120°, in `dl-active`. | `dl-review` (the arc here has no arrowhead and is not a loop) |
| `dl-missions` | Small frame x 3 to 21, y 7 to 17, radius 3. Inside it two hollow dot-size nodes at (8,12) and (16,12) joined by an edge. | `dl-related` (no frame), `dl-fit` |

**Graph controls**

| ID | Composition |
|---|---|
| `dl-zoom-in` | Ring radius 8 at (12,12) with a plus 6 units wide inside. |
| `dl-zoom-out` | The same ring with a minus 6 units wide. |
| `dl-fit` | Four corner brackets (each leg 4 units) at the corners of a 16×16 square, plus a small core dot of radius 1.5 in the centre. |
| `dl-locate` | Ring radius 5 at (12,12), core dot of radius 1.5, four ticks 3 units long outside the ring at 0°, 90°, 180°, 270° with a 1.5 unit gap from the ring. |
| `dl-reset-layout` | Dashed ring (radius 2.5) at about (6,7). A filled node (radius 2.5) at about (18,17). A curved edge from the filled node to the dashed ring ending in an open chevron. |
| `dl-panel-collapse` | Frame x 3 to 21, y 4 to 20, radius 3. A vertical rail line at x = 9. A left-pointing chevron in the rail region (x 4.5 to 7.5). |
| `dl-panel-expand` | Same frame and rail, right-pointing chevron. |

**Insights**

| ID | Composition |
|---|---|
| `dl-concept-strongest` | Rising edge from about (4,18) to (15,8). A ring (radius 3) at (17,7) in `dl-complete`. |
| `dl-concept-weakest` | Falling edge from about (4,6) to (15,16). A ring (radius 3) at (17,17) neutral. A pip in `dl-attention` at about (20.5,13.5). |
| `dl-area-strongest` | As `dl-concept-strongest`, with the ring replaced by a small frame (7×7, radius 2) holding a dot, in `dl-complete`. |
| `dl-area-weakest` | As `dl-concept-weakest`, with the ring replaced by a small frame holding a dot, plus the pip. |
| `dl-pace` | Straight rising edge from (4,17) to (20,8). Three dot nodes (radius 1.5), evenly spaced along it. The last in `dl-active`. |
| `dl-forecast` | Two dot nodes at (4,16) and (10,12) joined by a solid edge. A dashed edge continues to a dashed hollow ring (radius 3) at (19,8). |

**Relations, arrows, empty**

| ID | Composition |
|---|---|
| `dl-related` | Two hollow nodes (radius 2.5) at (6.5,12) and (17.5,12) joined by an edge. |
| `dl-connections` | Ring radius 4 at (12,12). Three free-ended edges 4 units long leaving at 150°, 30° and 270°. |
| `dl-arrow-right` | Edge from (4,12) to (20,12), open chevron head at (20,12), arms 3.5 at ±45°. |
| `dl-arrow-left` | Mirror of `dl-arrow-right`. |
| `dl-arrow-external` | Edge from (6,18) to (18,6). Open corner head: (11,6) to (18,6) to (18,13). |
| `dl-arrow-both` | Edge from (4,12) to (20,12) with an open chevron head at each end. |
| `dl-empty-video` | Dashed frame x 3 to 21, y 5 to 19, radius 3 (dash 2 / gap 3). A hollow node (radius 3) at (12,12). |

**Brand**

| ID | Composition |
|---|---|
| `dl-logo` | Route of three nodes: hollow dot node (radius 2.5) at (6,5), hollow dot node at (6,18), lit filled node (radius 3, `dl-active`) at (18,18). Edges: (6,5)→(6,18) and (6,18)→(18,18), ending on node edges. |
| `dl-favicon` | Own 32×32 canvas. Rounded square tile, corner radius 7, fill `#0A0A0C`, hairline border. Lit filled node (radius 4, `#0A84FF`) at about (21,21) and a hollow node (radius 3, neutral stroke 2) at about (11,11), joined by a short edge. A second 16×16 rendition keeps only the two nodes. |

### 7.5 Output contract

Each reply must be one SVG with:

| Attribute | Value |
|---|---|
| Root view box | `0 0 24 24` |
| Root size | width 24, height 24 |
| Root fill | none |
| Root stroke | `currentColor` |
| Root stroke width | 1.5 |
| Root stroke line cap | round |
| Root stroke line join | round |
| Structure | One group of neutral geometry, then at most one group (or element) carrying a state class |
| IDs | None |
| Metadata, title, desc, comments | None |

Exceptions: `dl-favicon` uses a 32×32 view box and may use fixed colours. The legend swatches use a 28×8 box.

File names are the icon ID plus `.svg` (for example `dl-state-due.svg`). State-class elements are the only place colour appears.

### 7.6 Known failure modes and counter-instructions

| What Gemini tends to do | Add to the prompt |
|---|---|
| Add gradients, shadows or glow to look "premium" | "Flat, single weight, no effects. If you add anything not listed in the brief, the icon is rejected." |
| Draw filled blobs instead of strokes | "Strokes only. Fill is allowed only on lit nodes, cores and pips." |
| Output several icons or a preview sheet | "One icon. One SVG. Nothing else." |
| Invent illustrative detail (sparkles, stars, arrows) | "Use only the five primitives. No decoration." |
| Use arbitrary decimals and off-grid coordinates | "Snap every coordinate to 0.25. At most 2 decimals." |
| Centre by bounding box, giving a lopsided look | "Balance by visual weight around (12,12)." |
| Make strokes unevenly thick between elements | "One stroke width for everything: 1.5." |
| Drift between icons in a session | Resend the master prompt, then paste one already-approved icon's brief as a style anchor. |
| Make gaps too tight for small sizes | "Check at 14px: no two strokes closer than 2 units." |

### 7.7 Review checklist (reject on any "no")

1. Only the five primitives are used.
2. Stroke is 1.5, caps and joins are round, nothing is outlined.
3. All constants from 3.2 are respected.
4. At most one colour-bearing element, with the correct class.
5. Nothing from the prohibited list.
6. Still readable at 14px and 16px on `#131316`.
7. Clearly different from every icon in its "must not resemble" list.
8. Visual weight is balanced around the centre.
9. It sits correctly in the family when shown next to the other approved icons at 20px.
10. Meaning is readable in greyscale (shape alone, without colour).

### 7.8 Iteration prompts

- **Too busy at small size:** "Remove one element and enlarge the remaining gap to at least 2.5 units, keeping the same metaphor."
- **Looks like a generic icon:** "Keep the composition but make the node the dominant element. Remove anything that is not a node, edge, arc, pip or frame."
- **Unbalanced:** "Shift the composition so its visual centre is (12,12). Do not change any size."
- **Weight mismatch:** "Rebuild with the master geometry constants. Do not change the composition."

---

## 8. Rollout (after the pack exists)

1. Approve the primitives reference and the five state nodes first.
2. Approve navigation as a set at 20px.
3. Generate the remaining groups in the order of 7.1.
4. Implement the icon set in the app and migrate in this order: sidebar and logo, coach and missions, route and graph legend, insights, graph controls, then the text arrows and status dots.
5. Replace the favicon last.
6. Remove `lucide-react` once no references remain.
