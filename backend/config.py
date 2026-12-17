"""
config.py — Membaca pengaturan dari file backend/.env.

File .env berisi baris "NAMA=nilai". File ini TIDAK boleh di-commit ke Git
(sudah ada di .gitignore) karena nanti berisi password admin dan API key AI.
"""
import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_DIR = BACKEND_DIR.parent          # folder WOOD-WISE (berisi file HTML)
ENV_FILE = BACKEND_DIR / ".env"


def load_env_file(path):
    """Baca file .env sederhana: setiap baris NAMA=nilai. Baris kosong & '#' dilewati."""
    values = {}
    if not path.exists():
        return values
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line == "" or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        values[name.strip()] = value.strip().strip('"').strip("'")
    return values


_env = load_env_file(ENV_FILE)


def setting(name, default=None):
    """Urutan prioritas: variabel environment Windows → file .env → nilai default."""
    if name in os.environ:
        return os.environ[name]
    if name in _env:
        return _env[name]
    return default


DATABASE_PATH = Path(setting("DATABASE_PATH", str(BACKEND_DIR / "data" / "woodwise.db")))
ADMIN_EMAIL = setting("ADMIN_EMAIL", "")
ADMIN_PASSWORD = setting("ADMIN_PASSWORD", "")
ADMIN_NAME = setting("ADMIN_NAME", "Workshop Admin")
TOKEN_DAYS_REMEMBER = int(setting("TOKEN_DAYS_REMEMBER", "14"))
TOKEN_HOURS_SHORT = int(setting("TOKEN_HOURS_SHORT", "12"))
TAX_RATE = float(setting("TAX_RATE", "0"))  # 0 = akun trade bebas pajak (sama seperti prototype)
CURRENCY = setting("CURRENCY", "USD")

# Gemini Developer API (Google AI Studio). Keep the key in backend/.env only.
GEMINI_API_KEY = setting("GEMINI_API_KEY", "")
GEMINI_MODEL = setting("GEMINI_MODEL", "gemini-3.8-flash")
GEMINI_TIMEOUT_SECONDS = int(setting("GEMINI_TIMEOUT_SECONDS", "25"))
