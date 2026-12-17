# WOOD WISE — Smart Wood Resource Optimization Agent (Prototype Frontend)

Aplikasi web untuk merencanakan furnitur dari stok kayu sungguhan: cut list, nesting papan, yield, offcut, model 3D, dan order (demo).

- **Frontend:** HTML5 + CSS3 + JavaScript biasa (tanpa framework), namespace global `WW.*`.
- **Backend:** Python + FastAPI + SQLite (folder `backend/`). Backend juga menyajikan file frontend, jadi semuanya jalan di **satu alamat**: `http://localhost:8000`.
- **AI:** Gemini menginterpretasikan bahasa bebas melalui backend FastAPI; planner tetap menghitung stok, cut list, nesting, yield, dan offcut secara deterministik. Jika Gemini belum dikonfigurasi atau sedang gagal, chatbot memakai rule-based fallback. Lihat [`backend/ai/README.md`](backend/ai/README.md) dan [`docs/AI_ROADMAP.md`](docs/AI_ROADMAP.md).

---

## 1. Cara Menjalankan (Windows)

> Membuka `index.html` dengan klik dua kali **tidak bisa lagi**, karena data sekarang disimpan di server.
> Jalankan server dulu, lalu buka alamatnya di browser.

**Yang dibutuhkan:** Python 3.11 atau lebih baru. Cek di Command Prompt / PowerShell:

```powershell
py --version
```

Jika muncul error, pasang Python dari python.org dan centang **"Add python.exe to PATH"** saat instalasi.
(Di Windows, perintah `py` lebih andal daripada `python`.)

**Langkah pertama kali** (buka PowerShell di folder `WOOD-WISE`):

```powershell
# 1. Buat virtual environment = "kotak" khusus berisi paket Python proyek ini
py -m venv .venv

# 2. Aktifkan (awal baris akan berubah menjadi (.venv))
.\.venv\Scripts\Activate.ps1
#    Jika muncul error "running scripts is disabled", jalankan sekali:
#    Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
#    Atau pakai Command Prompt (cmd) dengan perintah: .venv\Scripts\activate.bat

# 3. Pasang paket dari requirements.txt
pip install -r backend\requirements.txt

# 4. Buat file pengaturan, lalu buka dan isi password admin + API key Gemini (opsional)
copy backend\.env.example backend\.env
notepad backend\.env

# 5. Isi database dengan data contoh (admin, akun demo, stok, harga, build)
py -m backend.seed

# 6. Jalankan server
py -m uvicorn backend.main:app --reload
```

Buka **http://localhost:8000** di browser. Untuk mematikan server: tekan `Ctrl + C` di PowerShell.

### Mengaktifkan Gemini

1. Buat API key di [Google AI Studio](https://aistudio.google.com/apikey).
2. Buka `backend/.env` dan isi:

   ```env
   GEMINI_API_KEY=PASTE_API_KEY_DI_SINI
   GEMINI_MODEL=gemini-3.8-flash
   GEMINI_TIMEOUT_SECONDS=25
   ```

3. Simpan file lalu **restart Uvicorn**. Pengaturan `.env` dibaca saat backend mulai.
4. Login dan buka AI Studio. Endpoint `GET /api/ai/status` (setelah login) menunjukkan apakah konfigurasi terdeteksi tanpa menampilkan API key.

Jika `GEMINI_API_KEY` kosong atau Gemini gagal dihubungi, chatbot tetap berjalan dengan rule-based fallback. API key hanya berada di backend, bukan di HTML/JavaScript. Jangan commit atau bagikan `backend/.env`.

**Langkah berikutnya** (sudah pernah setup): buka PowerShell di folder `WOOD-WISE`, lalu
`.\.venv\Scripts\Activate.ps1` → `py -m uvicorn backend.main:app --reload`.

**Akun:**

| Akun | Email | Password | Peran |
|---|---|---|---|
| Demo | `demo@woodwise.app` | `woodwise123` | user (klik **Use it** di halaman login) |
| Admin | sesuai `ADMIN_EMAIL` di `backend/.env` | sesuai `ADMIN_PASSWORD` | admin (bisa membuka Wood Stock) |

Akun dari form **Register** selalu berperan **user**. Admin hanya dibuat lewat skrip seed.

**Mengulang data dari nol:** matikan server, lalu `py -m backend.seed --reset` (database dihapus dan diisi ulang).

**Cek server sehat:** buka http://localhost:8000/api/health → `{"status":"ok","db":"ok"}`.
Daftar semua endpoint API (bisa dicoba langsung): http://localhost:8000/docs

> Font (Schibsted Grotesk & JetBrains Mono) dimuat dari Google Fonts. Jika offline, tampilan memakai font sistem.

---

## 2. Struktur Project

```
WOOD-WISE/
├── index.html               → pengalih: sudah login → Main Menu, belum → Login
├── login.html               → login + show/hide password + remember me + forgot password
├── register.html            → pendaftaran + validasi + kekuatan password + terms
├── main-menu.html           → dashboard (prompt AI, snapshot stok, recent builds, preset)
├── mission-vision.html      → misi, visi, cara kerja agent, CTA
├── ai-studio.html           → chatbot AI + riwayat sesi chat + gambar 2D + analitik stok & yield
├── cutting-optimizer.html   → model 3D, exploded, board nesting, cut list, revisi, export
├── build-history.html       → semua build user: cari, filter, urut, halaman, Open in 3D, Order
├── wood-stock.html          → inventaris (tambah/edit/hapus/cari/filter/detail/prompt AI)
├── shipping-payment.html    → pengiriman, alamat, pembayaran DEMO, ringkasan, konfirmasi
├── account.html             → profil + foto, password, pengaturan workshop, data, logout
│
├── css/style.css            → design system (warna, komponen, responsive) untuk semua halaman
│
├── backend/                 → server Python (FastAPI + SQLite)
│   ├── main.py              → titik awal server, log, /api/health, menyajikan file frontend
│   ├── config.py            → membaca backend/.env
│   ├── db.py                → skema tabel + aturan data (CHECK/UNIQUE/FK)
│   ├── security.py          → hash password, token login, cek peran admin
│   ├── errors.py            → bentuk error yang sama untuk semua endpoint
│   ├── seed.py              → data contoh + admin pertama
│   ├── routers/             → endpoint: auth, stock, prices, builds, chat, orders
│   ├── ai/                  → Gemini client + rate limiter — lihat ai/README.md
│   ├── requirements.txt     → daftar paket Python
│   └── .env.example         → contoh pengaturan (salin menjadi .env)
├── docs/                    → AI_ROADMAP.md, ai_backlog.csv, BACKEND_DESIGN.md
├── tests/                   → ai_eval_prompts.json, api_smoke_test.py
│
├── js/
│   ├── app.js               → bootstrap tiap halaman: cek login & peran, ambil data, navbar/footer
│   ├── core/
│   │   ├── store.js         → SATU pintu data: memanggil API backend (fetch) + cache di memori
│   │   ├── auth.js          → login/register/logout lewat API (token)
│   │   └── ui.js            → ikon, navbar, footer, toast, modal, confirm, helper form
│   ├── engine/
│   │   ├── planner.js       → template furniture, cut list, nesting, yield, offcut, optimasi
│   │   ├── ai-agent.js      → AI agent (Gemini intent + planner handlers; rule-based fallback)
│   │   ├── renderer3d.js    → viewer 3D canvas (orbit, zoom, klik part, exploded)
│   │   └── drawing2d.js     → gambar SVG tampak depan/samping + pola potong papan
│   └── pages/               → controller khusus per halaman
│       ├── auth-pages.js, dashboard.js, mission.js, ai-studio.js, build-history.js,
│       └── optimizer.js, wood-stock.js, shipping.js, account.js
│
└── assets/ (icons/favicon.svg, images/logo.svg, models/)
```

### Kenapa ada banyak file JS kecil, bukan satu `app.js` besar?
Supaya mudah dipahami dan dikembangkan: setiap file punya **satu tanggung jawab**.
Semua file memakai satu "namespace" global `window.WW` (misalnya `WW.Store`, `WW.Planner`),
karena **ES Modules (`import/export`) tidak bisa jalan saat HTML dibuka langsung dari file**
(`file://`). Dengan cara ini project bisa dibuka cukup dengan klik dua kali.

---

## 3. Alur Data Antar Halaman

```
Wood Stock ──(WW.Store.stock)──► Dashboard, Navbar, AI Studio, Optimizer
AI Studio  ──(WW.Agent)──► WW.Planner.commitDesign() ──► design aktif + riwayat build
Optimizer  ──(revisi / reserve stok)──► stok berkurang + offcut masuk Offcut Bin
Shipping   ──(design aktif)──► order (simulasi) tersimpan
```

Semua halaman membaca data dari `WW.Store`, jadi angka stok di Dashboard, AI Studio dan Wood Stock **selalu sama**.
`WW.Store.load()` mengambil data dari API saat halaman dibuka; fungsi baca tetap sinkron dari cache,
sehingga `planner.js` tidak perlu tahu bahwa datanya datang dari server.

- **Stok** milik workshop (bersama), dikelola admin. Role user hanya menerima data minimal untuk planner (tanpa catatan/lokasi/grade).
- **Build, chat, order** milik masing-masing user. Server selalu mengecek pemiliknya.
- **Harga** (Rupiah) diatur admin di tabel `price_list`. Total order dihitung ulang di server.

## 4. Logika AI Agent (Gemini + planner deterministik)

Saat `GEMINI_API_KEY` diisi, `js/pages/ai-studio.js` mengirim prompt ke `POST /api/ai/interpret`. Gemini mengembalikan intent terstruktur (misalnya membuat desain, revisi, inventaris, rekomendasi material, atau optimasi). `js/engine/ai-agent.js` meneruskan intent tersebut ke handler yang sudah ada.

Gemini **tidak** menghitung board feet, jumlah papan, cut list, nesting, yield, atau ketersediaan stok. Semua angka tersebut tetap dihitung oleh `planner.js` dari data workshop. Jika Gemini belum dikonfigurasi atau gagal, chatbot kembali ke parser rule-based.

Contoh prompt yang dipahami:

| Jenis instruksi | Contoh |
|---|---|
| Buat furniture baru | `Design a 6-seat white oak trestle table 2100 x 950 x 750 mm` |
| Pakai stok tertentu | `Baltic birch shop cabinet (18mm)` · `switch to 12mm birch plywood instead` |
| Cek kayu tersedia | `What wood do I have?` |
| Pakai ulang offcut | `What can I build from my offcuts?` · `walnut shelves from offcuts` |
| Ubah dimensi | `Make it 1800 mm long` · `100 mm wider and 5 mm thicker` |
| Rekomendasi material | `Which wood is best for a bench?` |
| Optimasi pemotongan | `Optimize the cutting plan` · `Save 1 board` |

Beberapa kata Bahasa Indonesia juga dikenali (meja, bangku, lemari, rak, jati, sisa, panjang, lebar, tinggi, tebal).

### Keamanan Gemini
API key disimpan di `backend/.env` dan hanya dibaca oleh backend. Jangan menaruh key di JavaScript/HTML atau mengunggah file `.env`. Endpoint AI memerlukan login dan membatasi 15 permintaan per pengguna per 60 detik (in-memory untuk prototype). Lihat [`backend/ai/README.md`](backend/ai/README.md) untuk detail.

## 5. Catatan Penting Prototype
- Password di-hash di server (PBKDF2). Lupa password: minta admin (belum ada server email).
- Pembayaran hanya **simulasi**: form kartu hanya menerima kartu uji `4242 4242 4242 4242`, nomor kartu tidak disimpan.
- Model 3D dibuat dengan canvas sendiri (tanpa Three.js) agar bisa jalan offline. Data `boxes` di `planner.js` siap dipakai jika nanti ingin beralih ke Three.js (`BoxGeometry` per part).
- Gemini menafsirkan instruksi, tetapi ukuran, stok, cut list, nesting, dan yield tetap dihitung oleh planner. Tetap cek kekuatan struktur, ukuran, dan kadar air sebelum memotong kayu.
- Untuk mengulang dari awal: `py -m backend.seed --reset`.
- File `backend/.env` dan folder `backend/data/` (database) **jangan di-commit** (sudah ada di `.gitignore`).

## 6. Pengujian

**Uji API otomatis** (server harus menyala, database baru di-seed, `ADMIN_PASSWORD` sama dengan di skrip):

```powershell
py -m backend.seed --reset
py -m uvicorn backend.main:app        # biarkan jalan di jendela PowerShell ini
# di jendela PowerShell kedua:
py tests\api_smoke_test.py
```

Skrip ini mengecek login, peran admin/user, akses data orang lain (IDOR), validasi input,
reserve dua kali, order dua kali, dan rate limit login. Hasil akhirnya: `0 gagal`.
