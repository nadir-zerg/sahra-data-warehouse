#!/usr/bin/env python3
"""
Copy the built warehouse to an online PostgreSQL database (the one the website reads).

    python publish.py                      # target = CLOUD_DATABASE_URL from ../.env
    python publish.py --target-db NAME     # target = another database on the local server (for a dry run)

What is copied: the schemas dw (facts, dimensions, partitions, indexes), mart (materialized views) and etl
(procedures, load log, rejects, lookups, source profile). What is left out: the raw staging tables (~480 MB of
untyped text; etl.source_profile keeps their row counts) and three intermediate ETL work tables.
The connection string is read from the environment and never printed.
"""
import argparse
import os
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from load import load_env, psql_path  # noqa: E402

SKIP_TABLES = ["etl.sub_state", "etl.customer_clean", "etl.error_sessions"]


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

    if a.target_db:
        target = ["-d", a.target_db]
        subprocess.run([psql_path(env), "-X", "-q", "-d", "postgres", "-c", f'DROP DATABASE IF EXISTS "{a.target_db}"'], env=env, check=True)
        subprocess.run([psql_path(env), "-X", "-q", "-d", "postgres", "-c", f'CREATE DATABASE "{a.target_db}"'], env=env, check=True)
    else:
        url = env.get("CLOUD_DATABASE_URL")
        if not url:
            sys.exit("CLOUD_DATABASE_URL is missing: add it to sahra/.env")
        target = ["-d", url]

    dump = os.path.join(tempfile.gettempdir(), "sahra_warehouse.dump")
    t = time.time()
    print("=== dump dw, mart, etl from the local warehouse", flush=True)
    cmd = [tool(env, "pg_dump"), "-Fc", "-Z", "6", "--no-owner", "--no-acl", "-n", "dw", "-n", "mart", "-n", "etl", "-f", dump]
    for tbl in SKIP_TABLES:
        cmd += ["--exclude-table", tbl]
    subprocess.run(cmd + ["-d", env["PGDATABASE"]], env=env, check=True)
    print(f"dump {os.path.getsize(dump) / 1e6:.0f} MB in {time.time() - t:.0f}s", flush=True)

    t = time.time()
    print("=== restore into the target (drops and recreates the three schemas)", flush=True)
    # the target's own password must not leak into the local PG* settings
    tenv = {k: v for k, v in env.items() if not k.startswith("PG") or k == "PGCLIENTENCODING"} if not a.target_db else env
    psql = psql_path(env)
    subprocess.run([psql, "-X", "-q", "-v", "ON_ERROR_STOP=1", *target, "-c",
                    "DROP SCHEMA IF EXISTS mart CASCADE; DROP SCHEMA IF EXISTS dw CASCADE; DROP SCHEMA IF EXISTS etl CASCADE;"],
                   env=tenv, check=True)
    r = subprocess.run([tool(env, "pg_restore"), "--no-owner", "--no-acl", "--exit-on-error", *target, dump], env=tenv)
    if r.returncode != 0:
        sys.exit("pg_restore failed")
    subprocess.run([psql, "-X", "-q", *target, "-c", "ANALYZE"], env=tenv, check=True)
    print(f"restored in {time.time() - t:.0f}s", flush=True)

    subprocess.run([psql, "-X", *target, "-c", """
        SELECT pg_size_pretty(pg_database_size(current_database())) AS database_size,
               (SELECT count(*) FROM dw.fact_viewing) AS viewing_rows,
               (SELECT count(*) FROM mart.mv_daily_kpi) AS daily_kpi_rows"""], env=tenv, check=True)
    os.remove(dump)


if __name__ == "__main__":
    main()
