/* =========================================================
   mission.js — Halaman Mission & Vision (sebagian besar statis).
   Mengisi ikon dan dua angka "milik user" dari data asli.
   ========================================================= */
window.WW = window.WW || {};
WW.Pages = WW.Pages || {};

(function () {
  "use strict";
  WW.Pages["mission-vision"] = {
    init: function () {
      var UI = WW.UI, Store = WW.Store;
      var icons = document.querySelectorAll("[data-icon]");
      for (var i = 0; i < icons.length; i++) icons[i].innerHTML = UI.icon(icons[i].getAttribute("data-icon"));
      document.getElementById("ctaAsk").innerHTML = UI.icon("sparkles") + "Ask Wood Wise AI";

      var builds = Store.listBuilds();
      var avg = 0;
      for (var b = 0; b < builds.length; b++) avg += builds[b].yield;
      document.getElementById("myYield").textContent = builds.length ? UI.pct(avg / builds.length) + " (" + builds.length + " builds)" : "No builds yet";

      var stats = Store.stockStats();
      document.getElementById("myOffcuts").textContent = stats.offcutPieces ? stats.offcutPieces + " pcs · " + UI.num(stats.offcutBdft) + " bd ft" : "Bin is empty";
    }
  };
})();
