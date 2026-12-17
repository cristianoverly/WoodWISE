"""
seed.py — Mengisi database dengan data contoh supaya demo langsung bisa dipakai.

Menjalankan (dari folder WOOD-WISE, virtual environment aktif):
    py -m backend.seed            → tambah data yang belum ada (aman dijalankan berulang)
    py -m backend.seed --reset    → HAPUS database lalu isi ulang dari nol

Yang diisi:
  1. Akun admin pertama dari backend/.env (ADMIN_EMAIL, ADMIN_PASSWORD)
  2. Akun demo role user: demo@woodwise.app / woodwise123
  3. 6 lot stok contoh, tabel harga contoh (Rupiah), 3 build contoh milik akun demo

Catatan: angka build (yield, bd ft) TIDAK ditulis di sini. planner.js di browser menghitungnya
saat akun demo pertama kali login (build ditandai needsCompute), jadi planner tetap satu-satunya sumber angka.
"""
import json
import sys

from . import config
from .db import connect, init_db, now_iso
from .security import hash_password

DEMO_EMAIL = "demo@woodwise.app"
DEMO_PASSWORD = "woodwise123"

DEMO_STOCK = [
    ("stk_demo_1", "American White Oak", "hardwood", "FAS", "Kiln-Dried", 50, 230, 2440, 12, 7.4, "Rack A · quartersawn mix"),
    ("stk_demo_2", "American White Oak", "hardwood", "Select & Better", "", 25, 200, 2440, 13, 7.8, "Rack A lower shelf"),
    ("stk_demo_3", "Baltic Birch Plywood", "sheet", "B/BB Grade", "", 18, 1220, 2440, 10, 8.1, "Sheet cart 1"),
    ("stk_demo_4", "Baltic Birch Plywood", "sheet", "B/BB Grade", "", 12, 1220, 2440, 4, 8.0, "Sheet cart 1"),
    ("stk_demo_5", "Black Walnut", "offcut", "Offcut Bin", "", 38, 150, 600, 26, 7.2, "Scrap rack, mixed figure"),
    ("stk_demo_6", "Hard Maple", "hardwood", "#1 Common", "", 25, 190, 2440, 15, 10.6, "Arrived last week — acclimating"),
    ("stk_demo_7", "Teak (Jati)", "hardwood", "FAS", "Kiln-Dried", 50, 200, 2440, 8, 9.2, "Rack B · jati Jepara"),
]

# Harga CONTOH dalam Rupiah — bukan harga pasar. Admin wajib menyesuaikan dengan harga pemasok.
DEMO_PRICES = [
    ("species_bdft", "walnut", "Walnut (per bd ft)", 260000),
    ("species_bdft", "teak", "Teak / jati (per bd ft)", 450000),
    ("species_bdft", "jati", "Jati (per bd ft)", 450000),
    ("species_bdft", "cherry", "Cherry (per bd ft)", 200000),
    ("species_bdft", "oak", "Oak (per bd ft)", 185000),
    ("species_bdft", "mahogany", "Mahogany / mahoni (per bd ft)", 225000),
    ("species_bdft", "maple", "Maple (per bd ft)", 140000),
    ("species_bdft", "ash", "Ash (per bd ft)", 120000),
    ("species_bdft", "pine", "Pine / pinus (per bd ft)", 65000),
    ("species_bdft", "default", "Other species (per bd ft)", 145000),
    ("sheet", "birch", "Birch plywood (per sheet)", 1500000),
    ("sheet", "default", "Other sheet goods (per sheet)", 1100000),
    ("cut_fee", "per_part", "Cutting fee (per part)", 25000),
    ("hardware_pack", "trestleTable", "Hardware pack: trestle table", 900000),
    ("hardware_pack", "legTable", "Hardware pack: table / desk", 750000),
    ("hardware_pack", "bench", "Hardware pack: bench", 550000),
    ("hardware_pack", "chair", "Hardware pack: chair", 400000),
    ("hardware_pack", "cabinet", "Hardware pack: cabinet", 850000),
    ("hardware_pack", "bookshelf", "Hardware pack: bookshelf", 550000),
    ("hardware_pack", "wallShelf", "Hardware pack: wall shelves", 350000),
    ("delivery", "freight", "Flatbed freight", 750000),
    ("delivery", "pickup", "Workshop pickup", 0),
    ("delivery", "parcel", "Hardware parcel", 50000),
]

# Desain mentah (hanya tipe + ukuran + stok). Planner melengkapi & menghitung di browser.
DEMO_BUILDS = [
    {"id": "dsg_demo_shelf", "type": "wallShelf", "name": "Walnut Wall Shelves", "params": {"L": 580, "W": 220, "N": 2},
     "stockId": "stk_demo_5", "offcutStockId": None, "revision": 1, "prompt": "Walnut shelves from offcuts"},
    {"id": "dsg_demo_cabinet", "type": "cabinet", "name": "Baltic Birch Shop Cabinet", "params": {"L": 900, "W": 500, "H": 880},
     "stockId": "stk_demo_3", "offcutStockId": None, "revision": 1, "prompt": "Baltic birch shop cabinet (18mm)"},
    {"id": "dsg_demo_table", "type": "trestleTable", "name": "White Oak Trestle Table", "params": {"L": 2100, "W": 950, "H": 750, "T": 42},
     "stockId": "stk_demo_1", "offcutStockId": "stk_demo_5", "revision": 2, "prompt": "6-seat white oak trestle table (8/4)"},
]


def ensure_user(conn, user_id, email, name, workshop, role, password):
    row = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
    if row is not None:
        print("  - akun sudah ada:", email)
        return row["id"]
    now = now_iso()
    conn.execute(
        "INSERT INTO users (id, email, name, workshop, role, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (user_id, email, name, workshop, role, hash_password(password), now, now),
    )
    print("  + akun dibuat:", email, "(" + role + ")")
    return user_id


def main():
    if "--reset" in sys.argv and config.DATABASE_PATH.exists():
        config.DATABASE_PATH.unlink()
        for suffix in ["-wal", "-shm"]:
            extra = config.DATABASE_PATH.with_name(config.DATABASE_PATH.name + suffix)
            if extra.exists():
                extra.unlink()
        print("Database lama dihapus.")

    init_db()
    conn = connect()
    now = now_iso()
    print("Mengisi database:", config.DATABASE_PATH)

    # 1. Admin pertama (hanya dari .env, tidak lewat form register publik)
    if config.ADMIN_EMAIL and config.ADMIN_PASSWORD:
        if len(config.ADMIN_PASSWORD) < 8:
            print("  ! ADMIN_PASSWORD minimal 8 karakter. Admin TIDAK dibuat.")
        else:
            ensure_user(conn, "usr_admin", config.ADMIN_EMAIL.strip().lower(), config.ADMIN_NAME, "Wood Wise Workshop", "admin", config.ADMIN_PASSWORD)
    else:
        print("  ! ADMIN_EMAIL / ADMIN_PASSWORD belum diisi di backend/.env. Admin TIDAK dibuat.")

    # 2. Akun demo (role user)
    demo_id = ensure_user(conn, "usr_demo", DEMO_EMAIL, "Marcus Vance", "Vance Custom Joinery", "user", DEMO_PASSWORD)

    # 3. Stok contoh (hanya jika tabel stok masih kosong)
    count = conn.execute("SELECT COUNT(*) FROM stock_lots").fetchone()[0]
    if count == 0:
        for lot in DEMO_STOCK:
            conn.execute(
                "INSERT INTO stock_lots (id, species, category, grade, cut, thickness, width, length, quantity, moisture, notes, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                lot + (now, now),
            )
        print("  +", len(DEMO_STOCK), "lot stok contoh")
    else:
        print("  - stok sudah berisi", count, "lot (tidak diubah)")

    # 4. Harga contoh (baris yang sudah ada tidak ditimpa)
    added = 0
    for kind, key, label, price in DEMO_PRICES:
        cur = conn.execute("INSERT OR IGNORE INTO price_list (kind, key, label, price, updated_at) VALUES (?, ?, ?, ?, ?)", (kind, key, label, price, now))
        added += cur.rowcount
    print("  +", added, "baris harga (Rupiah, contoh)")

    # 5. Build contoh milik akun demo
    has_builds = conn.execute("SELECT COUNT(*) FROM builds WHERE user_id = ?", (demo_id,)).fetchone()[0]
    if has_builds == 0:
        for index, d in enumerate(DEMO_BUILDS):
            design = dict(d)
            design["notes"] = []
            design["committed"] = False
            design["createdAt"] = now
            design["updatedAt"] = now
            # last_opened_at: build terakhir di daftar = paling baru (paling kiri di Recent builds)
            opened = "2026-01-01T00:00:0" + str(index) + ".000Z"
            conn.execute(
                "INSERT INTO builds (id, user_id, name, type, status, revision, design_json, summary_json, last_opened_at, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, 'draft', ?, ?, NULL, ?, ?, ?)",
                (d["id"], demo_id, d["name"], d["type"], d["revision"], json.dumps(design), opened, now, now),
            )
            conn.execute("INSERT OR IGNORE INTO build_revisions (build_id, revision, design_json, created_at) VALUES (?, ?, ?, ?)",
                         (d["id"], d["revision"], json.dumps(design), now))
        conn.execute("UPDATE users SET active_build_id = ? WHERE id = ?", (DEMO_BUILDS[-1]["id"], demo_id))
        print("  +", len(DEMO_BUILDS), "build contoh untuk", DEMO_EMAIL)
    else:
        print("  - akun demo sudah punya build (tidak diubah)")

    conn.commit()
    conn.close()
    print("Selesai. Jalankan server: py -m uvicorn backend.main:app --reload")


if __name__ == "__main__":
    main()
