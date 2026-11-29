"""Versioned heuristic odds model. Inputs describe evidence, not model-supplied odds."""

from math import pow

from backend.intelmap.metrics import aware
from backend.intelmap.models import now

VERSION = "sfe-1"
SOURCE_WEIGHTS = {"publisher_feed": 0.75, "retrieved_url": 0.5, "osint_submission": 0.45,
                  "research": 0.4, "manual": 0.25, "research_question": 0.0}


def evidence_weight(article, instant):
    age = max(0, (instant - aware(article.published_at)).total_seconds() / 86400)
    provenance = article.data.get("provenance", "publisher_feed")
    return SOURCE_WEIGHTS.get(provenance, 0.4) * pow(0.5, age / 30)


def estimate(articles, support, contradict, *, prior=0.5, prior_basis="neutral heuristic", instant=None):
    instant = instant or now()
    seen = set()
    evidence = []
    for key, stance in [(key, "contradicts") for key in contradict] + [(key, "supports") for key in support]:
        article = articles.get(key)
        if not article or article.fingerprint in seen:
            continue
        seen.add(article.fingerprint)
        weight = evidence_weight(article, instant)
        if weight:
            evidence.append({"article_id": key, "stance": stance, "weight": weight})
    odds = prior / (1 - prior)
    for item in evidence:
        factor = 1 + item["weight"]
        odds = odds * factor if item["stance"] == "supports" else odds / factor
    probability = max(0.02, min(0.98, odds / (1 + odds)))
    return probability, {"version": VERSION, "prior": prior, "prior_basis": prior_basis,
                         "half_life_days": 30, "evidence": evidence, "calibrated": False,
                         "uncertainty": "High" if len(evidence) < 3 else "Uncalibrated"}
