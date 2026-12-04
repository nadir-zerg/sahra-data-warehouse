#!/usr/bin/env python3
"""
Build the Sahra data warehouse end to end on PostgreSQL.

    python load.py                 # everything: schemas -> staging COPY -> ETL -> indexes -> marts
    python load.py --from etl      # re-run from a step: schema | copy | etl | physical | marts

After the first build, new days arrive with the incremental load (sql/08_incremental.sql):
    CALL etl.run_incremental_load();   -- every missing day up to yesterday; pg_cron runs it at 05:00 UTC

Connection settings come from ../.env (PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE) and are passed to
psql through the environment. The password is never printed.
"""
import argparse
import os
import shutil
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SQL = os.path.join(HERE, "sql")
SRC = os.path.join(HERE, "data", "source")
STEPS = ["schema", "copy", "etl", "physical", "marts"]
COPY_ORDER = ["ref_countries", "ref_cities", "ref_plans", "ref_prices", "ref_fx_rates", "ref_payment_methods",
              "ref_error_codes", "ref_servers", "content_catalog", "customers", "subscription_events", "payments",
              "playback_sessions", "server_metrics", "incidents"]


def load_env():
    env = dict(os.environ)
    path = os.path.join(ROOT, ".env")
    if os.path.exists(path):
        for line in open(path, encoding="utf-8"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                env.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    env.setdefault("PGHOST", "localhost")
    env.setdefault("PGPORT", "5432")
    env.setdefault("PGUSER", "postgres")
    env.setdefault("PGDATABASE", "sahra")
    env["PGCLIENTENCODING"] = "UTF8"
    if not env.get("PGPASSWORD"):
        sys.exit("PGPASSWORD is missing: put it in sahra/.env (see .env.example).")
    return env


def psql_path(env):
    for cand in (env.get("PSQL"), shutil.which("psql"), r"C:\Program Files\PostgreSQL\18\bin\psql.exe",
                 r"C:\Program Files\PostgreSQL\17\bin\psql.exe", r"C:\Program Files\PostgreSQL\16\bin\psql.exe"):
        if cand and os.path.exists(cand):
            return cand
    sys.exit("psql not found: set PSQL in .env")


def run(env, args, db=None, capture=False):
    psql = psql_path(env)
    cmd = [psql, "-X", "-v", "ON_ERROR_STOP=1", "-d", db or env["PGDATABASE"]] + args
    r = subprocess.run(cmd, env=env, text=True, encoding="utf-8", capture_output=capture)
    if r.returncode != 0:
        if capture:
            print(r.stdout, r.stderr)
        sys.exit(f"psql failed: {' '.join(args[:2])}")
    return r.stdout if capture else None


def step(name):
    print(f"\n=== {name}", flush=True)
    return time.time()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--from", dest="start", choices=STEPS, default="schema")
    a = ap.parse_args()
    env = load_env()
    todo = STEPS[STEPS.index(a.start):]
    t_all = time.time()

    if "schema" in todo:
        t = step("database and schemas")
        exists = run(env, ["-tAc", f"SELECT 1 FROM pg_database WHERE datname = '{env['PGDATABASE']}'"],
                     db="postgres", capture=True).strip()
        if not exists:
            run(env, ["-c", f'CREATE DATABASE "{env["PGDATABASE"]}" ENCODING \'UTF8\''], db="postgres")
            print(f"created database {env['PGDATABASE']}")
        run(env, ["-q", "-f", os.path.join(SQL, "01_schemas_staging.sql")])
        run(env, ["-q", "-f", os.path.join(SQL, "02_dw_model.sql")])
        print(f"done in {time.time() - t:.1f}s")

    if "copy" in todo:
        t = step("COPY sources into staging")
        for name in COPY_ORDER:
            path = os.path.join(SRC, name + ".csv")
            header = open(path, encoding="utf-8").readline().strip()
            run(env, ["-q", "-c", f"TRUNCATE staging.{name}"])
            run(env, ["-q", "-c", f"\\copy staging.{name} ({header}) FROM '{path}' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')"])
            n = run(env, ["-tAc", f"SELECT count(*) FROM staging.{name}"], capture=True).strip()
            print(f"  staging.{name:<22}{int(n):>12,}", flush=True)
        print(f"done in {time.time() - t:.1f}s")

    if "etl" in todo:
        t = step("ETL staging -> dw  (CALL etl.run_full_load)")
        run(env, ["-q", "-f", os.path.join(SQL, "03_etl.sql")])
        run(env, ["-q", "-c", "CALL etl.run_full_load()"])
        print(f"done in {time.time() - t:.1f}s")

    if "physical" in todo:
        t = step("keys, foreign keys and indexes")
        run(env, ["-q", "-f", os.path.join(SQL, "04_physical.sql")])
        print(f"done in {time.time() - t:.1f}s")

    if "marts" in todo:
        t = step("materialized views")
        run(env, ["-q", "-c", "DROP SCHEMA IF EXISTS mart CASCADE; CREATE SCHEMA mart;"])
        run(env, ["-q", "-f", os.path.join(SQL, "05_marts.sql")])
        run(env, ["-q", "-f", os.path.join(SQL, "06_source_profile.sql")])
        run(env, ["-q", "-f", os.path.join(SQL, "07_course.sql")])
        run(env, ["-q", "-f", os.path.join(SQL, "08_incremental.sql")])   # daily load procedures (+ pg_cron if present)
        run(env, ["-q", "-c", "ANALYZE"])
        print(f"done in {time.time() - t:.1f}s")

    print("\n=== load log (last run)")
    run(env, ["-c", """SELECT step, rows_read, rows_loaded, rows_rejected, duration_ms
                       FROM etl.load_log WHERE run_id = (SELECT max(run_id) FROM etl.load_run) ORDER BY log_id"""])
    print("=== row counts")
    run(env, ["-c", """SELECT relname AS table_name, to_char(n_live_tup, 'FM999,999,999') AS rows
                       FROM pg_stat_user_tables WHERE schemaname = 'dw' AND relname NOT LIKE 'fact_viewing_%'
                       UNION ALL SELECT 'fact_viewing (all partitions)', to_char(count(*), 'FM999,999,999') FROM dw.fact_viewing
                       ORDER BY 1"""])
    print(f"Total time {time.time() - t_all:.0f}s")


if __name__ == "__main__":
    main()
