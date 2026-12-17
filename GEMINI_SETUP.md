# Aktifkan Gemini pada Wood Wise

Patch ini menghubungkan chatbot **AI Studio** ke Gemini melalui FastAPI. Ekstrak ZIP patch ini ke **folder utama project Wood Wise** dan pilih merge/replace untuk file yang sama.

## 1. Tambahkan API key ke file `.env` yang sudah ada

Buka `backend/.env` (jangan buat ulang jika file itu sudah ada) dan tambahkan:

```env
GEMINI_API_KEY=PASTE_API_KEY_DARI_GOOGLE_AI_STUDIO
GEMINI_MODEL=gemini-3.8-flash
GEMINI_TIMEOUT_SECONDS=25
```

Buat API key di <https://aistudio.google.com/apikey>. Jangan mengirim key ke browser, chat, atau GitHub.

## 2. Restart backend

Dari folder project:

```powershell
.\.venv\Scripts\Activate.ps1
py -m uvicorn backend.main:app --reload
```

Jika virtual environment belum dibuat, ikuti langkah instalasi di `README.md`.

## 3. Verifikasi konfigurasi

Login ke Wood Wise, lalu buka:

`http://localhost:8000/api/ai/status`

Respons yang diharapkan:

```json
{"configured":true,"provider":"Gemini","model":"gemini-3.8-flash"}
```

Endpoint status hanya menampilkan apakah key tersedia dan nama model. Nilai API key tidak pernah dikirim ke browser.

## 4. Uji chatbot

Buka AI Studio dan coba prompt seperti:

- `Design a 6-seat teak dining table 1800 x 900 x 750 mm`
- `What wood do I have?`
- `Make it 100 mm longer`
- `Which wood is best for this bench?`
- `What can I build from my offcuts?`

Gemini menginterpretasikan bahasa bebas. Planner Wood Wise tetap menghitung stok, dimensi final, cut list, nesting, dan yield. Jika Gemini belum dikonfigurasi atau tidak tersedia, chatbot kembali ke rule-based fallback.

## Catatan keamanan

ZIP patch ini sengaja tidak menyertakan `backend/.env`, database `backend/data/`, atau `.venv/`. Pertahankan file dan database lokal yang sudah ada. Batasi file `.env` dari commit dan berbagi.
