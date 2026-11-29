import io
import json
from datetime import timedelta

from docx import Document
from fastapi.testclient import TestClient
from openpyxl import Workbook
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.intelmap import gateway
from backend.intelmap.jobs import process_one
from backend.intelmap.models import Job, now
from backend.main import app
from backend.models.database import Base, get_db
from backend.research.heatmap import heatmap
from test_intelmap import draft


def pdf(with_text):
    writer = PdfWriter()
    page = writer.add_blank_page(200, 200)
    if with_text:
        names = {NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"),
                 NameObject("/BaseFont"): NameObject("/Helvetica")}
        page[NameObject("/Resources")] = DictionaryObject({
            NameObject("/Font"): DictionaryObject({NameObject("/F1"): DictionaryObject(names)}),
        })
        stream = DecodedStreamObject()
        stream.set_data(b"BT /F1 12 Tf 20 100 Td (Trade analysis) Tj ET")
        page[NameObject("/Contents")] = writer._add_object(stream)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def test_upload_formats_session_isolation_and_forecast_context(monkeypatch, tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'research.sqlite3'}")
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine, autoflush=False)
    monkeypatch.setattr(gateway, "SessionLocal", sessions)
    monkeypatch.setenv("LLM_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "fixture")
    monkeypatch.setenv("GEMINI_FREE_TIER_CONFIRMED", "1")
    monkeypatch.setenv("GEMINI_DAILY_TOKEN_BUDGET", "500000")
    monkeypatch.setenv("SIGNAL_AI_PER_CLIENT_HOUR", "12")

    def db_override():
        with sessions() as db:
            yield db

    monkeypatch.setitem(app.dependency_overrides, get_db, db_override)
    client = TestClient(app)
    headers = {"X-Research-Session": "b" * 64}
    other = {"X-Research-Session": "c" * 64}

    def upload(name, data, expected=201):
        response = client.post("/api/research/upload", params={"filename": name}, content=data,
                               headers={**headers, "Content-Type": "application/octet-stream"})
        assert response.status_code == expected, response.text
        return response.json()

    doc, doc_buffer = Document(), io.BytesIO()
    doc.add_paragraph("Trade rules draft")
    doc.save(doc_buffer)
    book, book_buffer = Workbook(), io.BytesIO()
    book.active.title = "Indicators"
    book.active.append(["Measure", "Value"])
    book.active.append(["Exports", 21])
    book.save(book_buffer)
    first = upload("rules.docx", doc_buffer.getvalue())
    assert "Trade rules draft" in first["content"]
    second = upload("indicators.xlsx", book_buffer.getvalue())
    assert "Sheet: Indicators\nMeasure | Value" in second["content"]
    assert "Page 1\nTrade analysis" in upload("analysis.pdf", pdf(True))["content"]
    assert "OCR" in upload("scanned.pdf", pdf(False), 422)["detail"]
    assert "Trade excerpt" in upload("archive.txt", b"Trade excerpt")["content"]
    monkeypatch.setattr("backend.api.research.retrieve", lambda url: {
        "title": "Trade announcement", "content": "Trade agency announces a consultation.", "url": url,
    })
    response = client.post("/api/research/sources", headers=headers, json={"url": "https://example.org/news"})
    assert response.json()["kind"] == "Website"
    assert client.get("/api/research/sources", headers=other).json() == []
    assert client.get(f"/api/intelligence/articles/{first['id']}").status_code == 404
    assert client.delete(f"/api/research/sources/{first['id']}", headers=other).status_code == 404
    assert client.post("/api/intelmap/generate", headers=other, json={"article_ids": [first["id"]]}).status_code == 404

    def response(provider, system, content, schema, maximum):
        data = json.loads(content)
        kind = schema["title"]
        key = first["id"]
        if kind == "EventAssessment":
            assert {item["id"] for item in data["sources"]} == {first["id"], second["id"]}
            result = {"title": "Trade rules", "actors": [], "regions": [], "date": "reported",
                      "classification": "Trade policy", "reported_developments": ["A draft exists."],
                      "unverified_claims": [], "article_ids": [key]}
        elif kind == "Draft":
            result = draft(key)
            for prediction in result["predictions"][:2]:
                prediction.update(exclusive_group="policy_options", exhaustive=True)
        else:
            assert data["intelmap_event"]["title"] == "Trade rules"
            assert data["intelmap_forecasts"][0]["methodology"]["version"] == "sfe-1"
            assert len(data["history"]) in {0, 2}
            result = {"answer": f"The draft was supplied in [{key}].", "citations": [],
                      "uncertainty": "The draft is unverified."}
        return json.dumps(result), 32, 25, provider.model

    monkeypatch.setattr(gateway, "request", response)
    job = client.post("/api/intelmap/generate", headers=headers, json={"article_ids": [first["id"], second["id"]]}).json()
    status = "/api/intelmap/jobs/" + job["job_id"]
    assert client.get(status, headers=other).status_code == 404
    with sessions() as db:
        for expected in ("prediction", "challenge", "calculate", "build", "build"):
            assert process_one(db)
            assert client.get(status, headers=headers).json()["stage"] == expected
    assert client.get(status, headers=headers).json()["state"] == "complete"
    map_id = job["map_id"]
    path = "/api/intelmap/maps/" + map_id
    assert client.get(path, headers=other).status_code == 404
    forecasts = client.get(path, headers=headers).json()["forecasts"]
    assert forecasts[0]["original"]["methodology"]["version"] == "sfe-1"
    exhaustive = [item for item in forecasts if item["original"]["exclusive_group"] == "policy_options"]
    assert len(exhaustive) == 2
    assert abs(sum(item["probability"] for item in exhaustive) - 1) < 1e-9
    assert any(item["parent_id"] and item["joint_probability"] < item["probability"] for item in forecasts)
    assert not client.get("/api/intelmap/catalog", headers=other).json()["maps"]
    assert not client.get("/api/intelmap/track", headers=other).json()
    route = "/api/assistant/messages"
    first_turn = client.post(route, headers=headers, json={"message": "Explain the rules", "map_id": map_id}).json()
    assert first_turn["messages"][1]["sources"][0]["id"] == first["id"]
    assert client.post(route, headers=other, json={"message": "What about the draft?", "conversation_id": first_turn["id"]}).status_code == 404
    followup = client.post(route, headers=headers, json={"message": "Which source?", "conversation_id": first_turn["id"]})
    assert followup.status_code == 200
    assert len(followup.json()["messages"]) == 4
    assert client.delete(f"/api/research/sources/{first['id']}", headers=headers).status_code == 204
    assert first["id"] not in {row["id"] for row in client.get("/api/research/sources", headers=headers).json()}


    def unavailable(*_args):
        import httpx
        raise httpx.ConnectError("Provider unavailable")

    monkeypatch.setattr(gateway, "request", unavailable)
    pending = client.post("/api/intelmap/generate", headers=headers, json={"article_ids": [second["id"]]}).json()
    path = "/api/intelmap/jobs/" + pending["job_id"]
    with sessions() as db:
        for _ in range(6):
            assert process_one(db)
            db.get(Job, pending["job_id"]).ready_at = now()
            db.commit()
    failed = client.get(path, headers=headers).json()
    assert failed["state"] == "failed" and "Retry" in failed["error"]
    assert client.post(path + "/retry", headers=other).status_code == 404
    assert client.post(path + "/retry", headers=headers).json()["state"] == "queued"


def test_heatmap_weights_and_unknown_countries():
    instant = now()
    result = heatmap({"refreshed_at": instant.isoformat(), "events": [{"articles": [
        {"title": "Japan signs peace agreement", "publisher": "BBC World", "published_at": instant.isoformat()},
        {"title": "Canada faces recession", "publisher": "BBC World", "published_at": instant.isoformat()},
        {"title": "France signs trade deal", "publisher": "BBC World", "published_at": (instant - timedelta(days=6)).isoformat()},
    ]}]})["countries"]
    assert result["JP"]["score"] > result["FR"]["score"] > 0 > result["CA"]["score"]
    assert "AU" not in result
