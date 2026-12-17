/* =========================================================
   dashboard.js — Controller halaman Main Menu.
   Semua angka dihitung dari WW.Store (data asli user),
   tidak ada angka statis "palsu".
   ========================================================= */
window.WW = window.WW || {};
WW.Pages = WW.Pages || {};

(function () {
  "use strict";
  var UI = WW.UI, Store = WW.Store, Planner = WW.Planner;
  var esc = UI.escapeHtml;

  /* Kirim prompt ke AI Studio lewat sessionStorage */
  function goToStudio(prompt) {
    sessionStorage.setItem("ww_pending_prompt", prompt);
    // Revisi 4: setiap prompt dari Main Menu membuka SESI CHAT BARU (tidak digabung dengan chat lama)
    Store.startNewChatOnNextVisit();
    window.location.href = "ai-studio.html";
  }

  function renderHero() {
    var user = WW.Auth.currentUser();
    var stats = Store.stockStats();
    document.getElementById("welcomeLine").textContent = "Welcome back, " + user.name.split(" ")[0] + " · " + user.workshop;
    var chip = document.getElementById("speciesChip");
    if (stats.items) {
      chip.innerHTML = UI.icon("trees") + "Stock-Aware: All " + stats.species.length + " Species";
      chip.title = stats.species.join(", ");
    } else {
      chip.innerHTML = UI.icon("alert") + "No stock logged — add lumber";
      chip.style.background = "var(--amber-200)";
    }
    document.getElementById("kerfChip").innerHTML = UI.icon("ruler") + "Kerf: " + UI.num(Store.getSettings().kerf, 1) + " mm";
    document.getElementById("askBtn").innerHTML = UI.icon("sparkles") + "Ask Wood Wise AI";
    document.getElementById("manageLink").innerHTML = "Manage wood stock" + UI.icon("arrowRight");
    document.getElementById("viewAllBuilds").innerHTML = "View all builds" + UI.icon("arrowRight");

    var tryRow = document.getElementById("tryRow");
    for (var i = 0; i < Planner.PRESETS.length; i++) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "chip";
      b.textContent = Planner.PRESETS[i].short;
      b.setAttribute("data-fill", i);
      tryRow.appendChild(b);
    }

    var form = document.getElementById("heroForm");
    var area = document.getElementById("heroPrompt");
    area.addEventListener("input", function () { UI.setFieldError("heroPrompt", ""); });
    area.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) form.requestSubmit();
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var text = area.value.trim();
      if (text.length < 5) {
        UI.setFieldError("heroPrompt", "Describe what you want to build — e.g. a piece of furniture, its size, or the stock to use.");
        area.focus();
        return;
      }
      UI.setLoading(document.getElementById("askBtn"), true, "Opening AI Studio…");
      goToStudio(text);
    });
  }

  function fillPrompt(text) {
    var area = document.getElementById("heroPrompt");
    area.value = text;
    UI.setFieldError("heroPrompt", "");
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(function () { area.focus(); }, 300);
    UI.toast("Preset loaded into the AI prompt. Review it, then press Ask Wood Wise AI.", "info");
  }

  function renderSnapshot() {
    var host = document.getElementById("snapshot");
    var stats = Store.stockStats();
    if (!stats.items) {
      host.innerHTML = '<div class="card">' + UI.emptyState({
        icon: "archive",
        title: "Your workshop inventory is empty",
        text: "Wood Wise only shows statistics calculated from real stock. Log your first hardwood, sheet goods, or offcuts — or load the demo workshop to explore.",
        actions: WW.Auth.isAdmin() ? '<a class="btn btn-primary" href="wood-stock.html?add=1">' + UI.icon("plus") + "Log New Stock</a>" : ""
      }) + (WW.Auth.isAdmin() ? "" : '<p class="muted" style="text-align:center;font-size:13px;padding:0 16px 16px">Ask your workshop admin to log stock.</p>') + "</div>";
      return;
    }
    var builds = Store.listBuilds();
    var avg = 0;
    for (var i = 0; i < builds.length; i++) avg += builds[i].yield;
    avg = builds.length ? avg / builds.length : 0;

    // Sub-label spesies hardwood & ketebalan sheet
    var hwNames = [];
    for (var h = 0; h < stats.hardwoodSpecies.length; h++) hwNames.push(Planner.shortSpecies(stats.hardwoodSpecies[h]).split(" ").pop());
    var list = Store.listStock();
    var sheetNames = [], sheetSize = "";
    for (var s = 0; s < list.length; s++) {
      if (list[s].category === "sheet" && list[s].quantity > 0) {
        var nm = Planner.shortSpecies(list[s].species);
        if (sheetNames.indexOf(nm) === -1) sheetNames.push(nm);
        sheetSize = "(" + list[s].width + "×" + list[s].length + ")";
      }
    }

    var tiles =
      tile("Hardwood stock", "trees", stats.hardwoodBdft > 0 ? UI.num(stats.hardwoodBdft) + " bd ft" : "0 bd ft", hwNames.length ? hwNames.join(", ") + " · " + countCat(list, "hardwood") + " lots" : "No hardwood logged", stats.hardwoodBdft <= 0) +
      tile("Sheet goods", "layers", stats.sheetCount + (stats.sheetCount === 1 ? " sheet" : " sheets"), stats.sheetCount ? sheetNames.join(", ") + " " + stats.sheetThicknesses.join(" & ") + " " + sheetSize : "No sheet goods logged", stats.sheetCount === 0) +
      tile("Average cut yield", "pencil", builds.length ? UI.pct(avg) : "—", builds.length ? "Net yield across " + builds.length + " recent workshop build" + (builds.length > 1 ? "s" : "") : "No builds yet — ask the AI", !builds.length) +
      tile("Usable offcuts", "recycle", UI.num(stats.offcutBdft) + " bd ft", stats.offcutPieces ? stats.offcutPieces + " pieces cataloged in scrap rack" : "Offcut bin is empty", stats.offcutPieces === 0, true);

    // Statistik penggunaan material (dari build yang direncanakan)
    var plannedBdft = 0, plannedSheets = 0;
    for (var b = 0; b < builds.length; b++) { plannedBdft += builds[b].bdftUsed || 0; plannedSheets += builds[b].sheetsUsed || 0; }
    var totalWood = stats.hardwoodBdft + stats.offcutBdft;
    var cover = totalWood > 0 ? Math.min(100, plannedBdft / totalWood * 100) : 0;
    var usage = '<div class="card card-pad mt-16"><div class="row-between"><div><h3 style="font-size:15px">Material usage across planned builds</h3>' +
      '<p class="muted" style="font-size:13px;margin-top:2px">' + (builds.length ? UI.num(plannedBdft) + " bd ft and " + plannedSheets + " sheets allocated by " + builds.length + " build plan" + (builds.length > 1 ? "s" : "") : "No build plans yet — usage appears after the AI generates a plan.") + "</p></div>" +
      '<span class="mono muted" style="font-size:12px">' + UI.pct(cover) + " of solid-wood stock</span></div>" +
      '<div class="bar mt-12"><span style="width:' + cover.toFixed(1) + '%"></span></div></div>';

    host.innerHTML = '<div class="grid grid-4">' + tiles + "</div>" + usage;
  }
  function countCat(list, cat) {
    var n = 0;
    for (var i = 0; i < list.length; i++) if (list[i].category === cat && list[i].quantity > 0) n++;
    return n;
  }
  function tile(label, icon, value, sub, isEmpty, brownIcon) {
    return '<div class="stat' + (isEmpty ? " is-empty" : "") + '"><div class="stat-top"><span>' + label + "</span>" + UI.icon(icon, brownIcon ? "brown" : "") + '</div><div class="value">' + value + '</div><div class="sub">' + esc(sub) + "</div></div>";
  }

  function renderBuilds() {
    var host = document.getElementById("recentBuilds");
    var builds = Store.listBuilds().slice(0, 3);
    if (!builds.length) {
      host.innerHTML = '<div class="card">' + UI.emptyState({
        icon: "cube", title: "No builds or cut plans yet",
        text: "When Wood Wise AI generates a plan, it appears here with its 3D preview, stock usage and yield.",
        actions: '<button class="btn btn-primary" id="focusPrompt">' + UI.icon("sparkles") + "Ask Wood Wise AI</button>"
      }) + "</div>";
      document.getElementById("focusPrompt").addEventListener("click", function () {
        window.scrollTo({ top: 0, behavior: "smooth" });
        document.getElementById("heroPrompt").focus();
      });
      return;
    }
    var html = '<div class="grid grid-3">';
    var badgeTone = { "In Stock": "green", "Sheet Nest": "green", "Offcut Build": "orange", "Short Stock": "amber", "AI Draft": "orange" };
    var active = Store.getDesign();
    for (var i = 0; i < builds.length; i++) {
      var b = builds[i];
      var isActive = active && active.id === b.id;
      html += '<article class="card build-card" tabindex="0" data-build="' + esc(b.id) + '" aria-label="Open ' + esc(b.name) + ' in 3D optimizer">' +
        '<div class="thumb"><canvas data-thumb="' + i + '"></canvas></div>' +
        '<div class="meta"><div class="row-between"><h3>' + esc(b.name) + '</h3><span class="badge badge-' + (isActive ? "orange" : (badgeTone[b.badge] || "neutral")) + '">' + (isActive ? "Active AI" : esc(b.badge)) + "</span></div>" +
        '<p class="mono">' + esc(b.usage) + " · " + UI.pct(b.yield) + " yield</p>" +
        '<p>Rev v1.' + b.revision + " · " + b.parts + " parts · updated " + UI.timeAgo(b.updatedAt) + "</p></div></article>";
    }
    host.innerHTML = html + "</div>";

    // Render thumbnail 3D untuk setiap build
    for (var t = 0; t < builds.length; t++) {
      var canvas = host.querySelector('[data-thumb="' + t + '"]');
      var r = Planner.compute(builds[t].design);
      WW.Renderer3D.create(canvas, {
        boxes: r.boxes, interactive: false, species: r.stock ? r.stock.species : builds[t].name,
        offcutSpecies: r.offcutStock ? r.offcutStock.species : "walnut", yaw: -0.7, pitch: 0.42
      });
    }
    host.addEventListener("click", openBuild);
    host.addEventListener("keydown", function (e) { if (e.key === "Enter") openBuild(e); });
  }
  function openBuild(e) {
    var card = e.target.closest("[data-build]");
    if (!card) return;
    var builds = Store.listBuilds();
    for (var i = 0; i < builds.length; i++) {
      if (builds[i].id === card.getAttribute("data-build")) {
        Store.saveDesign(builds[i].design);
        // Tunggu server mencatat "dibuka" (urutan Recent builds) sebelum pindah halaman
        Store.flush().then(function () { window.location.href = "cutting-optimizer.html"; });
        return;
      }
    }
  }

  function renderPresets() {
    var host = document.getElementById("presets");
    var html = "";
    for (var i = 0; i < Planner.PRESETS.length; i++) {
      var p = Planner.PRESETS[i];
      var stock = Planner.stockForPreset(p);
      var badge, spec;
      if (!stock) {
        badge = '<span class="badge badge-red">Needs Stock</span>';
        spec = "Log " + p.match.speciesWord + " " + (p.match.category === "sheet" ? "sheets" : p.match.category === "offcut" ? "offcuts" : "lumber") + " to enable";
      } else {
        var dsg = Planner.createDesign(p.type, p.params, stock.id, {});
        var r = Planner.compute(dsg);
        if (!r.inStock) badge = '<span class="badge badge-amber">Short Stock</span>';
        else if (stock.category === "offcut") badge = '<span class="badge badge-orange">Offcut Build</span>';
        else if (stock.category === "sheet") badge = '<span class="badge badge-green">Sheet Nest</span>';
        else badge = '<span class="badge badge-green">In Stock</span>';
        var amount = stock.category === "sheet" ? r.totals.sheetsUsed + " sheets" : UI.num(r.totals.bdftUsed) + " bd ft";
        spec = amount + " · " + dsg.params.L + "×" + dsg.params.W + "×" + dsg.params.H + " mm";
      }
      html += '<div class="card preset-card"><div class="row-between"><h3>' + esc(p.title) + "</h3>" + badge + "</div>" +
        "<p>" + esc(p.desc) + '</p><div class="spec">' + esc(spec) + "</div>" +
        '<button type="button" class="btn btn-soft btn-block" data-fill="' + i + '">' + UI.icon("sparkles") + "Load into AI Prompt</button></div>";
    }
    host.innerHTML = html;
  }

  WW.Pages["main-menu"] = {
    init: function () {
      renderHero();
      renderSnapshot();
      renderBuilds();
      renderPresets();
      document.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-fill]");
        if (btn) fillPrompt(Planner.PRESETS[Number(btn.getAttribute("data-fill"))].prompt);
      });
      // main-menu.html?focus=prompt → kursor langsung di kolom prompt (dipakai Build History & Mission)
      if (new URLSearchParams(window.location.search).get("focus") === "prompt") {
        document.getElementById("heroPrompt").focus();
      }
    }
  };
})();
