"""Connect the Telegram bot to the deployed site.

    python -I scripts/telegram_setup.py            # register the webhook and the command menu
    python -I scripts/telegram_setup.py --chats    # list the chats that wrote to the bot (before the webhook is set)

Reads TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET and SITE_URL from sahra/.env. Never prints the token.
"""
import json
import os
import re
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_env():
    env = {}
    with open(os.path.join(ROOT, ".env"), encoding="utf8") as f:
        for line in f:
            m = re.match(r"\s*([A-Z_]+)\s*=\s*(.*?)\s*$", line)
            if m:
                env[m.group(1)] = m.group(2).strip("'\"")
    return env


def call(token, method, body=None):
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/{method}",
        data=json.dumps(body or {}).encode(), headers={"content-type": "application/json"})
    try:
        return json.load(urllib.request.urlopen(req, timeout=20))
    except urllib.error.HTTPError as e:
        return json.load(e)


def main():
    env = load_env()
    token = env.get("TELEGRAM_BOT_TOKEN")
    if not token:
        sys.exit("TELEGRAM_BOT_TOKEN is missing from sahra/.env")
    me = call(token, "getMe")
    if not me.get("ok"):
        sys.exit(f"Telegram refused the token: {me.get('description')}")
    print(f"Bot: @{me['result']['username']}")

    if "--chats" in sys.argv:
        # only works while no webhook is set: Telegram keeps updates for getUpdates
        call(token, "deleteWebhook")
        ups = call(token, "getUpdates").get("result", [])
        seen = {}
        for u in ups:
            c = (u.get("message") or {}).get("chat")
            if c:
                seen[c["id"]] = c.get("title") or " ".join(filter(None, [c.get("first_name"), c.get("last_name")])) or c.get("username")
        for cid, name in seen.items():
            print(f"  chat {cid}: {name}")
        if not seen:
            print("  no messages yet: send /start to the bot, then run this again")
        return

    site = env.get("SITE_URL", "https://sahra-seen-chart.vercel.app").rstrip("/")
    secret = env.get("TELEGRAM_WEBHOOK_SECRET")
    if not secret:
        sys.exit("TELEGRAM_WEBHOOK_SECRET is missing from sahra/.env")
    r = call(token, "setWebhook", {
        "url": f"{site}/api/telegram", "secret_token": secret,
        "allowed_updates": ["message"], "drop_pending_updates": True,
    })
    print("Webhook:", "set" if r.get("ok") else r.get("description"), f"-> {site}/api/telegram")
    r = call(token, "setMyCommands", {"commands": [
        {"command": "today", "description": "How yesterday went, and what needs attention"},
        {"command": "weekly", "description": "Weekly report: the last 7 days"},
        {"command": "monthly", "description": "Monthly report: last month"},
        {"command": "alerts", "description": "Every rule that looks unusual right now"},
        {"command": "ask", "description": "Ask the warehouse a question (English or Arabic)"},
        {"command": "help", "description": "What I can do"},
    ]})
    print("Commands:", "set" if r.get("ok") else r.get("description"))
    call(token, "setMyDescription", {"description":
        "Sahra's data warehouse in your pocket: a morning briefing, alerts when something looks unusual, "
        "and answers to questions in English or Arabic, computed live on the PostgreSQL warehouse."})
    info = call(token, "getWebhookInfo").get("result", {})
    if info.get("last_error_message"):
        print("Last webhook error:", info["last_error_message"])


if __name__ == "__main__":
    main()
