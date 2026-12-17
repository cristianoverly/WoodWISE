"""
auth.py — Daftar, login, logout, profil, password, pengaturan workshop.

Register publik SELALU membuat role 'user'. Admin pertama dibuat oleh skrip seed (lihat seed.py).
"""
import json
import logging

from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, Field

from ..db import get_db, now_iso
from ..errors import ApiError
from .. import security
from ..security import current_user

router = APIRouter(prefix="/api", tags=["auth"])
log = logging.getLogger("woodwise")

# Nilai bawaan pengaturan workshop (sama dengan DEFAULT_SETTINGS di store.js)
DEFAULT_SETTINGS = {"kerf": 3.2, "minOffcutLength": 250, "minOffcutWidth": 40, "preferOffcuts": True, "autoLogOffcuts": True}


def is_valid_email(email):
    """Cek sederhana: ada teks, '@', teks, titik, teks — tanpa spasi (sama dengan auth.js)."""
    at = email.find("@")
    dot = email.rfind(".")
    return at > 0 and dot > at + 1 and dot < len(email) - 1 and " " not in email


def user_public(row):
    """Data user yang aman dikirim ke browser (tanpa password_hash)."""
    settings = dict(DEFAULT_SETTINGS)
    try:
        saved = json.loads(row["settings_json"] or "{}")
        for key in saved:
            if key in settings:
                settings[key] = saved[key]
    except ValueError:
        pass
    return {
        "id": row["id"], "email": row["email"], "name": row["name"], "workshop": row["workshop"],
        "role": row["role"], "avatar": row["avatar"], "settings": settings,
        "activeBuildId": row["active_build_id"], "createdAt": row["created_at"],
    }


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=3, max_length=254)
    workshop: str = Field(default="", max_length=120)
    password: str = Field(min_length=8, max_length=200)


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=200)
    remember: bool = False


class ProfilePatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    email: str | None = Field(default=None, min_length=3, max_length=254)
    workshop: str | None = Field(default=None, max_length=120)
    avatar: str | None = Field(default=None, max_length=400_000)  # foto kecil dalam bentuk data URL


class PasswordIn(BaseModel):
    current: str = Field(min_length=1, max_length=200)
    next: str = Field(min_length=8, max_length=200)


class SettingsIn(BaseModel):
    kerf: float = Field(ge=0.5, le=10)
    minOffcutLength: float = Field(ge=50, le=2000)
    minOffcutWidth: float = Field(ge=10, le=600)
    preferOffcuts: bool
    autoLogOffcuts: bool


@router.post("/auth/register", status_code=201)
def register(body: RegisterIn, conn=Depends(get_db)):
    email = body.email.strip().lower()
    if not is_valid_email(email):
        raise ApiError(422, "invalid_input", "Enter a valid email address.", {"email": "Enter a valid email address."})
    exists = conn.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone()
    if exists:
        raise ApiError(409, "email_taken", "An account with this email already exists. Log in instead.", {"email": "This email is already registered."})
    now = now_iso()
    user_id = security.new_id("usr")
    conn.execute(
        "INSERT INTO users (id, email, name, workshop, role, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, 'user', ?, ?, ?)",
        (user_id, email, body.name.strip(), body.workshop.strip(), security.hash_password(body.password), now, now),
    )
    conn.commit()
    token = security.create_session(conn, user_id, remember=True)
    row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    log.info("user_registered user_id=%s", user_id)
    return {"token": token, "user": user_public(row)}


@router.post("/auth/login")
def login(body: LoginIn, conn=Depends(get_db)):
    email = body.email.strip().lower()
    security.check_login_allowed(email)
    row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if row is None or not security.verify_password(body.password, row["password_hash"]):
        security.record_login_failure(email)
        # Pesan sama untuk "email tidak ada" dan "password salah" agar email terdaftar tidak bisa ditebak
        raise ApiError(401, "bad_credentials", "Email or password is incorrect.")
    security.clear_login_failures(email)
    token = security.create_session(conn, row["id"], body.remember)
    return {"token": token, "user": user_public(row)}


@router.post("/auth/logout")
def logout(authorization: str = Header(default=None), conn=Depends(get_db)):
    token = security.token_from_header(authorization)
    if token:
        conn.execute("DELETE FROM auth_sessions WHERE token_hash = ?", (security.hash_token(token),))
        conn.commit()
    return {"ok": True}


@router.get("/me")
def me(user=Depends(current_user)):
    return {"user": user_public(user)}


@router.patch("/me")
def update_me(body: ProfilePatch, user=Depends(current_user), conn=Depends(get_db)):
    name = user["name"] if body.name is None else body.name.strip()
    workshop = user["workshop"] if body.workshop is None else body.workshop.strip()
    avatar = user["avatar"] if body.avatar is None else body.avatar
    email = user["email"]
    if body.email is not None:
        email = body.email.strip().lower()
        if not is_valid_email(email):
            raise ApiError(422, "invalid_input", "Enter a valid email address.", {"email": "Enter a valid email address."})
        other = conn.execute("SELECT 1 FROM users WHERE email = ? AND id != ?", (email, user["id"])).fetchone()
        if other:
            raise ApiError(409, "email_taken", "Another account already uses this email.", {"email": "This email is already registered."})
    if avatar and not avatar.startswith("data:image/"):
        raise ApiError(422, "invalid_input", "The profile photo must be an image.", {"avatar": "Upload a JPG, PNG or WebP image."})
    conn.execute(
        "UPDATE users SET name = ?, email = ?, workshop = ?, avatar = ?, updated_at = ? WHERE id = ?",
        (name, email, workshop, avatar, now_iso(), user["id"]),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
    return {"user": user_public(row)}


@router.post("/me/password")
def change_password(body: PasswordIn, user=Depends(current_user), conn=Depends(get_db)):
    if not security.verify_password(body.current, user["password_hash"]):
        raise ApiError(400, "wrong_password", "Your current password is incorrect.", {"current": "Current password is incorrect."})
    conn.execute("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", (security.hash_password(body.next), now_iso(), user["id"]))
    conn.commit()
    return {"ok": True}


@router.put("/me/settings")
def save_settings(body: SettingsIn, user=Depends(current_user), conn=Depends(get_db)):
    conn.execute("UPDATE users SET settings_json = ?, updated_at = ? WHERE id = ?", (json.dumps(body.model_dump()), now_iso(), user["id"]))
    conn.commit()
    row = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
    return {"user": user_public(row)}
