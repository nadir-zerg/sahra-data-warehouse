/** The running order of the presentation: who speaks, for how long, and what to say. Press N during the talk to see the notes. */

export const TEAM = [
  { name: "Nadir Zergoun", short: "Nadir" },
  { name: "Tayeb Bounab", short: "Tayeb" },
  { name: "Ahmed Abdeldjalil Bouameur", short: "Ahmed" },
  { name: "Afif Abdelbarie Benhamla", short: "Afif" },
] as const;

export const ACTS = [
  { n: "I", title: "The call", speaker: 0 },
  { n: "II", title: "The mess", speaker: 1 },
  { n: "III", title: "The warehouse", speaker: 2 },
  { n: "IV", title: "What the data said", speaker: 3 },
  { n: "V", title: "The hand-over", speaker: 0 },
] as const;

export type Step = { id: string; act: number; secs: number; notes: string[] };

export const STEPS: Step[] = [
  { id: "title", act: 0, secs: 25, notes: [
    "Good morning. We are four students, and for this project we played a data consulting team.",
    "Our client: Sahra, a streaming company across the Arab world. Fictional company, real problem.",
  ] },
  { id: "call", act: 0, secs: 45, notes: [
    "It started with a message from Sahra's head of strategy, on a Sunday night.",
    "Read the three questions slowly. Everything we built exists to answer them.",
    "Point: they have plenty of data. What they do not have is one version of the truth.",
  ] },
  { id: "market", act: 0, secs: 40, notes: [
    "22 markets, from Rabat to Muscat. The numbers are live from our warehouse right now.",
    "Three years of history, so three Ramadans to compare. Hand over to Tayeb.",
  ] },
  { id: "sources", act: 1, secs: 40, notes: [
    "Six systems, six teams, six formats. Each card is one source we received.",
    "In the textbook this is the data sources layer: we copy everything as-is into a staging area first.",
  ] },
  { id: "spellings", act: 1, secs: 45, notes: [
    "The same country is written many ways: French, Arabic, codes, capitals, typos.",
    "Other surprises: amounts with a comma, city names with stray spaces, sessions sent twice, negative watch times.",
    "If we just added these up, every report would be wrong in a different way.",
  ] },
  { id: "filter", act: 1, secs: 45, notes: [
    "So we wrote the ETL in PL/pgSQL, inside PostgreSQL: extract, transform, load.",
    "Key idea: nothing disappears silently. Every refused row is stored with its reason, so someone can fix the source.",
    "Hand over to Ahmed.",
  ] },
  { id: "pipeline", act: 2, secs: 35, notes: [
    "Think of it as a building: loading dock, sorting room, library, ready shelves, shop window.",
    "Data moves only to the right. Each step writes a log line, so we can always say where a number came from.",
  ] },
  { id: "constellation", act: 2, secs: 45, notes: [
    "Facts are events: a session, a payment, an incident. Dimensions describe them: when, where, who, what.",
    "Five fact tables share the same dimensions. That is a constellation schema.",
    "Because they share 'date' and 'geography', finance and audience finally talk about the same day and the same country.",
  ] },
  { id: "fast", act: 2, secs: 30, notes: [
    "The dashboard never reads millions of sessions when you open a page.",
    "Materialized views store the answer in advance; they are refreshed after every load.",
  ] },
  { id: "drawers", act: 2, secs: 25, notes: [
    "The biggest table is split by month: range partitioning. A question about one day opens one drawer.",
    "BRIN indexes summarise each block of dates in a few kilobytes.",
  ] },
  { id: "rules", act: 2, secs: 35, notes: [
    "Last design rule, and the one people get wrong most: not every number can be added.",
    "Additive, semi-additive, non-additive. The warehouse stores these rules in a catalogue, and our AI assistant reads it.",
    "Hand over to Afif.",
  ] },
  { id: "ramadan", act: 3, secs: 35, notes: [
    "Three years of daily viewing. Each gold dot is a Ramadan week.",
    "The client suspected Ramadan mattered. The data says how much.",
  ] },
  { id: "iftar", act: 3, secs: 30, notes: [
    "Hour by hour: at Iftar, viewing almost stops; after Taraweeh, it explodes.",
    "Practical consequence: release episodes and schedule servers for 21:00, not 18:00.",
  ] },
  { id: "eid", act: 3, secs: 35, notes: [
    "This answers the first question of the message: why do people cancel after Eid?",
    "They subscribed for the Ramadan series. When it ends, they leave. The offer has to come before, not after.",
  ] },
  { id: "outage", act: 3, secs: 30, notes: [
    "Second question: what did the Cairo outage cost? The incident fact table tracks it from start to detection to fix.",
    "It happened during a season finale, the worst possible moment.",
  ] },
  { id: "quiet", act: 3, secs: 40, notes: [
    "Third question, and two more nobody asked: carrier billing in Algeria, the Android TV update, and titles that cost a lot and nobody watches.",
    "Hand back to Nadir.",
  ] },
  { id: "handover", act: 4, secs: 30, notes: [
    "Everything we built, Sahra can use without us: a dashboard, an assistant that answers in Arabic, an MCP connector, and a Telegram bot.",
  ] },
  { id: "live", act: 4, secs: 200, notes: [
    "Open the site in a new tab. Suggested path, about three minutes:",
    "1. Overview: today's numbers and the six stories. Click 'SQL' on one card to show the query behind it.",
    "2. Map: rotate the globe, play the months.",
    "3. Ask Sahra: ask in Arabic, for example «كم عدد المشتركين في الجزائر؟». Show the SQL it wrote.",
    "4. Under the hood: the X-Ray, run one question both ways.",
    "5. Lab: Chaos Mode, unleash chaos and watch the ETL refuse the bad rows.",
    "Come back to this tab and press →.",
  ] },
  { id: "monday", act: 4, secs: 30, notes: [
    "Three things Sahra can do on Monday morning, each traceable to a query.",
  ] },
  { id: "thanks", act: 4, secs: 10, notes: ["Thank you. We are happy to take your questions."] },
];
