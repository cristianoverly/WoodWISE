# Desain Backend WOOD-WISE (Fase 1, tanpa AI)

> Diimplementasikan di Tahap 2 (14 Des 2026).

## Ringkasan (dibaca dulu)

1. **Jenis & beban:** endpoint HTTP sinkron (FastAPI) untuk satu workshop dengan beberapa user. SQLite (satu file) cukup; tidak perlu server database, antrean, atau cache.
2. **Satu alamat:** FastAPI menyajikan file frontend (`/`) dan API (`/api/...`) di `http://localhost:8000`, jadi tidak ada masalah CORS (aturan browser yang memblokir panggilan ke alamat lain).
3. **Data:** `users`, `auth_sessions`, `stock_lots`, `price_list`, `builds`, `build_revisions`, `chat_sessions`, `chat_messages`, `orders` (tabel AI belum dibuat).
4. **Invarian dipaksa database:** `role IN ('user','admin')`; `email` UNIQUE (huruf kecil); `quantity >= 0`; harga `>= 0`; `category IN ('hardwood','sheet','offcut')`; build/sesi chat/order punya `user_id NOT NULL` + FK; `orders.idempotency_key` UNIQUE per user; `chat_messages.role IN ('user','ai')`.
5. **Mode gagal:** input salah → 422 dengan pesan per kolom; belum login/token salah → 401; bukan haknya (user ke endpoint admin) → 403; data tidak ada **atau milik orang lain** → 404 (supaya tidak membocorkan bahwa datanya ada); stok kurang saat reserve → 409. Semua error berbentuk `{ "error": { "code", "message" } }`.
6. **Login:** password di-hash dengan PBKDF2 dari pustaka bawaan Python (`hashlib`, tanpa paket tambahan). Login membuat token acak; yang disimpan di database hanya hash token-nya. Frontend mengirim `Authorization: Bearer <token>`.
7. **Anti-IDOR** (mengakses data orang lain dengan menebak ID): setiap query build/chat/order selalu memakai `WHERE id = ? AND user_id = ?`.
8. **Admin pertama:** dibuat oleh `py -m backend.seed` dari `ADMIN_EMAIL`/`ADMIN_PASSWORD` di `.env`. Register publik selalu `user`.
9. **Idempotensi** (klik dua kali tidak diproses dua kali): *Reserve* dicatat di `builds.reserved_revision`; jika revisi yang sama di-reserve lagi, server mengembalikan hasil lama tanpa memotong stok. *Pay* memakai header `Idempotency-Key` yang dibuat frontend saat form dibuka; key yang sama → order yang sama.
10. **Uang dihitung server:** saat order dibuat, server menghitung ulang total dari angka build yang tersimpan + `price_list` (rumus sederhana: bd ft × harga + lembar × harga + komponen × ongkos potong + paket hardware). Angka kayu tetap dari planner.
11. **Reserve stok:** frontend mengirim hasil planner (`{stockId: jumlahPapan}` + daftar offcut); server mengecek stok cukup, lalu mengurangi stok dan mencatat offcut dalam **satu transaksi** (semua berhasil atau tidak ada yang berubah).
12. **Observability:** setiap request dicatat sebagai satu baris JSON (waktu, metode, path, status, durasi ms, user_id, request_id). `GET /api/health` mengecek koneksi database.
13. **Frontend:** `store.js` tetap satu-satunya pintu data. Saat halaman dibuka, `WW.Store.load()` mengambil data dari API ke memori; fungsi baca (`listStock`, `getDesign`, …) tetap sinkron dari memori sehingga **planner.js tidak perlu diubah**; fungsi tulis menjadi `async` (fetch ke API lalu memperbarui memori).

## Tabel

| Tabel | Kolom penting | Catatan |
|---|---|---|
| users | id, email UNIQUE, name, workshop, role CHECK, password_hash, avatar, settings_json, created_at | settings = kerf, ukuran offcut minimal |
| auth_sessions | token_hash PK, user_id FK, created_at, expires_at | logout = hapus baris |
| stock_lots | id, species, category CHECK, grade, cut, thickness/length/width > 0, quantity ≥ 0, moisture, notes, timestamps | milik workshop (bersama), dikelola admin |
| price_list | id, kind CHECK ('species_bdft','sheet','cut_fee','hardware_pack'), key, price ≥ 0, UNIQUE(kind,key) | |
| builds | id, user_id FK, name, type, status, design_json, summary angka (yield, bdft_used, sheets_used, parts, boards), revision, reserved_json, reserved_revision, last_opened_at, created_at, updated_at | index (user_id, last_opened_at) |
| build_revisions | id, build_id FK, revision, design_json, created_at, UNIQUE(build_id, revision) | |
| chat_sessions | id, user_id FK, title, created_at, updated_at | judul = 60 huruf pertama prompt pertama |
| chat_messages | id, session_id FK ON DELETE CASCADE, role CHECK, text, html, steps_json, created_at | |
| orders | id, user_id FK, build_id FK, build_revision, idempotency_key, lines_json, delivery, address_json, payment_json, subtotal, tax, total, status, created_at, UNIQUE(user_id, idempotency_key) | |

## Endpoint (garis besar)

`POST /api/auth/register|login|logout`, `GET/PATCH /api/me`, `POST /api/me/password` ·
`GET /api/stock` (admin: semua lot) · `GET /api/stock/availability` (semua) · `POST/PATCH/DELETE /api/stock/{id}` (admin) ·
`GET /api/prices` (semua) · `PUT /api/prices` (admin) ·
`GET/POST /api/builds`, `GET/PUT/DELETE /api/builds/{id}`, `POST /api/builds/{id}/open`, `POST /api/builds/{id}/reserve` ·
`GET/POST /api/chat/sessions`, `DELETE /api/chat/sessions/{id}`, `GET/POST /api/chat/sessions/{id}/messages` ·
`GET/POST /api/orders` · `GET /api/stats/workshop` · `GET /api/health`

## Keputusan yang dipakai (Tahap 2)

1. **Visibilitas stok untuk role user:** user menerima data minimal untuk planner lewat `GET /api/stock/planning` (tanpa catatan, grade, cut). `GET /api/stock` (daftar lengkap) dan semua perubahan stok khusus admin (403 untuk user). Catatan: ukuran lot tetap terlihat lewat DevTools browser; menjalankan planner di server adalah pilihan untuk nanti.
2. **Stok milik bersama satu workshop**, dikelola admin. Pilihan "Load demo / Start empty" dan "Reset data" dihapus; data contoh diisi `py -m backend.seed`.
3. **Mata uang: Rupiah (IDR)**, tanpa desimal. Harga di seed adalah CONTOH, bukan harga pasar.
4. **Lupa password:** belum ada server email, jadi user diminta menghubungi admin. Reset mandiri tanpa verifikasi email sengaja tidak dibuat (siapa pun bisa mengambil alih akun orang lain).
5. **Build dari seed** disimpan tanpa angka; planner.js di browser menghitungnya saat pertama dibuka lalu menyimpannya (`PUT /api/builds/{id}?touch=0`).

## Risiko yang diterima (prototype)

- Reserve memakai jumlah papan yang dihitung planner di browser. User yang mengubah request secara manual bisa memotong stok lebih banyak dari seharusnya; semua reserve tercatat di log server. Solusi jangka panjang: planner di server.
- HTML balasan chatbot disimpan apa adanya dan ditampilkan lagi. Karena hanya pemilik sesi yang bisa membacanya, risikonya terbatas pada akun sendiri. Saat LLM dipakai (Fase 3), balasan wajib ditampilkan sebagai teks, bukan HTML (lihat A6 di roadmap).
- Pembatas percobaan login disimpan di memori: hilang saat server restart.
