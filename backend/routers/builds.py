"""
builds.py — Build (desain furnitur) milik user + revisi + reserve stok.

Semua query memakai "AND user_id = ?" → user hanya bisa melihat/mengubah build miliknya (anti-IDOR).
Build milik orang lain dijawab 404 (bukan 403) supaya keberadaannya tidak bocor.

Angka build (yield, bd ft, lembar, komponen) dihitung oleh planner.js di browser lalu dikirim
ke sini sebagai "summary". Server tidak menghitung ulang geometri.
"""
import json
import logging

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from ..db import get_db, now_iso
from ..errors import ApiError
from ..security import current_user
from .stock import insert_lot, lot_for_planner, lot_full

router = APIRouter(prefix="/api/builds", tags=["builds"])
log = logging.getLogger("woodwise")

BUILD_TYPES = ["trestleTable", "legTable", "bench", "cabinet", "bookshelf", "wallShelf", "chair"]
ID_PATTERN = "^[A-Za-z0-9_-]{3,64}$"
MAX_JSON_CHARS = 60_000


def to_number(value):
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return value
    return None


def build_out(row):
    """Bentuk build yang dikirim ke browser (sama dengan bentuk lama di store.js + kolom baru)."""
    design = json.loads(row["design_json"])
    # Status reservasi selalu dari server (tidak bisa diubah browser)
    design["reserved"] = json.loads(row["reserved_json"] or "{}") or None
    design["offcutsLogged"] = bool(row["offcuts_logged"])
    design["committed"] = row["reserved_revision"] is not None
    out = {}
    if row["summary_json"]:
        out = json.loads(row["summary_json"])
    out["id"] = row["id"]
    out["name"] = row["name"]
    out["type"] = row["type"]
    out["species"] = row["species"]
    out["badge"] = row["badge"]
    out["status"] = row["status"]
    out["revision"] = row["revision"]
    out["design"] = design
    out["needsCompute"] = row["summary_json"] is None
    out["reservedRevision"] = row["reserved_revision"]
    out["lastOpenedAt"] = row["last_opened_at"]
    out["createdAt"] = row["created_at"]
    out["updatedAt"] = row["updated_at"]
    return out


def get_owned_build(conn, build_id, user_id):
    row = conn.execute("SELECT * FROM builds WHERE id = ? AND user_id = ?", (build_id, user_id)).fetchone()
    if row is None:
        raise ApiError(404, "not_found", "Build not found. It may have been deleted.")
    return row


class BuildIn(BaseModel):
    design: dict
    summary: dict | None = None


class ReserveGroup(BaseModel):
    stockId: str = Field(min_length=1, max_length=64)
    boards: int = Field(ge=0, le=10000)


class OffcutIn(BaseModel):
    species: str = Field(min_length=1, max_length=80)
    thickness: float = Field(gt=0, le=300)
    length: float = Field(gt=0, le=6000)
    width: float = Field(gt=0, le=2500)
    quantity: int = Field(ge=1, le=1000)
    moisture: float = Field(default=8, ge=0, le=100)
    notes: str = Field(default="", max_length=200)


class ReserveIn(BaseModel):
    revision: int = Field(ge=1)
    groups: list[ReserveGroup] = Field(max_length=20)
    logOffcuts: bool = False
    offcuts: list[OffcutIn] = Field(default=[], max_length=200)


@router.get("")
def list_builds(
    q: str = Query(default="", max_length=80),
    type: str = Query(default="", max_length=40),
    status: str = Query(default="", max_length=20),
    sort: str = Query(default="opened", pattern="^(opened|recent|oldest|yield)$"),
    page: int = Query(default=1, ge=1),
    pageSize: int = Query(default=200, ge=1, le=200),
    user=Depends(current_user),
    conn=Depends(get_db),
):
    where = "user_id = ?"
    params = [user["id"]]
    if q.strip():
        where += " AND lower(name) LIKE ?"
        params.append("%" + q.strip().lower() + "%")
    if type:
        where += " AND type = ?"
        params.append(type)
    if status:
        where += " AND status = ?"
        params.append(status)
    # Urutan yang boleh dipakai (tidak pernah memasukkan teks user ke SQL → aman dari SQL injection)
    order_by = {
        "opened": "last_opened_at DESC",
        "recent": "updated_at DESC",
        "oldest": "created_at ASC",
        "yield": "yield_net IS NULL, yield_net DESC",
    }[sort]
    total = conn.execute("SELECT COUNT(*) FROM builds WHERE " + where, params).fetchone()[0]
    rows = conn.execute(
        "SELECT * FROM builds WHERE " + where + " ORDER BY " + order_by + ", id LIMIT ? OFFSET ?",
        params + [pageSize, (page - 1) * pageSize],
    ).fetchall()
    items = []
    for row in rows:
        items.append(build_out(row))
    return {"items": items, "total": total, "page": page, "pageSize": pageSize}


@router.delete("/active")
def clear_active(user=Depends(current_user), conn=Depends(get_db)):
    conn.execute("UPDATE users SET active_build_id = NULL WHERE id = ?", (user["id"],))
    conn.commit()
    return {"ok": True}


@router.get("/{build_id}")
def get_build(build_id: str, user=Depends(current_user), conn=Depends(get_db)):
    return {"build": build_out(get_owned_build(conn, build_id, user["id"]))}


@router.put("/{build_id}")
def save_build(build_id: str, body: BuildIn, touch: int = Query(default=1, ge=0, le=1), user=Depends(current_user), conn=Depends(get_db)):
    """Simpan build baru atau revisi build yang ada. Build yang disimpan menjadi build aktif & paling kiri.
    touch=0 → hanya simpan angka (dipakai saat browser menghitung build dari seed), urutan tidak berubah."""
    if not build_id.replace("_", "").replace("-", "").isalnum() or len(build_id) < 3 or len(build_id) > 64:
        raise ApiError(422, "invalid_input", "Invalid build id.")
    design = body.design
    summary = body.summary
    design_text = json.dumps(design)
    summary_text = json.dumps(summary) if summary is not None else None
    if len(design_text) > MAX_JSON_CHARS or (summary_text and len(summary_text) > MAX_JSON_CHARS):
        raise ApiError(422, "invalid_input", "This build is too large to save.")
    build_type = design.get("type")
    if build_type not in BUILD_TYPES:
        raise ApiError(422, "invalid_input", "Unknown furniture type: " + str(build_type) + ".")
    name = str(design.get("name") or "Untitled build").strip()[:120] or "Untitled build"
    revision = design.get("revision")
    if not isinstance(revision, int) or revision < 1:
        revision = 1

    # Angka dari planner (boleh kosong jika belum dihitung)
    yield_net = None
    bdft_used = None
    sheets_used = None
    parts = None
    species = ""
    badge = ""
    if summary is not None:
        yield_net = to_number(summary.get("yield"))
        bdft_used = to_number(summary.get("bdftUsed"))
        sheets_used = to_number(summary.get("sheetsUsed"))
        parts = to_number(summary.get("parts"))
        species = str(summary.get("species") or "")[:80]
        badge = str(summary.get("badge") or "")[:40]

    existing = conn.execute("SELECT * FROM builds WHERE id = ?", (build_id,)).fetchone()
    now = now_iso()
    if existing is not None and existing["user_id"] != user["id"]:
        raise ApiError(404, "not_found", "Build not found. It may have been deleted.")
    if existing is None:
        conn.execute(
            "INSERT INTO builds (id, user_id, name, type, species, badge, status, revision, yield_net, bdft_used, sheets_used, parts, "
            "design_json, summary_json, last_opened_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (build_id, user["id"], name, build_type, species, badge, revision, yield_net, bdft_used, sheets_used, parts,
             design_text, summary_text, now, str(design.get("createdAt") or now), now),
        )
    else:
        conn.execute(
            "UPDATE builds SET name = ?, type = ?, species = ?, badge = ?, revision = ?, yield_net = ?, bdft_used = ?, sheets_used = ?, parts = ?, "
            "design_json = ?, summary_json = ?, last_opened_at = ?, updated_at = ? WHERE id = ? AND user_id = ?",
            (name, build_type, species, badge, revision, yield_net, bdft_used, sheets_used, parts,
             design_text, summary_text, now if touch else existing["last_opened_at"], now, build_id, user["id"]),
        )
    # Simpan riwayat revisi (jika nomor revisi ini sudah ada, abaikan)
    conn.execute(
        "INSERT OR IGNORE INTO build_revisions (build_id, revision, design_json, created_at) VALUES (?, ?, ?, ?)",
        (build_id, revision, design_text, now),
    )
    if touch:
        conn.execute("UPDATE users SET active_build_id = ? WHERE id = ?", (build_id, user["id"]))
    conn.commit()
    return {"build": build_out(get_owned_build(conn, build_id, user["id"]))}


@router.post("/{build_id}/open")
def open_build(build_id: str, user=Depends(current_user), conn=Depends(get_db)):
    """Dipanggil saat user membuka build → build ini jadi aktif dan pindah paling kiri di Recent builds."""
    get_owned_build(conn, build_id, user["id"])
    conn.execute("UPDATE builds SET last_opened_at = ? WHERE id = ? AND user_id = ?", (now_iso(), build_id, user["id"]))
    conn.execute("UPDATE users SET active_build_id = ? WHERE id = ?", (build_id, user["id"]))
    conn.commit()
    return {"build": build_out(get_owned_build(conn, build_id, user["id"]))}


@router.delete("/{build_id}")
def delete_build(build_id: str, user=Depends(current_user), conn=Depends(get_db)):
    get_owned_build(conn, build_id, user["id"])
    conn.execute("DELETE FROM builds WHERE id = ? AND user_id = ?", (build_id, user["id"]))
    conn.execute("UPDATE users SET active_build_id = NULL WHERE id = ? AND active_build_id = ?", (user["id"], build_id))
    conn.commit()
    return {"ok": True}


@router.post("/{build_id}/reserve")
def reserve_build(build_id: str, body: ReserveIn, user=Depends(current_user), conn=Depends(get_db)):
    """
    Kurangi stok sesuai hasil planner + catat offcut, dalam SATU transaksi.

    Idempoten: jika revisi yang sama sudah di-reserve (misal tombol diklik dua kali),
    server tidak memotong stok lagi dan mengembalikan hasil sebelumnya.
    Revisi baru hanya memotong SELISIH dari reservasi sebelumnya.
    """
    conn.isolation_level = None           # kita atur transaksi sendiri
    conn.execute("BEGIN IMMEDIATE")       # kunci tulis: request kedua menunggu sampai yang pertama selesai
    try:
        build = conn.execute("SELECT * FROM builds WHERE id = ? AND user_id = ?", (build_id, user["id"])).fetchone()
        if build is None:
            raise ApiError(404, "not_found", "Build not found. It may have been deleted.")
        if body.revision != build["revision"]:
            raise ApiError(409, "stale_revision", "This build changed since you opened it. Reload the page and try again.")

        if build["reserved_revision"] == body.revision:
            conn.execute("ROLLBACK")
            log.info("reserve_repeat build_id=%s revision=%s", build_id, body.revision)
            return {"alreadyReserved": True, "offcutsLogged": 0, "build": build_out(build), "stock": stock_for(conn, user)}

        previous = json.loads(build["reserved_json"] or "{}")
        next_reserved = {}
        for group in body.groups:
            already = previous.get(group.stockId, 0)
            extra = group.boards - already          # hanya selisihnya yang dipotong
            lot = conn.execute("SELECT * FROM stock_lots WHERE id = ?", (group.stockId,)).fetchone()
            if lot is None:
                raise ApiError(409, "stock_missing", "A stock lot used by this build was removed. Revise the material and try again.")
            if extra > lot["quantity"]:
                raise ApiError(409, "insufficient_stock",
                               "Not enough " + lot["species"] + " in stock: need " + str(extra) + " more, " + str(lot["quantity"]) + " available. Revise the build or ask an admin to add stock.")
            conn.execute("UPDATE stock_lots SET quantity = quantity - ?, updated_at = ? WHERE id = ?", (extra, now_iso(), group.stockId))
            next_reserved[group.stockId] = group.boards

        # Stok yang tidak dipakai lagi (misal setelah ganti material) dikembalikan
        for stock_id in previous:
            if stock_id not in next_reserved:
                conn.execute("UPDATE stock_lots SET quantity = quantity + ?, updated_at = ? WHERE id = ?", (previous[stock_id], now_iso(), stock_id))

        logged = 0
        offcuts_logged = build["offcuts_logged"]
        if body.logOffcuts and not offcuts_logged:
            offcuts_logged = 1
            for oc in body.offcuts:
                insert_lot(conn, {
                    "species": oc.species, "category": "offcut", "grade": "Offcut Bin", "cut": "",
                    "thickness": oc.thickness, "length": oc.length, "width": oc.width, "quantity": oc.quantity,
                    "moisture": oc.moisture, "notes": oc.notes,
                })
                logged += oc.quantity

        conn.execute(
            "UPDATE builds SET reserved_json = ?, reserved_revision = ?, offcuts_logged = ?, "
            "status = CASE WHEN status = 'ordered' THEN 'ordered' ELSE 'reserved' END, updated_at = ? WHERE id = ? AND user_id = ?",
            (json.dumps(next_reserved), body.revision, offcuts_logged, now_iso(), build_id, user["id"]),
        )
        conn.execute("COMMIT")
    except Exception:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
        raise
    log.info("reserve_done build_id=%s revision=%s offcuts=%s", build_id, body.revision, logged)
    fresh = conn.execute("SELECT * FROM builds WHERE id = ?", (build_id,)).fetchone()
    return {"alreadyReserved": False, "offcutsLogged": logged, "build": build_out(fresh), "stock": stock_for(conn, user)}


def stock_for(conn, user):
    rows = conn.execute("SELECT * FROM stock_lots ORDER BY created_at, id").fetchall()
    items = []
    for row in rows:
        if user["role"] == "admin":
            items.append(lot_full(row))
        else:
            items.append(lot_for_planner(row))
    return items
