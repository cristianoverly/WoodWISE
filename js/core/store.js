/* =========================================================
   store.js — SATU pintu data untuk seluruh halaman.

   Sejak Fase 1, data disimpan di BACKEND (FastAPI + SQLite), bukan localStorage.
   Cara kerjanya:
   1. Saat halaman dibuka, app.js memanggil WW.Store.load() → mengambil data
      dari API lalu menyimpannya di memori (variabel "cache").
   2. Fungsi BACA (listStock, getDesign, listBuilds, ...) tetap SINKRON dan
      membaca dari cache — jadi planner.js dan halaman tidak perlu diubah.
   3. Fungsi TULIS mengubah cache dulu (tampilan langsung berubah), lalu
      mengirim perubahan ke API. Fungsi yang hasilnya perlu ditunggu
      (stok, reserve, order) mengembalikan Promise.

   Istilah:
   - fetch()  : fungsi browser untuk memanggil API lewat internet/jaringan.
   - Promise  : "janji" hasil yang datang nanti; dipakai dengan .then(...).
   - Antrean  : perubahan dikirim satu per satu sesuai urutan, agar tidak saling mendahului.
   ========================================================= */
window.WW = window.WW || {};

(function () {
  "use strict";

  /* =========================================================
     1. PEMANGGIL API
     ========================================================= */
  var OFFLINE_MESSAGE = "Can't reach the Wood Wise server. Make sure it is running (see README), then reload the page.";

  /* Membuat objek Error yang membawa status & kode dari server */
  function apiError(status, code, message, fields) {
    var err = new Error(message);
    err.status = status;
    err.code = code;
    err.fields = fields || null;
    return err;
  }

  /* request("GET", "/api/builds") → Promise berisi JSON dari server */
  function request(method, path, body, extraHeaders) {
    var headers = { "Content-Type": "application/json" };
    var token = WW.Auth ? WW.Auth.getToken() : null;
    if (token) headers["Authorization"] = "Bearer " + token;
    if (extraHeaders) {
      for (var h in extraHeaders) headers[h] = extraHeaders[h];
    }
    var options = { method: method, headers: headers };
    if (body !== undefined && body !== null) options.body = JSON.stringify(body);
    // keepalive: permintaan tetap terkirim walaupun user pindah halaman
    if (method !== "GET" && options.body && options.body.length < 60000) options.keepalive = true;

    return fetch(path, options).then(function (response) {
      return response.text().then(function (text) {
        var data = null;
        if (text) {
          try { data = JSON.parse(text); } catch (e) { data = null; }
        }
        if (response.ok) return data;
        var info = data && data.error ? data.error : {};
        var message = info.message || ("Request failed (" + response.status + "). Try again.");
        // Token kedaluwarsa/dicabut → kembali ke halaman login
        if (response.status === 401 && WW.Auth && path.indexOf("/api/auth/") !== 0) WW.Auth.handleExpired();
        throw apiError(response.status, info.code || "http_error", message, info.fields);
      });
    }, function () {
      throw apiError(0, "offline", OFFLINE_MESSAGE);
    });
  }

  /* ---------- Antrean tulis (perubahan dikirim berurutan) ---------- */
  var queue = Promise.resolve();
  var pending = 0;

  function enqueue(task, failMessage) {
    pending++;
    queue = queue.then(task).catch(function (err) {
      console.error(err);
      if (WW.UI) WW.UI.toast((failMessage ? failMessage + " " : "") + err.message, "error");
    }).then(function () { pending--; });
    return queue;
  }

  /* Tunggu sampai semua perubahan terkirim — panggil sebelum pindah halaman */
  function flush() { return queue; }

  // Jika user menutup tab saat masih ada perubahan yang belum terkirim, browser akan bertanya dulu
  window.addEventListener("beforeunload", function (e) {
    if (pending > 0) { e.preventDefault(); e.returnValue = ""; }
  });

  /* Membuat ID unik sederhana, contoh: "dsg_lx8k2a_93f1" */
  function uid(prefix) {
    var rand = Math.random().toString(36).slice(2, 6);
    return (prefix || "id") + "_" + Date.now().toString(36) + "_" + rand;
  }

  /* =========================================================
     2. CACHE (data di memori untuk halaman yang sedang dibuka)
     ========================================================= */
  var cache = {
    loaded: false,
    stock: [],
    builds: [],          // urut last_opened_at terbaru dulu (paling kiri di Recent builds)
    design: null,        // desain aktif
    prices: { currency: "IDR", taxRate: 0, items: [] },
    orders: [],
    chatSessions: [],
    activeChatId: null,
    chat: []             // pesan di sesi chat aktif
  };

  /* Ambil semua data yang dibutuhkan halaman. Dipanggil sekali oleh app.js. */
  function load() {
    return Promise.all([
      request("GET", "/api/stock/planning"),
      request("GET", "/api/builds?sort=opened&pageSize=200"),
      request("GET", "/api/prices"),
      request("GET", "/api/orders"),
      request("GET", "/api/chat/sessions")
    ]).then(function (res) {
      cache.stock = res[0].items;
      cache.builds = res[1].items;
      cache.prices = res[2];
      cache.orders = res[3].items;
      cache.chatSessions = res[4].items;
      cache.loaded = true;

      // Desain aktif = build yang terakhir dibuka (disimpan di server per user)
      var user = WW.Auth.currentUser();
      cache.design = null;
      var active = user ? findBuild(user.activeBuildId) : null;
      if (active) cache.design = active.design;

      healBuilds();
      return loadActiveChat();
    });
  }

  /* Build dari seed belum punya angka. Planner menghitungnya di sini lalu disimpan ke server.
     Dengan begitu planner.js tetap SATU-SATUNYA sumber angka. */
  function healBuilds() {
    if (!WW.Planner) return;
    for (var i = 0; i < cache.builds.length; i++) {
      var b = cache.builds[i];
      if (!b.needsCompute) continue;
      var d = b.design;
      if (!WW.Planner.TEMPLATES[d.type]) continue;
      var design = WW.Planner.createDesign(d.type, d.params, d.stockId, {
        id: d.id, name: d.name, offcutStockId: d.offcutStockId, prompt: d.prompt,
        revision: d.revision, createdAt: d.createdAt, notes: d.notes
      });
      var summary = WW.Planner.buildSummary(design, WW.Planner.compute(design));
      summary.status = b.status;
      summary.lastOpenedAt = b.lastOpenedAt;
      cache.builds[i] = summary;
      if (cache.design && cache.design.id === design.id) cache.design = design;
      sendBuild(summary, false);
    }
  }

  /* Sesi chat yang dibuka saat halaman dimuat:
     - "new"  → chat baru yang masih kosong (misal setelah prompt dari Main Menu)
     - id sesi yang terakhir dibuka di tab ini (disimpan di sessionStorage)
     - jika tidak ada → sesi terbaru */
  var ACTIVE_CHAT_KEY = "ww_active_chat";

  function loadActiveChat() {
    cache.chat = [];
    cache.activeChatId = null;
    savedCount = 0;
    var wanted = sessionStorage.getItem(ACTIVE_CHAT_KEY);
    if (wanted === "new" || !cache.chatSessions.length) return Promise.resolve();
    var id = cache.chatSessions[0].id;
    for (var i = 0; i < cache.chatSessions.length; i++) {
      if (cache.chatSessions[i].id === wanted) id = wanted;
    }
    return openChatSession(id).then(null, function (err) {
      // Sesi sudah dihapus (misal di tab lain) → mulai chat baru saja
      if (err.status === 404) { newChat(); return; }
      throw err;
    });
  }

  /* =========================================================
     3. PENGATURAN (dipakai juga oleh planner: kerf, ukuran offcut)
     ========================================================= */
  var DEFAULT_SETTINGS = {
    kerf: 3.2,            // tebal mata gergaji (mm)
    minOffcutLength: 250, // sisa potongan minimal yang masih "usable" (mm)
    minOffcutWidth: 40,
    preferOffcuts: true,  // AI mendahulukan offcut untuk part kecil
    autoLogOffcuts: true  // saat stok dipakai, sisa otomatis masuk Offcut Bin
  };

  function getSettings() {
    var user = WW.Auth ? WW.Auth.currentUser() : null;
    var saved = user && user.settings ? user.settings : {};
    var result = {};
    for (var k in DEFAULT_SETTINGS) {
      result[k] = (saved[k] !== undefined) ? saved[k] : DEFAULT_SETTINGS[k];
    }
    return result;
  }
  function saveSettings(patch) {
    var s = getSettings();
    for (var k in patch) s[k] = patch[k];
    var user = WW.Auth.currentUser();
    if (user) user.settings = s;
    enqueue(function () {
      return request("PUT", "/api/me/settings", s).then(function (res) { WW.Auth.setUser(res.user); });
    }, "Settings were not saved.");
    return s;
  }

  /* =========================================================
     4. STOK KAYU
     Struktur satu item stok:
     { id, species, category: "hardwood"|"sheet"|"offcut",
       grade, cut, thickness, length, width (mm), quantity (papan/lembar),
       moisture (%), notes, createdAt, updatedAt }
     Role user menerima grade/cut/notes kosong (data minimal untuk planner).
     ========================================================= */
  var CATEGORY_LABEL = { hardwood: "Hardwood", sheet: "Sheet Goods", offcut: "Offcut Bin" };

  /* Board feet = (tebal inch × lebar inch × panjang inch) / 144 */
  function boardFeetOfPiece(t, w, l) {
    var inch = 25.4;
    return (t / inch) * (w / inch) * (l / inch) / 144;
  }
  function boardFeet(item) {
    return boardFeetOfPiece(item.thickness, item.width, item.length) * item.quantity;
  }

  /* Ukuran "nominal" kayu, contoh 50mm → 8/4 */
  function quarterLabel(thicknessMm) {
    var quarters = Math.round(thicknessMm / 6.35);
    if (quarters < 3) return Math.round(thicknessMm) + " mm";
    return quarters + "/4";
  }

  /* Status otomatis berdasarkan data (bukan diketik manual) */
  function stockStatus(item) {
    if (item.quantity <= 0) return { label: "Out of Stock", tone: "red" };
    if (item.moisture > 10) return { label: "Acclimating", tone: "amber" };
    if (item.category === "offcut") return { label: "Offcut Rack", tone: "orange" };
    if (item.category === "sheet") return { label: "Ready to Nest", tone: "green" };
    return { label: "Ready to Mill", tone: "green" };
  }

  function availableLabel(item) {
    if (item.category === "sheet") return item.quantity + (item.quantity === 1 ? " sheet" : " sheets");
    return boardFeet(item).toFixed(1) + " bd ft";
  }

  function gradeLine(item) {
    var size = item.category === "sheet"
      ? Math.round(item.thickness) + " mm (" + item.width + "×" + item.length + ")"
      : quarterLabel(item.thickness) + " (" + Math.round(item.thickness) + " mm)";
    var grade = item.grade ? item.grade + (item.cut ? " " + item.cut : "") + " · " : "";
    return grade + size;
  }

  function listStock() { return cache.stock; }
  function getStock(id) {
    for (var i = 0; i < cache.stock.length; i++) { if (cache.stock[i].id === id) return cache.stock[i]; }
    return null;
  }
  function replaceStockInCache(item) {
    for (var i = 0; i < cache.stock.length; i++) {
      if (cache.stock[i].id === item.id) { cache.stock[i] = item; return; }
    }
    cache.stock.push(item);
  }

  /* Khusus admin. Mengembalikan Promise berisi item dari server. */
  function addStock(data) {
    return request("POST", "/api/stock", normalizeStock(data)).then(function (res) {
      cache.stock.push(res.item);
      return res.item;
    });
  }
  function updateStock(id, patch) {
    return request("PATCH", "/api/stock/" + encodeURIComponent(id), normalizeStock(patch)).then(function (res) {
      replaceStockInCache(res.item);
      return res.item;
    });
  }
  function deleteStock(id) {
    return request("DELETE", "/api/stock/" + encodeURIComponent(id)).then(function () {
      var next = [];
      for (var i = 0; i < cache.stock.length; i++) { if (cache.stock[i].id !== id) next.push(cache.stock[i]); }
      cache.stock = next;
    });
  }
  function normalizeStock(d) {
    return {
      species: String(d.species || "").trim(),
      category: d.category || "hardwood",
      grade: String(d.grade || "").trim(),
      cut: String(d.cut || "").trim(),
      thickness: Number(d.thickness) || 0,
      length: Number(d.length) || 0,
      width: Number(d.width) || 0,
      quantity: Math.max(0, Math.round(Number(d.quantity) || 0)),
      moisture: Number(d.moisture) || 0,
      notes: String(d.notes || "").trim()
    };
  }

  /* Ringkasan stok untuk Dashboard, navbar, dan AI */
  function stockStats() {
    var list = listStock();
    var s = {
      items: list.length, hardwoodBdft: 0, sheetCount: 0, offcutBdft: 0, offcutPieces: 0,
      totalBdft: 0, species: [], sheetThicknesses: [], hardwoodSpecies: []
    };
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (s.species.indexOf(it.species) === -1) s.species.push(it.species);
      if (it.category === "hardwood") {
        s.hardwoodBdft += boardFeet(it);
        if (s.hardwoodSpecies.indexOf(it.species) === -1 && it.quantity > 0) s.hardwoodSpecies.push(it.species);
      } else if (it.category === "sheet") {
        s.sheetCount += it.quantity;
        var th = Math.round(it.thickness) + "mm";
        if (s.sheetThicknesses.indexOf(th) === -1) s.sheetThicknesses.push(th);
      } else {
        s.offcutBdft += boardFeet(it);
        s.offcutPieces += it.quantity;
      }
    }
    s.totalBdft = s.hardwoodBdft + s.offcutBdft;
    return s;
  }

  /* =========================================================
     5. HARGA (tabel harga dari admin, dalam Rupiah)
     ========================================================= */
  function getPrices() { return cache.prices; }

  /* Cari harga: key yang ada di dalam nama (contoh "walnut" ⊂ "black walnut"), jika tidak ada pakai "default".
     Aturan ini SAMA dengan find_price() di backend/routers/orders.py. */
  function findPrice(kind, name) {
    var lower = String(name || "").toLowerCase();
    var fallback = 0;
    var items = cache.prices.items;
    for (var i = 0; i < items.length; i++) {
      if (items[i].kind !== kind) continue;
      if (items[i].key === "default") fallback = items[i].price;
      else if (lower.indexOf(items[i].key) >= 0) return items[i].price;
    }
    return fallback;
  }
  /* Harga dengan key persis (paket hardware, ongkos potong, ongkos kirim) */
  function exactPrice(kind, key) {
    var fallback = 0;
    var items = cache.prices.items;
    for (var i = 0; i < items.length; i++) {
      if (items[i].kind !== kind) continue;
      if (items[i].key === key) return items[i].price;
      if (items[i].key === "default") fallback = items[i].price;
    }
    return fallback;
  }

  /* =========================================================
     6. BUILD & DESAIN AKTIF
     ========================================================= */
  function findBuild(id) {
    if (!id) return null;
    for (var i = 0; i < cache.builds.length; i++) { if (cache.builds[i].id === id) return cache.builds[i]; }
    return null;
  }
  /* Pindahkan build ke depan daftar (paling kiri) */
  function moveToFront(build) {
    var next = [build];
    for (var i = 0; i < cache.builds.length; i++) { if (cache.builds[i].id !== build.id) next.push(cache.builds[i]); }
    cache.builds = next;
  }

  function getDesign() { return cache.design; }

  /* Jadikan desain ini aktif. Jika build-nya sudah ada → catat "dibuka" (last_opened_at). */
  function saveDesign(design) {
    cache.design = design;
    var build = findBuild(design.id);
    if (!build) return;   // build baru: saveBuild() berikutnya yang menyimpan ke server
    build.design = design;
    build.lastOpenedAt = new Date().toISOString();
    moveToFront(build);
    enqueue(function () {
      return request("POST", "/api/builds/" + encodeURIComponent(design.id) + "/open");
    }, "Couldn't open the build on the server.");
  }
  function clearDesign() {
    cache.design = null;
    enqueue(function () { return request("DELETE", "/api/builds/active"); });
  }

  function listBuilds() { return cache.builds; }

  /* Kirim build ke server. touch=false → tidak mengubah urutan/aktif (dipakai saat menghitung build seed). */
  function sendBuild(build, touch) {
    var summary = {};
    for (var k in build) { if (k !== "design") summary[k] = build[k]; }
    var path = "/api/builds/" + encodeURIComponent(build.id) + (touch === false ? "?touch=0" : "");
    enqueue(function () {
      return request("PUT", path, { design: build.design, summary: summary }).then(function (res) {
        var cached = findBuild(build.id);
        if (cached) {
          cached.status = res.build.status;
          cached.lastOpenedAt = res.build.lastOpenedAt;
          cached.needsCompute = false;
        }
      });
    }, "The build was not saved.");
  }

  /* Simpan/replace build berdasarkan design.id (revisi menimpa yang lama), lalu jadikan paling kiri */
  function saveBuild(build) {
    var old = findBuild(build.id);
    build.status = old ? old.status : "draft";
    build.lastOpenedAt = new Date().toISOString();
    moveToFront(build);
    sendBuild(build, true);
  }
  function deleteBuild(id) {
    var next = [];
    for (var i = 0; i < cache.builds.length; i++) { if (cache.builds[i].id !== id) next.push(cache.builds[i]); }
    cache.builds = next;
    if (cache.design && cache.design.id === id) cache.design = null;
    return enqueue(function () { return request("DELETE", "/api/builds/" + encodeURIComponent(id)); }, "The build was not deleted.");
  }

  /* Cari build di server untuk halaman Build History.
     opts = { q, type, status, sort: "recent"|"oldest"|"yield", page, pageSize } → Promise { items, total, page, pageSize } */
  function searchBuilds(opts) {
    var params = [];
    var keys = ["q", "type", "status", "sort", "page", "pageSize"];
    for (var i = 0; i < keys.length; i++) {
      var v = opts[keys[i]];
      if (v !== undefined && v !== null && v !== "") params.push(keys[i] + "=" + encodeURIComponent(v));
    }
    return flush().then(function () { return request("GET", "/api/builds?" + params.join("&")); });
  }

  /* Reserve stok di server (satu transaksi, aman diklik dua kali). Mengembalikan Promise. */
  function reserveBuild(designId, payload) {
    // Tunggu antrean dulu, supaya revisi terbaru sudah tersimpan di server
    return flush().then(function () {
      return request("POST", "/api/builds/" + encodeURIComponent(designId) + "/reserve", payload);
    }).then(function (res) {
      cache.stock = res.stock;
      return res;
    });
  }

  /* =========================================================
     7. CHAT
     getChat()/saveChat() dipertahankan agar halaman lama tetap jalan.
     Pesan baru dikirim ke sesi chat aktif di server.
     ========================================================= */
  var savedCount = 0;   // jumlah pesan di cache.chat yang sudah ada di server

  function getChat() { return cache.chat; }
  function listChatSessions() { return cache.chatSessions; }
  function getActiveChatId() { return cache.activeChatId; }

  function findChatSession(id) {
    for (var i = 0; i < cache.chatSessions.length; i++) { if (cache.chatSessions[i].id === id) return cache.chatSessions[i]; }
    return null;
  }

  /* Buka sesi chat lama: ambil pesannya dari server. Mengembalikan Promise. */
  function openChatSession(id) {
    return flush().then(function () {
      return request("GET", "/api/chat/sessions/" + encodeURIComponent(id) + "/messages");
    }).then(function (res) {
      cache.activeChatId = id;
      cache.chat = res.items;
      savedCount = res.items.length;
      sessionStorage.setItem(ACTIVE_CHAT_KEY, id);
    });
  }

  /* Mulai chat baru. Sesi baru dibuat di server saat pesan pertama dikirim (tidak ada sesi kosong). */
  function newChat() {
    cache.activeChatId = null;
    cache.chat = [];
    savedCount = 0;
    sessionStorage.setItem(ACTIVE_CHAT_KEY, "new");
  }

  /* Dipanggil sebelum pindah ke AI Studio dengan prompt baru (Main Menu, Wood Stock) */
  function startNewChatOnNextVisit() { sessionStorage.setItem(ACTIVE_CHAT_KEY, "new"); }

  /* Hapus satu sesi (beserta pesannya). Mengembalikan Promise. */
  function deleteChatSession(id) {
    return flush().then(function () {
      return request("DELETE", "/api/chat/sessions/" + encodeURIComponent(id));
    }).then(function () {
      var next = [];
      for (var i = 0; i < cache.chatSessions.length; i++) { if (cache.chatSessions[i].id !== id) next.push(cache.chatSessions[i]); }
      cache.chatSessions = next;
      if (cache.activeChatId === id) newChat();
    });
  }

  function ensureChatSession() {
    if (cache.activeChatId) return Promise.resolve(cache.activeChatId);
    return request("POST", "/api/chat/sessions", {}).then(function (res) {
      cache.activeChatId = res.session.id;
      res.session.messageCount = 0;
      cache.chatSessions.unshift(res.session);
      sessionStorage.setItem(ACTIVE_CHAT_KEY, res.session.id);
      return res.session.id;
    });
  }

  /* Setelah pesan tersimpan: perbarui judul & waktu sesi, lalu pindahkan ke atas daftar */
  function touchChatSession(id, title) {
    var session = findChatSession(id);
    if (!session) return;
    session.title = title;
    session.updatedAt = new Date().toISOString();
    session.messageCount = (session.messageCount || 0) + 1;
    var next = [session];
    for (var i = 0; i < cache.chatSessions.length; i++) { if (cache.chatSessions[i].id !== id) next.push(cache.chatSessions[i]); }
    cache.chatSessions = next;
  }

  function saveChat(list) {
    // Daftar kosong = hapus sesi aktif
    if (!list.length) {
      var oldId = cache.activeChatId;
      if (oldId) deleteChatSession(oldId).then(null, function (err) { if (WW.UI) WW.UI.toast("The chat was not cleared. " + err.message, "error"); });
      else newChat();
      return;
    }
    cache.chat = list;
    var fresh = list.slice(savedCount);
    savedCount = list.length;
    for (var i = 0; i < fresh.length; i++) {
      (function (msg) {
        enqueue(function () {
          return ensureChatSession().then(function (sessionId) {
            return request("POST", "/api/chat/sessions/" + encodeURIComponent(sessionId) + "/messages", {
              role: msg.role, text: msg.text || "", html: msg.html || "", steps: msg.steps || []
            }).then(function (res) { touchChatSession(sessionId, res.title); });
          });
        }, "A chat message was not saved.");
      })(fresh[i]);
    }
  }

  /* =========================================================
     8. ORDER
     ========================================================= */
  function listOrders() { return cache.orders; }

  /* Kirim order. idempotencyKey dibuat sekali per form → klik dua kali tidak membuat dua order. */
  function placeOrder(payload, idempotencyKey) {
    return flush().then(function () {
      return request("POST", "/api/orders", payload, { "Idempotency-Key": idempotencyKey });
    }).then(function (res) {
      var exists = false;
      for (var i = 0; i < cache.orders.length; i++) { if (cache.orders[i].id === res.order.id) exists = true; }
      if (!exists) cache.orders.unshift(res.order);
      var build = findBuild(res.order.buildId);
      if (build) build.status = "ordered";
      return res.order;
    });
  }

  WW.Store = {
    request: request, load: load, flush: flush, uid: uid,
    getSettings: getSettings, saveSettings: saveSettings,
    CATEGORY_LABEL: CATEGORY_LABEL,
    boardFeet: boardFeet, boardFeetOfPiece: boardFeetOfPiece, quarterLabel: quarterLabel,
    stockStatus: stockStatus, availableLabel: availableLabel, gradeLine: gradeLine,
    listStock: listStock, getStock: getStock, addStock: addStock, updateStock: updateStock, deleteStock: deleteStock,
    stockStats: stockStats,
    getPrices: getPrices, findPrice: findPrice, exactPrice: exactPrice,
    getDesign: getDesign, saveDesign: saveDesign, clearDesign: clearDesign,
    listBuilds: listBuilds, saveBuild: saveBuild, deleteBuild: deleteBuild, reserveBuild: reserveBuild,
    getChat: getChat, saveChat: saveChat, listChatSessions: listChatSessions, getActiveChatId: getActiveChatId,
    openChatSession: openChatSession, newChat: newChat, deleteChatSession: deleteChatSession, startNewChatOnNextVisit: startNewChatOnNextVisit,
    searchBuilds: searchBuilds, findBuild: findBuild,
    listOrders: listOrders, placeOrder: placeOrder
  };
})();
