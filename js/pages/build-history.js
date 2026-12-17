/* =========================================================
   build-history.js — Halaman Build History (revisi 8a).

   Menampilkan SEMUA build milik user. Pencarian, filter, urutan dan
   pembagian halaman (pagination) dikerjakan SERVER lewat
   GET /api/builds?q=&type=&status=&sort=&page=&pageSize=
   Angka (yield, bd ft, dll.) tetap hasil planner.js yang disimpan bersama build.
   ========================================================= */
window.WW = window.WW || {};
WW.Pages = WW.Pages || {};

(function () {
  "use strict";
  var UI = WW.UI, Store = WW.Store, Planner = WW.Planner;
  var esc = UI.escapeHtml;

  var PAGE_SIZE = 9;
  var state = { q: "", type: "", status: "", sort: "recent", page: 1 };
  var lastItems = [];
  var requestNumber = 0;   // agar hasil pencarian lama yang datang terlambat diabaikan
  var searchTimer = null;

  var STATUS_LABEL = { draft: "Draft", reserved: "Stock reserved", ordered: "Ordered" };
  var STATUS_TONE = { draft: "neutral", reserved: "green", ordered: "orange" };

  /* ---------- Bantu: label & teks ---------- */
  function typeLabel(type) {
    var tpl = Planner.TEMPLATES[type];
    return tpl ? tpl.label : type;
  }

  function fillTypeFilter() {
    var html = '<option value="">All furniture</option>';
    for (var key in Planner.TEMPLATES) html += '<option value="' + esc(key) + '">' + esc(Planner.TEMPLATES[key].label) + "</option>";
    document.getElementById("typeFilter").innerHTML = html;
  }

  function hasFilters() {
    return state.q !== "" || state.type !== "" || state.status !== "";
  }

  /* ---------- State tampilan ---------- */
  function showLoading() {
    document.getElementById("historyResults").innerHTML =
      '<div class="card card-pad history-loading" role="status"><span class="spinner dark"></span>Loading builds…</div>';
    document.getElementById("historyPager").innerHTML = "";
  }

  function showError(message) {
    document.getElementById("historyCount").textContent = "";
    document.getElementById("historyPager").innerHTML = "";
    document.getElementById("historyResults").innerHTML = '<div class="card">' + UI.emptyState({
      icon: "alert", title: "Builds couldn't be loaded",
      text: esc(message),
      actions: '<button type="button" class="btn btn-primary" id="historyRetry">Try again</button>'
    }) + "</div>";
    document.getElementById("historyRetry").addEventListener("click", load);
  }

  function showEmpty() {
    var host = document.getElementById("historyResults");
    document.getElementById("historyPager").innerHTML = "";
    if (hasFilters()) {
      host.innerHTML = '<div class="card">' + UI.emptyState({
        icon: "search", title: "No builds match these filters",
        text: "Try another name, or clear the filters to see every build.",
        actions: '<button type="button" class="btn btn-outline" id="clearFilters">Clear filters</button>'
      }) + "</div>";
      document.getElementById("clearFilters").addEventListener("click", clearFilters);
      return;
    }
    host.innerHTML = '<div class="card">' + UI.emptyState({
      icon: "cube", title: "No builds yet",
      text: "Describe a piece to Wood Wise AI. Each plan it makes is saved here with its 3D preview, material and yield.",
      actions: '<a class="btn btn-primary" href="main-menu.html?focus=prompt">' + UI.icon("sparkles") + "Ask Wood Wise AI</a>"
    }) + "</div>";
  }

  /* ---------- Kartu build ---------- */
  function cardHtml(b, index) {
    var status = STATUS_LABEL[b.status] || b.status;
    var tone = STATUS_TONE[b.status] || "neutral";
    var yieldText = typeof b.yield === "number" ? UI.pct(b.yield) + " yield" : "Yield not calculated yet";
    var material = b.usage || b.species || "Material not set";
    return '<article class="card build-card history-card">' +
      '<div class="thumb"><canvas data-thumb="' + index + '" aria-hidden="true"></canvas></div>' +
      '<div class="meta">' +
      '<div class="row-between"><h3>' + esc(b.name) + '</h3><span class="badge badge-' + tone + '">' + esc(status) + "</span></div>" +
      '<p class="mono">' + esc(material) + " · " + esc(yieldText) + "</p>" +
      "<p>" + esc(typeLabel(b.type)) + " · Rev v1." + b.revision + " · updated " + esc(UI.timeAgo(b.updatedAt)) + "</p>" +
      '<div class="history-actions">' +
      '<button type="button" class="btn btn-outline btn-sm" data-open="' + esc(b.id) + '">' + UI.icon("cube") + "Open in 3D</button>" +
      '<button type="button" class="btn btn-primary btn-sm" data-order="' + esc(b.id) + '">' + UI.icon("truck") + "Order this build</button>" +
      "</div></div></article>";
  }

  function drawThumbnails(items) {
    for (var i = 0; i < items.length; i++) {
      var canvas = document.querySelector('[data-thumb="' + i + '"]');
      if (!canvas) continue;
      try {
        var r = Planner.compute(items[i].design);
        WW.Renderer3D.create(canvas, {
          boxes: r.boxes, interactive: false, species: r.stock ? r.stock.species : items[i].name,
          offcutSpecies: r.offcutStock ? r.offcutStock.species : "walnut", yaw: -0.7, pitch: 0.42
        });
      } catch (err) {
        // Misal stok yang dipakai sudah dihapus — kartu tetap tampil tanpa gambar
        console.warn("Thumbnail skipped for", items[i].id, err);
      }
    }
  }

  function renderPager(total) {
    var pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    var host = document.getElementById("historyPager");
    if (pages <= 1) { host.innerHTML = ""; return; }
    host.innerHTML =
      '<button type="button" class="btn btn-outline btn-sm" data-page="' + (state.page - 1) + '"' + (state.page <= 1 ? " disabled" : "") + ">" + UI.icon("arrowLeft") + "Previous</button>" +
      '<span class="pager-info">Page ' + state.page + " of " + pages + "</span>" +
      '<button type="button" class="btn btn-outline btn-sm" data-page="' + (state.page + 1) + '"' + (state.page >= pages ? " disabled" : "") + ">Next" + UI.icon("arrowRight") + "</button>";
  }

  /* ---------- Ambil data dari server ---------- */
  function load() {
    requestNumber++;
    var mine = requestNumber;
    showLoading();
    Store.searchBuilds({ q: state.q, type: state.type, status: state.status, sort: state.sort, page: state.page, pageSize: PAGE_SIZE }).then(function (res) {
      if (mine !== requestNumber) return;   // ada pencarian yang lebih baru
      var pages = Math.max(1, Math.ceil(res.total / PAGE_SIZE));
      if (res.items.length === 0 && state.page > 1 && state.page > pages) {
        state.page = pages;   // misal build dihapus sehingga halaman ini kosong
        load();
        return;
      }
      lastItems = res.items;
      document.getElementById("historyCount").textContent = res.total === 1 ? "1 build" : res.total + " builds";
      if (!res.items.length) { showEmpty(); return; }
      var html = '<div class="grid grid-3">';
      for (var i = 0; i < res.items.length; i++) html += cardHtml(res.items[i], i);
      document.getElementById("historyResults").innerHTML = html + "</div>";
      drawThumbnails(res.items);
      renderPager(res.total);
    }, function (err) {
      if (mine !== requestNumber) return;
      showError(err.message);
    });
  }

  function clearFilters() {
    state.q = ""; state.type = ""; state.status = ""; state.page = 1;
    document.getElementById("historySearch").value = "";
    document.getElementById("typeFilter").value = "";
    document.getElementById("statusFilter").value = "";
    load();
  }

  /* ---------- Aksi kartu ---------- */
  function findItem(id) {
    for (var i = 0; i < lastItems.length; i++) if (lastItems[i].id === id) return lastItems[i];
    return null;
  }

  /* Jadikan build aktif (tercatat "dibuka" di server), lalu pindah halaman */
  function activateAndGo(id, url, button) {
    var item = Store.findBuild(id) || findItem(id);
    if (!item) { UI.toast("This build is no longer available. Reload the page.", "error"); return; }
    UI.setLoading(button, true, "Opening…");
    Store.saveDesign(item.design);
    Store.flush().then(function () { window.location.href = url; });
  }

  WW.Pages["build-history"] = {
    init: function () {
      document.getElementById("searchIcon").innerHTML = UI.icon("search");
      document.getElementById("newBuildBtn").innerHTML = UI.icon("sparkles") + "New build";
      fillTypeFilter();

      var form = document.getElementById("historyFilters");
      form.addEventListener("submit", function (e) { e.preventDefault(); });
      // Pencarian menunggu 300 ms setelah user berhenti mengetik, supaya server tidak dipanggil tiap huruf
      document.getElementById("historySearch").addEventListener("input", function (e) {
        clearTimeout(searchTimer);
        var value = e.target.value.trim();
        searchTimer = setTimeout(function () { state.q = value; state.page = 1; load(); }, 300);
      });
      document.getElementById("typeFilter").addEventListener("change", function (e) { state.type = e.target.value; state.page = 1; load(); });
      document.getElementById("statusFilter").addEventListener("change", function (e) { state.status = e.target.value; state.page = 1; load(); });
      document.getElementById("sortSelect").addEventListener("change", function (e) { state.sort = e.target.value; state.page = 1; load(); });

      document.getElementById("historyPager").addEventListener("click", function (e) {
        var btn = e.target.closest("[data-page]");
        if (!btn || btn.disabled) return;
        state.page = Number(btn.getAttribute("data-page"));
        load();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });

      document.getElementById("historyResults").addEventListener("click", function (e) {
        var open = e.target.closest("[data-open]");
        if (open) { activateAndGo(open.getAttribute("data-open"), "cutting-optimizer.html", open); return; }
        var order = e.target.closest("[data-order]");
        if (order) activateAndGo(order.getAttribute("data-order"), "shipping-payment.html", order);
      });

      load();
    }
  };
})();
