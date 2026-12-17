# Catatan lanjut — WOOD-WISE

> Ditulis 14 Des 2026, di akhir sesi kerja. Baca ini dulu sebelum mulai lagi.

## 1. Menyalakan server lagi (Windows)

Server mati kalau laptop dimatikan atau terminal ditutup. Buka **PowerShell** di folder `WOOD-WISE`, lalu:

```powershell
.\.venv\Scripts\Activate.ps1
py -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

Buka **http://localhost:8000** di browser. Kalau tampilan aneh, tekan **Ctrl + F5** (muat ulang tanpa cache).

| Akun | Email | Password |
|---|---|---|
| Admin | admin@woodwise.app | sesuai `ADMIN_PASSWORD` di `backend\.env` (ganti dari `admin12345`) |
| User demo | demo@woodwise.app | woodwise123 |

Mengembalikan data ke awal (semua data uji hilang): matikan server dulu (Ctrl + C), lalu `py -m backend.seed --reset`.

Cek server sehat: buka http://localhost:8000/api/health → harus `{"status":"ok","db":"ok"}`.

## 2. Posisi sekarang

**21 dari 50 item selesai** · 5 sedang proses · 24 belum. Daftar lengkap: `docs/ai_backlog.csv`.

Sudah selesai:
- Tahap 1: dokumen roadmap AI (`docs/AI_ROADMAP.md`) dan backlog.
- Tahap 2: backend FastAPI + SQLite (login, peran user/admin, stok, harga Rupiah, build, reserve, chat, order).
- Riwayat chat di AI Studio (FE-05, FE-06, FE-07).
- Halaman Build History (FE-13, FE-14).
- Uji terakhir: uji browser 29/29 lolos, uji API `tests/api_smoke_test.py` → `0 gagal`.

## 3. Langkah berikutnya (urut)

**Tahap 3 — chatbot & kotak Notes** ← mulai dari sini
- [ ] FE-01 Templat kursi (chair) di `js/engine/planner.js`
- [ ] FE-02 Parser kata Indonesia + Inggris ("meja", "kursi", "2 meter", "6 orang")
- [ ] FE-03 Balasan sopan untuk furnitur yang belum didukung
- [ ] FE-04 Pembungkus `WW.AI.parseIntent` + komentar `// TODO AI (AI-03)`
- [ ] FE-08 Kotak Notes via `WW.AI.getNotes` (saran, dipisah jelas dari angka planner)

**Tahap 4 — peran & data nyata**
- [ ] FE-09 Sembunyikan menu/tombol khusus admin dari user (redirect Wood Stock sudah jalan)
- [ ] FE-10 Ringkasan ketersediaan stok untuk user
- [ ] FE-11 Tombol "Ask Wood Wise AI" → `main-menu.html?focus=prompt` (fitur fokus sudah ada)
- [ ] FE-12 Cek tampilan urutan Recent builds (server sudah benar)
- [ ] BE-11 Endpoint `GET /api/stats/workshop`
- [ ] FE-15 Snapshot & Material usage dari data nyata, rumus ditulis di komentar

**Tahap 5 — Shipping & harga**
- [ ] FE-16 Langkah "1. Pilih build"
- [ ] FE-17 Form tabel harga untuk admin (`PUT /api/prices` sudah ada)
- [ ] FE-18 Penomoran 1. Pilih build · 2. Delivery method · 3. Address · 4. Payment

**Tahap 6 — uji akhir**
- [ ] FE-20 Aksesibilitas menyeluruh (kontras, fokus, reduced motion)
- [ ] Uji semua halaman + checklist akhir

**Fase AI (AI-01 … AI-14):** belum boleh dikerjakan — brief melarang memanggil LLM/Tripo3D di putaran ini.

## 4. Masih perlu dijawab tim
1. Provider LLM yang dipakai nanti (`{LLM_PROVIDER}`).
2. Nama PIC untuk tiap item (kolom PIC di backlog masih `TBD`).
3. Catatan tim nomor 1 dan 2 yang disebut di brief tapi belum dikirim.
4. Folder duplikat `WOOD-WISE/WOOD-WISE` masih ada dan diabaikan — boleh dihapus jika tim setuju.

## 5. Kalimat untuk memulai sesi besok dengan Claude

Salin ke chat:

> Lanjutkan proyek WOOD-WISE di folder `C:\Users\verli\Downloads\WOOD-WISE (3)\WOOD-WISE`. Baca dulu `docs/CATATAN_LANJUT.md`, `docs/ai_backlog.csv`, dan `docs/BACKEND_DESIGN.md`. Kerjakan Tahap 3 (FE-01 sampai FE-04 dan FE-08). Jelaskan dalam bahasa Indonesia sederhana, lalu laporkan file yang diubah, langkah uji, dan perubahan status backlog.
