"""Transparent feed-based geopolitical direction indicator."""

import re
from collections import defaultdict
from functools import lru_cache

from backend.research.countries import COUNTRIES, country_matches
from backend.research.world_intelligence import article_date

POSITIVE = re.compile(r"\b(?:ceasefire agreed|peace deal|peace agreement|de.escalation|sanctions? lifted|recovery|growth accelerates|trade deal|aid agreement|restores ties|resumes talks)\b", re.I)
NEGATIVE = re.compile(r"\b(?:war|invasion|airstrikes?|missile attack|fatal|massacre|default|recession|coup|riot|unrest|sanctions?|escalation|displacement|crisis)\b", re.I)
SEVERE = re.compile(r"\b(?:invasion|massacre|coup|wartime|missile attack)\b", re.I)
RELIABILITY = {"BBC World": .85, "Al Jazeera": .8, "France 24": .8, "DW": .8}


@lru_cache(maxsize=2)
def score_snapshot(refreshed, rows):
    instant = article_date(refreshed)
    results = defaultdict(dict)
    for title, excerpt, publisher, published, regions in rows:
        article = {"title": title, "excerpt": excerpt, "regions": regions}
        text = f"{title} {excerpt}"
        positive, negative = bool(POSITIVE.search(text)), bool(NEGATIVE.search(text))
        if re.search(r"\bsanctions? lifted\b", text, re.I):
            negative = bool(NEGATIVE.search(re.sub(r"\bsanctions? lifted\b", "", text, flags=re.I)))
        direction = (1.0 if positive else 0) - ((1.0 if SEVERE.search(text) else .7) if negative else 0)
        age = max(0, (instant - article_date(published)).total_seconds() / 86400)
        weight = RELIABILITY.get(publisher, .55) * 0.5 ** (age / 3)
        identity = re.sub(r"\W+", " ", title.casefold())
        for code, country in COUNTRIES.items():
            if country_matches(article, country):
                results[code].setdefault(identity, (direction, weight))
    return {code: {"score": round(100 * sum(direction * weight for direction, weight in items.values())
                                         / (sum(weight for _, weight in items.values()) + .7), 1),
                   "sources": len(items)} for code, items in results.items()}


def heatmap(snapshot):
    if not snapshot.get("refreshed_at"):
        return {"updated_at": None, "countries": {}}
    rows = tuple((a["title"], a.get("excerpt") or "", a["publisher"], a["published_at"], tuple(a.get("regions", [])))
                 for event in snapshot.get("events", []) for a in event["articles"])
    return {"updated_at": snapshot["refreshed_at"], "countries": score_snapshot(snapshot["refreshed_at"], rows)}
