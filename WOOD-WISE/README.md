# WOOD WISE — Smart Wood Resource Optimization Agent (Prototype Frontend)

Prototype website berbasis **HTML5 + CSS3 + Vanilla JavaScript** (tanpa framework, tanpa build tool, tanpa library eksternal).
Semua data disimpan di **localStorage** browser.

---

## 1. Cara Menjalankan

**Cara paling mudah:** klik dua kali `index.html` (atau `login.html`) → terbuka di browser.

**Cara yang disarankan (seperti server sungguhan):**

```bash
# masuk ke folder project
cd WOOD-WISE

# pilih salah satu:
python -m http.server 8000        # lalu buka http://localhost:8000
npx serve .                       # jika memakai Node.js
```

Di VS Code juga bisa memakai extension **Live Server** → klik kanan `index.html` → *Open with Live Server*.

**Akun demo:** `demo@woodwise.app` / `woodwise123` (atau klik **Use it** di halaman login).
Saat pertama login, pilih **Load demo workshop** (data contoh) atau **Start with empty inventory** (mulai kosong).

> Font (Schibsted Grotesk & JetBrains Mono) dimuat dari Google Fonts. Jika offline, tampilan otomatis memakai font sistem — semua fitur tetap berjalan.

---

## 2. Struktur Project

```
WOOD-WISE/
├── index.html               → pengalih: sudah login → Main Menu, belum → Login
├── login.html               → login + show/hide password + remember me + forgot password
├── register.html            → pendaftaran + validasi + kekuatan password + terms
├── main-menu.html           → dashboard (prompt AI, snapshot stok, recent builds, preset)
├── mission-vision.html      → misi, visi, cara kerja agent, CTA
├── ai-studio.html           → chatbot AI + gambar 2D + analitik stok & yield
├── cutting-optimizer.html   → model 3D, exploded, board nesting, cut list, revisi, export
├── wood-stock.html          → inventaris (tambah/edit/hapus/cari/filter/detail/prompt AI)
├── shipping-payment.html    → pengiriman, alamat, pembayaran DEMO, ringkasan, konfirmasi
├── account.html             → profil + foto, password, pengaturan workshop, data, logout
│
├── css/style.css            → design system (warna, komponen, responsive) untuk semua halaman
│
├── js/
│   ├── app.js               → bootstrap tiap halaman: cek login, navbar/footer, onboarding
│   ├── core/
│   │   ├── store.js         → SATU sumber data (localStorage): stok, desain, build, chat, order
│   │   ├── auth.js          → login/register/logout DEMO (bukan autentikasi produksi)
│   │   └── ui.js            → ikon, navbar, footer, toast, modal, confirm, helper form
│   ├── engine/
│   │   ├── planner.js       → template furniture, cut list, nesting, yield, offcut, optimasi
│   │   ├── ai-agent.js      → AI agent rule-based (memahami instruksi & membalas)
│   │   ├── renderer3d.js    → viewer 3D canvas (orbit, zoom, klik part, exploded)
│   │   └── drawing2d.js     → gambar SVG tampak depan/samping + pola potong papan
│   └── pages/               → controller khusus per halaman
│       ├── auth-pages.js, dashboard.js, mission.js, ai-studio.js,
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
Data dipisah per akun: key localStorage berbentuk `ww_<userId>_<nama>`.

## 4. Logika AI Agent (rule-based)

`js/engine/ai-agent.js` mengikuti 10 langkah framework:
parse instruksi → cek kelengkapan → minta info jika kurang → analisis → cek stok & offcut →
rekomendasi → visualisasi → revisi → hitung utilization & waste → simpan.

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

### Menghubungkan ke Python / FastAPI / SQLite / LLM nanti
1. **Data:** ganti isi fungsi di `store.js` (mis. `listStock`, `addStock`) dengan `fetch("/api/stock")`. Halaman lain tidak perlu diubah.
2. **AI:** ganti isi `WW.Agent.respond(text)` dengan `fetch("/api/agent", { method: "POST", body: ... })`.
   Backend FastAPI yang memanggil LLM. **API key disimpan di server, jangan di frontend.**
3. **Auth:** ganti `auth.js` dengan endpoint login backend (hash bcrypt/argon2 + token/session).
4. Tombol **Account → Data & demo → Download JSON** menghasilkan data yang siap di-import ke SQLite.

## 5. Catatan Penting Prototype
- Login hanya **simulasi** (hash sederhana di localStorage) — tidak aman untuk produksi.
- Pembayaran hanya **simulasi**: form kartu hanya menerima kartu uji `4242 4242 4242 4242`, nomor kartu tidak disimpan.
- Model 3D dibuat dengan canvas sendiri (tanpa Three.js) agar bisa jalan offline. Data `boxes` di `planner.js` siap dipakai jika nanti ingin beralih ke Three.js (`BoxGeometry` per part).
- Rekomendasi AI adalah estimasi rule-based; tetap cek kekuatan struktur, ukuran, dan kadar air sebelum memotong kayu.
- Untuk mengulang dari awal: Account → Data & demo, atau hapus localStorage browser.

## 6. Checklist Pengujian (sudah diuji di Chrome headless)
Login/register/logout ✓ · guard halaman ✓ · edit akun, foto, password, pengaturan ✓ ·
tambah/edit/hapus/cari/filter stok ✓ · data tetap setelah refresh ✓ · chatbot 7 jenis instruksi ✓ ·
AI membaca stok ✓ · optimizer, ubah dimensi & tebal, revisi teks ✓ · reserve stok + offcut otomatis ✓ ·
export CSV & PDF ✓ · shipping menghitung total & validasi ✓ · empty state semua halaman ✓ ·
mobile 390px tanpa horizontal overflow ✓ · 0 error JavaScript ✓
