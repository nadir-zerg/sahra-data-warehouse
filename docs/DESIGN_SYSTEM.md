# Seen Chart (س) · Design System v3 — "Liquid Oasis"

Status: **applied** to every page:
- Overview, Arab World Map, Audience & Content, Operations, Finance;
- Ask Sahra, Connect your AI, What-If & Chaos;
- Under the hood, All the tables, and the presentation.

**Source of truth: the code.**
- `web/app/globals.css` holds the tokens and the glass materials.
- `web/components/layout/Page.tsx` holds the tiles, pills and chips.

The browsable version, with live previews of every component, is the design system page on Claude:
<https://claude.ai/artifact/EG9rAZn6TPUrgwGGVdkrcY> (private to the owner).

v3 replaces v2 "Clean" (mustard on grey-green), which itself replaced v1 "Midnight" (dark). The v2 tables are no longer valid.

## 1. The idea

**A deep emerald frame, lit by soft colour, with a light panel and frosted glass on top.**

- **The frame** is the night sky over an oasis: `--frame` lit in three corners by green, gold and coral light. The sidebar sits directly on it.
- **The panel** (`--panel`, 32 px radius) is where reading happens.
- **The cards** are glass, in the spirit of Apple's Liquid Glass.

Calm chrome, rich data: colour is spent on charts, the map and one hero tile per page, not on surfaces.

## 2. Principles

1. **One idea per card.** A title, one sentence saying what to read, then the chart.
2. **Numbers come with context.** Every figure shows:
   - its comparison, with a DeltaChip and "vs …";
   - its additivity note, for example "semi-additive: never sum over days".
3. **Show the SQL.** Every tile and card has a Show SQL button in its bottom-right corner (`SqlButton`), so every number can be traced to the warehouse.
4. **Bilingual by default.**
   - English, Arabic and French interface (`components/i18n`).
   - Every user or data string takes `dir="auto"`.
5. **Fast first.** Pages read pre-aggregated marts and are cached (`"use cache"`, tag `marts`). Charts don't animate on load.

## 3. Colour tokens

Text colours were checked with WCAG contrast. Chart colours were checked with the dataviz validator (light mode, white surface): every check passes.

### Frame and surfaces

| Token | Hex | Use |
|---|---|---|
| `--frame` | `#0A3B34` | outer emerald frame; the sidebar sits on it |
| `--frame-2` | `#0F4A41` | lighter end of the frame gradient (160°) |
| `--panel` | `#EEF6F2` | the big rounded content panel |
| `--bg` | `#E7F1EC` | insets inside the panel: segmented controls, selects |
| `--surface` | `#FFFFFF` | opaque surfaces: tooltips, dialogs, inputs, tables |
| `--surface-2` | `#F1F7F4` | hover rows, the user's chat bubble, SQL blocks |
| `--line` | `#D8E6DF` | hairline borders and dividers |
| `--grid` | `#E4EEE9` | chart gridlines |
| `--axis` | `#B3C7BF` | chart axis lines |

### Text

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `--ink` | `#0B2B26` | titles, numbers | passes everywhere |
| `--ink-2` | `#44605A` | body text, labels, leads | passes on panel and glass |
| `--ink-3` | `#627A74` | captions, axis ticks, meta | 4.6 : 1 on white glass, **about 4.2 : 1 on the bare panel**: keep it on cards |

### Dark chrome

| Token | Hex | Use |
|---|---|---|
| `--side` | `#0B3B34` | dark tiles and pills, tooltips, the dark action button |
| `--side-2` | `#155247` | hover of `--side` |
| `--side-ink` | `#FFFFFF` | primary text on frame and side |
| `--side-ink-2` | `#B9D4CC` | secondary text on frame and side |

### Accent and highlights

| Token | Hex | Use |
|---|---|---|
| `--accent` | `#22C55E` | vivid green fill: submit button, bars, rings. Text on it is `--ink`, never white |
| `--accent-2` | `#16A34A` | pressed or darker accent fill |
| `--accent-soft` | `#D6F6E2` | icon discs, good delta chips, notices, selection |
| `--amber` | `#0B7A43` | accent as **text** or links on light glass (5.6 : 1). Named amber for history; it is a deep green |
| `--hot` | `#FF6B3D` | coral: bad deltas on dark tiles, the map, frame light. Not for text on light surfaces |
| `--gold` | `#F5B82E` | the Ramadan moon and the warm frame light. Decorative only |

### Chart series (categorical, fixed order, never cycled)

| Slot | Hex | Name |
|---|---|---|
| `--series-1` | `#0E9F6E` | emerald |
| `--series-2` | `#6D5BF5` | violet |
| `--series-3` | `#EF5B34` | coral |
| `--series-4` | `#0C8FCB` | blue |
| `--series-5` | `#C88600` | ochre |

A sixth series folds into "Other". Gridlines use `--grid`, axes `--axis`, and tick labels `--ink-3` at 11 px (see the Recharts rules in `globals.css`).

### Status (reserved: never a series colour, always with an arrow, an icon or a word)

| Token | Hex | Use |
|---|---|---|
| `--good` / `--good-ink` | `#15803D` | good deltas (text on `--accent-soft`) |
| `--warning` | `#B7791F` | warnings |
| `--serious` | `#D9541E` | serious incidents |
| `--critical` | `#D63B3B` | critical fills |
| `--critical-ink` | `#C62F2F` | critical text, bad deltas on light surfaces |
| (literal) | `#FFE4DA` | background of bad delta chips and error codes |

## 4. Glass materials (`globals.css`)

| Class | What | Spec |
|---|---|---|
| `.panel` | the content panel | `--panel`; soft blurred lights inside (`.panel-light`) |
| `.card` | the default glass card | `rgba(255,255,255,.62)`, `blur(24px) saturate(180%)`, white 75 % border, 24 px radius, `--glass-edge` + `--shadow`, a sheen across the top-left (`::before`) |
| `.glass-dark` | dark pills and tiles | `--side` gradient 94–96 %, `blur(20px)`, white 12 % border |
| `.glass-vivid` | the hero tile and the call to action, **one per page** | green gradient `#23C862 → #0F9F6E → #0B7A5A` with a white highlight |
| `.liquid` | chrome on the frame: active nav pill, mobile tab bar | white 14 %, `blur(14px) saturate(190%)`; `.liquid-bend` also bends the backdrop with the `#liquid` SVG filter (Chromium only) |
| `.glass-chip` | small chips on vivid or dark glass | white 22 %, `blur(10px)` |
| `.glass-menu` | dropdown menus | white 78 %, `blur(24px)` |

**Shadows:**
- `--shadow`: `0 1px 2px rgba(6,40,34,.05), 0 12px 32px -14px rgba(6,40,34,.22)`.
- `--glass-edge`: the specular top line and faint rim.

There is no gradient text and no neon glow. Glass needs something behind it: cards sit on the panel, never on flat white.

## 5. Typography

- **Outfit** (Google Fonts, 300–600) for the interface and every number, with `tabular-nums` on figures (`.tabular`).
- **Thmanyah Sans** (local files in `web/app/fonts`, 400 / 500 / 600) for Arabic.
  - When the page is RTL, it comes first in the stack.
  - Arabic gets line height 1.6 and **letter spacing 0**, because joined letters break with tracking.
- **JetBrains Mono** (400 / 500) for SQL, keys and IDs.

| Role | Size / weight |
|---|---|
| Page title (`PageHeader`) | 38 px (30 px on mobile), 600, line height 1.1, −0.02 em |
| KPI value (`StatTile`) | 30 px (28 px on mobile), 600, tabular |
| Pill figure (`StatPill`) | 19 px, 600 |
| Section / card title (`SectionHead`) | 16 px, 600 |
| Ask Sahra answer | 15.5 px, 400, line height 1.6 |
| Page lead | 14.5 px, `--ink-2` |
| Label, card lead | 13 px |
| Chip, small button | 12.5 px, 500 |
| Caption, note, AI tag | 11.5 px, `--ink-3` |
| SQL | 12 px mono |

Hierarchy comes from size and the ink steps, not from more weight.

Licence: Thmanyah Sans is Thmanyah's typeface. Confirm its licence before any public or commercial use.

## 6. Shape, spacing, layout

- **Radius:**
  - glass cards and stat tiles: 24 px;
  - panel: 32 px;
  - buttons, chips, nav pills and desktop stat pills: full;
  - inputs and the chat box: 16 px;
  - tables, SQL blocks and notices: 12 px.
- **Spacing:** steps of 4 px (4 / 8 / 12 / 16 / 20 / 24 / 32).
  - Stat tiles pad 20 px, chart cards 20–24 px.
  - The card grid gap is 20 px.
  - Sections are 32 px apart.
- **Layout:**
  - the sidebar sits on the frame at desktop widths, with the panel beside it;
  - on mobile, a floating liquid tab bar at the bottom, and cards stack;
  - Overview follows an inverted pyramid: headline KPIs → gauge, plan mix and revenue map → health pills and the Ask card → the three-year trend → the six findings.

## 7. Components

| Component | Where | Spec |
|---|---|---|
| **PageHeader** | `layout/Page.tsx` | eyebrow with an icon in an `--accent-soft` disc, title, lead with `Hi` highlights (`--amber`, or `--critical` when bad), up to two actions |
| **StatTile** | `layout/Page.tsx` | label, value, optional mini bars, DeltaChip + "vs …", additivity note, Show SQL. `hero` variant = `.glass-vivid` |
| **DeltaChip** | `layout/Page.tsx` | arrow + signed value + `%` or `pts`. Colour follows `good`, not direction: good `--accent-soft`/`--good`, bad `#FFE4DA`/`--critical-ink`, flat a faint ink tint; vivid and dark variants |
| **StatPill** | `layout/Page.tsx` | wide pill: a round figure or ring, title, one sentence, optional DeltaChip; light or dark glass |
| **SectionHead** | `layout/Page.tsx` | 16 px title, one-line lead, optional right-hand control |
| **Buttons** | `PageHeader`, `AskChat` | dark action (`--side`, white text, `--accent` icon); glass action (`.card` as a pill); accent submit (`--accent` with an ink arrow, 44 px). Focus ring 2 px `--amber` |
| **Notice** | `AskChat` | `--accent-soft` band, shield icon in `--amber`, bold lead in `--ink`, then `--ink-2` |
| **Sidebar nav** | `Shell.tsx` | 36 px rows, 17 px lucide icons, `--side-ink-2` labels; active item = `.liquid` pill with white text; groups "Dashboard", "AI", "Lab" |
| **Ask Sahra answer** | `ask/AskChat.tsx` | question in a `--surface-2` bubble; answer card: AI tag (model, time) → 3–7 word title → one sentence → chart → table (open for 2–15 rows) → "How I got this" with the SQL; footer "Answers come only from the warehouse" |
| **Table explorer** | `warehouse/TableExplorer.tsx` | table chips grouped by role with their row counts; every column with its type; a mono table with a sticky row number; first/previous/next/last, go to row, go to date; CSV download |
| **SQL dialog** | `SqlButton.tsx` | modal over a blurred backdrop; the query in mono on `--surface-2` |
| **Charts** | `charts/`, Recharts | 2 px lines, thin bars with rounded tops, hover crosshair and tooltip on a dark `--side` pill; Ramadan as an `--accent-soft` band |

## 8. Content rules

- **Voice:** plain and specific, written for the company owner. Lead with the answer: "Saudi Arabia watched the most last month", not "Here are the results".
- **Changes** always say what they compare to: "+4.2 % vs Nov 2025".
- **Formatting:**
  - sentence case;
  - no exclamation marks;
  - money in USD as `$1.2M` and `$7.1k`;
  - rates as `%` with one decimal; changes in rates as `pts`.
- **AI text** carries an "AI-generated" tag with the model and time, and never invents a number.

## 9. Iconography and brand

- **Icons:** lucide, stroke 2 at 13–17 px, in the text colour of their role. No emoji as icons.
- **Illustration:** the Ramadan moon (a `--gold` crescent) is the only one.
- **Logos** (`web/public/brand`):
  - `sahra-horizontal.svg` on light grounds;
  - `sahra-horizontal-reversed.svg` on the frame and the sidebar;
  - `sahra-symbol-color.svg` and `favicon.svg` for icons.

## 10. Motion

- `.rise`: 420 ms, fade plus 8 px up, staggered 45 ms between tiles.
- `.lift`: hover, −2 px, 200 ms.
- SQL dialog: 180 ms pop.
- All motion is off under `prefers-reduced-motion`.

## 11. Known gaps

- White text on the vivid hero tile passes contrast only where the gradient is dark. Keep hero text large, or move it toward the darker lower-right.
- `--ink-3` directly on the panel is below 4.5 : 1. Use `--ink-2` outside cards.
- The map's two colour ramps ("amber" and "coral", chosen per measure in `components/map/metrics.ts`) live in the map components and are not tokens yet.
