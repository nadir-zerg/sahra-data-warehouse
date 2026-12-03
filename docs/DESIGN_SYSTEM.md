# Seen Chart (س) · Design System v2 — "Clean"

Status: **applied** to every page (Overview, Map, Audience, Operations, Finance, Under the hood, Ask). It replaces the dark "Midnight" theme with a light, clean look
(reference: a light dashboard with a deep-teal sidebar, white rounded cards and a mustard accent).
Every colour below was checked: chart colours with the dataviz validator (light mode, white surface,
all checks pass), text colours with WCAG contrast.

## 1. Principles

1. **Calm surface, loud data.** Grey-green background, white cards, one accent (mustard). Colour is spent on the data.
2. **One idea per card.** Every card has a title, one sentence saying what to read, then the chart.
3. **Numbers come with context.** A KPI always shows the comparison (vs last year / last 30 days) and its additivity note.
4. **Fast first.** Pages read pre-aggregated marts and are cached; nothing waits on the fact tables in the browser.
5. **Bilingual-ready.** English UI, Arabic questions and data shown with `dir="auto"`.

## 2. Colour tokens

### Surfaces and text

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `--bg` | `#E6EDEB` | page background (grey-green) | — |
| `--card` | `#FFFFFF` | cards, chart surface | — |
| `--card-2` | `#F3F6F5` | hover, inputs, table stripes | — |
| `--line` | `#DCE4E2` | card borders, dividers | — |
| `--grid` | `#E9EEED` | chart gridlines | — |
| `--axis` | `#B9C6C3` | chart axis line | — |
| `--ink` | `#1F3632` | titles, numbers | 12.9 : 1 on card |
| `--ink-2` | `#4F6762` | body text, labels | 6.1 : 1 on card, 5.1 on bg |
| `--ink-3` | `#6B7F7B` | captions, axis ticks | ≥ 4.5 : 1 on card |

### Sidebar (brand block)

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `--side` | `#3D5C56` | sidebar and dark KPI cards | — |
| `--side-2` | `#47675F` | sidebar hover | — |
| `--side-ink` | `#FFFFFF` | active item, name | 7.3 : 1 |
| `--side-ink-2` | `#C9D6D3` | sidebar items | 4.9 : 1 |
| active item | `--bg` pill that "cuts" into the content, like the reference | | |

### Accent

| Token | Hex | Use |
|---|---|---|
| `--accent` | `#D9A62A` | mustard: the hero KPI card, primary button, active icon. Text on it = `--ink` (5.8 : 1) |
| `--accent-soft` | `#F6EBCB` | highlight bands (Ramadan), selected chips |

Mustard on the sidebar is 3.3 : 1: use it there for icons and large text only.

### Chart series (categorical, fixed order — never cycled)

Validated with `validate_palette.js --mode light --surface #ffffff`: lightness band, chroma floor, CVD separation
(worst ΔE 12.3), normal-vision floor (worst ΔE 20.0) and 3 : 1 contrast **all pass**.

| Slot | Hex | Name |
|---|---|---|
| series-1 | `#BF8A0F` | mustard (charts) |
| series-2 | `#0F9384` | teal |
| series-3 | `#7B62D8` | violet |
| series-4 | `#D9467A` | rose |
| series-5 | `#2F7BD6` | blue |

The deep teal `#3D5C56` is a UI colour, not a series colour (it reads as grey next to the others).

### Sequential (maps, heatmaps)

One hue, light → dark: `#FBF3DC → #F1D88E → #D9A62A → #A9790C → #6E4E06` (mustard), or
`#DDF2EF → #8FD3C9 → #0F9384 → #0A6359 → #053A34` (teal) for a second measure.

### Status (reserved — never a series colour, always with an icon and a word)

| Token | Hex | Contrast on card |
|---|---|---|
| `--good` | `#1D7F3A` | 5.1 : 1 |
| `--warning` | `#B7791F` | icon + label |
| `--critical` | `#C23A3A` | 5.3 : 1 |

## 3. Typography

- **Outfit** for UI and numbers (`tabular-nums` on every figure), **JetBrains Mono** for SQL and codes.
- Arabic text falls back to the system Arabic font (Segoe UI / Noto Naskh); always `dir="auto"`.

| Role | Size / weight |
|---|---|
| Page title | 28–32 px, 600 |
| Card title | 16 px, 600 |
| Card subtitle ("what to read") | 13 px, 400, `--ink-2` |
| KPI value | 28 px, 600, tabular |
| Body | 14–15 px, 400 |
| Caption / axis | 11–12 px, `--ink-3` |

## 4. Shape, spacing, elevation

- Radius: cards **20 px**, buttons and inputs 12 px, chips full.
- Spacing scale 4 / 8 / 12 / 16 / 24 / 32; card padding 20–24 px; grid gap 20 px.
- Elevation: cards are flat white on the grey-green page; one soft shadow `0 1px 2px rgba(31,54,50,.06)`.
  No glow, no gradient text, no glass.
- Layout: fixed 240 px sidebar (desktop), content max 1280 px, 12-column grid. Mobile: bottom tab bar, cards stack.

## 5. Components

| Component | Spec |
|---|---|
| **KPI card** | label, value, delta chip (▲ / ▼ + % + "vs …"), note with additivity. Hero variant: mustard background; dark variant: `--side` background with white text — the three top cards of the reference |
| **Chart card** | title + one-line reading guide + chart + source line (`mart.mv_…`) |
| **Line / area chart** | 2 px line, soft area fill (series colour at 12 % → 0 %), hover crosshair + tooltip, Ramadan as an `--accent-soft` band |
| **Bar chart** | thin bars, 4 px rounded top, 2 px gap; stacked bars use series-1 + side teal like the reference "Statistics" card |
| **Donut** | max 5 slices, legend with values, centre label (total) |
| **Table** | no vertical lines, 52 px rows, avatar/flag + two-line cell, numbers right-aligned, status pill |
| **Tooltip** | dark `--side` pill with white text (like "3500 passengers" in the reference) |
| **Tabs / segmented control** | `--card-2` track, white active segment |
| **Chat (Ask Sahra)** | user bubble `--card-2`, answer in a white card with "AI-generated" tag, SQL in mono on `--card-2` |
| **Guard / info notice** | `--accent-soft` background, shield icon, `--ink` text |

## 6. Motion

150–200 ms ease-out on hover and tab changes; charts don't animate on load (faster, calmer);
`prefers-reduced-motion` turns all motion off.

## 7. Rollout order (once approved)

1. Swap tokens in `web/app/globals.css` (one file: every page uses the tokens).
2. New sidebar + KPI card variants in `Shell.tsx` and the tile component.
3. Re-colour charts (series, ramps, map) and check each page on desktop and mobile.
4. Logo: the sidebar stays dark teal, so the current reversed logo still works there; a dark-ink variant
   (`sahra-horizontal.svg`, to be made) is needed for the light mobile top bar.

---

## v3 "Liquid Oasis" (current, replaces the colours above)

- **Frame:** deep emerald `#0A3B34`, lit by soft green, gold and coral light. The sidebar sits directly on it.
- **Panel:** the content lives in one large rounded panel (`#EEF6F2`, 32 px radius) with soft pastel light inside.
- **Glass:** cards are frosted glass in the spirit of Apple's Liquid Glass:
  - `rgba(255,255,255,.62)` fill;
  - `blur(24px) saturate(180%)`;
  - a specular top edge (inset highlights);
  - a sheen across the top-left;
  - a soft shadow.
- **Glass variants:**
  - `.glass-dark`: dark pills.
  - `.glass-vivid`: green hero tile and call-to-action card.
  - `.liquid`: chrome on the frame (active nav pill, floating mobile tab bar). In Chromium, `.liquid-bend` also bends the backdrop with an SVG displacement filter.
- **Accent:** vivid green `#22C55E` for fills; `#0B7A43` for text on glass. Coral `#FF6B3D` for highlights and the map. Gold `#F5B82E` for the moon.
- **Series:** `#0E9F6E`, `#6D5BF5`, `#EF5B34`, `#0C8FCB`, `#C88600`. Validated with the dataviz validator; every check passes.
- **Overview layout** (inverted pyramid):
  1. Four headline KPIs.
  2. Completion gauge, plan mix and revenue map.
  3. Health pills and the Ask Sahra card.
  4. The three-year trend.
  5. The six findings.
