"""
main.py — Titik awal server WOOD-WISE.

Menjalankan (dari folder WOOD-WISE, virtual environment aktif):
    py -m uvicorn backend.main:app --reload
lalu buka http://localhost:8000

Server ini melayani DUA hal di satu alamat:
  1. API JSON di /api/...
  2. File frontend (HTML, CSS, JS, gambar) — hanya folder/berkas yang diizinkan,
     supaya file rahasia (backend/.env, database) tidak pernah bisa diunduh.
"""
import json
import logging
import secrets
import time

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import config
from .db import get_db, init_db
from .errors import (ApiError, api_error_handler, http_error_handler, unexpected_error_handler,
                     validation_error_handler)
from .routers import ai, auth, builds, chat, orders, prices, stock


# ---------- Log terstruktur: satu baris JSON per kejadian ----------
class JsonFormatter(logging.Formatter):
    def format(self, record):
        data = {"time": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"), "level": record.levelname, "msg": record.getMessage()}
        extra = getattr(record, "fields", None)
        if extra:
            for key in extra:
                data[key] = extra[key]
        if record.exc_info:
            data["error"] = self.formatException(record.exc_info)
        return json.dumps(data)


handler = logging.StreamHandler()
handler.setFormatter(JsonFormatter())
log = logging.getLogger("woodwise")
log.handlers = [handler]
log.setLevel(logging.INFO)
log.propagate = False

app = FastAPI(title="WOOD-WISE API", version="1.0.0")

app.add_exception_handler(ApiError, api_error_handler)
app.add_exception_handler(RequestValidationError, validation_error_handler)
app.add_exception_handler(StarletteHTTPException, http_error_handler)
app.add_exception_handler(Exception, unexpected_error_handler)


@app.on_event("startup")
def on_startup():
    init_db()
    log.info("server_started", extra={"fields": {"database": str(config.DATABASE_PATH), "currency": config.CURRENCY}})


@app.middleware("http")
async def log_requests(request: Request, call_next):
    """Catat setiap request API: metode, path, status, durasi. Header Authorization TIDAK dicatat."""
    request_id = secrets.token_hex(4)
    start = time.perf_counter()
    status = 500
    try:
        response = await call_next(request)
        status = response.status_code
        response.headers["X-Request-Id"] = request_id
        return response
    finally:
        if request.url.path.startswith("/api/"):
            duration_ms = round((time.perf_counter() - start) * 1000, 1)
            log.info("request", extra={"fields": {
                "request_id": request_id, "method": request.method, "path": request.url.path,
                "status": status, "duration_ms": duration_ms,
                "user_id": getattr(request.state, "user_id", None),
            }})


@app.get("/api/health")
def health(conn=Depends(get_db)):
    """Cek cepat: server hidup DAN database bisa dibaca."""
    try:
        conn.execute("SELECT 1").fetchone()
        db_ok = "ok"
    except Exception:
        db_ok = "error"
    return {"status": "ok" if db_ok == "ok" else "degraded", "db": db_ok}


app.include_router(auth.router)
app.include_router(stock.router)
app.include_router(prices.router)
app.include_router(builds.router)
app.include_router(chat.router)
app.include_router(ai.router)
app.include_router(orders.router)


# ---------- File frontend ----------
ROOT = config.PROJECT_DIR
app.mount("/css", StaticFiles(directory=ROOT / "css"), name="css")
app.mount("/js", StaticFiles(directory=ROOT / "js"), name="js")
app.mount("/assets", StaticFiles(directory=ROOT / "assets"), name="assets")


def html_pages():
    """Daftar halaman .html yang ada langsung di folder WOOD-WISE (bukan subfolder)."""
    names = []
    for path in ROOT.iterdir():
        if path.is_file() and path.suffix == ".html":
            names.append(path.name)
    return names


@app.get("/", include_in_schema=False)
def home():
    return RedirectResponse("/index.html")


@app.get("/{page}", include_in_schema=False)
def page(page: str):
    if page in html_pages():
        return FileResponse(ROOT / page, headers={"Cache-Control": "no-cache"})
    raise StarletteHTTPException(status_code=404, detail="Page not found.")
