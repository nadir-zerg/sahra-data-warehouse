#!/usr/bin/env python3
"""
Sahra source-system data generator.

Simulates the operational systems of Sahra, a FICTIONAL Arab streaming platform, and writes them as CSV files
(the "sources" of the data warehouse). All people, titles, prices and events are invented.

Planted stories (see ../MODEL.md §4): Ramadan surge, Eid churn cliff, finale-night CDN outage in Cairo,
Algerian carrier-billing failure, bad Android TV release, zombie content, EGP devaluation, Gulf Premium price
rise, Mobile plan launch.

Pure standard library. Usage:
    python generate.py --out ../data/source            # full size (~2.5M sessions)
    python generate.py --out ../data/source --scale 0.1 # quick test
"""
import argparse
import csv
import datetime as dt
import math
import os
import random
import sys
import time
from collections import defaultdict

START = dt.date(2024, 1, 1)
END = dt.date(2026, 12, 1)          # last full day of data (inclusive)
PRE_START = dt.date(2023, 1, 1)     # sign-ups of the initial customer base

# --------------------------------------------------------------------------------------------- reference data
# code: (name, region, currency, utc_offset, market_weight, usd_fx_ref, ppp_factor)
COUNTRIES = {
    "DZ": ("Algeria", "Maghreb", "DZD", 1, 9.0, 134.5, 0.50),
    "MA": ("Morocco", "Maghreb", "MAD", 1, 8.0, 10.0, 0.55),
    "TN": ("Tunisia", "Maghreb", "TND", 1, 3.5, 3.12, 0.50),
    "LY": ("Libya", "Maghreb", "LYD", 2, 1.4, 4.85, 0.60),
    "MR": ("Mauritania", "Maghreb", "MRU", 0, 0.4, 39.5, 0.45),
    "EG": ("Egypt", "Nile Valley", "EGP", 2, 16.0, 30.9, 0.45),
    "SD": ("Sudan", "Nile Valley", "SDG", 2, 1.0, 600.0, 0.40),
    "SA": ("Saudi Arabia", "Arabian Peninsula", "SAR", 3, 18.0, 3.75, 1.00),
    "AE": ("United Arab Emirates", "Arabian Peninsula", "AED", 4, 9.0, 3.6725, 1.00),
    "QA": ("Qatar", "Arabian Peninsula", "QAR", 3, 2.4, 3.64, 1.00),
    "KW": ("Kuwait", "Arabian Peninsula", "KWD", 3, 3.0, 0.307, 1.00),
    "BH": ("Bahrain", "Arabian Peninsula", "BHD", 3, 1.2, 0.376, 1.00),
    "OM": ("Oman", "Arabian Peninsula", "OMR", 4, 1.5, 0.385, 0.95),
    "YE": ("Yemen", "Arabian Peninsula", "YER", 3, 0.6, 530.0, 0.40),
    "IQ": ("Iraq", "Levant & Iraq", "IQD", 3, 5.5, 1310.0, 0.55),
    "JO": ("Jordan", "Levant & Iraq", "JOD", 3, 3.0, 0.709, 0.70),
    "LB": ("Lebanon", "Levant & Iraq", "USD", 2, 2.0, 1.0, 0.70),
    "SY": ("Syria", "Levant & Iraq", "USD", 3, 0.8, 1.0, 0.45),
    "PS": ("Palestine", "Levant & Iraq", "ILS", 2, 1.0, 3.70, 0.60),
    "SO": ("Somalia", "Horn & Islands", "USD", 3, 0.3, 1.0, 0.45),
    "DJ": ("Djibouti", "Horn & Islands", "DJF", 3, 0.3, 177.7, 0.50),
    "KM": ("Comoros", "Horn & Islands", "KMF", 3, 0.1, 450.0, 0.45),
}
# Dirty spellings used by the CRM for the same country (ETL must normalise them)
COUNTRY_SPELLINGS = {
    "DZ": ["Algeria", "ALGERIA", "DZ", "Algérie", "الجزائر"],
    "MA": ["Morocco", "MOROCCO", "MA", "Maroc", "المغرب"],
    "TN": ["Tunisia", "TN", "Tunisie", "تونس"],
    "EG": ["Egypt", "EGYPT", "EG", "Égypte", "مصر"],
    "SA": ["Saudi Arabia", "KSA", "SA", "Saudi", "السعودية"],
    "AE": ["United Arab Emirates", "UAE", "AE", "U.A.E.", "الإمارات"],
    "IQ": ["Iraq", "IQ", "العراق"],
    "JO": ["Jordan", "JO", "الأردن"],
}
# country, city, lat, lon, weight within country
CITIES = [
    ("DZ", "Algiers", 36.75, 3.06, 5), ("DZ", "Oran", 35.70, -0.63, 3), ("DZ", "Constantine", 36.36, 6.61, 2),
    ("DZ", "Setif", 36.19, 5.41, 1.5), ("DZ", "Annaba", 36.90, 7.77, 1.2),
    ("MA", "Casablanca", 33.57, -7.59, 5), ("MA", "Rabat", 34.02, -6.84, 2.5), ("MA", "Marrakesh", 31.63, -8.01, 2),
    ("MA", "Fes", 34.03, -5.00, 1.8), ("MA", "Tangier", 35.76, -5.83, 1.6),
    ("TN", "Tunis", 36.81, 10.18, 5), ("TN", "Sfax", 34.74, 10.76, 2), ("TN", "Sousse", 35.83, 10.64, 1.5),
    ("LY", "Tripoli", 32.89, 13.19, 3), ("LY", "Benghazi", 32.12, 20.09, 2),
    ("MR", "Nouakchott", 18.08, -15.98, 1),
    ("EG", "Cairo", 30.04, 31.24, 7), ("EG", "Alexandria", 31.20, 29.92, 3), ("EG", "Giza", 30.01, 31.21, 2.5),
    ("EG", "Mansoura", 31.04, 31.38, 1.2), ("EG", "Port Said", 31.26, 32.30, 0.8),
    ("SD", "Khartoum", 15.50, 32.56, 2), ("SD", "Port Sudan", 19.62, 37.22, 1),
    ("SA", "Riyadh", 24.71, 46.68, 6), ("SA", "Jeddah", 21.49, 39.19, 4.5), ("SA", "Dammam", 26.43, 50.10, 2),
    ("SA", "Mecca", 21.39, 39.86, 1.5), ("SA", "Medina", 24.47, 39.61, 1.2),
    ("AE", "Dubai", 25.20, 55.27, 5), ("AE", "Abu Dhabi", 24.45, 54.38, 3), ("AE", "Sharjah", 25.35, 55.42, 2),
    ("QA", "Doha", 25.29, 51.53, 1), ("KW", "Kuwait City", 29.38, 47.99, 1), ("BH", "Manama", 26.23, 50.59, 1),
    ("OM", "Muscat", 23.59, 58.41, 2), ("OM", "Salalah", 17.02, 54.09, 0.6),
    ("YE", "Aden", 12.79, 45.02, 1), ("YE", "Sanaa", 15.37, 44.19, 1),
    ("IQ", "Baghdad", 33.31, 44.36, 5), ("IQ", "Basra", 30.51, 47.78, 2), ("IQ", "Erbil", 36.19, 44.01, 2),
    ("IQ", "Mosul", 36.34, 43.13, 1.5),
    ("JO", "Amman", 31.95, 35.93, 4), ("JO", "Irbid", 32.56, 35.85, 1.2), ("JO", "Zarqa", 32.07, 36.09, 1),
    ("LB", "Beirut", 33.89, 35.50, 3), ("LB", "Tripoli LB", 34.44, 35.83, 1),
    ("SY", "Damascus", 33.51, 36.28, 2), ("SY", "Aleppo", 36.20, 37.13, 1.2),
    ("PS", "Ramallah", 31.90, 35.20, 1), ("PS", "Gaza", 31.50, 34.47, 1), ("PS", "Nablus", 32.22, 35.25, 0.6),
    ("SO", "Mogadishu", 2.05, 45.32, 1), ("DJ", "Djibouti City", 11.59, 43.15, 1), ("KM", "Moroni", -11.70, 43.26, 1),
]
# plan_code, name, base_usd, max_quality, screens, tier_rank, launch_date
PLANS = [
    ("MOBILE", "Mobile", 2.49, "480p", 1, 1, dt.date(2025, 6, 1)),
    ("BASIC", "Basic", 4.99, "720p", 1, 2, PRE_START),
    ("STANDARD", "Standard", 7.99, "1080p", 2, 3, PRE_START),
    ("PREMIUM", "Premium", 11.99, "4K HDR", 4, 4, PRE_START),
]
PLAN_BY_CODE = {p[0]: p for p in PLANS}
MOBILE_LAUNCH = dt.date(2025, 6, 1)
GULF = {"SA", "AE", "QA", "KW", "BH", "OM"}
PAYMENT_METHODS = [("CARD", "Bank card", "Card"), ("WALLET", "Mobile wallet", "Digital wallet"),
                   ("CARRIER", "Carrier billing", "Telco"), ("VOUCHER", "Prepaid voucher", "Prepaid")]
PM_MIX = {
    "Arabian Peninsula": [0.74, 0.15, 0.09, 0.02], "Maghreb": [0.25, 0.15, 0.45, 0.15],
    "Nile Valley": [0.35, 0.30, 0.25, 0.10], "Levant & Iraq": [0.42, 0.22, 0.26, 0.10],
    "Horn & Islands": [0.20, 0.50, 0.20, 0.10],
}
PM_FAIL = {"CARD": 0.05, "WALLET": 0.04, "CARRIER": 0.06, "VOUCHER": 0.02}
FAIL_REASONS = {"CARD": ["insufficient_funds", "card_expired", "do_not_honor"], "WALLET": ["insufficient_balance"],
                "CARRIER": ["insufficient_credit", "carrier_timeout"], "VOUCHER": ["invalid_code"]}
ERROR_CODES = [
    ("PLAY-1001", "Playback", "Medium", "Decoder failed to start the stream"),
    ("NET-2002", "Network", "Low", "Client network timeout"),
    ("DRM-3001", "DRM", "High", "DRM licence request failed"),
    ("CDN-503", "CDN", "Critical", "Edge server unavailable (HTTP 503)"),
    ("APP-ANR", "App", "High", "Application not responding"),
    ("AUTH-401", "Auth", "Medium", "Session token expired"),
]
BASE_ERRORS = ["PLAY-1001", "NET-2002", "NET-2002", "DRM-3001", "AUTH-401"]
# server_id, city, country, provider, capacity_gbps
SERVERS = [
    ("DZ-ALG-01", "Algiers", "DZ", "Atlas Edge", 40), ("DZ-ORN-01", "Oran", "DZ", "Atlas Edge", 25),
    ("MA-CAS-01", "Casablanca", "MA", "Atlas Edge", 40), ("MA-RBA-01", "Rabat", "MA", "Atlas Edge", 20),
    ("TN-TUN-01", "Tunis", "TN", "Atlas Edge", 25), ("LY-TIP-01", "Tripoli", "LY", "Atlas Edge", 10),
    ("EG-CAI-01", "Cairo", "EG", "NileNet CDN", 60), ("EG-CAI-02", "Cairo", "EG", "NileNet CDN", 40),
    ("EG-ALX-01", "Alexandria", "EG", "NileNet CDN", 30), ("SD-KRT-01", "Khartoum", "SD", "NileNet CDN", 8),
    ("SA-RUH-01", "Riyadh", "SA", "Peninsula Cloud", 80), ("SA-RUH-02", "Riyadh", "SA", "Peninsula Cloud", 60),
    ("SA-JED-01", "Jeddah", "SA", "Peninsula Cloud", 60), ("AE-DXB-01", "Dubai", "AE", "Peninsula Cloud", 70),
    ("AE-DXB-02", "Dubai", "AE", "Peninsula Cloud", 50), ("QA-DOH-01", "Doha", "QA", "Peninsula Cloud", 20),
    ("KW-KWI-01", "Kuwait City", "KW", "Peninsula Cloud", 20), ("BH-BAH-01", "Manama", "BH", "Peninsula Cloud", 10),
    ("OM-MCT-01", "Muscat", "OM", "Peninsula Cloud", 15), ("IQ-BGW-01", "Baghdad", "IQ", "Levant Link", 30),
    ("IQ-EBL-01", "Erbil", "IQ", "Levant Link", 15), ("JO-AMM-01", "Amman", "JO", "Levant Link", 30),
    ("LB-BEY-01", "Beirut", "LB", "Levant Link", 15), ("FR-PAR-01", "Paris", "FR", "EuroTransit", 50),
]
SERVER_FOR_COUNTRY = {
    "DZ": [("DZ-ALG-01", 6), ("DZ-ORN-01", 3), ("FR-PAR-01", 1)], "MA": [("MA-CAS-01", 6), ("MA-RBA-01", 3), ("FR-PAR-01", 1)],
    "TN": [("TN-TUN-01", 8), ("FR-PAR-01", 2)], "LY": [("LY-TIP-01", 6), ("TN-TUN-01", 2), ("FR-PAR-01", 2)],
    "MR": [("MA-CAS-01", 5), ("FR-PAR-01", 5)], "EG": [("EG-CAI-01", 6), ("EG-CAI-02", 3), ("EG-ALX-01", 3)],
    "SD": [("SD-KRT-01", 6), ("EG-CAI-02", 4)], "SA": [("SA-RUH-01", 5), ("SA-RUH-02", 3), ("SA-JED-01", 4)],
    "AE": [("AE-DXB-01", 6), ("AE-DXB-02", 4)], "QA": [("QA-DOH-01", 8), ("AE-DXB-02", 2)],
    "KW": [("KW-KWI-01", 8), ("SA-RUH-02", 2)], "BH": [("BH-BAH-01", 7), ("SA-RUH-02", 3)],
    "OM": [("OM-MCT-01", 7), ("AE-DXB-02", 3)], "YE": [("SA-JED-01", 6), ("OM-MCT-01", 4)],
    "IQ": [("IQ-BGW-01", 6), ("IQ-EBL-01", 3), ("JO-AMM-01", 1)], "JO": [("JO-AMM-01", 9), ("LB-BEY-01", 1)],
    "LB": [("LB-BEY-01", 7), ("JO-AMM-01", 3)], "SY": [("LB-BEY-01", 5), ("JO-AMM-01", 5)],
    "PS": [("JO-AMM-01", 8), ("LB-BEY-01", 2)], "SO": [("AE-DXB-02", 5), ("FR-PAR-01", 5)],
    "DJ": [("AE-DXB-02", 5), ("FR-PAR-01", 5)], "KM": [("FR-PAR-01", 10)],
}
# Ramadan (first day, last day) and Eid dates, as announced in most countries
RAMADAN = {2023: (dt.date(2023, 3, 23), dt.date(2023, 4, 20)), 2024: (dt.date(2024, 3, 11), dt.date(2024, 4, 9)),
           2025: (dt.date(2025, 3, 1), dt.date(2025, 3, 29)), 2026: (dt.date(2026, 2, 18), dt.date(2026, 3, 19))}
EID_FITR = {2023: dt.date(2023, 4, 21), 2024: dt.date(2024, 4, 10), 2025: dt.date(2025, 3, 30), 2026: dt.date(2026, 3, 20)}
EID_ADHA = {2023: dt.date(2023, 6, 28), 2024: dt.date(2024, 6, 16), 2025: dt.date(2025, 6, 6), 2026: dt.date(2026, 5, 27)}
FLAGSHIP = {2024: "Ghaith", 2025: "Bab Al-Layl", 2026: "Qamar Al-Dar"}

OUTAGE_SERVER = "EG-CAI-01"
OUTAGE_START = dt.datetime(2025, 3, 27, 19, 0)      # UTC (21:00 Cairo)
OUTAGE_DETECT = OUTAGE_START + dt.timedelta(minutes=38)
OUTAGE_END = dt.datetime(2025, 3, 27, 21, 30)       # UTC (23:30 Cairo)
DZ_CARRIER_BUG = (dt.date(2025, 8, 1), dt.date(2026, 2, 15))
EGP_DEVALUATION = dt.date(2024, 3, 6)
EGP_PRICE_RISE = dt.date(2024, 7, 1)
GULF_PREMIUM_RISE = dt.date(2025, 1, 1)
APP_VERSIONS = [("5.0", dt.date(2023, 6, 1)), ("5.1", dt.date(2025, 2, 10)), ("5.2", dt.date(2025, 9, 15)),
                ("5.3", dt.date(2026, 1, 20))]

DEVICE_MIX = {  # TV, Mobile, Tablet, Web, Console
    "Arabian Peninsula": [0.45, 0.30, 0.10, 0.10, 0.05], "Maghreb": [0.20, 0.55, 0.08, 0.15, 0.02],
    "Nile Valley": [0.30, 0.50, 0.07, 0.12, 0.01], "Levant & Iraq": [0.30, 0.48, 0.08, 0.13, 0.01],
    "Horn & Islands": [0.10, 0.75, 0.05, 0.10, 0.00],
}
DEVICES = ["Smart TV", "Mobile", "Tablet", "Web", "Console"]
DEVICE_OS = {"Smart TV": [("Android TV", 0.45), ("Tizen", 0.30), ("webOS", 0.25)],
             "Mobile": [("Android", 0.68), ("iOS", 0.32)], "Tablet": [("iPadOS", 0.55), ("Android", 0.45)],
             "Web": [("Chrome", 0.70), ("Safari", 0.15), ("Edge", 0.15)],
             "Console": [("PlayStation", 0.65), ("Xbox", 0.35)]}

HOUR_NORMAL = [3, 2, 1, .5, .3, .3, .4, .6, .8, 1, 1.2, 1.4, 1.6, 1.7, 1.8, 2, 2.3, 2.8, 3.4, 4.2, 5.5, 6.5, 6.8, 5]
HOUR_RAMADAN = [6, 5, 4, 2.5, 1, .3, .2, .3, .4, .5, .7, .9, 1.1, 1.3, 1.6, 2, 2.4, 1.6, .25, .6, 4, 7.5, 8.5, 8]

# language groups and regional taste (multipliers)
TASTE = {
    "Arabian Peninsula": {"Khaleeji": 2.6, "Egyptian": 1.5, "Levantine": 1.4, "Maghrebi": 0.4, "Turkish": 1.6,
                          "Korean": 1.0, "English": 1.2, "French": 0.3, "Hindi": 1.3},
    "Maghreb": {"Khaleeji": 0.5, "Egyptian": 1.2, "Levantine": 0.9, "Maghrebi": 3.0, "Turkish": 1.5, "Korean": 0.9,
                "English": 1.1, "French": 1.8, "Hindi": 0.4},
    "Nile Valley": {"Khaleeji": 0.7, "Egyptian": 3.0, "Levantine": 1.0, "Maghrebi": 0.4, "Turkish": 1.5,
                    "Korean": 1.3, "English": 1.0, "French": 0.3, "Hindi": 0.8},
    "Levant & Iraq": {"Khaleeji": 1.0, "Egyptian": 1.3, "Levantine": 2.8, "Maghrebi": 0.4, "Turkish": 2.0,
                      "Korean": 1.0, "English": 1.1, "French": 0.5, "Hindi": 0.6},
    "Horn & Islands": {"Khaleeji": 1.2, "Egyptian": 1.5, "Levantine": 0.9, "Maghrebi": 0.5, "Turkish": 1.3,
                       "Korean": 0.8, "English": 1.0, "French": 1.0, "Hindi": 1.4},
}
LANG_ORIGIN = {"Khaleeji": ["SA", "AE", "KW"], "Egyptian": ["EG"], "Levantine": ["SY", "LB", "JO"],
               "Maghrebi": ["MA", "DZ", "TN"], "Turkish": ["TR"], "Korean": ["KR"], "English": ["US", "GB"],
               "French": ["FR"], "Hindi": ["IN"]}
LANG_SHARE = [("Egyptian", 0.20), ("Khaleeji", 0.14), ("Levantine", 0.13), ("Maghrebi", 0.09), ("Turkish", 0.12),
              ("Korean", 0.07), ("English", 0.17), ("French", 0.04), ("Hindi", 0.04)]
GENRES = [("Drama", 0.24), ("Comedy", 0.16), ("Action", 0.11), ("Thriller", 0.09), ("Romance", 0.10),
          ("Documentary", 0.06), ("Kids", 0.08), ("Horror", 0.04), ("Historical", 0.07), ("Reality", 0.05)]
W1 = ["Nights", "Sands", "Gate", "House", "Secrets", "Road", "Shadows", "Daughters", "Sons", "Lanterns", "Wind",
      "Letters", "Market", "Sea", "Stars", "Masks", "Promise", "Echoes", "Rain", "Garden", "Tower", "Bridge",
      "Caravan", "Palace", "Mirage", "Harbour", "Falcon", "Olive", "Desert", "River"]
W2 = ["of Tangier", "of the Old City", "of Cairo", "of Baghdad", "of Aleppo", "of the North", "of Silence",
      "of Gold", "of Yesterday", "of the Coast", "Beyond", "at Dawn", "in Winter", "of Glass", "of Honey",
      "of the Medina", "of Smoke", "of Amber", "Unspoken", "of Salt"]
AR = ["Al-Bayt", "Sirr", "Layali", "Ghurba", "Al-Dar", "Bahr", "Nour", "Watan", "Hikaya", "Rimal", "Al-Hara",
      "Zaman", "Qalb", "Sahil", "Asateer", "Bint", "Wadi", "Diwan", "Fajr", "Ward"]
EN1 = ["Iron", "Silent", "Last", "Crimson", "Broken", "Hidden", "Golden", "Lost", "Final", "Midnight", "Dark",
       "Silver", "Wild", "Cold", "Burning"]
EN2 = ["Horizon", "Signal", "Protocol", "Empire", "Frontier", "Run", "Echo", "Verdict", "Harbor", "Circuit",
       "Shadow", "Witness", "Covenant", "Orbit", "Dynasty"]


def wchoice(rng, items):
    """items: list of (value, weight)"""
    tot = sum(w for _, w in items)
    r = rng.random() * tot
    for v, w in items:
        r -= w
        if r <= 0:
            return v
    return items[-1][0]


def poisson(rng, lam):
    if lam <= 0:
        return 0
    if lam > 30:
        return max(0, int(round(rng.gauss(lam, math.sqrt(lam)))))
    l, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= rng.random()
        if p <= l:
            return k
        k += 1


def ramadan_info(d):
    r = RAMADAN.get(d.year)
    if r and r[0] <= d <= r[1]:
        return True, (d - r[0]).days + 1
    return False, None


def in_pre_ramadan_window(d):
    r = RAMADAN.get(d.year)
    return bool(r) and (r[0] - dt.timedelta(days=10)) <= d <= (r[0] + dt.timedelta(days=9))


def days_after_eid(d):
    e = EID_FITR.get(d.year)
    return (d - e).days if e and d >= e else None


def is_eid(d):
    for tab in (EID_FITR, EID_ADHA):
        e = tab.get(d.year)
        if e and 0 <= (d - e).days <= 2:
            return True
    return False


def fx_rate(cur, month_start):
    """USD -> local rate for a month (simulated)."""
    code = next((c for c, v in COUNTRIES.items() if v[2] == cur), None)
    base = COUNTRIES[code][5] if code else 1.0
    if cur == "USD":
        return 1.0
    if cur == "EGP":
        if month_start < dt.date(2024, 3, 1):
            return 30.9
        months = (month_start.year - 2024) * 12 + month_start.month - 3
        return round(47.6 + 0.12 * months + (0.8 if month_start.month in (1, 2) else 0), 4)
    if cur == "SDG":
        months = (month_start.year - 2024) * 12 + month_start.month - 1
        return round(600 * (1.035 ** months), 4)
    if cur in ("SAR", "AED", "QAR", "KWD", "BHD", "OMR", "JOD", "DJF"):
        return base  # pegged
    months = (month_start.year - 2024) * 12 + month_start.month - 1
    drift = {"DZD": 0.002, "MAD": -0.0005, "TND": 0.001, "LYD": 0.003, "MRU": 0.001, "YER": 0.012,
             "IQD": 0.0, "ILS": 0.0, "KMF": 0.0005}.get(cur, 0.0)
    wobble = math.sin(months / 3.0) * 0.006
    return round(base * (1 + drift * months + wobble), 4)


def nice_price(x):
    if x >= 1000:
        return float(round(x / 50) * 50 - 1) if x > 100 else round(x, 2)
    if x >= 100:
        return float(round(x / 5) * 5 - 1)
    if x >= 10:
        return round(round(x) - 0.01, 2)
    return round(x, 2) if x < 2 else round(round(x * 4) / 4 - 0.01, 2)


def local_price(cc, plan, d):
    """Local monthly price at date d (price book)."""
    name, region, cur, off, w, fxr, ppp = COUNTRIES[cc]
    usd = PLAN_BY_CODE[plan][2] * ppp
    if plan == "PREMIUM" and cc in GULF and d >= GULF_PREMIUM_RISE:
        usd *= 1.2
    p = nice_price(usd * fxr)
    if cc == "EG" and d >= EGP_PRICE_RISE:
        p = nice_price(p * 1.3)
    return p


class Customer:
    __slots__ = ("cid", "cc", "city", "region", "plan", "pm", "anniv", "active", "eng", "signup", "ramadan_joiner",
                 "outage_hit", "tv_hit", "device", "os", "early_adopter", "fail_pending", "churned_on", "tenure")

    def __init__(self, cid, cc, city, region, plan, pm, signup, eng, device, os_, early):
        self.cid, self.cc, self.city, self.region = cid, cc, city, region
        self.plan, self.pm, self.signup, self.eng = plan, pm, signup, eng
        self.anniv = signup.day
        self.active = True
        self.ramadan_joiner = in_pre_ramadan_window(signup)
        self.outage_hit = None
        self.tv_hit = False
        self.device, self.os, self.early_adopter = device, os_, early
        self.fail_pending = None
        self.churned_on = None
        self.tenure = 0


class ActiveSet:
    def __init__(self):
        self.ids, self.w, self.pos = [], [], {}

    def add(self, c):
        if c.cid in self.pos:
            return
        self.pos[c.cid] = len(self.ids)
        self.ids.append(c.cid)
        self.w.append(c.eng)

    def remove(self, cid):
        i = self.pos.pop(cid, None)
        if i is None:
            return
        last_id, last_w = self.ids.pop(), self.w.pop()
        if i < len(self.ids):
            self.ids[i], self.w[i] = last_id, last_w
            self.pos[last_id] = i

    def __len__(self):
        return len(self.ids)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "data", "source"))
    ap.add_argument("--scale", type=float, default=1.0)
    ap.add_argument("--seed", type=int, default=2026)
    args = ap.parse_args()
    rng = random.Random(args.seed)
    out = os.path.abspath(args.out)
    os.makedirs(out, exist_ok=True)
    t0 = time.time()
    S = args.scale

    def writer(name, header):
        f = open(os.path.join(out, name), "w", newline="", encoding="utf-8")
        w = csv.writer(f)
        w.writerow(header)
        return f, w

    # ------------------------------------------------------------------ reference files
    f, w = writer("ref_countries.csv", ["country_code", "country_name", "region", "currency", "utc_offset"])
    for cc, v in COUNTRIES.items():
        w.writerow([cc, v[0], v[1], v[2], v[3]])
    w.writerow(["FR", "France", "Europe (transit)", "EUR", 1])
    f.close()
    city_ids = {}
    f, w = writer("ref_cities.csv", ["city_id", "city_name", "country_code", "latitude", "longitude"])
    for i, (cc, city, lat, lon, _) in enumerate(CITIES, start=1):
        city_ids[city] = i
        w.writerow([i, city, cc, lat, lon])
    w.writerow([len(CITIES) + 1, "Paris", "FR", 48.86, 2.35])
    city_ids["Paris"] = len(CITIES) + 1
    f.close()
    f, w = writer("ref_plans.csv", ["plan_code", "plan_name", "base_price_usd", "max_quality", "screens", "tier_rank",
                                    "launch_date"])
    for p in PLANS:
        w.writerow([p[0], p[1], p[2], p[3], p[4], p[5], p[6].isoformat()])
    f.close()
    f, w = writer("ref_prices.csv", ["country_code", "plan_code", "valid_from", "local_price", "currency"])
    for cc in COUNTRIES:
        for p in PLANS:
            if p[0] == "MOBILE" and cc in GULF:
                continue
            points = [PRE_START]
            if cc == "EG":
                points.append(EGP_PRICE_RISE)
            if cc in GULF and p[0] == "PREMIUM":
                points.append(GULF_PREMIUM_RISE)
            for d in points:
                start = max(d, p[6])
                w.writerow([cc, p[0], start.isoformat(), local_price(cc, p[0], start), COUNTRIES[cc][2]])
    f.close()
    f, w = writer("ref_fx_rates.csv", ["currency", "month", "usd_to_local"])
    curs = sorted({v[2] for v in COUNTRIES.values()})
    m = dt.date(2023, 1, 1)
    while m <= END:
        for cur in curs:
            w.writerow([cur, m.isoformat(), fx_rate(cur, m)])
        m = (m.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
    f.close()
    f, w = writer("ref_payment_methods.csv", ["method_code", "method_name", "method_family"])
    for p in PAYMENT_METHODS:
        w.writerow(p)
    f.close()
    f, w = writer("ref_error_codes.csv", ["error_code", "category", "severity", "description"])
    for e in ERROR_CODES:
        w.writerow(e)
    f.close()
    f, w = writer("ref_servers.csv", ["server_id", "city_name", "country_code", "provider", "capacity_gbps"])
    for s in SERVERS:
        w.writerow(s)
    f.close()

    # ------------------------------------------------------------------ content catalogue
    content = []  # dicts
    used_titles = set()

    def title_for(lang):
        for _ in range(50):
            if lang in ("English",):
                t = f"{rng.choice(EN1)} {rng.choice(EN2)}"
            elif lang in ("Egyptian", "Khaleeji", "Levantine", "Maghrebi") and rng.random() < 0.45:
                t = f"{rng.choice(AR)} {rng.choice(AR)}" if rng.random() < 0.4 else rng.choice(AR) + " " + str(rng.choice(W1))
            else:
                t = f"{rng.choice(W1)} {rng.choice(W2)}"
            if rng.random() < 0.15:
                t += f" {rng.choice(['II', 'III', 'Returns', 'Reborn'])}"
            if t not in used_titles:
                used_titles.add(t)
                return t
        t = f"{rng.choice(W1)} {rng.randint(100, 999)}"
        used_titles.add(t)
        return t

    cid_seq = 5000
    n_regular = int(1150)
    for i in range(n_regular):
        lang = wchoice(rng, LANG_SHARE)
        is_series = rng.random() < (0.55 if lang in ("Turkish", "Korean") else 0.38)
        genre = wchoice(rng, GENRES)
        origin = rng.choice(LANG_ORIGIN[lang])
        added = PRE_START + dt.timedelta(days=rng.randint(-200, (END - PRE_START).days - 30))
        added = max(added, dt.date(2022, 6, 1))
        rel = min(added.year, rng.choice([added.year, added.year - 1, added.year - 2, added.year - rng.randint(3, 25)]))
        original = rng.random() < 0.06 and lang in ("Egyptian", "Khaleeji", "Levantine", "Maghrebi")
        cost = (rng.uniform(250_000, 1_400_000) if original else
                (rng.uniform(15_000, 120_000) if is_series else rng.uniform(4_000, 60_000)))
        content.append(dict(content_id=cid_seq, title=title_for(lang), type="Series" if is_series else "Movie",
                            genre=genre, language=lang, origin=origin, release_year=rel, original=original,
                            ramadan_year="", episodes=rng.randint(8, 40) if is_series else 1,
                            minutes=rng.randint(30, 55) if is_series else rng.randint(82, 150),
                            cost=round(cost, -2), added=added, pop=rng.paretovariate(1.25), zombie=False))
        cid_seq += 1
    # Ramadan series: 28 per year + flagship Sahra Original
    for year in (2023, 2024, 2025, 2026):
        r0 = RAMADAN[year][0]
        for k in range(28):
            lang = wchoice(rng, [("Egyptian", 0.40), ("Khaleeji", 0.28), ("Levantine", 0.22), ("Maghrebi", 0.10)])
            content.append(dict(content_id=cid_seq, title=title_for(lang), type="Series",
                                genre=wchoice(rng, [("Drama", 0.55), ("Comedy", 0.25), ("Historical", 0.12),
                                                    ("Thriller", 0.08)]),
                                language=lang, origin=rng.choice(LANG_ORIGIN[lang]), release_year=year,
                                original=rng.random() < 0.15, ramadan_year=year, episodes=30,
                                minutes=rng.randint(38, 48), cost=round(rng.uniform(180_000, 850_000), -2),
                                added=r0, pop=rng.paretovariate(1.1) * 3, zombie=False))
            cid_seq += 1
        if year in FLAGSHIP:
            content.append(dict(content_id=cid_seq, title=FLAGSHIP[year], type="Series", genre="Drama",
                                language="Egyptian" if year == 2025 else "Khaleeji", origin="EG" if year == 2025 else "SA",
                                release_year=year, original=True, ramadan_year=year, episodes=30, minutes=45,
                                cost=round(rng.uniform(2_200_000, 3_400_000), -3), added=r0, pop=60.0, zombie=False))
            cid_seq += 1
    # Zombie titles: expensive licensed premium movies nobody watches
    for k in range(25):
        content.append(dict(content_id=cid_seq, title=title_for("English"), type="Movie",
                            genre=rng.choice(["Action", "Thriller", "Drama"]), language="English", origin="US",
                            release_year=rng.choice([2023, 2024]), original=False, ramadan_year="", episodes=1,
                            minutes=rng.randint(110, 160), cost=round(rng.uniform(150_000, 420_000), -3),
                            added=dt.date(2025, 1, 1) + dt.timedelta(days=rng.randint(0, 40)), pop=0.004, zombie=True))
        cid_seq += 1
    f, w = writer("content_catalog.csv", ["content_id", "title", "content_type", "genre", "original_language",
                                          "origin_country", "release_year", "is_sahra_original", "ramadan_year",
                                          "total_episodes", "episode_minutes", "license_cost_usd", "available_from"])
    for c in content:
        w.writerow([c["content_id"], c["title"], c["type"], c["genre"], c["language"], c["origin"], c["release_year"],
                    "Y" if c["original"] else "N", c["ramadan_year"], c["episodes"], c["minutes"], int(c["cost"]),
                    c["added"].isoformat()])
    f.close()
    content_by_id = {c["content_id"]: c for c in content}
    flagship_id = {c["ramadan_year"]: c["content_id"] for c in content if c["title"] in FLAGSHIP.values()}

    regions = sorted(set(v[1] for v in COUNTRIES.values()))
    pool_cache = {}

    def content_pool(region, d):
        """Weighted pool of non-current-Ramadan titles available on date d (cached per region/month)."""
        key = (region, d.year, d.month)
        if key in pool_cache:
            return pool_cache[key]
        ids, cum, tot = [], [], 0.0
        for c in content:
            if c["added"] > d:
                continue
            if c["ramadan_year"] != "" and c["ramadan_year"] == d.year and ramadan_info(d)[0]:
                continue
            wgt = c["pop"] * TASTE[region][c["language"]]
            if c["ramadan_year"] != "":
                age_years = d.year - c["ramadan_year"]
                wgt *= 0.6 / (1 + age_years)
            else:
                age = (d - c["added"]).days
                wgt *= 1.8 if age < 60 else (1.0 if age < 365 else 0.6)
            tot += wgt
            ids.append(c["content_id"])
            cum.append(tot)
        pool_cache[key] = (ids, cum, tot)
        return pool_cache[key]

    ram_pool_cache = {}

    def ramadan_pool(region, year):
        key = (region, year)
        if key not in ram_pool_cache:
            ids, cum, tot = [], [], 0.0
            for c in content:
                if c["ramadan_year"] == year:
                    tot += c["pop"] * TASTE[region][c["language"]]
                    ids.append(c["content_id"])
                    cum.append(tot)
            ram_pool_cache[key] = (ids, cum, tot)
        return ram_pool_cache[key]

    import bisect

    def pick(pool):
        ids, cum, tot = pool
        return ids[bisect.bisect_left(cum, rng.random() * tot)]

    # ------------------------------------------------------------------ incidents
    incidents = []  # dicts
    inc_by_server = defaultdict(list)
    big = dict(incident_id="INC-2025-0327", server=OUTAGE_SERVER, start=OUTAGE_START, detect=OUTAGE_DETECT,
               end=OUTAGE_END, category="CDN", severity="SEV1", error="CDN-503", rate=0.66,
               cause="Edge cache saturation during Bab Al-Layl finale; autoscaling capped at 60 Gbps")
    incidents.append(big)
    total_hours = (END - START).days * 24 + 24
    causes = [("CDN", "CDN-503", "Edge node disk failure"), ("CDN", "CDN-503", "Origin shield misconfiguration"),
              ("Network", "NET-2002", "Upstream transit packet loss"), ("Network", "NET-2002", "BGP route flap"),
              ("DRM", "DRM-3001", "Licence server certificate expired"), ("Playback", "PLAY-1001", "Bad encoder ladder push"),
              ("Auth", "AUTH-401", "Token service latency")]
    for k in range(66):
        srv = rng.choice(SERVERS)[0]
        st = dt.datetime.combine(START, dt.time()) + dt.timedelta(hours=rng.randint(0, total_hours - 6),
                                                                    minutes=rng.randint(0, 59))
        cat, err, cause = rng.choice(causes)
        sev = wchoice(rng, [("SEV2", 0.3), ("SEV3", 0.7)])
        dur = rng.randint(20, 150) if sev == "SEV2" else rng.randint(10, 70)
        detect = st + dt.timedelta(minutes=rng.randint(2, 25))
        incidents.append(dict(incident_id=f"INC-{st:%Y-%m%d}-{k:02d}", server=srv, start=st, detect=detect,
                              end=st + dt.timedelta(minutes=dur), category=cat, severity=sev, error=err,
                              rate=rng.uniform(0.08, 0.30) if sev == "SEV2" else rng.uniform(0.03, 0.12), cause=cause))
    for inc in incidents:
        inc_by_server[inc["server"]].append(inc)

    def incident_at(server, ts):
        for inc in inc_by_server.get(server, ()):
            if inc["start"] <= ts < inc["end"]:
                return inc
        return None

    # ------------------------------------------------------------------ customers & simulation
    cust = {}
    active = ActiveSet()
    by_anniv = defaultdict(set)
    churned_pool = []
    cid_counter = [100000]
    cities_by_cc = defaultdict(list)
    for cc, city, lat, lon, cw in CITIES:
        cities_by_cc[cc].append((city, cw))
    channels = [("Organic", 0.28), ("Social ads", 0.24), ("Influencer", 0.12), ("Telco bundle", 0.12),
                ("Referral", 0.10), ("Search", 0.14)]

    fcu, wcu = writer("customers.csv", ["customer_id", "signup_date", "gender", "birth_year", "country", "city",
                                        "acquisition_channel"])
    fev, wev = writer("subscription_events.csv", ["event_id", "customer_id", "event_ts", "event_type", "plan_code",
                                                  "cancel_type", "city_id", "reason"])
    fpa, wpa = writer("payments.csv", ["payment_id", "customer_id", "payment_ts", "plan_code", "method_code",
                                       "amount_local", "currency", "status", "failure_reason", "attempt_no",
                                       "is_renewal"])
    fpl, wpl = writer("playback_sessions.csv", ["session_id", "customer_id", "content_id", "episode_no",
                                                "start_ts_utc", "device_type", "os", "app_version", "server_id",
                                                "watch_seconds", "startup_ms", "rebuffer_count", "rebuffer_seconds",
                                                "avg_bitrate_kbps", "error_code"])
    ev_seq, pay_seq, ses_seq = [1], [1], [1]
    stats = defaultdict(int)

    def event(c, ts, etype, plan="", ctype="", city_id="", reason=""):
        wev.writerow([ev_seq[0], c.cid, ts.strftime("%Y-%m-%d %H:%M:%S"), etype, plan, ctype, city_id, reason])
        ev_seq[0] += 1
        stats["events"] += 1

    def rand_ts(d, lo=8, hi=23):
        return dt.datetime.combine(d, dt.time(rng.randint(lo, hi), rng.randint(0, 59), rng.randint(0, 59)))

    def country_weights(d):
        ws = []
        for cc, v in COUNTRIES.items():
            wgt = v[4]
            if d >= MOBILE_LAUNCH and cc in ("DZ", "IQ"):
                wgt *= 1.9
            elif d >= MOBILE_LAUNCH and cc in ("EG", "MA"):
                wgt *= 1.2
            if cc == "DZ" and DZ_CARRIER_BUG[0] <= d <= DZ_CARRIER_BUG[1]:
                wgt *= 0.95
            ws.append((cc, wgt))
        return ws

    def choose_plan(cc, d):
        region = COUNTRIES[cc][1]
        if region == "Arabian Peninsula":
            mix = [("BASIC", 0.2), ("STANDARD", 0.45), ("PREMIUM", 0.35)]
            if d >= GULF_PREMIUM_RISE:
                mix = [("BASIC", 0.22), ("STANDARD", 0.5), ("PREMIUM", 0.28)]
        elif d >= MOBILE_LAUNCH:
            mix = [("MOBILE", 0.36), ("BASIC", 0.30), ("STANDARD", 0.26), ("PREMIUM", 0.08)]
        else:
            mix = [("BASIC", 0.47), ("STANDARD", 0.39), ("PREMIUM", 0.14)]
        return wchoice(rng, mix)

    def new_customer(d, initial=False):
        cid_counter[0] += 1
        cc = wchoice(rng, country_weights(d))
        city = wchoice(rng, cities_by_cc[cc])
        region = COUNTRIES[cc][1]
        plan = choose_plan(cc, d)
        pm = wchoice(rng, list(zip([p[0] for p in PAYMENT_METHODS], PM_MIX[region])))
        dev = wchoice(rng, list(zip(DEVICES, DEVICE_MIX[region])))
        if plan == "MOBILE":
            dev = "Mobile"
        os_ = wchoice(rng, DEVICE_OS[dev])
        eng = min(6.0, rng.lognormvariate(0, 0.75))
        c = Customer(cid_counter[0], cc, city, region, plan, pm, d, eng, dev, os_, rng.random() < 0.85)
        cust[c.cid] = c
        g = "F" if rng.random() < 0.47 else "M"
        by = rng.randint(1958, 2007) if rng.random() < 0.3 else rng.randint(1985, 2006)
        country_txt = rng.choice(COUNTRY_SPELLINGS[cc]) if cc in COUNTRY_SPELLINGS and rng.random() < 0.35 else COUNTRIES[cc][0]
        city_txt = city
        r = rng.random()
        if r < 0.03:
            city_txt = city.upper()
        elif r < 0.06:
            city_txt = f" {city} "
        elif r < 0.08:
            city_txt = city.lower()
        wcu.writerow([c.cid, d.isoformat(), g, by, country_txt, city_txt, wchoice(rng, channels)])
        stats["customers"] += 1
        event(c, rand_ts(d), "START", plan)
        if not initial:
            charge(c, d, attempt=1, renewal=False)
        activate(c)
        return c

    def activate(c):
        c.active = True
        active.add(c)
        by_anniv[min(c.anniv, 28)].add(c.cid)

    def deactivate(c, d):
        c.active = False
        c.churned_on = d
        active.remove(c.cid)
        by_anniv[min(c.anniv, 28)].discard(c.cid)
        churned_pool.append(c.cid)

    def fail_prob(c, d, attempt):
        p = PM_FAIL[c.pm]
        if c.cc == "DZ" and c.pm == "CARRIER" and DZ_CARRIER_BUG[0] <= d <= DZ_CARRIER_BUG[1]:
            p = 0.38 if attempt == 1 else 0.62
        elif attempt > 1:
            p *= 3.5
        return min(p, 0.9)

    def charge(c, d, attempt, renewal):
        ts = rand_ts(d, 0, 23)
        price = local_price(c.cc, c.plan, d)
        cur = COUNTRIES[c.cc][2]
        failed = rng.random() < fail_prob(c, d, attempt)
        reason = ""
        if failed:
            if c.cc == "DZ" and c.pm == "CARRIER" and DZ_CARRIER_BUG[0] <= d <= DZ_CARRIER_BUG[1]:
                reason = "carrier_timeout" if rng.random() < 0.85 else "insufficient_credit"
            else:
                reason = rng.choice(FAIL_REASONS[c.pm])
        amt = f"{price:.2f}"
        if rng.random() < 0.01:
            amt = amt.replace(".", ",")  # dirty decimal comma
        wpa.writerow([pay_seq[0], c.cid, ts.strftime("%Y-%m-%d %H:%M:%S"), c.plan, c.pm, amt, cur,
                      "FAILED" if failed else "SUCCESS", reason, attempt, "Y" if renewal else "N"])
        pay_seq[0] += 1
        stats["payments"] += 1
        return not failed

    # initial base: customers who signed up in 2023
    n_initial = int(9000 * S)
    for k in range(n_initial):
        d = PRE_START + dt.timedelta(days=int((364) * (rng.random() ** 0.7)))
        c = new_customer(d, initial=True)
        c.tenure = (START - d).days // 30
        if rng.random() < 0.0:
            pass
    # cohort of 2023 churn already happened implicitly; keep as base

    hour_idx_base = dt.datetime.combine(START, dt.time())
    server_load = defaultdict(int)       # (server, hour_index) -> sessions
    server_err = defaultdict(int)
    outage_customers = set()

    day = START
    total_days = (END - START).days + 1
    while day <= END:
        is_ram, ram_day = ramadan_info(day)
        pre = in_pre_ramadan_window(day)
        dae = days_after_eid(day)
        eid = is_eid(day)
        progress = (day - START).days / total_days
        # ---- sign-ups
        base = (22 + 40 * progress) * S
        mult = 3.4 if pre else 1.0
        if is_ram and ram_day and ram_day > 10:
            mult = 1.3
        if eid:
            mult *= 0.6
        if day.weekday() in (3, 4):   # Thu/Fri
            mult *= 1.15
        for _ in range(poisson(rng, base * mult)):
            new_customer(day)
        # ---- reactivations (win-back before Ramadan)
        if pre and churned_pool:
            for _ in range(poisson(rng, len(churned_pool) * 0.004)):
                i = rng.randrange(len(churned_pool))
                cid = churned_pool[i]
                churned_pool[i] = churned_pool[-1]
                churned_pool.pop()
                c = cust[cid]
                if c.active:
                    continue
                c.plan = choose_plan(c.cc, day)
                if c.plan == "MOBILE":
                    c.device, c.os = "Mobile", wchoice(rng, DEVICE_OS["Mobile"])
                c.anniv = day.day
                c.ramadan_joiner = True
                event(c, rand_ts(day), "REACTIVATE", c.plan)
                if charge(c, day, 1, False):
                    activate(c)
                    stats["reactivations"] += 1
        # ---- moves (SCD2 source)
        for _ in range(poisson(rng, len(active) * 0.00006)):
            cid = active.ids[rng.randrange(len(active))]
            c = cust[cid]
            if rng.random() < 0.8:
                nc = c.cc
            else:
                nc = wchoice(rng, [(k, v[4]) for k, v in COUNTRIES.items()])
            ncity = wchoice(rng, cities_by_cc[nc])
            if ncity == c.city:
                continue
            c.cc, c.city, c.region = nc, ncity, COUNTRIES[nc][1]
            event(c, rand_ts(day), "MOVE", c.plan, "", city_ids[ncity], "relocation")
            stats["moves"] += 1
        # ---- renewals (monthly anniversary) and retries
        last_dom = ((day.replace(day=28) + dt.timedelta(days=4)).replace(day=1) - dt.timedelta(days=1)).day
        due_days = [day.day] if day.day < 28 else ([28] if day.day == last_dom else [])
        due = []
        for dd in due_days:
            due.extend(by_anniv[dd])
        for cid in due:
            c = cust[cid]
            if not c.active or c.signup == day:
                continue
            c.tenure += 1
            p = 0.05 * (1.6 if c.tenure <= 1 else (0.75 if c.tenure > 12 else 1.0))
            if dae is not None and dae <= 25:
                p += 0.30 if c.ramadan_joiner and c.tenure <= 2 else 0.04
            if c.outage_hit and 0 <= (day - c.outage_hit).days <= 60:
                p += 0.28
            if c.tv_hit and dt.date(2025, 9, 20) <= day <= dt.date(2026, 2, 20):
                p += 0.05
            if c.cc in GULF and c.plan == "PREMIUM" and GULF_PREMIUM_RISE <= day < GULF_PREMIUM_RISE + dt.timedelta(days=45):
                if rng.random() < 0.22:
                    c.plan = "STANDARD"
                    event(c, rand_ts(day), "DOWNGRADE", c.plan, "", "", "price_increase")
                p += 0.015
            if rng.random() < p:
                reason = rng.choice(["too_expensive", "nothing_to_watch", "finished_show", "technical_issues",
                                     "switching_service"])
                if dae is not None and dae <= 25 and c.ramadan_joiner:
                    reason = "finished_show"
                if c.outage_hit and (day - c.outage_hit).days <= 60:
                    reason = "technical_issues"
                event(c, rand_ts(day), "CANCEL", c.plan, "VOLUNTARY", "", reason)
                deactivate(c, day)
                stats["vol_churn"] += 1
                continue
            r = rng.random()
            if r < 0.018 and c.plan != "PREMIUM" and not (c.plan == "MOBILE"):
                order = ["BASIC", "STANDARD", "PREMIUM"]
                c.plan = order[order.index(c.plan) + 1]
                event(c, rand_ts(day), "UPGRADE", c.plan)
            elif r < 0.03 and c.plan in ("STANDARD", "PREMIUM"):
                order = ["BASIC", "STANDARD", "PREMIUM"]
                c.plan = order[order.index(c.plan) - 1]
                event(c, rand_ts(day), "DOWNGRADE", c.plan, "", "", "save_money")
            if not charge(c, day, 1, True):
                c.fail_pending = day + dt.timedelta(days=3)
                retry_due[c.fail_pending].append(cid)
        # ---- viewing
        lam = 0.068 * (1.25 if day.weekday() in (4, 5) else 1.0) * (2.2 if is_ram else 1.0) * \
            (0.7 if eid else 1.0) * (1.08 if day.month in (7, 8) else 1.0)
        n_sessions = poisson(rng, sum(active.w) / max(1, len(active)) * len(active) * lam) if len(active) else 0
        if n_sessions:
            chosen = rng.choices(active.ids, weights=active.w, k=n_sessions)
        else:
            chosen = []
        is_finale = day == dt.date(2025, 3, 27)
        if is_finale:  # everyone in Egypt tunes in for the Bab Al-Layl finale
            chosen += [cid for cid in active.ids if cust[cid].cc == "EG" and rng.random() < 0.45]
        for cid in chosen:
            c = cust[cid]
            if is_finale and c.cc == "EG" and rng.random() < 0.8:
                local_h = rng.choice([21, 21, 22, 22, 23])
            else:
                local_h = rng.choices(range(24), weights=HOUR_RAMADAN if is_ram else HOUR_NORMAL)[0]
            off = COUNTRIES[c.cc][3]
            start_local = dt.datetime.combine(day, dt.time(local_h, rng.randint(0, 59), rng.randint(0, 59)))
            start_utc = start_local - dt.timedelta(hours=off)
            # content
            if is_ram and rng.random() < 0.58:
                cont = pick(ramadan_pool(c.region, day.year))
            else:
                cont = pick(content_pool(c.region, day))
            if is_finale and c.cc == "EG" and rng.random() < 0.75:
                cont = flagship_id[2025]
            ct = content_by_id[cont]
            chain = 1
            if ct["type"] == "Series" and rng.random() < (0.38 if is_ram else 0.27):
                chain = rng.randint(2, 4)
            if ct["ramadan_year"] == day.year and is_ram:
                ep0 = max(1, min(30, ram_day - rng.choice([0, 0, 0, 1, 2])))
            else:
                ep0 = rng.randint(1, ct["episodes"])
            device, os_ = c.device, c.os
            if rng.random() < 0.18:
                device = wchoice(rng, list(zip(DEVICES, DEVICE_MIX[c.region])))
                os_ = wchoice(rng, DEVICE_OS[device])
            ver = APP_VERSIONS[0][0]
            for v, vd in APP_VERSIONS:
                if day >= vd + dt.timedelta(days=0 if c.early_adopter else 21):
                    ver = v
            if device in ("Web",):
                ver = "web"
            srv = wchoice(rng, SERVER_FOR_COUNTRY[c.cc])
            ts = start_utc
            for k in range(chain):
                ep = min(ct["episodes"], ep0 + k)
                length = ct["minutes"] * 60
                startup = rng.lognormvariate(math.log(1100), 0.35)
                startup *= 1.2 if device == "Smart TV" else 1.0
                startup *= {"Horn & Islands": 1.8, "Levant & Iraq": 1.2, "Nile Valley": 1.15}.get(c.region, 1.0)
                bug = device == "Smart TV" and os_ == "Android TV" and ver == "5.2"
                if bug:
                    startup *= 3.4
                    c.tv_hit = True
                reb_lam = 0.25 * (1.6 if c.region in ("Horn & Islands", "Levant & Iraq") else 1.0) * (1.3 if is_ram else 1.0)
                err = None
                inc = incident_at(srv, ts)
                if inc and rng.random() < inc["rate"]:
                    err = inc["error"]
                    if inc is big:
                        outage_customers.add(c.cid)
                        c.outage_hit = day
                        reb_lam = 6.0
                        startup *= 4
                elif bug and rng.random() < 0.035:
                    err = "APP-ANR"
                elif rng.random() < 0.006:
                    err = rng.choice(BASE_ERRORS)
                if inc is big and err is None:
                    reb_lam = 3.0
                    startup *= 2.5
                    if rng.random() < 0.5:
                        outage_customers.add(c.cid)
                        c.outage_hit = day
                reb = poisson(rng, reb_lam)
                reb_sec = round(sum(rng.expovariate(1 / 4.0) for _ in range(reb)), 1)
                cap = {"MOBILE": 1200, "BASIC": 2600, "STANDARD": 4800, "PREMIUM": 9500}[c.plan]
                if device == "Mobile":
                    cap = min(cap, 3200)
                bitrate = int(cap * rng.uniform(0.72, 1.0) * (0.75 if reb > 2 else 1.0))
                if err:
                    watch = int(length * rng.uniform(0.0, 0.15))
                    bitrate = int(bitrate * 0.5)
                else:
                    pc = 0.6 + (0.15 if ct["ramadan_year"] != "" else 0) - (0.17 if bug else 0) - (0.12 if reb > 2 else 0)
                    pc += 0.08 if ct["type"] == "Series" and chain > 1 else 0
                    watch = int(length * rng.uniform(0.93, 1.0)) if rng.random() < pc else int(length * rng.uniform(0.04, 0.88))
                sid = ses_seq[0]
                ses_seq[0] += 1
                row = [sid, c.cid, cont, ep if ct["type"] == "Series" else "", ts.strftime("%Y-%m-%d %H:%M:%S"),
                       device, os_, ver, srv, watch, int(startup), reb, reb_sec, bitrate, err or ""]
                # dirty data
                r = rng.random()
                if r < 0.003:
                    wpl.writerow(row)          # exact duplicate
                    stats["dup_rows"] += 1
                elif r < 0.004:
                    row[9] = rng.choice([-abs(watch) - 1, 86400 * 3])  # impossible duration
                    stats["bad_duration"] += 1
                elif r < 0.0045:
                    row[2] = 999999            # orphan content id
                    stats["orphans"] += 1
                wpl.writerow(row)
                stats["sessions"] += 1
                hi = int((ts - hour_idx_base).total_seconds() // 3600)
                server_load[(srv, hi)] += 1
                if err:
                    server_err[(srv, hi)] += 1
                ts = ts + dt.timedelta(seconds=watch + rng.randint(20, 120))
                if err:
                    break
        # ---- payment retries (3 days after a failed renewal)
        for cid in retry_due.pop(day, []):
            c = cust[cid]
            if not c.active:
                continue
            if charge(c, day, 2, True):
                c.fail_pending = None
            else:
                event(c, rand_ts(day), "CANCEL", c.plan, "INVOLUNTARY", "", "payment_failed")
                deactivate(c, day)
                stats["invol_churn"] += 1
        if day.day == 1:
            print(f"  {day}  active={len(active):>6}  sessions={stats['sessions']:>9}  payments={stats['payments']:>8}"
                  f"  t={time.time() - t0:5.0f}s", flush=True)
        day += dt.timedelta(days=1)

    fcu.close(); fev.close(); fpa.close(); fpl.close()

    # ------------------------------------------------------------------ server metrics (hourly) + incidents
    f, w = writer("server_metrics.csv", ["metric_hour_utc", "server_id", "requests", "errors_5xx", "p95_latency_ms",
                                         "cpu_pct", "egress_gb", "down_minutes"])
    cap = {s[0]: s[4] for s in SERVERS}
    for hi in range(total_hours):
        ts = hour_idx_base + dt.timedelta(hours=hi)
        for s in SERVERS:
            srv = s[0]
            load = server_load.get((srv, hi), 0)
            req = int(load * rng.uniform(160, 220) / max(S, 0.05) * S + rng.randint(200, 900))
            err = int(req * rng.uniform(0.0008, 0.0025)) + server_err.get((srv, hi), 0) * rng.randint(40, 90)
            util = min(0.99, (load / max(S, 0.05)) * 0.9 / cap[srv] / 6 + rng.uniform(0.05, 0.12))
            down = 0
            lat = int(rng.uniform(70, 110) * (1 + 2.5 * util ** 3))
            for inc in inc_by_server.get(srv, ()):
                hs, he = ts, ts + dt.timedelta(hours=1)
                ov = (min(he, inc["end"]) - max(hs, inc["start"])).total_seconds() / 60
                if ov > 0:
                    lat = int(lat * (1 + inc["rate"] * 6))
                    err += int(req * inc["rate"] * ov / 60)
                    if inc["severity"] == "SEV1":
                        down = int(ov * 0.55)
                        util = 0.99
            w.writerow([ts.strftime("%Y-%m-%d %H:00:00"), srv, req, err, lat, round(util * 100, 1),
                        round(req * rng.uniform(0.9, 1.3) / 1000, 2), down])
            stats["server_metrics"] += 1
    f.close()
    f, w = writer("incidents.csv", ["incident_id", "server_id", "started_at_utc", "detected_at_utc", "resolved_at_utc",
                                    "category", "severity", "error_code", "root_cause"])
    for inc in sorted(incidents, key=lambda x: x["start"]):
        w.writerow([inc["incident_id"], inc["server"], inc["start"].strftime("%Y-%m-%d %H:%M:%S"),
                    inc["detect"].strftime("%Y-%m-%d %H:%M:%S"), inc["end"].strftime("%Y-%m-%d %H:%M:%S"),
                    inc["category"], inc["severity"], inc["error"], inc["cause"]])
    f.close()

    print("\nDone in %.0fs -> %s" % (time.time() - t0, out))
    for k in sorted(stats):
        print(f"  {k:<16}{stats[k]:>10,}")
    print(f"  outage_customers{len(outage_customers):>10,}")


retry_due = defaultdict(list)

if __name__ == "__main__":
    main()
