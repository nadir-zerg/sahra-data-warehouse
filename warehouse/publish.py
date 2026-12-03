#!/usr/bin/env python3
"""
Copy the built warehouse to an online PostgreSQL database (the one the website reads).

    python publish.py                      # target = CLOUD_DATABASE_URL from ../.env
    python publish.py --target-db NAME     # target = another database on the local server (for a dry run)

What is copied: the schemas dw (facts, dimensions, partitions, indexes), mart (materialized views) and etl
(procedures, load log, rejects, lookups, source profile). What is left out, so the copy fits a 1 GB free plan:
  - the raw staging tables (~480 MB of untyped text; etl.source_profile keeps their row counts),
  - three intermediate ETL work tables,
  - four large indexes the website never uses (SKIP_INDEX below, ~137 MB).
The data goes in small batches with a pause between them, because the host writes every change to its log
(WAL) before it can archive it, and a free disk fills up if 450 MB arrive at once.
The connection string is read from the environment and never printed.
"""
import argparse
import os
import re
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from load import load_env, psql_path  # noqa: E402

SKIP_TABLES = ["etl.sub_state", "etl.customer_clean", "etl.error_sessions"]
# the session primary key and the customer/content lookups of fact_viewing, and the server-health key:
# useful for OLTP-style lookups, never used by the dashboard's queries (they read the marts or scan by date)
SKIP_INDEX = re.compile(r" (fact_viewing(_(\d{6}|default))?_pkey|fact_viewing_(\d{6}|default)_(content|customer)_key_idx"
                        r"|ix_viewing_(customer|content)|fact_server_health_pkey) ")
BATCH_BYTES = 60_000_000


def tool(env, name):
    path = os.path.join(os.path.dirname(psql_path(env)), name + (".exe" if os.name == "nt" else ""))
    if not os.path.exists(path):
        sys.exit(f"{name} not found next to psql")
    return path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--target-db", help="restore into this database on the local server instead of the cloud")
    a = ap.parse_args()
    env = load_env()
    psql = psql_path(env)

    if a.target_db:
        target = ["-d", a.target_db]
        tenv = env
        subprocess.run([psql, "-X", "-q", "-d", "postgres", "-c", f'DROP DATABASE IF EXISTS "{a.target_db}"'], env=env, check=True)
        subprocess.run([psql, "-X", "-q", "-d", "postgres", "-c", f'CREATE DATABASE "{a.target_db}"'], env=env, check=True)
    else:
        url = env.get("CLOUD_DATABASE_URL")
        if not url:
            sys.exit("CLOUD_DATABASE_URL is missing: add it to sahra/.env")
        target = ["-d", url]
        # the local PG* settings (and password) must not reach the cloud connection
        tenv = {k: v for k, v in env.items() if not k.startswith("PG") or k == "PGCLIENTENCODING"}

    def sql(text, override_read_only=False):
        e = dict(tenv, PGOPTIONS="-c default_transaction_read_only=off") if override_read_only else tenv
        return subprocess.run([psql, "-X", "-q", "-tA", "-v", "ON_ERROR_STOP=1", *target, "-c", text],
                              env=e, check=True, capture_output=True, text=True).stdout.strip()

    def wait_writable():
        """Aiven turns the database read-only while its disk is nearly full; wait for the WAL to be archived."""
        for i in range(60):
            if sql("SHOW default_transaction_read_only") == "off":
                return
            if i == 0:
                print("  disk busy (read-only), waiting for the host to archive its log...", flush=True)
            time.sleep(15)
        sys.exit("the target stayed read-only for 15 minutes")

    def restore(section, entries=None):
        args = [tool(env, "pg_restore"), "--no-owner", "--no-acl", "--exit-on-error", "--section", section, *target]
        if entries is not None:
            lst = dump + ".list"
            with open(lst, "w", encoding="utf-8") as f:
                f.write("\n".join(entries) + "\n")
            args += ["-L", lst]
        if subprocess.run(args + [dump], env=tenv).returncode != 0:
            sys.exit(f"pg_restore failed in section {section}")

    dump = os.path.join(tempfile.gettempdir(), "sahra_warehouse.dump")
    t = time.time()
    print("=== dump dw, mart, etl from the local warehouse", flush=True)
    cmd = [tool(env, "pg_dump"), "-Fc", "-Z", "6", "--no-owner", "--no-acl", "-n", "dw", "-n", "mart", "-n", "etl", "-f", dump]
    for tbl in SKIP_TABLES:
        cmd += ["--exclude-table", tbl]
    subprocess.run(cmd + ["-d", env["PGDATABASE"]], env=env, check=True)
    print(f"dump {os.path.getsize(dump) / 1e6:.0f} MB in {time.time() - t:.0f}s", flush=True)
    toc = subprocess.run([tool(env, "pg_restore"), "-l", dump], capture_output=True, text=True, check=True).stdout.splitlines()
    toc = [line for line in toc if line and not line.startswith(";")]

    # table sizes on the local server, to cut the data into batches
    sizes = {}
    rows = subprocess.run(
        [psql, "-X", "-tA", "-F", "\t", "-d", env["PGDATABASE"], "-c",
         "SELECT n.nspname, c.relname, pg_relation_size(c.oid) FROM pg_class c "
         "JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname IN ('dw','mart','etl') AND c.relkind = 'r'"],
        env=env, capture_output=True, text=True, check=True).stdout.splitlines()
    for r in rows:
        s, n, b = r.split("\t")
        sizes[(s, n)] = int(b)

    t = time.time()
    print("=== drop the three schemas on the target", flush=True)
    sql("DROP SCHEMA IF EXISTS mart CASCADE; DROP SCHEMA IF EXISTS dw CASCADE; DROP SCHEMA IF EXISTS etl CASCADE;",
        override_read_only=True)  # dropping is how space is freed, so it may run while the disk is blocked
    wait_writable()

    print("=== tables, types, functions", flush=True)
    restore("pre-data")

    data = [line for line in toc if " TABLE DATA " in line]
    batches, cur, cur_b = [], [], 0
    for line in data:
        parts = line.split()
        i = parts.index("DATA")
        b = sizes.get((parts[i + 1], parts[i + 2]), 0)
        if cur and cur_b + b > BATCH_BYTES:
            batches.append(cur)
            cur, cur_b = [], 0
        cur.append(line)
        cur_b += b
    if cur:
        batches.append(cur)
    print(f"=== data in {len(batches)} batches", flush=True)
    for n, batch in enumerate(batches, 1):
        wait_writable()
        restore("data", batch)
        print(f"  batch {n}/{len(batches)} done ({time.time() - t:.0f}s)", flush=True)
        if not a.target_db:
            time.sleep(30)  # give the host time to archive the log this batch wrote

    post = [line for line in toc if not SKIP_INDEX.search(line + " ")
            and " TABLE DATA " not in line]
    print(f"=== keys, indexes, materialized views ({sum(1 for line in toc if SKIP_INDEX.search(line + ' '))} index entries skipped)", flush=True)
    wait_writable()
    restore("post-data", post)
    wait_writable()
    sql("ANALYZE")
    print(f"restored in {time.time() - t:.0f}s", flush=True)

    print(sql("""SELECT 'database ' || pg_size_pretty(pg_database_size(current_database()))
                 || ' - fact_viewing ' || (SELECT count(*) FROM dw.fact_viewing)
                 || ' rows - mv_daily_kpi ' || (SELECT count(*) FROM mart.mv_daily_kpi) || ' rows'"""))
    os.remove(dump)


if __name__ == "__main__":
    main()
