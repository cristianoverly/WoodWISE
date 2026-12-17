"""
stock.py — Stok kayu workshop.

  GET    /api/stock               admin  : daftar lot lengkap
  POST   /api/stock               admin  : tambah lot
  PATCH  /api/stock/{id}          admin  : ubah lot
  DELETE /api/stock/{id}          admin  : hapus lot
  GET    /api/stock/planning      semua  : data minimal yang dibutuhkan planner.js (tanpa catatan/grade/lokasi)
  GET    /api/stock/availability  semua  : ringkasan ketersediaan (untuk tampilan role user)
"""
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..db import get_db, now_iso
from ..errors import ApiError
from ..security import current_user, require_admin, new_id

router = APIRouter(prefix="/api/stock", tags=["stock"])

MM_PER_INCH = 25.4


def board_feet(row):
    """Board feet = (tebal inch × lebar inch × panjang inch) / 144 × jumlah — rumus sama dengan store.js."""
    t = row["thickness"] / MM_PER_INCH
    w = row["width"] / MM_PER_INCH
    l = row["length"] / MM_PER_INCH
    return t * w * l / 144 * row["quantity"]


def lot_full(row):
    return {
        "id": row["id"], "species": row["species"], "category": row["category"], "grade": row["grade"], "cut": row["cut"],
        "thickness": row["thickness"], "length": row["length"], "width": row["width"], "quantity": row["quantity"],
        "moisture": row["moisture"], "notes": row["notes"], "createdAt": row["created_at"], "updatedAt": row["updated_at"],
    }


def lot_for_planner(row):
    """Hanya kolom yang dibutuhkan planner. Catatan (lokasi rak), grade & cut tidak dikirim ke role user."""
    return {
        "id": row["id"], "species": row["species"], "category": row["category"], "grade": "", "cut": "",
        "thickness": row["thickness"], "length": row["length"], "width": row["width"], "quantity": row["quantity"],
        "moisture": row["moisture"], "notes": "", "createdAt": row["created_at"], "updatedAt": row["updated_at"],
    }


class StockIn(BaseModel):
    species: str = Field(min_length=1, max_length=80)
    category: str = Field(pattern="^(hardwood|sheet|offcut)$")
    grade: str = Field(default="", max_length=60)
    cut: str = Field(default="", max_length=60)
    thickness: float = Field(gt=0, le=300)
    length: float = Field(gt=0, le=6000)
    width: float = Field(gt=0, le=2500)
    quantity: int = Field(ge=0, le=100000)
    moisture: float = Field(ge=0, le=100)
    notes: str = Field(default="", max_length=500)


class StockPatch(BaseModel):
    species: str | None = Field(default=None, min_length=1, max_length=80)
    category: str | None = Field(default=None, pattern="^(hardwood|sheet|offcut)$")
    grade: str | None = Field(default=None, max_length=60)
    cut: str | None = Field(default=None, max_length=60)
    thickness: float | None = Field(default=None, gt=0, le=300)
    length: float | None = Field(default=None, gt=0, le=6000)
    width: float | None = Field(default=None, gt=0, le=2500)
    quantity: int | None = Field(default=None, ge=0, le=100000)
    moisture: float | None = Field(default=None, ge=0, le=100)
    notes: str | None = Field(default=None, max_length=500)


def insert_lot(conn, data):
    """Dipakai juga oleh reserve (catat offcut) dan seed."""
    now = now_iso()
    lot_id = new_id("stk")
    conn.execute(
        "INSERT INTO stock_lots (id, species, category, grade, cut, thickness, length, width, quantity, moisture, notes, created_at, updated_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (lot_id, data["species"].strip(), data["category"], data.get("grade", "").strip(), data.get("cut", "").strip(),
         data["thickness"], data["length"], data["width"], data["quantity"], data.get("moisture", 0), data.get("notes", "").strip(), now, now),
    )
    return lot_id


@router.get("")
def list_stock(admin=Depends(require_admin), conn=Depends(get_db)):
    rows = conn.execute("SELECT * FROM stock_lots ORDER BY created_at, id").fetchall()
    result = []
    for row in rows:
        result.append(lot_full(row))
    return {"items": result}


@router.get("/planning")
def planning_stock(user=Depends(current_user), conn=Depends(get_db)):
    rows = conn.execute("SELECT * FROM stock_lots ORDER BY created_at, id").fetchall()
    result = []
    for row in rows:
        if user["role"] == "admin":
            result.append(lot_full(row))
        else:
            result.append(lot_for_planner(row))
    return {"items": result}


@router.get("/availability")
def availability(user=Depends(current_user), conn=Depends(get_db)):
    """Ringkasan per jenis kayu + kategori: cukup/tidak, tanpa daftar lot."""
    rows = conn.execute("SELECT * FROM stock_lots").fetchall()
    groups = {}
    order = []
    for row in rows:
        key = row["species"] + "|" + row["category"]
        if key not in groups:
            groups[key] = {"species": row["species"], "category": row["category"], "quantity": 0, "boardFeet": 0.0}
            order.append(key)
        groups[key]["quantity"] += row["quantity"]
        if row["category"] != "sheet":
            groups[key]["boardFeet"] += board_feet(row)
    items = []
    for key in order:
        g = groups[key]
        g["available"] = g["quantity"] > 0
        g["boardFeet"] = round(g["boardFeet"], 1)
        items.append(g)
    return {"items": items}


@router.post("", status_code=201)
def add_stock(body: StockIn, admin=Depends(require_admin), conn=Depends(get_db)):
    lot_id = insert_lot(conn, body.model_dump())
    conn.commit()
    row = conn.execute("SELECT * FROM stock_lots WHERE id = ?", (lot_id,)).fetchone()
    return {"item": lot_full(row)}


@router.patch("/{lot_id}")
def update_stock(lot_id: str, body: StockPatch, admin=Depends(require_admin), conn=Depends(get_db)):
    row = conn.execute("SELECT * FROM stock_lots WHERE id = ?", (lot_id,)).fetchone()
    if row is None:
        raise ApiError(404, "not_found", "This stock lot no longer exists. Reload the page.")
    merged = lot_full(row)
    changes = body.model_dump(exclude_none=True)
    for key in changes:
        merged[key] = changes[key]
    conn.execute(
        "UPDATE stock_lots SET species = ?, category = ?, grade = ?, cut = ?, thickness = ?, length = ?, width = ?, quantity = ?, moisture = ?, notes = ?, updated_at = ? WHERE id = ?",
        (merged["species"].strip(), merged["category"], merged["grade"].strip(), merged["cut"].strip(), merged["thickness"], merged["length"],
         merged["width"], merged["quantity"], merged["moisture"], merged["notes"].strip(), now_iso(), lot_id),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM stock_lots WHERE id = ?", (lot_id,)).fetchone()
    return {"item": lot_full(row)}


@router.delete("/{lot_id}")
def delete_stock(lot_id: str, admin=Depends(require_admin), conn=Depends(get_db)):
    cur = conn.execute("DELETE FROM stock_lots WHERE id = ?", (lot_id,))
    conn.commit()
    if cur.rowcount == 0:
        raise ApiError(404, "not_found", "This stock lot no longer exists. Reload the page.")
    return {"ok": True}
