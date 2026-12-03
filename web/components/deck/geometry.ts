/** Fixed positions on the 1600×900 stage, shared by the scenes and the particle layouts. */

export const W = 1600, H = 900;
// The dashboard's "Liquid Oasis" tokens (app/globals.css): an emerald frame around a light mint panel.
// The panel carries the content, which keeps dark ink on a light surface for the projector.
export const FRAME = "#0a3b34", FRAME2 = "#0f4a41", PANEL = "#eef6f2", PAPER = PANEL, CARD = "#ffffff", RAISED = "#e7f1ec", LINE = "#d8e6df";
export const INK = "#0b2b26", INK2 = "#44605a", INK3 = "#627a74";
export const VIVID = "#22c55e", GREEN = "#0e9f6e", GREEN_TEXT = "#0b7a43", MOON = "#f5b82e", SIDE_INK2 = "#b9d4cc";
export const GOLD = "#c88600", GOLD_TEXT = "#8f6100", CORAL = "#ef5b34", CORAL_TEXT = "#c62f2f", MIST = "#a9bdb6";

// the Arab world map: same projection as lib/geo.ts, placed on the stage
export const MAP = { x: 760, y: 170, s: 1.32 };
const BOX = { lon0: -18, lon1: 62, lat1: 52 };
const KX = Math.cos((25 * Math.PI) / 180);
const S = 600 / ((BOX.lon1 - BOX.lon0) * KX);
export const project = (lon: number, lat: number) => ({ x: MAP.x + (lon - BOX.lon0) * KX * S * MAP.s, y: MAP.y + (BOX.lat1 - lat) * S * MAP.s });

/** The 22 capitals, lon/lat. */
export const CAPITALS: { code: string; lon: number; lat: number }[] = [
  { code: "MA", lon: -6.8, lat: 34.0 }, { code: "DZ", lon: 3.06, lat: 36.75 }, { code: "TN", lon: 10.18, lat: 36.8 },
  { code: "LY", lon: 13.19, lat: 32.89 }, { code: "EG", lon: 31.24, lat: 30.04 }, { code: "SD", lon: 32.53, lat: 15.5 },
  { code: "MR", lon: -15.98, lat: 18.08 }, { code: "SO", lon: 45.34, lat: 2.04 }, { code: "DJ", lon: 43.15, lat: 11.59 },
  { code: "KM", lon: 43.26, lat: -1.2 }, { code: "SA", lon: 46.68, lat: 24.71 }, { code: "AE", lon: 54.37, lat: 24.45 },
  { code: "QA", lon: 51.53, lat: 25.29 }, { code: "BH", lon: 50.58, lat: 26.23 }, { code: "KW", lon: 47.98, lat: 29.37 },
  { code: "OM", lon: 58.4, lat: 23.59 }, { code: "YE", lon: 44.21, lat: 15.37 }, { code: "IQ", lon: 44.36, lat: 33.31 },
  { code: "SY", lon: 36.29, lat: 33.51 }, { code: "LB", lon: 35.5, lat: 33.89 }, { code: "JO", lon: 35.93, lat: 31.95 },
  { code: "PS", lon: 35.2, lat: 31.9 },
];

export const SOURCES = [
  { name: "CRM", what: "Who our customers are, and where they live", x: 110, y: 290 },
  { name: "Billing", what: "Every payment attempt, in 22 currencies", x: 590, y: 290 },
  { name: "Player", what: "Every play, pause and finish", x: 1070, y: 290 },
  { name: "CDN", what: "How each server held up, hour by hour", x: 110, y: 540 },
  { name: "Operations", what: "Incidents, from start to fix", x: 590, y: 540 },
  { name: "Catalogue", what: "Every film and series, and what it cost", x: 1070, y: 540 },
];

export const PIPE = [
  { name: "Sources", what: "the suppliers" },
  { name: "Staging", what: "the loading dock: everything arrives as plain text" },
  { name: "ETL", what: "the sorting room: clean, match, refuse, log" },
  { name: "Warehouse", what: "the library: one shared model" },
  { name: "Data marts", what: "the ready shelves: answers prepared in advance" },
  { name: "Dashboard", what: "the shop window, the assistant and the bot" },
];
export const PIPE_X = (i: number) => 70 + i * 250;

export const FACT_POS: Record<string, { x: number; y: number; r: number }> = {
  viewing: { x: 1140, y: 470, r: 72 },
  subscription_daily: { x: 880, y: 300, r: 44 },
  payment: { x: 880, y: 650, r: 44 },
  server_health: { x: 1400, y: 300, r: 40 },
  incident: { x: 1400, y: 650, r: 32 },
};
export const DIM_POS: Record<string, { x: number; y: number }> = {
  date: { x: 1140, y: 150 },
  geography: { x: 940, y: 150 },
  hour: { x: 1340, y: 150 },
  plan: { x: 740, y: 470 },
  payment_method: { x: 760, y: 770 },
  customer: { x: 960, y: 770 },
  content: { x: 1140, y: 770 },
  device: { x: 1310, y: 770 },
  server: { x: 1500, y: 470 },
  error: { x: 1500, y: 770 },
};
export const CONST_LINKS: [string, string][] = [
  ...["date", "hour", "customer", "content", "device", "geography", "server", "plan", "error"].map((d) => ["viewing", d] as [string, string]),
  ...["date", "customer", "plan", "geography", "payment_method"].map((d) => ["payment", d] as [string, string]),
  ...["date", "plan", "geography"].map((d) => ["subscription_daily", d] as [string, string]),
  ...["date", "hour", "server"].map((d) => ["server_health", d] as [string, string]),
  ...["date", "server", "error"].map((d) => ["incident", d] as [string, string]),
];

/** The drawers of the partition scene. */
export const DRAWER = (i: number) => ({ x: 170 + (i % 11) * 116, y: 300 + Math.floor(i / 11) * 104, w: 100, h: 84 });

/** Sahra's symbol (the letter س drawn as rising bars), 256×256, from public/brand/sahra-symbol-color.svg. */
export const LOGO_D = "M24 128 A12 12 0 0 1 48 128 V152 A24 24 0 0 0 96 152 V128 H120 V152 A48 48 0 0 1 24 152 Z M96 128 H220 V152 H96 Z M120 124 A12 12 0 0 1 144 124 V140 H120 Z M158 100 A12 12 0 0 1 182 100 V140 H158 Z M196 76 A12 12 0 0 1 220 76 V140 H196 Z";

// the weekly and hourly charts
export const WEEK_X = (t: number) => 120 + t * 1360;
export const HOUR_X = (h: number) => 200 + (h / 23) * 1200;
