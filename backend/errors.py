"""
errors.py — Bentuk error yang sama untuk semua endpoint:

    { "error": { "code": "not_found", "message": "Build not found.", "fields": {...} } }

Kode status yang dipakai:
  400/422 input tidak valid · 401 belum login · 403 bukan haknya
  404 tidak ditemukan · 409 bentrok (misal stok tidak cukup) · 429 terlalu banyak percobaan
"""
import logging

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

log = logging.getLogger("woodwise")


class ApiError(Exception):
    def __init__(self, status, code, message, fields=None):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.fields = fields


def error_body(code, message, fields=None):
    body = {"error": {"code": code, "message": message}}
    if fields:
        body["error"]["fields"] = fields
    return body


async def api_error_handler(request: Request, exc: ApiError):
    return JSONResponse(status_code=exc.status, content=error_body(exc.code, exc.message, exc.fields))


async def validation_error_handler(request: Request, exc: RequestValidationError):
    # Ubah error Pydantic menjadi { nama_kolom: pesan } yang mudah ditampilkan di form
    fields = {}
    for err in exc.errors():
        location = err.get("loc", [])
        name = str(location[-1]) if location else "body"
        fields[name] = err.get("msg", "Invalid value")
    return JSONResponse(status_code=422, content=error_body("invalid_input", "Some fields are invalid. Check the highlighted fields and try again.", fields))


async def http_error_handler(request: Request, exc: StarletteHTTPException):
    codes = {401: "unauthorized", 403: "forbidden", 404: "not_found", 405: "method_not_allowed"}
    code = codes.get(exc.status_code, "http_error")
    message = exc.detail if isinstance(exc.detail, str) else "Request failed."
    return JSONResponse(status_code=exc.status_code, content=error_body(code, message))


async def unexpected_error_handler(request: Request, exc: Exception):
    # Detail error hanya di log server, tidak dikirim ke browser (bisa membocorkan isi kode/database)
    log.exception("unhandled_error path=%s", request.url.path)
    return JSONResponse(status_code=500, content=error_body("server_error", "Something went wrong on the server. Try again; if it keeps happening, check the server log."))
