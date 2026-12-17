"""
chat.py — Sesi chat dan pesannya. Setiap sesi milik satu user (cek user_id di setiap query).
"""
import json

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..db import get_db, now_iso
from ..errors import ApiError
from ..security import current_user, new_id

router = APIRouter(prefix="/api/chat/sessions", tags=["chat"])

TITLE_LENGTH = 60


def session_out(row):
    return {"id": row["id"], "title": row["title"], "createdAt": row["created_at"], "updatedAt": row["updated_at"],
            "messageCount": row["message_count"] if "message_count" in row.keys() else None}


def message_out(row):
    return {"id": row["id"], "role": row["role"], "text": row["text"], "html": row["html"],
            "steps": json.loads(row["steps_json"] or "[]"), "time": row["created_at"]}


def get_owned_session(conn, session_id, user_id):
    row = conn.execute("SELECT * FROM chat_sessions WHERE id = ? AND user_id = ?", (session_id, user_id)).fetchone()
    if row is None:
        raise ApiError(404, "not_found", "This chat no longer exists. Start a new chat.")
    return row


def make_title(text):
    """Judul otomatis = awal prompt pertama (maksimal 60 huruf)."""
    clean = " ".join(text.split())
    if len(clean) > TITLE_LENGTH:
        return clean[:TITLE_LENGTH - 1].rstrip() + "…"
    return clean or "New chat"


class SessionIn(BaseModel):
    title: str = Field(default="", max_length=120)


class MessageIn(BaseModel):
    role: str = Field(pattern="^(user|ai)$")
    text: str = Field(default="", max_length=2000)
    html: str = Field(default="", max_length=60_000)
    steps: list[str] = Field(default=[], max_length=30)


@router.get("")
def list_sessions(user=Depends(current_user), conn=Depends(get_db)):
    rows = conn.execute(
        "SELECT s.*, (SELECT COUNT(*) FROM chat_messages m WHERE m.session_id = s.id) AS message_count "
        "FROM chat_sessions s WHERE s.user_id = ? ORDER BY s.updated_at DESC LIMIT 100",
        (user["id"],),
    ).fetchall()
    items = []
    for row in rows:
        items.append(session_out(row))
    return {"items": items}


@router.post("", status_code=201)
def create_session(body: SessionIn, user=Depends(current_user), conn=Depends(get_db)):
    now = now_iso()
    session_id = new_id("chat")
    title = make_title(body.title) if body.title.strip() else "New chat"
    conn.execute("INSERT INTO chat_sessions (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
                 (session_id, user["id"], title, now, now))
    conn.commit()
    return {"session": session_out(get_owned_session(conn, session_id, user["id"]))}


@router.delete("/{session_id}")
def delete_session(session_id: str, user=Depends(current_user), conn=Depends(get_db)):
    get_owned_session(conn, session_id, user["id"])
    conn.execute("DELETE FROM chat_sessions WHERE id = ? AND user_id = ?", (session_id, user["id"]))
    conn.commit()
    return {"ok": True}


@router.get("/{session_id}/messages")
def list_messages(session_id: str, user=Depends(current_user), conn=Depends(get_db)):
    get_owned_session(conn, session_id, user["id"])
    rows = conn.execute("SELECT * FROM chat_messages WHERE session_id = ? ORDER BY id", (session_id,)).fetchall()
    items = []
    for row in rows:
        items.append(message_out(row))
    return {"items": items}


@router.post("/{session_id}/messages", status_code=201)
def add_message(session_id: str, body: MessageIn, user=Depends(current_user), conn=Depends(get_db)):
    session = get_owned_session(conn, session_id, user["id"])
    now = now_iso()
    cur = conn.execute(
        "INSERT INTO chat_messages (session_id, role, text, html, steps_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        (session_id, body.role, body.text, body.html, json.dumps(body.steps), now),
    )
    title = session["title"]
    if body.role == "user" and title == "New chat" and body.text.strip():
        title = make_title(body.text)
    conn.execute("UPDATE chat_sessions SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?", (title, now, session_id, user["id"]))
    conn.commit()
    row = conn.execute("SELECT * FROM chat_messages WHERE id = ?", (cur.lastrowid,)).fetchone()
    return {"message": message_out(row), "title": title}
