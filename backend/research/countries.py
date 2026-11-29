"""Country classification and evidence retrieval for the public intelligence views."""

import json
import re
import unicodedata
from datetime import timedelta
from pathlib import Path

from fastapi import HTTPException

from backend.intelmap.inputs import signal_input
from backend.intelmap.models import Article, now
from backend.models.database import CountryModel, ExternalSignalModel
from backend.research.world_intelligence import article_date, read_record

COUNTRIES = json.loads((Path(__file__).resolve().parents[2] / "data" / "countries.json").read_text(encoding="utf-8"))
CATEGORIES = {
    "Business and Economics": r"econom\w*|trade|markets?|finance|tariffs?|invest\w*|business|central bank|energy",
    "Politics": r"elect\w*|parliament|politic\w*|legislat\w*|government|president|prime minister",
    "Defence and Security": r"defen[cs]e|security|conflict|militar\w*|attack\w*|ceasefire|troops?|armed",
    "International Affairs": r"diploma\w*|foreign affairs|treaty|sanctions?|bilateral|summit|international|united nations",
    "Culture and Society": r"culture|society|social|health|education|migration|protests?|art|sport\w*",
    "AI and Technology": r"ai|artificial intelligence|technolog\w*|semiconductors?|digital|software|chips?|cyber\w*",
}
ENTITIES = {
    "CN": ["Beijing", "Chinese", "Chinese Communist Party", "PLA"],
    "IN": ["New Delhi", "Indian", "RBI", "Lok Sabha"],
    "US": ["White House", "Pentagon", "American", "United States", "U.S.", "Washington DC"],
    "GB": ["Westminster", "Downing Street", "British", "Britain", "United Kingdom", "U.K."],
    "KR": ["Seoul", "South Korean"], "KP": ["Pyongyang", "North Korean"],
    "JP": ["Tokyo", "Japanese", "Bank of Japan"], "TW": ["Taipei", "Taiwanese"],
    "UA": ["Kyiv", "Ukrainian"], "RU": ["Kremlin", "Russian", "Moscow"],
    "IL": ["Knesset", "Israeli", "IDF"], "PS": ["Gaza", "West Bank", "Palestinian"],
    "IR": ["Tehran", "Iranian", "IRGC"], "FR": ["Élysée", "French"],
    "DE": ["Bundestag", "German"], "NL": ["Dutch"], "CH": ["Swiss"],
    "AE": ["Emirati", "Dubai"], "SA": ["Saudi"], "TR": ["Türkiye", "Turkish"],
    "CZ": ["Czech Republic", "Czech"], "CI": ["Ivory Coast"], "MM": ["Burma", "Burmese"],
}
AMBIGUOUS = {"ge": {"georgia"}, "jo": {"jordan"}, "td": {"chad"}, "cg": {"congo"}, "gn": {"guinea"}}
AMBIGUOUS_CAPITALS = {"Victoria", "Kingston", "Santiago", "Saint John's", "San José", "Panama City"}


def country_for(code):
    country = COUNTRIES.get(code.upper())
    if not country:
        raise HTTPException(404, "Country unavailable.")
    return country


def normalized(value):
    return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().lower()).strip()


def country_matches(article, country):
    code = country["code"]
    metadata = {normalized(region) for region in article.get("regions", [])}
    names = {normalized(name) for name in [country["name"], *country["aliases"], code, country["alpha3"]] if name}
    if metadata & names:
        return True
    prose = " ".join([article["title"], article.get("excerpt") or ""])
    text = f" {normalized(prose)} "
    entities = [*country["aliases"], country["name"], *ENTITIES.get(code, []),
                *(name for name in country["capital"] if name not in AMBIGUOUS_CAPITALS)]
    for name in entities:
        term = normalized(name)
        if len(term) < 3 or term in AMBIGUOUS.get(code.lower(), ()):
            continue
        if len(term) <= 3 and name.isupper():
            # ISO and sports codes are authoritative in metadata. Short prose
            # labels only count in an explicit geopolitical phrase.
            if re.search(rf"\b{re.escape(name)}\b (?i:government|officials|military|foreign ministry)", prose):
                return True
        elif f" {term} " in text:
            return True
    return False


def country_articles(db, country, limit=50):
    snapshot = read_record(db, "snapshot", {})
    items = {article["id"]: article for event in snapshot.get("events", []) for article in event["articles"]}
    cutoff = now() - timedelta(days=30)
    for row in db.query(Article).filter(Article.data["research_owner"].as_string().is_(None), Article.published_at >= cutoff).order_by(Article.published_at.desc()).limit(1200):
        if row.data.get("provenance") in {"manual", "retrieved_url", "analyst_submitted"}:
            continue
        items.setdefault(row.id, row.data)
    for signal, region in (
        db.query(ExternalSignalModel, CountryModel).outerjoin(CountryModel, ExternalSignalModel.country_id == CountryModel.id)
        .order_by(ExternalSignalModel.created_at.desc()).limit(200)
    ):
        article = signal_input(signal, region)
        items.setdefault(article["id"], article)
    articles = []
    for item in sorted(items.values(), key=lambda article: article["published_at"], reverse=True):
        if article_date(item["published_at"]) < cutoff or not country_matches(item, country):
            continue
        haystack = " ".join([item["title"], item.get("excerpt") or "", *item.get("topics", [])])
        categories = [name for name, pattern in CATEGORIES.items() if re.search(rf"\b(?:{pattern})\b", haystack, re.I)]
        articles.append({**item, "categories": categories})
        if len(articles) == limit:
            break
    return articles
