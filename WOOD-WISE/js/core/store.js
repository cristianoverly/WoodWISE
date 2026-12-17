/* =========================================================
   store.js — SATU sumber data untuk seluruh halaman.
   Semua data prototype disimpan di localStorage.
   Data setiap user dipisah dengan prefix: ww_<userId>_<nama>

   Nanti saat pindah ke backend (FastAPI + SQLite), cukup ganti
   isi fungsi di file ini dengan fetch() ke API — halaman lain
   tidak perlu diubah karena mereka hanya memanggil WW.Store.
   ========================================================= */
window.WW = window.WW || {};

(function () {
  "use strict";

  var PREFIX = "ww_";

  /* ---------- Helper dasar localStorage ---------- */
  function readRaw(key, fallback) {
    try {
      var text = localStorage.getItem(key);
      if (text === null) return fallback;
      return JSON.parse(text);
    } catch (err) {
      return fallback;
    }
  }

  function writeRaw(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      // Biasanya terjadi jika storage penuh (misalnya foto profil terlalu besar)
      if (WW.UI) WW.UI.toast("Browser storage is full. Try a smaller image or clear old data.", "error");
      return false;
    }
  }

  /* Membuat ID unik sederhana, contoh: "stk_lx8k2a_93f1" */
  function uid(prefix) {
    var rand = Math.random().toString(36).slice(2, 6);
    return (prefix || "id") + "_" + Date.now().toString(36) + "_" + rand;
  }

  /* ---------- Data global (tidak terikat user) ---------- */
  function getGlobal(name, fallback) { return readRaw(PREFIX + name, fallback); }
  function setGlobal(name, value) { return writeRaw(PREFIX + name, value); }

  /* ---------- Data milik user yang sedang login ---------- */
  function currentUserId() {
    var session = WW.Auth ? WW.Auth.getSession() : null;
    return session ? session.userId : "guest";
  }
  function userKey(name) { return PREFIX + currentUserId() + "_" + name; }
  function get(name, fallback) { return readRaw(userKey(name), fallback); }
  function set(name, value) { return writeRaw(userKey(name), value); }
  function remove(name) { localStorage.removeItem(userKey(name)); }

  /* =========================================================
     PENGATURAN (dipakai juga oleh planner: kerf, ukuran offcut)
     ========================================================= */
  var DEFAULT_SETTINGS = {
    kerf: 3.2,            // tebal mata gergaji (mm)
    minOffcutLength: 250, // sisa potongan minimal yang masih "usable" (mm)
    minOffcutWidth: 40,
    preferOffcuts: true,  // AI mendahulukan offcut untuk part kecil
    autoLogOffcuts: true  // saat stok dipakai, sisa otomatis masuk Offcut Bin
  };

  function getSettings() {
    var saved = get("settings", {});
    var result = {};
    for (var k in DEFAULT_SETTINGS) {
      result[k] = (saved[k] !== undefined) ? saved[k] : DEFAULT_SETTINGS[k];
    }
    return result;
  }
  function saveSettings(patch) {
    var s = getSettings();
    for (var k in patch) s[k] = patch[k];
    set("settings", s);
    return s;
  }

  /* =========================================================
     STOK KAYU
     Struktur satu item stok:
     { id, species, category: "hardwood"|"sheet"|"offcut",
       grade, cut, thickness, length, width (mm), quantity (papan/lembar),
       moisture (%), notes, createdAt, updatedAt }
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
    return item.grade + (item.cut ? " " + item.cut : "") + " · " + size;
  }

  function listStock() { return get("stock", []); }
  function saveStock(list) { set("stock", list); }
  function getStock(id) {
    var list = listStock();
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) return list[i]; }
    return null;
  }
  function addStock(data) {
    var list = listStock();
    var item = normalizeStock(data);
    item.id = uid("stk");
    item.createdAt = new Date().toISOString();
    item.updatedAt = item.createdAt;
    list.push(item);
    saveStock(list);
    return item;
  }
  function updateStock(id, patch) {
    var list = listStock();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        var merged = Object.assign({}, list[i], patch);
        list[i] = normalizeStock(merged);
        list[i].id = id;
        list[i].updatedAt = new Date().toISOString();
        saveStock(list);
        return list[i];
      }
    }
    return null;
  }
  function deleteStock(id) {
    var list = listStock();
    var next = [];
    for (var i = 0; i < list.length; i++) { if (list[i].id !== id) next.push(list[i]); }
    saveStock(next);
  }
  function normalizeStock(d) {
    return {
      id: d.id,
      species: String(d.species || "").trim(),
      category: d.category || "hardwood",
      grade: String(d.grade || "").trim(),
      cut: String(d.cut || "").trim(),
      thickness: Number(d.thickness) || 0,
      length: Number(d.length) || 0,
      width: Number(d.width) || 0,
      quantity: Math.max(0, Math.round(Number(d.quantity) || 0)),
      moisture: Number(d.moisture) || 0,
      notes: String(d.notes || "").trim(),
      createdAt: d.createdAt,
      updatedAt: d.updatedAt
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
     DESAIN AKTIF, RIWAYAT BUILD, CHAT, ORDER
     ========================================================= */
  function getDesign() { return get("design", null); }
  function saveDesign(design) { set("design", design); }
  function clearDesign() { remove("design"); }

  function listBuilds() { return get("builds", []); }
  /* Simpan/replace build berdasarkan design.id (revisi menimpa yang lama) */
  function saveBuild(build) {
    var list = listBuilds();
    var replaced = false;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === build.id) { list[i] = build; replaced = true; break; }
    }
    if (!replaced) list.unshift(build);
    if (list.length > 20) list = list.slice(0, 20);
    set("builds", list);
  }
  function deleteBuild(id) {
    var list = listBuilds();
    var next = [];
    for (var i = 0; i < list.length; i++) { if (list[i].id !== id) next.push(list[i]); }
    set("builds", next);
  }

  function getChat() { return get("chat", []); }
  function saveChat(list) {
    if (list.length > 60) list = list.slice(list.length - 60);
    set("chat", list);
  }

  function listOrders() { return get("orders", []); }
  function addOrder(order) {
    var list = listOrders();
    list.unshift(order);
    set("orders", list);
  }

  /* =========================================================
     DATA DEMO vs INVENTARIS KOSONG
     ========================================================= */
  function demoStock() {
    var now = new Date().toISOString();
    var rows = [
      { species: "American White Oak", category: "hardwood", grade: "FAS", cut: "Kiln-Dried", thickness: 50, width: 230, length: 2440, quantity: 12, moisture: 7.4, notes: "Rack A · quartersawn mix" },
      { species: "American White Oak", category: "hardwood", grade: "Select & Better", cut: "", thickness: 25, width: 200, length: 2440, quantity: 13, moisture: 7.8, notes: "Rack A lower shelf" },
      { species: "Baltic Birch Plywood", category: "sheet", grade: "B/BB Grade", cut: "", thickness: 18, width: 1220, length: 2440, quantity: 10, moisture: 8.1, notes: "Sheet cart 1" },
      { species: "Baltic Birch Plywood", category: "sheet", grade: "B/BB Grade", cut: "", thickness: 12, width: 1220, length: 2440, quantity: 4, moisture: 8.0, notes: "Sheet cart 1" },
      { species: "Black Walnut", category: "offcut", grade: "Offcut Bin", cut: "", thickness: 38, width: 150, length: 600, quantity: 26, moisture: 7.2, notes: "Scrap rack, mixed figure" },
      { species: "Hard Maple", category: "hardwood", grade: "#1 Common", cut: "", thickness: 25, width: 190, length: 2440, quantity: 15, moisture: 10.6, notes: "Arrived last week — acclimating" }
    ];
    var list = [];
    for (var i = 0; i < rows.length; i++) {
      var item = normalizeStock(rows[i]);
      item.id = "stk_demo_" + (i + 1);
      item.createdAt = now; item.updatedAt = now;
      list.push(item);
    }
    return list;
  }

  /* mode: "demo" atau "empty" */
  function initData(mode) {
    remove("design"); remove("builds"); remove("chat"); remove("orders");
    if (mode === "demo") {
      saveStock(demoStock());
      // Build demo dihitung sungguhan oleh Planner dari stok demo
      if (WW.Planner) WW.Planner.seedDemoBuilds();
    } else {
      saveStock([]);
    }
    set("dataMode", mode);
  }
  function getDataMode() { return get("dataMode", null); }

  WW.Store = {
    uid: uid, get: get, set: set, remove: remove, getGlobal: getGlobal, setGlobal: setGlobal,
    getSettings: getSettings, saveSettings: saveSettings,
    CATEGORY_LABEL: CATEGORY_LABEL,
    boardFeet: boardFeet, boardFeetOfPiece: boardFeetOfPiece, quarterLabel: quarterLabel,
    stockStatus: stockStatus, availableLabel: availableLabel, gradeLine: gradeLine,
    listStock: listStock, getStock: getStock, addStock: addStock, updateStock: updateStock, deleteStock: deleteStock,
    saveStock: saveStock, stockStats: stockStats,
    getDesign: getDesign, saveDesign: saveDesign, clearDesign: clearDesign,
    listBuilds: listBuilds, saveBuild: saveBuild, deleteBuild: deleteBuild,
    getChat: getChat, saveChat: saveChat,
    listOrders: listOrders, addOrder: addOrder,
    initData: initData, getDataMode: getDataMode
  };
})();
