/* =========================================================
   app.js — Titik awal (bootstrap) SETIAP halaman.

   Setiap file HTML punya atribut di <body>:
     data-page = nama halaman (misal "wood-stock")
     data-auth = "required"   → wajib login
                 "guest-only" → hanya untuk yang belum login (login/register)
                 "redirect"   → index.html, langsung diarahkan

   Urutan kerja:
   1. Tanya server: siapa yang sedang login? (WW.Auth.load)
   2. Cek login & peran (guard) → redirect bila perlu.
   3. Ambil data halaman dari server (WW.Store.load), sambil menampilkan "Loading…".
   4. Gambar navbar & footer.
   5. Jalankan controller halaman: WW.Pages[namaHalaman].init()
   Jika server tidak bisa dihubungi, tampilkan pesan + tombol "Try again".
   ========================================================= */
window.WW = window.WW || {};
WW.Pages = WW.Pages || {};

(function () {
  "use strict";

  // Halaman yang hanya boleh dibuka admin (role user diarahkan ke Main Menu)
  var ADMIN_PAGES = ["wood-stock"];

  /* ---------- Tampilan loading & error ---------- */
  function showLoading() {
    document.body.classList.add("app-loading");
    var box = document.createElement("div");
    box.id = "appStatus";
    box.className = "app-status";
    box.setAttribute("role", "status");
    box.innerHTML = '<span class="spinner dark"></span><span>Loading your workshop…</span>';
    document.body.appendChild(box);
  }
  function hideLoading() {
    document.body.classList.remove("app-loading");
    var box = document.getElementById("appStatus");
    if (box) box.remove();
  }
  function showFatal(message) {
    document.body.classList.add("app-loading");
    var box = document.getElementById("appStatus");
    if (!box) {
      box = document.createElement("div");
      box.id = "appStatus";
      document.body.appendChild(box);
    }
    box.className = "app-status app-status-error";
    box.setAttribute("role", "alert");
    box.innerHTML = '<div class="card card-pad" style="max-width:440px;text-align:center">' +
      '<h2 style="font-size:18px">Wood Wise can\'t load right now</h2>' +
      '<p class="soft mt-8" style="font-size:14px"></p>' +
      '<button type="button" class="btn btn-primary mt-16" id="appRetry">Try again</button></div>';
    box.querySelector("p").textContent = message;
    document.getElementById("appRetry").addEventListener("click", function () { window.location.reload(); });
  }

  function runController(page) {
    var controller = WW.Pages[page];
    if (controller && controller.init) {
      try {
        controller.init();
      } catch (err) {
        console.error(err);
        WW.UI.toast("Something went wrong on this page: " + err.message, "error");
      }
    }
  }

  function start() {
    var body = document.body;
    var page = body.getAttribute("data-page");
    var auth = body.getAttribute("data-auth") || "required";
    if (auth === "required" || auth === "redirect") showLoading();

    WW.Auth.load().then(function (user) {
      if (auth === "redirect") {
        window.location.replace(user ? "main-menu.html" : "login.html");
        return;
      }
      if (auth === "guest-only") {
        if (user) { window.location.replace("main-menu.html"); return; }
        runController(page);
        return;
      }
      // auth === "required"
      if (!user) {
        window.location.replace("login.html?next=" + encodeURIComponent(page + ".html"));
        return;
      }
      if (ADMIN_PAGES.indexOf(page) >= 0 && user.role !== "admin") {
        window.location.replace("main-menu.html");
        return;
      }
      return WW.Store.load().then(function () {
        hideLoading();
        WW.UI.renderNavbar(page);
        WW.UI.renderFooter();
        runController(page);
      });
    }).catch(function (err) {
      console.error(err);
      if (auth === "guest-only") {
        // Halaman login tetap tampil; pesan error muncul saat user mencoba masuk
        runController(page);
        return;
      }
      showFatal(err.message || "Unknown error.");
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
