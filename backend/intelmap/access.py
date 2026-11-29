import hashlib
import os
import secrets
from datetime import timezone

from fastapi import Depends, HTTPException, Request
from sqlalchemy import delete, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from starlette.responses import JSONResponse

from backend.intelmap.models import ProviderDay, now
from backend.models.database import get_db


def production() -> bool:
    return os.getenv("SIGNAL_ENV") == "production" or os.getenv("RENDER") == "true"


def require_admin(request: Request):
    token = os.getenv("SIGNAL_ADMIN_TOKEN", "")
    if not token:
        if production():
            raise HTTPException(503, "Administration is not configured.")
        return
    if not secrets.compare_digest(request.headers.get("authorization", "").encode(), f"Bearer {token}".encode()):
        raise HTTPException(401, "Administrator credentials required.")


def admin_db(request: Request, db: Session = Depends(get_db)):
    require_admin(request)
    return db


def ai_db(db: Session = Depends(get_db)):
    if production() and db.get_bind().dialect.name != "postgresql":
        raise HTTPException(503, "AI requests require hosted PostgreSQL.")
    return db


def throttle(db: Session, category: str, default: int, *, request: Request | None = None, per_client: int = 3):
    limit = int(os.getenv(f"SIGNAL_{category.upper()}_PER_HOUR", str(default)))
    instant = now().astimezone(timezone.utc)
    hour = instant.strftime("%Y%m%d%H")
    retry_after = 3600 - instant.minute * 60 - instant.second
    counters = [(f"limit:{category}:{hour}", limit)]
    if request:
        identity = request.client.host if request.client else "unknown"
        client = hashlib.sha256(f"{category}:{identity}".encode()).hexdigest()[:16]
        counters.insert(0, (f"ip:{hour}:{client}", int(os.getenv("SIGNAL_AI_PER_CLIENT_HOUR", str(per_client)))))
    for key, maximum in counters:
        if db.get(ProviderDay, key) is None:
            try:
                with db.begin_nested():
                    db.add(ProviderDay(id=key, reserved=0))
                    db.flush()
            except IntegrityError:
                pass
        changed = db.execute(update(ProviderDay).where(
            ProviderDay.id == key, ProviderDay.reserved < maximum
        ).values(reserved=ProviderDay.reserved + 1))
        if changed.rowcount != 1:
            db.rollback()
            raise HTTPException(429, "AI request limit reached. Try again later.", headers={"Retry-After": str(retry_after)})
    if request and instant.minute == 0:
        db.execute(delete(ProviderDay).where(ProviderDay.id.startswith("ip:"), ProviderDay.id < f"ip:{hour}:"))
    db.commit()


class RequestSizeLimit:
    """Bound public POST bodies, including requests using chunked encoding."""

    def __init__(self, app, maximum=24_576):
        self.app = app
        self.maximum = maximum

    async def __call__(self, scope, receive, send):
        path = scope.get("path", "")
        protected = path.startswith(("/api/assistant/", "/api/intelmap/", "/api/intelligence/", "/api/research/"))
        if scope["type"] != "http" or scope["method"] != "POST" or not protected:
            return await self.app(scope, receive, send)
        maximum = 5_000_000 if path == "/api/research/upload" else self.maximum
        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            if len(body) + len(chunk) > maximum:
                return await JSONResponse({"detail": "Request is too large."}, status_code=413)(scope, receive, send)
            body.extend(chunk)
            if not message.get("more_body", False):
                break
        delivered = False

        async def bounded_receive():
            nonlocal delivered
            if delivered:
                return await receive()
            delivered = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        await self.app(scope, bounded_receive, send)
