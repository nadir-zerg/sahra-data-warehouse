import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { q } from "./db";

function marts() {
  cacheLife("hours");
  cacheTag("marts");
}

export type AudienceKpis = {
  asOf: string;
  hours30: number; hoursPrev: number;
  viewers30: number; viewersPrev: number;
  completion30: number; completionPrev: number;
  ramadanHours: number; beforeHours: number; ramadanYear: number;
  eidChurn: number; normalChurn: number;
  arabicShare: number;
};

export async function getAudienceKpis(): Promise<AudienceKpis> {
  "use cache";
  marts();
  const [k] = await q<AudienceKpis>(SQL.kpis);
  return k;
}

/** Sessions per local hour, per country, Ramadan or not. */
export type ClockRow = { code: string; r: boolean; h: number; s: number };
/** Sessions per weekday × local hour, all countries, Ramadan or not. */
export type WeekRow = { r: boolean; dow: number; h: number; s: number };
export type Country = { code: string; name: string };

/** How many days of each kind (and of each weekday) the viewing facts cover, to turn totals into per-day averages. */
export type DayCount = { r: boolean; dow: number; n: number };

export async function getClock(): Promise<{ hours: ClockRow[]; week: WeekRow[]; countries: Country[]; days: DayCount[] }> {
  "use cache";
  marts();
  const [hours, week, countries, days] = await Promise.all([
    q<ClockRow>(SQL.clockHours),
    q<WeekRow>(SQL.clockWeek),
    q<Country>(SQL.countries),
    q<DayCount>(SQL.dayCounts),
  ]);
  return { hours, week, countries, days };
}

/** Daily flows aligned on Eid al-Fitr (offset 0 = 1 Shawwal), one block per year. */
export type EidDay = { yr: number; off: number; d: string; hijri: string; ramadan: boolean; newSubs: number; churn: number; hours: number };

export async function getEidWave(): Promise<EidDay[]> {
  "use cache";
  marts();
  return q<EidDay>(SQL.eidWave);
}

export type Title = {
  id: string; title: string; type: string; genre: string; lang: string;
  cost: number; hours: number; cr: number | null; orig: boolean; ram: boolean; zombie: boolean;
};

export async function getTitles(): Promise<Title[]> {
  "use cache";
  marts();
  return q<Title>(SQL.titles);
}

/** Every query of this file, by name. Pages show them in the SQL popup of the card that uses them. */
export const SQL = {
  kpis: `
    WITH l AS (SELECT max(full_date) d FROM mart.mv_daily_kpi),
    k AS (SELECT m.*, (l.d - m.full_date) age FROM mart.mv_daily_kpi m, l),
    r AS (SELECT min(full_date) s, max(full_date) e FROM mart.mv_daily_kpi
          WHERE is_ramadan AND full_date > (SELECT d FROM l) - 365),
    eid AS (SELECT full_date FROM mart.mv_daily_kpi WHERE hijri_label LIKE '1 Shawwal%')
    SELECT (SELECT d::text FROM l) "asOf",
      (SELECT avg(watch_hours) FROM k WHERE age < 30) hours30,
      (SELECT avg(watch_hours) FROM k WHERE age BETWEEN 30 AND 59) "hoursPrev",
      (SELECT avg(viewers) FROM k WHERE age < 30) viewers30,
      (SELECT avg(viewers) FROM k WHERE age BETWEEN 30 AND 59) "viewersPrev",
      (SELECT sum(completion_rate * sessions) / sum(sessions) FROM k WHERE age < 30) completion30,
      (SELECT sum(completion_rate * sessions) / sum(sessions) FROM k WHERE age BETWEEN 30 AND 59) "completionPrev",
      (SELECT avg(watch_hours) FROM k, r WHERE full_date BETWEEN r.s AND r.e) "ramadanHours",
      (SELECT avg(watch_hours) FROM k, r WHERE full_date BETWEEN r.s - 60 AND r.s - 1) "beforeHours",
      (SELECT extract(year FROM s)::int FROM r) "ramadanYear",
      -- the 12 days that start on Eid al-Fitr, against every ordinary day
      (SELECT avg(churned_voluntary) FROM k WHERE EXISTS (SELECT 1 FROM eid WHERE k.full_date BETWEEN eid.full_date AND eid.full_date + 11)) "eidChurn",
      (SELECT avg(churned_voluntary) FROM k WHERE NOT is_ramadan AND NOT EXISTS (SELECT 1 FROM eid WHERE k.full_date BETWEEN eid.full_date AND eid.full_date + 30)) "normalChurn",
      (SELECT sum(watch_hours) FILTER (WHERE language_family = 'Arabic') / sum(watch_hours) FROM mart.mv_content_performance) "arabicShare"`,
  clockHours: `
    SELECT country_code code, is_ramadan r, hour_key h, sum(sessions) s
                     FROM mart.mv_viewing_heatmap GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`,
  clockWeek: `
    SELECT is_ramadan r, day_of_week dow, hour_key h, sum(sessions) s
                    FROM mart.mv_viewing_heatmap GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`,
  countries: `
    SELECT DISTINCT country_code code, country_name name FROM mart.mv_country_month ORDER BY 2`,
  dayCounts: `
    SELECT d.is_ramadan r, d.day_of_week dow, count(*) n FROM mart.mv_daily_kpi k
                     JOIN dw.dim_date d USING (date_key) WHERE k.sessions > 0 GROUP BY 1, 2`,
  eidWave: `
    WITH e AS (SELECT extract(year FROM full_date)::int yr, min(full_date) eid
               FROM mart.mv_daily_kpi WHERE hijri_label LIKE '1 Shawwal%' GROUP BY 1)
    SELECT e.yr, (k.full_date - e.eid) off, k.full_date::text d, k.hijri_label hijri, k.is_ramadan ramadan,
           k.new_subscribers "newSubs", k.churned_voluntary churn, k.watch_hours hours
    FROM e JOIN mart.mv_daily_kpi k ON k.full_date BETWEEN e.eid - 35 AND e.eid + 45
    ORDER BY 1, 2`,
  titles: `
    SELECT content_id id, title, content_type type, genre, language_family lang, license_cost_usd cost,
           watch_hours hours, completion_rate cr, is_sahra_original orig, is_ramadan_series ram, is_zombie zombie
    FROM mart.mv_content_performance ORDER BY watch_hours DESC`,
} as const;
