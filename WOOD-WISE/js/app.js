/* =========================================================
   app.js — Titik awal (bootstrap) SETIAP halaman.

   Setiap file HTML punya atribut di <body>:
     data-page = nama halaman (misal "wood-stock")
     data-auth = "required"   → wajib login
                 "guest-only" → hanya untuk yang belum login (login/register)
                 "redirect"   → index.html, langsung diarahkan

   Urutan kerja:
   1. Pastikan akun demo ada.
   2. Cek login (guard) → redirect bila perlu.
   3. Gambar navbar & footer.
   4. Jika user baru: tampilkan pilihan "data demo" atau "inventaris kosong".
   5. Jalankan controller halaman: WW.Pages[namaHalaman].init()
   ========================================================= */
window.WW = window.WW || {};
WW.Pages = WW.Pages || {};

(function () {
  "use strict";

  function onboarding() {
    var UI = WW.UI;
    var user = WW.Auth.currentUser();
    UI.modal({
      title: "Set up your workshop, " + UI.escapeHtml(user.name.split(" ")[0]),
      dismissible: false,
      body:
        '<p class="soft">Wood Wise plans every build from your real lumber inventory. How would you like to start? You can switch later in <strong>Account → Data &amp; Demo</strong>.</p>' +
        '<div class="grid grid-2 mt-16">' +
        '<button type="button" class="card card-pad" data-mode="demo" style="text-align:left;cursor:pointer">' +
        '<div class="icon-tile green">' + UI.icon("database") + '</div><h3 class="mt-12">Load demo workshop</h3>' +
        '<p class="soft mt-8" style="font-size:13.5px">6 stock lots (white oak, maple, walnut offcuts, Baltic birch) and 3 sample builds calculated from them.</p></button>' +
        '<button type="button" class="card card-pad" data-mode="empty" style="text-align:left;cursor:pointer">' +
        '<div class="icon-tile orange">' + UI.icon("archive") + '</div><h3 class="mt-12">Start with empty inventory</h3>' +
        '<p class="soft mt-8" style="font-size:13.5px">Log your own lumber first. Dashboards stay empty until real data exists.</p></button>' +
        "</div>",
      onOpen: function (el, close) {
        el.addEventListener("click", function (e) {
          var btn = e.target.closest("[data-mode]");
          if (!btn) return;
          var mode = btn.getAttribute("data-mode");
          WW.Store.initData(mode);
          close();
          UI.toast(mode === "demo" ? "Demo workshop loaded." : "Empty inventory ready — log your first stock.", "success");
          setTimeout(function () { window.location.reload(); }, 450);
        });
      }
    });
  }

  function start() {
    var body = document.body;
    var page = body.getAttribute("data-page");
    var auth = body.getAttribute("data-auth") || "required";
    WW.Auth.ensureDemoUser();
    var user = WW.Auth.currentUser();

    if (auth === "redirect") {
      window.location.replace(user ? "main-menu.html" : "login.html");
      return;
    }
    if (auth === "guest-only" && user) {
      window.location.replace("main-menu.html");
      return;
    }
    if (auth === "required" && !user) {
      window.location.replace("login.html?next=" + encodeURIComponent(page + ".html"));
      return;
    }
    if (auth === "required") {
      WW.UI.renderNavbar(page);
      WW.UI.renderFooter();
      if (WW.Store.getDataMode() === null) {
        onboarding();
        return; // halaman dijalankan setelah user memilih (reload)
      }
    }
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

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
