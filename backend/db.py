"""
db.py — Koneksi SQLite dan skema tabel.

Aturan data (invarian) dipaksakan oleh DATABASE, bukan hanya oleh kode Python:
  - CHECK    : nilai harus memenuhi syarat (misal role hanya 'user' / 'admin')
  - UNIQUE   : tidak boleh ada dua baris dengan nilai sama (misal email)
  - NOT NULL : kolom wajib diisi
  - FOREIGN KEY (FK) : baris harus menunjuk ke baris lain yang benar-benar ada
Jadi walaupun ada bug di kode, data yang melanggar aturan tetap ditolak.
"""
import sqlite3
from datetime import datetime, timezone

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id              TEXT PRIMARY KEY,
    email           TEXT NOT NULL UNIQUE CHECK (email = lower(email) AND length(email) BETWEEN 3 AND 254),
    name            TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
    workshop        TEXT NOT NULL DEFAULT '',
    role            TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    password_hash   TEXT NOT NULL,
    avatar          TEXT NOT NULL DEFAULT '',
    settings_json   TEXT NOT NULL DEFAULT '{}',
    active_build_id TEXT,
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);

-- Token login. Yang disimpan hanya HASH token, jadi jika file database bocor token tidak bisa dipakai.
CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash  TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TEXT NOT NULL,
    expires_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);

-- Stok milik workshop (bersama). Hanya admin yang boleh mengubah langsung.
CREATE TABLE IF NOT EXISTS stock_lots (
    id          TEXT PRIMARY KEY,
    species     TEXT NOT NULL CHECK (length(species) BETWEEN 1 AND 80),
    category    TEXT NOT NULL CHECK (category IN ('hardwood', 'sheet', 'offcut')),
    grade       TEXT NOT NULL DEFAULT '',
    cut         TEXT NOT NULL DEFAULT '',
    thickness   REAL NOT NULL CHECK (thickness > 0),
    length      REAL NOT NULL CHECK (length > 0),
    width       REAL NOT NULL CHECK (width > 0),
    quantity    INTEGER NOT NULL CHECK (quantity >= 0),
    moisture    REAL NOT NULL DEFAULT 0 CHECK (moisture >= 0 AND moisture <= 100),
    notes       TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);

-- Tabel harga yang dikelola admin.
--   species_bdft  : harga per board foot, key = kata kunci jenis kayu ("walnut", "oak", "default")
--   sheet         : harga per lembar, key = kata kunci ("birch", "default")
--   cut_fee       : ongkos potong per komponen, key = "per_part"
--   hardware_pack : paket hardware per jenis furnitur, key = tipe templat ("bench", "chair", ...)
--   delivery      : ongkos kirim, key = "freight" / "pickup" / "parcel"
CREATE TABLE IF NOT EXISTS price_list (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    kind        TEXT NOT NULL CHECK (kind IN ('species_bdft', 'sheet', 'cut_fee', 'hardware_pack', 'delivery')),
    key         TEXT NOT NULL CHECK (length(key) BETWEEN 1 AND 40),
    label       TEXT NOT NULL DEFAULT '',
    price       REAL NOT NULL CHECK (price >= 0),
    updated_at  TEXT NOT NULL,
    UNIQUE (kind, key)
);

-- Build milik satu user. Angka (yield, bd ft, dll.) SELALU dihitung planner.js di browser.
CREATE TABLE IF NOT EXISTS builds (
    id                TEXT PRIMARY KEY,
    user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name              TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    type              TEXT NOT NULL,
    species           TEXT NOT NULL DEFAULT '',
    badge             TEXT NOT NULL DEFAULT '',
    status            TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'reserved', 'ordered')),
    revision          INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
    yield_net         REAL,
    bdft_used         REAL,
    sheets_used       INTEGER,
    parts             INTEGER,
    design_json       TEXT NOT NULL,
    summary_json      TEXT,            -- NULL = belum dihitung planner (misal build dari seed)
    reserved_json     TEXT NOT NULL DEFAULT '{}',
    reserved_revision INTEGER,
    offcuts_logged    INTEGER NOT NULL DEFAULT 0 CHECK (offcuts_logged IN (0, 1)),
    last_opened_at    TEXT NOT NULL,
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_builds_user_opened ON builds(user_id, last_opened_at);

CREATE TABLE IF NOT EXISTS build_revisions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    build_id    TEXT NOT NULL REFERENCES builds(id) ON DELETE CASCADE,
    revision    INTEGER NOT NULL CHECK (revision >= 1),
    design_json TEXT NOT NULL,
    created_at  TEXT NOT NULL,
    UNIQUE (build_id, revision)
);

CREATE TABLE IF NOT EXISTS chat_sessions (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title       TEXT NOT NULL DEFAULT 'New chat',
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_user ON chat_sessions(user_id, updated_at);

CREATE TABLE IF NOT EXISTS chat_messages (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id  TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    role        TEXT NOT NULL CHECK (role IN ('user', 'ai')),
    text        TEXT NOT NULL DEFAULT '',
    html        TEXT NOT NULL DEFAULT '',
    steps_json  TEXT NOT NULL DEFAULT '[]',
    created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id, id);

CREATE TABLE IF NOT EXISTS orders (
    id               TEXT PRIMARY KEY,
    user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    build_id         TEXT REFERENCES builds(id) ON DELETE SET NULL,
    build_name       TEXT NOT NULL,
    build_revision   INTEGER NOT NULL,
    idempotency_key  TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 80),
    delivery_key     TEXT NOT NULL,
    lines_json       TEXT NOT NULL,
    address_json     TEXT NOT NULL,
    payment_json     TEXT NOT NULL,
    subtotal         REAL NOT NULL CHECK (subtotal >= 0),
    delivery_price   REAL NOT NULL CHECK (delivery_price >= 0),
    tax              REAL NOT NULL CHECK (tax >= 0),
    total            REAL NOT NULL CHECK (total >= 0),
    currency         TEXT NOT NULL,
    status           TEXT NOT NULL DEFAULT 'Confirmed' CHECK (status IN ('Confirmed', 'Cancelled')),
    created_at       TEXT NOT NULL,
    UNIQUE (user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at);
"""


def now_iso():
    """Waktu sekarang dalam format ISO UTC, contoh 2026-12-14T09:30:00.123Z (sama dengan JavaScript)."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def connect():
    """Buka koneksi baru. Setiap request memakai koneksinya sendiri (aman untuk SQLite)."""
    config.DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    # check_same_thread=False: FastAPI bisa menjalankan bagian-bagian satu request di thread berbeda.
    # Aman karena setiap request punya koneksinya sendiri dan memakainya secara berurutan.
    conn = sqlite3.connect(config.DATABASE_PATH, timeout=10, check_same_thread=False)
    conn.row_factory = sqlite3.Row          # baris bisa dibaca seperti dict: row["email"]
    conn.execute("PRAGMA foreign_keys = ON")  # SQLite baru mengecek FK jika ini dinyalakan
    conn.execute("PRAGMA journal_mode = WAL")  # baca & tulis bersamaan lebih lancar
    return conn


def init_db():
    conn = connect()
    try:
        conn.executescript(SCHEMA)
        conn.commit()
    finally:
        conn.close()


def get_db():
    """Dipakai FastAPI (Depends) — membuka koneksi untuk satu request lalu menutupnya."""
    conn = connect()
    try:
        yield conn
    finally:
        conn.close()
