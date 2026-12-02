import { withWarehouse } from "@/components/NotConnected";
import { getAsOf, getMapData } from "@/lib/queries";
import { MapExplorer } from "@/components/map/MapExplorer";

export const metadata = { title: "Arab World Map" };

async function MapPage() {
  const [data, asOf] = await Promise.all([getMapData(), getAsOf()]);
  // only complete months on the timeline: a 1-day month would look like a collapse
  const lastFull = new Date(asOf.date + "T00:00:00Z");
  lastFull.setUTCDate(lastFull.getUTCDate() + 1);
  const cut = lastFull.getUTCDate() === 1 ? asOf.date.slice(0, 7) : prevMonth(asOf.date.slice(0, 7));
  const months = data.months.filter((r) => r.m <= cut);
  return <MapExplorer countries={data.countries} months={months} cities={data.cities} servers={data.servers} serverMonths={data.serverMonths} />;
}

function prevMonth(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export default withWarehouse(MapPage);
