"""
orders.py — Order (pembayaran DEMO, tidak ada uang yang ditarik).

Total SELALU dihitung ulang di server dari angka build + tabel harga, supaya harga
tidak bisa diubah dari browser. Rumus (Rupiah, dibulatkan ke rupiah terdekat):

  kayu      = Σ per material: (sheet → harga per lembar × lembar dipakai)
                              (lainnya → harga per bd ft × bd ft dipakai)
  potong    = jumlah komponen kayu × ongkos potong per komponen
  kit       = kayu + potong                 (tidak dihitung jika pengiriman "parcel")
  hardware  = paket hardware untuk jenis furnitur
  subtotal  = kit + hardware
  pajak     = subtotal × TAX_RATE
  total     = subtotal + ongkos kirim + pajak

Rumus yang sama ada di planner.js (estimatePrice) untuk tampilan langsung di browser.

Idempoten: browser mengirim header "Idempotency-Key" (dibuat sekali saat form dibuka).
Jika tombol Pay diklik dua kali, key-nya sama → order yang sudah ada dikembalikan, tidak dibuat dua kali.
"""
import json
import logging
import secrets
import sqlite3

from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, Field

from .. import config
from ..db import get_db, now_iso
from ..errors import ApiError
from ..security import current_user

router = APIRouter(prefix="/api/orders", tags=["orders"])
log = logging.getLogger("woodwise")

PAYMENT_METHODS = ["Demo card", "Net-30 Trade"]


class AddressIn(BaseModel):
    contact: str = Field(min_length=2, max_length=120)
    workshop: str = Field(default="", max_length=120)
    street: str = Field(default="", max_length=200)
    city: str = Field(default="", max_length=120)
    postal: str = Field(default="", max_length=20)


class PaymentIn(BaseModel):
    method: str = Field(max_length=40)
    ref: str = Field(default="", max_length=40)   # hanya "•••• 4242" atau nomor PO — nomor kartu TIDAK dikirim


class OrderIn(BaseModel):
    buildId: str = Field(min_length=3, max_length=64)
    delivery: str = Field(pattern="^(freight|pickup|parcel)$")
    address: AddressIn
    payment: PaymentIn


def price_tables(conn):
    rows = conn.execute("SELECT * FROM price_list ORDER BY kind, id").fetchall()
    tables = {"species_bdft": [], "sheet": [], "cut_fee": [], "hardware_pack": [], "delivery": []}
    for row in rows:
        tables[row["kind"]].append(row)
    return tables


def find_price(rows, name):
    """Cari harga yang key-nya ada di dalam nama (contoh key 'walnut' cocok dengan 'Black Walnut').
    Jika tidak ada yang cocok, pakai baris dengan key 'default'."""
    lower = (name or "").lower()
    fallback = 0
    for row in rows:
        if row["key"] == "default":
            fallback = row["price"]
        elif row["key"] in lower:
            return row["price"]
    return fallback


def find_exact(rows, key):
    fallback = 0
    for row in rows:
        if row["key"] == key:
            return row["price"]
        if row["key"] == "default":
            fallback = row["price"]
    return fallback


def compute_quote(conn, build, delivery_key):
    if build["summary_json"] is None:
        raise ApiError(409, "build_not_computed", "This build hasn't been calculated yet. Open it once in the 3D optimizer, then order again.")
    summary = json.loads(build["summary_json"])
    tables = price_tables(conn)
    materials = summary.get("materials") or []
    wood = 0.0
    amount_parts = []
    for m in materials:
        if m.get("category") == "sheet":
            sheets = int(m.get("boardsUsed") or 0)
            wood += find_price(tables["sheet"], m.get("species")) * sheets
            amount_parts.append(str(sheets) + " sheets " + str(m.get("species") or ""))
        else:
            bdft = float(m.get("bdftUsed") or 0)
            wood += find_price(tables["species_bdft"], m.get("species")) * bdft
            amount_parts.append(str(round(bdft, 1)) + " bd ft " + str(m.get("species") or ""))
    parts = int(summary.get("parts") or 0)
    cutting = parts * find_exact(tables["cut_fee"], "per_part")
    hardware = find_exact(tables["hardware_pack"], build["type"])
    delivery_price = find_exact(tables["delivery"], delivery_key)

    lines = []
    if delivery_key != "parcel":   # "parcel" hanya mengirim hardware, tanpa kayu
        lines.append({"label": build["name"] + " kit", "sub": " + ".join(amount_parts) + " · " + str(parts) + " cut parts", "price": round(wood + cutting)})
    lines.append({"label": "Hardware, fasteners & finish", "sub": "Hardware pack for this furniture type", "price": round(hardware)})
    subtotal = 0
    for line in lines:
        subtotal += line["price"]
    tax = round(subtotal * config.TAX_RATE)
    total = subtotal + round(delivery_price) + tax
    return {"lines": lines, "subtotal": subtotal, "deliveryPrice": round(delivery_price), "tax": tax, "total": total}


def order_out(row):
    return {
        "id": row["id"], "buildId": row["build_id"], "name": row["build_name"], "revision": row["build_revision"],
        "delivery": row["delivery_key"], "lines": json.loads(row["lines_json"]), "address": json.loads(row["address_json"]),
        "payment": json.loads(row["payment_json"]), "subtotal": row["subtotal"], "deliveryPrice": row["delivery_price"],
        "tax": row["tax"], "total": row["total"], "currency": row["currency"], "status": row["status"], "createdAt": row["created_at"],
    }


@router.get("")
def list_orders(user=Depends(current_user), conn=Depends(get_db)):
    rows = conn.execute("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 100", (user["id"],)).fetchall()
    items = []
    for row in rows:
        items.append(order_out(row))
    return {"items": items}


@router.post("", status_code=201)
def create_order(body: OrderIn, idempotency_key: str = Header(default=None, alias="Idempotency-Key"),
                 user=Depends(current_user), conn=Depends(get_db)):
    if not idempotency_key or len(idempotency_key) < 8 or len(idempotency_key) > 80:
        raise ApiError(400, "missing_idempotency_key", "Reload the page and try again (missing order key).")
    if body.payment.method not in PAYMENT_METHODS:
        raise ApiError(422, "invalid_input", "Choose a payment method.", {"method": "Choose a payment method."})

    # Klik kedua dengan key yang sama → kembalikan order yang sudah ada
    existing = conn.execute("SELECT * FROM orders WHERE user_id = ? AND idempotency_key = ?", (user["id"], idempotency_key)).fetchone()
    if existing is not None:
        return {"order": order_out(existing), "repeated": True}

    build = conn.execute("SELECT * FROM builds WHERE id = ? AND user_id = ?", (body.buildId, user["id"])).fetchone()
    if build is None:
        raise ApiError(404, "not_found", "Build not found. Choose another build.")
    quote = compute_quote(conn, build, body.delivery)
    order_id = "WW-" + secrets.token_hex(3).upper()
    try:
        conn.execute(
            "INSERT INTO orders (id, user_id, build_id, build_name, build_revision, idempotency_key, delivery_key, lines_json, address_json, "
            "payment_json, subtotal, delivery_price, tax, total, currency, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (order_id, user["id"], build["id"], build["name"], build["revision"], idempotency_key, body.delivery,
             json.dumps(quote["lines"]), json.dumps(body.address.model_dump()), json.dumps(body.payment.model_dump()),
             quote["subtotal"], quote["deliveryPrice"], quote["tax"], quote["total"], config.CURRENCY, now_iso()),
        )
        conn.execute("UPDATE builds SET status = 'ordered' WHERE id = ? AND user_id = ?", (build["id"], user["id"]))
        conn.commit()
    except sqlite3.IntegrityError:
        # Dua klik datang bersamaan: yang kedua kalah oleh UNIQUE(user_id, idempotency_key)
        conn.rollback()
        existing = conn.execute("SELECT * FROM orders WHERE user_id = ? AND idempotency_key = ?", (user["id"], idempotency_key)).fetchone()
        if existing is None:
            raise
        return {"order": order_out(existing), "repeated": True}
    log.info("order_created order_id=%s build_id=%s total=%s", order_id, build["id"], quote["total"])
    row = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
    return {"order": order_out(row), "repeated": False}
