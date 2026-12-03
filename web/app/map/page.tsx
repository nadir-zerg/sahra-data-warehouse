import { withWarehouse } from "@/components/NotConnected";
import { getAsOf, getMapData, SQL } from "@/lib/queries";
import { MapExplorer } from "@/components/map/MapExplorer";

export const metadata = { title: "Arab World Map" };

async function MapPage() {
  const [data, asOf] = await Promise.all([getMapData(), getAsOf()]);
  // only complete months on the timeline: a 1-day month would look like a collapse
  const lastFull = new Date(asOf.date + "T00:00:00Z");
  lastFull.setUTCDate(lastFull.getUTCDate() + 1);
  const cut = lastFull.getUTCDate() === 1 ? asOf.date.slice(0, 7) : prevMonth(asOf.date.slice(0, 7));
  const months = data.months.filter((r) => r.m <= cut);
  return <MapExplorer countries={data.countries} months={months} cities={data.cities} servers={data.servers} serverMonths={data.serverMonths} doc={{
    title: "The Arab world, by night",
    concepts: ["mview", "drillAcross", "groupingSets", "rollup", "semiAdditive", "nonAdditive"],
    queries: [
      { label: "1 · Month × country for every measure (the drill-across mart)", sql: SQL.mapMonths },
      { label: "2 · City pillars: the city level of the ROLLUP mart, latest year", sql: SQL.mapCities },
      { label: "3 · CDN servers with their 30-day error rate", sql: SQL.mapServers },
      { label: "4 · CDN servers per month (timeline)", sql: SQL.mapServerMonths },
      { label: "5 · Countries", sql: SQL.mapCountries },
    ],
    note: "Ratios such as churn or ARPU are recomputed in the browser from the additive and stock columns of the same row, never summed across months.",
  }} />;
}

function prevMonth(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export default withWarehouse(MapPage);
