"""Delayed index quotes from the Yahoo Finance public chart feed."""

import json
import math
from datetime import datetime, timedelta, timezone
from urllib.parse import quote
from zoneinfo import ZoneInfo

INDICES = {
    "^GSPC": ("S&P 500", "United States"),
    "^IXIC": ("NASDAQ Composite", "United States"),
    "^FTSE": ("FTSE 100", "United Kingdom"),
    "^GDAXI": ("DAX", "Germany"),
    "^N225": ("Nikkei 225", "Japan"),
    "^HSI": ("Hang Seng", "Hong Kong"),
    "^NSEI": ("NIFTY 50", "India"),
}


def fetch_quote(download, symbol):
    raw = download(f"https://query2.finance.yahoo.com/v8/finance/chart/{quote(symbol)}",
                   {"range": "10d", "interval": "1d"})
    result = json.loads(raw)["chart"]["result"][0]
    meta = result["meta"]
    if meta["symbol"] != symbol or meta["instrumentType"] != "INDEX":
        raise ValueError("Unexpected index identity")
    value = float(meta["regularMarketPrice"])
    instant = datetime.fromtimestamp(meta["regularMarketTime"], timezone.utc)
    zone = ZoneInfo(meta["exchangeTimezoneName"])
    session = instant.astimezone(zone).date()
    closes = result["indicators"]["quote"][0]["close"]
    eligible = [
        (stamp, close) for stamp, close in zip(result["timestamp"], closes)
        if close is not None and math.isfinite(close) and close > 0
        and datetime.fromtimestamp(stamp, zone).date() < session
    ]
    if not eligible or not math.isfinite(value) or value <= 0:
        raise ValueError("Missing current quote or previous close")
    previous = max(eligible)[1]
    return {"value": value, "change_pct": (value / previous - 1) * 100,
            "quoted_at": instant.isoformat()}


def ticker_view(snapshot):
    sources = snapshot.get("sources", {})
    now = datetime.now(timezone.utc)
    entries = []
    for symbol, (name, market) in INDICES.items():
        source = sources.get(symbol, {})
        rows = source.get("rows") or []
        refreshed_at = source.get("updated_at")
        recent = bool(refreshed_at and now - datetime.fromisoformat(refreshed_at) <= timedelta(minutes=35))
        status = "unavailable"
        if rows:
            quote_age = now - datetime.fromisoformat(rows[0]["quoted_at"])
            status = "delayed" if source.get("status") == "ok" and recent and quote_age <= timedelta(days=7) else "stale"
        entries.append({"symbol": symbol, "name": name, "market": market,
                        "source_url": f"https://finance.yahoo.com/quote/{quote(symbol)}/",
                        "status": status, "last_success_at": refreshed_at,
                        **(rows[0] if rows else {"value": None, "change_pct": None, "quoted_at": None})})
    return {"entries": entries, "last_success_at": max(
        (row["last_success_at"] for row in entries if row["last_success_at"]), default=None)}
