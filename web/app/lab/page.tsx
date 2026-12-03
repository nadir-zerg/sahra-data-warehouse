import { withWarehouse } from "@/components/NotConnected";
import { FlaskConical, Server, Sparkles } from "lucide-react";
import { PageHeader, SectionHead } from "@/components/layout/Page";
import { SqlButton } from "@/components/SqlButton";
import { T } from "@/components/i18n/Lang";
import { ChaosMode } from "@/components/lab/ChaosMode";
import { WhatIf } from "@/components/lab/WhatIf";
import { CHAOS_SQL } from "@/lib/chaos";
import { getWhatIfBase, WHATIF_SQL } from "@/lib/whatif";

export const metadata = { title: "What-If & Chaos" };

async function LabPage() {
  const base = await getWhatIfBase();
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Lab · try things without breaking anything" icon={FlaskConical} title="What-If & Chaos"
        lead={<T>Two experiments on the real warehouse. Move a business lever and see a year of revenue, or throw broken data at the ETL and watch it get caught.</T>}
        actions={[{ href: "/warehouse", label: "How the warehouse is built", icon: Server }, { href: "/ask", label: "Ask Sahra", icon: Sparkles, dark: true }]} />

      <section aria-labelledby="whatif" className="relative">
        <SectionHead title="What-If simulator"
          lead={<T>Starts from the last 90 days of subscriptions. Change a price, recover failed payments or run a campaign, and compare 12 months with the baseline.</T>} />
        <WhatIf base={base} />
        <div className="relative mt-2 h-10">
          <SqlButton doc={{
            title: "What-If simulator · starting point",
            concepts: ["semiAdditive", "periodicSnapshot"],
            queries: [{ label: "Flows of the last 90 days (per 30 days) and stocks on the last day", sql: WHATIF_SQL.flows },
                      { label: "Subscribers and MRR per plan on the last day", sql: WHATIF_SQL.plans }],
            note: "Only the starting point comes from SQL. The 12 months are simulated in the browser: subscribers × (1 − voluntary churn − involuntary churn) + new subscribers, each month.",
          }} />
        </div>
      </section>

      <section aria-labelledby="chaos" className="relative">
        <SectionHead title="Chaos Mode"
          lead={<T>Takes real November sessions, breaks some of them the way a buggy player app would, and runs them through the same rules as the nightly load.</T>} />
        <ChaosMode />
        <div className="relative mt-2 h-10">
          <SqlButton doc={{
            title: "Chaos Mode",
            concepts: ["etl", "dataQuality", "partition"],
            queries: [{ label: "One read-only query: sample, damage, type, judge ($1 rows, $2 seed, $3..$9 damage counts)", sql: CHAOS_SQL }],
            note: "Runs inside BEGIN READ ONLY with a 15 s timeout, then ROLLBACK. The verdicts follow etl.load_fact_viewing in the same order.",
          }} />
        </div>
      </section>
    </div>
  );
}

export default withWarehouse(LabPage);
