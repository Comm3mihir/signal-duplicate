import json
import os
import re

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import Field
from sqlalchemy.orm import Session

from backend.intelmap.access import ai_db, production, throttle
from backend.intelmap.analysis import fingerprint
from backend.intelmap.contracts import StrictModel
from backend.intelmap.gateway import CapacityUnavailable, infer, providers
from backend.intelmap.inputs import stored_input
from backend.intelmap.jobs import add_once, archive_articles, queue_generation
from backend.intelmap.models import Article, Job
from backend.models.database import IntelligenceRecord, get_db
from backend.research.countries import COUNTRIES, country_articles, country_for
from backend.research.market_ticker import INDICES, ticker_view
from backend.research.world_intelligence import FEEDS, list_forecasts, read_record, refresh


router = APIRouter(prefix="/api/intelligence", tags=["World Intelligence"])


class Briefing(StrictModel):
    executive_summary: str = Field(min_length=5, max_length=950)
    key_developments: list[str] = Field(max_length=5)
    actors: list[str] = Field(max_length=8)
    geopolitical_implications: list[str] = Field(max_length=4)
    geoeconomic_implications: list[str] = Field(max_length=4)
    potential_developments: list[str] = Field(max_length=4)
    uncertainties: list[str] = Field(min_length=1, max_length=5)


@router.get("/")
def get_intelligence(db: Session = Depends(get_db)):
    scheduled = production() and bool(os.getenv("SIGNAL_SCHEDULER_SECRET"))
    snapshot = read_record(db, "snapshot", {}) if scheduled else {}
    if not snapshot:
        snapshot = refresh(db)
        archive_articles(db, snapshot)
    if not snapshot:
        raise HTTPException(503, detail="Waiting for the first scheduled news refresh.")
    return {
        **snapshot,
        "market_ticker": ticker_view(snapshot),
        "sources": [
            {"name": name, "kind": "news" if name in FEEDS else "market",
             "status": source["status"], "updated_at": source["updated_at"]}
            for name, source in snapshot["sources"].items() if name not in INDICES
        ],
    }


@router.get("/forecasts")
def get_forecasts(db: Session = Depends(get_db)):
    return [{**entry, "review": read_record(db, f"review:{entry['id']}", None)}
            for entry in list_forecasts(db)]


def find_article(db, article_id):
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,32}", article_id):
        raise HTTPException(404, "Article unavailable.")
    archived = db.get(Article, article_id)
    snapshot = read_record(db, "snapshot", {})
    for event in snapshot.get("events", []):
        for article in event["articles"]:
            if article["id"] == article_id:
                if archived:
                    return {**archived.data, "thumbnail_url": article.get("thumbnail_url") or archived.data.get("thumbnail_url")}
                return article
    if archived and not archived.data.get("research_owner"):
        return archived.data
    raise HTTPException(404, "Article unavailable.")


@router.get("/articles/{article_id}")
def get_article(article_id: str, db: Session = Depends(get_db)):
    return find_article(db, article_id)


@router.get("/articles/{article_id}/briefing")
def get_briefing(article_id: str, db: Session = Depends(get_db)):
    find_article(db, article_id)
    return read_record(db, f"briefing:v1:{article_id}", None)


@router.post("/articles/{article_id}/briefing")
def generate_briefing(article_id: str, request: Request, db: Session = Depends(ai_db)):
    article = find_article(db, article_id)
    key = f"briefing:v1:{article_id}"
    cached = read_record(db, key, None)
    if cached:
        return cached
    if not providers("briefing"):
        raise HTTPException(503, "The hosted briefing provider is not configured on Render.")
    throttle(db, "briefing", 20, request=request)
    stored_input(db, article)
    excerpt = article.get("excerpt")
    material = article.get("content")
    scope = "source text on file" if material else "headline and publisher excerpt" if excerpt else "headline only"
    source = {key: article[key] for key in ("id", "title", "publisher", "published_at", "regions", "topics")}
    source["available_text"] = (material or excerpt or "")[:3800]
    db.rollback()
    try:
        result, provenance = infer(
            "briefing",
            "Write a structured briefing grounded exclusively in the supplied material. Attribute what the publisher "
            "reports. Include only developments and actors visibly supported by the text. Separate the implications "
            "and potential developments as analytical inference, and make any assumptions explicit. Use empty lists "
            "when the material cannot support a section. State the coverage limits and gaps. Never claim full-text "
            "access or independent verification. Use plain text without Markdown, quotes or inline citations.",
            {"article": source, "scope": scope}, Briefing,
        )
    except CapacityUnavailable as exc:
        raise HTTPException(503, "Hosted inference is at capacity. Try again later.") from exc
    except ValueError as exc:
        raise HTTPException(502, "The model returned an invalid briefing. Try again.") from exc
    briefing = {"sections": result.model_dump(), "provenance": provenance, "scope": scope}
    add_once(db, IntelligenceRecord(id=key, payload=json.dumps(briefing)))
    db.commit()
    return read_record(db, key, briefing)


def map_job(db, article_id):
    map_id = fingerprint("intelmap:briefing:v1", [article_id])[:32]
    return db.get(Job, fingerprint("generate", map_id))


def job_view(job):
    return {"map_id": job.payload["map_id"], "state": job.state, "stage": job.payload["stage"], "error": job.error}


@router.get("/articles/{article_id}/intelmap")
def get_article_map(article_id: str, db: Session = Depends(get_db)):
    job = map_job(db, article_id)
    return job_view(job) if job else None


@router.post("/articles/{article_id}/intelmap", status_code=202)
def generate_article_map(article_id: str, request: Request, db: Session = Depends(ai_db)):
    article = find_article(db, article_id)
    job = map_job(db, article_id)
    if job:
        return job_view(job)
    briefing = read_record(db, f"briefing:v1:{article_id}", None)
    if not briefing:
        raise HTTPException(409, "Generate the intelligence briefing first.")
    if not providers("prediction"):
        raise HTTPException(503, "The hosted forecasting provider is not configured on Render.")
    throttle(db, "forecast", 12, request=request)
    try:
        job = queue_generation(db, [stored_input(db, article)], briefing=briefing)
    except CapacityUnavailable as exc:
        raise HTTPException(429, str(exc)) from exc
    return job_view(job)


@router.get("/countries")
def countries():
    return [{key: country[key] for key in ("code", "alpha3", "numeric", "name", "region", "location")}
            for country in COUNTRIES.values()]


@router.get("/countries/{country_code}")
def country_dashboard(country_code: str, db: Session = Depends(get_db)):
    country = country_for(country_code)
    return {"country": country, "articles": country_articles(db, country), "analysis": latest_country_job(db, country)}


def latest_country_job(db, country):
    job = (db.query(Job).filter(Job.kind == "generate", Job.payload["country"]["code"].as_string() == country["code"])
           .order_by(Job.created_at.desc()).first())
    return job_view(job) if job else None


@router.get("/countries/{country_code}/analysis")
def country_analysis(country_code: str, db: Session = Depends(get_db)):
    return latest_country_job(db, country_for(country_code))


@router.post("/countries/{country_code}/analysis", status_code=202)
def generate_country_analysis(country_code: str, request: Request, db: Session = Depends(ai_db)):
    country = country_for(country_code)
    articles = country_articles(db, country, limit=5)
    if not articles:
        raise HTTPException(422, "No recent SIGNAL sources available for a country assessment.")
    map_id = fingerprint("intelmap:country:v1", country["code"], sorted(article["id"] for article in articles))[:32]
    cached = db.get(Job, fingerprint("generate", map_id))
    if cached:
        return job_view(cached)
    if not providers("prediction"):
        raise HTTPException(503, "Hosted AI is not configured.")
    throttle(db, "forecast", 12, request=request)
    source = {"events": [{"articles": articles}]}
    archive_articles(db, source)
    records = [db.get(Article, article["id"]) for article in articles]
    try:
        job = queue_generation(db, records, country={key: country[key] for key in ("code", "name", "region")})
    except CapacityUnavailable as exc:
        raise HTTPException(429, str(exc)) from exc
    return job_view(job)


@router.get("/country-heatmap")
def country_heatmap(db: Session = Depends(get_db)):
    from backend.research.heatmap import heatmap

    return heatmap(read_record(db, "snapshot", {}))
