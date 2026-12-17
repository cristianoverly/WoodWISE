"""
prices.py — Tabel harga (Rupiah).

  GET /api/prices   semua user login (dibutuhkan untuk menghitung Order Summary)
  PUT /api/prices   admin saja (simpan banyak baris sekaligus)
"""
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from .. import config
from ..db import get_db, now_iso
from ..security import current_user, require_admin

router = APIRouter(prefix="/api/prices", tags=["prices"])


class PriceRow(BaseModel):
    kind: str = Field(pattern="^(species_bdft|sheet|cut_fee|hardware_pack|delivery)$")
    key: str = Field(min_length=1, max_length=40)
    label: str = Field(default="", max_length=80)
    price: float = Field(ge=0, le=1_000_000_000)


class PricesIn(BaseModel):
    items: list[PriceRow] = Field(min_length=1, max_length=200)


def load_prices(conn):
    rows = conn.execute("SELECT * FROM price_list ORDER BY kind, id").fetchall()
    items = []
    for row in rows:
        items.append({"kind": row["kind"], "key": row["key"], "label": row["label"], "price": row["price"], "updatedAt": row["updated_at"]})
    return items


@router.get("")
def get_prices(user=Depends(current_user), conn=Depends(get_db)):
    return {"currency": config.CURRENCY, "taxRate": config.TAX_RATE, "items": load_prices(conn)}


@router.put("")
def put_prices(body: PricesIn, admin=Depends(require_admin), conn=Depends(get_db)):
    now = now_iso()
    for item in body.items:
        # UPSERT: jika (kind, key) sudah ada → ubah harganya, jika belum → tambah baris baru
        conn.execute(
            "INSERT INTO price_list (kind, key, label, price, updated_at) VALUES (?, ?, ?, ?, ?) "
            "ON CONFLICT(kind, key) DO UPDATE SET label = excluded.label, price = excluded.price, updated_at = excluded.updated_at",
            (item.kind, item.key.strip().lower(), item.label.strip(), round(item.price), now),
        )
    conn.commit()
    return {"currency": config.CURRENCY, "taxRate": config.TAX_RATE, "items": load_prices(conn)}
