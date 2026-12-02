# Sahra: Logo and Brand Guidelines (compact)

> Sahra is a fictional Arab streaming platform created for a Data Warehouse & OLAP course project.

## 1. The logo
- **Idea:** the Arabic letter **س**, the first letter of **سهرة** (an evening spent watching together). Its three teeth rise like a bar chart: Arab streaming that runs on data.
- **Craft:** the symbol and the custom `sahra` wordmark share one 24-unit stroke and the same rounded cap (the tops of the teeth and of the `h`). Every letter is drawn as a path, so nothing depends on an installed font.
- **Versions:** horizontal (primary) · stacked · symbol only · wordmark only.

| File | Use |
|---|---|
| `sahra-horizontal-color.svg` | Primary, on light backgrounds |
| `sahra-horizontal-reversed.svg` | Primary, on Midnight or other dark backgrounds (dashboard header) |
| `sahra-stacked-color.svg` / `-reversed.svg` | Square spaces: splash screen, slide covers |
| `sahra-symbol-color.svg` | Symbol alone, 48 px and above |
| `sahra-symbol-small.svg` | Simplified drawing for 16–32 px (favicon, tabs) |
| `sahra-wordmark.svg` | Wordmark alone |
| `variants/` | Black, white and one-colour amber versions, with PNGs |
| `web/` | favicon.ico, PNG icons, apple-touch-icon, maskable icon, `site.webmanifest`, `head-snippet.html` |
| `board/` | Presentation board with mockups (HTML and PNG slides) |

## 2. Clear space
Keep a clear zone equal to **the height of the tallest tooth** of the س on every side. It scales with the logo.

## 3. Minimum size
| Version | Screen |
|---|---|
| Horizontal | 96 px wide |
| Stacked | 64 px wide |
| Symbol | 24 px (below that, use `sahra-symbol-small.svg` / `web/favicon.ico`) |

## 4. Colour
Brand colours:

| Name | HEX | RGB | Role |
|---|---|---|---|
| **Lantern Amber** | `#F5A524` | 245, 165, 36 | The symbol, key highlights, primary buttons |
| **Midnight** | `#15122E` | 21, 18, 46 | Main background of the dashboard, wordmark on light |
| **Moonlight** | `#F4F1EA` | 244, 241, 234 | Text on dark, light backgrounds |

Dashboard signal colours (UI only, never in the logo):

| Name | HEX | Contrast on Midnight | Role |
|---|---|---|---|
| Dusk Violet | `#8B7CF6` | 5.5 : 1 | Second data series, links |
| Signal Mint | `#34D399` | 9.4 : 1 | Healthy / up |
| Alert Coral | `#F2545B` | 5.4 : 1 | Errors, outages, down |

Measured contrast: Amber on Midnight 8.9 : 1 and Moonlight on Midnight 16.1 : 1, both above WCAG AA. **Amber on Moonlight is only 1.8 : 1.** Never use amber for text or thin lines on light backgrounds. On light backgrounds the symbol works because it is a large shape, not text.

**Approved pairs:** colour logo on Moonlight or white · amber symbol + Moonlight wordmark on Midnight · black on Amber · white on black.

## 5. Typography (website and slides)
- **UI and headings:** *Outfit* (geometric, close to the wordmark), weights 400/600.
- **Numbers and SQL (X-Ray mode):** *JetBrains Mono*.
- Both are open-licence (SIL OFL) Google Fonts. Web fallback: `system-ui, sans-serif`.
- The wordmark is custom-drawn. Never retype "sahra" in a font to imitate it.

## 6. Don'ts
Don't stretch, rotate or recolour outside the palette · don't add shadows, glows or gradients · don't change the spacing between symbol and wordmark · don't put the amber symbol on busy photos without a Midnight container · don't mirror the س (it reads as a different shape).

## 7. Honesty notes
- The logo is original work. A trademark search was **not** done (not needed for a course project; required before any real use).
- Tests that were run: SVG audit (100/100 on every master), a size ladder from 16 to 256 px, one-colour and reversed versions, blur (squint) test, and mirror and 180° rotation (no unwanted readings).
