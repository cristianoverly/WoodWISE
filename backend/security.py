"""
security.py — Hash password, token login, dan pengecekan peran.

Istilah:
  - Hash      : "sidik jari" satu arah dari teks. Dari hash tidak bisa dikembalikan ke password.
  - Salt      : teks acak yang dicampur sebelum di-hash, agar dua password sama menghasilkan hash berbeda.
  - Token     : kunci acak yang diberikan saat login; browser mengirimnya di setiap request.
  - IDOR      : celah ketika user bisa membuka data orang lain hanya dengan mengganti ID di URL.
                Dicegah dengan selalu menulis "AND user_id = ?" di query.
"""
import hashlib
import hmac
import secrets
import time
from datetime import datetime, timedelta, timezone

from fastapi import Depends, Header, Request

from . import config
from .db import get_db, now_iso
from .errors import ApiError

PBKDF2_ROUNDS = 310_000


def hash_password(password):
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), PBKDF2_ROUNDS)
    return "pbkdf2_sha256$" + str(PBKDF2_ROUNDS) + "$" + salt + "$" + digest.hex()


def verify_password(password, stored):
    parts = stored.split("$")
    if len(parts) != 4 or parts[0] != "pbkdf2_sha256":
        return False
    rounds = int(parts[1])
    salt = parts[2]
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), rounds)
    # compare_digest membandingkan dengan waktu tetap (mencegah tebakan lewat lamanya waktu)
    return hmac.compare_digest(digest.hex(), parts[3])


def hash_token(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def new_id(prefix):
    """ID acak yang sulit ditebak, contoh: usr_3f9a1c2b7d4e."""
    return prefix + "_" + secrets.token_hex(6)


def create_session(conn, user_id, remember):
    token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    if remember:
        expires = now + timedelta(days=config.TOKEN_DAYS_REMEMBER)
    else:
        expires = now + timedelta(hours=config.TOKEN_HOURS_SHORT)
    conn.execute(
        "INSERT INTO auth_sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        (hash_token(token), user_id, now_iso(), expires.strftime("%Y-%m-%dT%H:%M:%SZ")),
    )
    # Bersihkan token yang sudah kedaluwarsa milik user ini
    conn.execute("DELETE FROM auth_sessions WHERE user_id = ? AND expires_at < ?", (user_id, now.strftime("%Y-%m-%dT%H:%M:%SZ")))
    conn.commit()
    return token


def token_from_header(authorization):
    if not authorization or not authorization.startswith("Bearer "):
        return None
    return authorization[len("Bearer "):].strip() or None


def current_user(request: Request, authorization: str = Header(default=None), conn=Depends(get_db)):
    """Dependency FastAPI: mengembalikan baris user yang login, atau 401."""
    token = token_from_header(authorization)
    if token is None:
        raise ApiError(401, "unauthorized", "Please log in to continue.")
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    row = conn.execute(
        "SELECT u.* FROM auth_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
        (hash_token(token), now),
    ).fetchone()
    if row is None:
        raise ApiError(401, "unauthorized", "Your session has expired. Please log in again.")
    request.state.user_id = row["id"]   # untuk log request
    return row


def require_admin(user=Depends(current_user)):
    if user["role"] != "admin":
        raise ApiError(403, "forbidden", "Only a workshop admin can do this.")
    return user


# ---------- Pembatas percobaan login (mencegah tebak password berulang) ----------
# Disimpan di memori: cukup untuk satu server kecil. Hilang saat server restart.
_failed_logins = {}
MAX_FAILS = 5
WINDOW_SECONDS = 300


def check_login_allowed(email):
    record = _failed_logins.get(email)
    if record is None:
        return
    count, first_time = record
    if time.time() - first_time > WINDOW_SECONDS:
        del _failed_logins[email]
        return
    if count >= MAX_FAILS:
        raise ApiError(429, "too_many_attempts", "Too many failed logins. Wait 5 minutes and try again.")


def record_login_failure(email):
    record = _failed_logins.get(email)
    if record is None or time.time() - record[1] > WINDOW_SECONDS:
        _failed_logins[email] = (1, time.time())
    else:
        _failed_logins[email] = (record[0] + 1, record[1])


def clear_login_failures(email):
    if email in _failed_logins:
        del _failed_logins[email]
