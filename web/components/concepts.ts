/** Course concepts a card can illustrate. Shown as tags in the SQL popup, with one line of explanation. */
export const CONCEPTS = {
  mview: { label: "Materialized view", text: "The answer is pre-computed and stored, so the page reads a few hundred rows instead of millions." },
  star: { label: "Star join", text: "The fact table is joined to its dimensions through surrogate keys." },
  constellation: { label: "Fact constellation", text: "Several fact tables share the same conformed dimensions." },
  drillAcross: { label: "Drill-across", text: "Each fact is aggregated to the same grain first, then the results are joined on the shared dimensions." },
  rollup: { label: "Roll-up", text: "Climbing a hierarchy (day → month → year, city → country → region) and aggregating." },
  drillDown: { label: "Drill-down", text: "Going down a hierarchy, here to the finest grain of the fact table." },
  slice: { label: "Slice", text: "One dimension is fixed to a single value (a WHERE on one member)." },
  dice: { label: "Dice", text: "Several dimensions are restricted at once, giving a sub-cube." },
  pivot: { label: "Pivot", text: "Members of a dimension become columns (FILTER per value)." },
  groupingSets: { label: "ROLLUP / GROUPING SETS", text: "One query returns several levels of totals; GROUPING() tells which level a row belongs to." },
  additive: { label: "Additive measure", text: "Can be summed over every dimension (revenue, hours watched)." },
  semiAdditive: { label: "Semi-additive measure", text: "A stock: summed across countries or plans, never across days. Take the last day instead." },
  nonAdditive: { label: "Non-additive measure", text: "A ratio: recomputed from its additive parts, never summed or averaged blindly." },
  periodicSnapshot: { label: "Periodic snapshot fact", text: "One row per entity per day: the state at the end of each period." },
  accumulating: { label: "Accumulating snapshot fact", text: "One row per process; its milestone dates are filled in as it moves on." },
  transaction: { label: "Transaction fact", text: "One row per event, at the finest grain." },
  rolePlaying: { label: "Role-playing dimension", text: "The same dimension used in several roles (started, detected, resolved dates)." },
  scd2: { label: "SCD type 2", text: "A change in a customer creates a new dimension row with validity dates, so history stays correct." },
  partition: { label: "Partition pruning", text: "The fact is range-partitioned by month: a filter on date_key opens only the partitions it needs." },
  brin: { label: "BRIN / partial index", text: "Tiny indexes that summarise ordered blocks or cover only the rare rows queries look for." },
  window: { label: "Analytic function", text: "A window function compares a row with its neighbours without collapsing them." },
  catalog: { label: "Metadata catalogue", text: "The warehouse describes itself: system catalogue, hierarchies and measure rules." },
  etl: { label: "ETL", text: "Extract, transform, load: typed, cleaned, mapped to surrogate keys, rejects logged." },
  dataQuality: { label: "Data quality", text: "Dirty source values are corrected on the way in, or refused and kept for audit." },
  explain: { label: "Query plan", text: "EXPLAIN ANALYZE shows how PostgreSQL executed the query and where the time went." },
} as const;

export type ConceptKey = keyof typeof CONCEPTS;

/** What the SQL popup of a card shows. */
export type SqlDoc = {
  title: string;
  queries: { label?: string; sql: string }[];
  concepts?: ConceptKey[];
  /** How the page turns the result into what the card shows, when it is not obvious from the SQL. */
  note?: string;
};
