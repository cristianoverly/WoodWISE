/* =========================================================
   wood-stock.js — Controller halaman Wood Stock (CRUD inventaris).
   Tambah, edit, hapus, cari, filter (kategori, grade, material),
   detail stok, dan kirim prompt ke AI berdasarkan stok tertentu.
   ========================================================= */
window.WW = window.WW || {};
WW.Pages = WW.Pages || {};

(function () {
  "use strict";
  var UI = WW.UI, Store = WW.Store, Planner = WW.Planner;
  var esc = UI.escapeHtml;
  var filters = { q: "", cat: "all", grade: "all", species: "all" };
  var lastAddedId = null;

  /* ---------- Ringkasan atas ---------- */
  function renderSummary() {
    var stats = Store.stockStats();
    var list = Store.listStock();
    var accl = 0;
    for (var i = 0; i < list.length; i++) if (list[i].moisture > 10 && list[i].quantity > 0) accl++;
    var host = document.getElementById("summary");
    if (!list.length) { host.innerHTML = ""; return; }
    host.innerHTML =
      mini("Hardwood", UI.num(stats.hardwoodBdft) + " bd ft", stats.hardwoodSpecies.length + " species") +
      mini("Sheet goods", stats.sheetCount + " sheets", stats.sheetThicknesses.join(" · ") || "none logged") +
      mini("Offcut bin", UI.num(stats.offcutBdft) + " bd ft", stats.offcutPieces + " pieces", true) +
      mini("Acclimating lots", String(accl), accl ? "above 10% MC — AI avoids them" : "all lots ≤ 10% MC");
  }
  function mini(label, val, note, brown) {
    return '<div class="mini-stat"><div class="label">' + label + '</div><div class="val' + (brown ? " brown" : "") + '" style="font-size:18px">' + val + '</div><div class="note">' + esc(note) + "</div></div>";
  }

  /* ---------- Filter ---------- */
  function renderFilters() {
    var list = Store.listStock();
    var counts = { all: list.length, hardwood: 0, sheet: 0, offcut: 0 };
    var grades = [], species = [];
    for (var i = 0; i < list.length; i++) {
      counts[list[i].category]++;
      if (grades.indexOf(list[i].grade) === -1) grades.push(list[i].grade);
      if (species.indexOf(list[i].species) === -1) species.push(list[i].species);
    }
    var cats = [["all", "All Stock"], ["hardwood", "Hardwood"], ["sheet", "Sheet Goods"], ["offcut", "Offcut Bin"]];
    var chips = "";
    for (var c = 0; c < cats.length; c++) {
      chips += '<button type="button" class="chip' + (filters.cat === cats[c][0] ? " active" : "") + '" data-cat="' + cats[c][0] + '" aria-pressed="' + (filters.cat === cats[c][0]) + '">' + cats[c][1] + " (" + counts[cats[c][0]] + ")</button>";
    }
    document.getElementById("categoryChips").innerHTML = chips;
    grades.sort(); species.sort();
    var g = '<option value="all">All grades</option>';
    for (var gi = 0; gi < grades.length; gi++) g += '<option value="' + esc(grades[gi]) + '"' + (filters.grade === grades[gi] ? " selected" : "") + ">" + esc(grades[gi]) + "</option>";
    document.getElementById("gradeFilter").innerHTML = g;
    var s = '<option value="all">All materials</option>';
    for (var si = 0; si < species.length; si++) s += '<option value="' + esc(species[si]) + '"' + (filters.species === species[si] ? " selected" : "") + ">" + esc(species[si]) + "</option>";
    document.getElementById("speciesFilter").innerHTML = s;
  }

  function matches(item) {
    if (filters.cat !== "all" && item.category !== filters.cat) return false;
    if (filters.grade !== "all" && item.grade !== filters.grade) return false;
    if (filters.species !== "all" && item.species !== filters.species) return false;
    if (filters.q) {
      var hay = [item.species, item.grade, item.cut, Store.gradeLine(item), Store.CATEGORY_LABEL[item.category], item.notes, Store.stockStatus(item).label, Math.round(item.thickness) + "mm"].join(" ").toLowerCase();
      var words = filters.q.toLowerCase().split(" ");
      for (var i = 0; i < words.length; i++) { if (words[i] && hay.indexOf(words[i]) === -1) return false; }
    }
    return true;
  }

  /* ---------- Tabel ---------- */
  function renderTable() {
    var host = document.getElementById("stockTable");
    var list = Store.listStock();
    var foot = document.getElementById("tableFoot");
    var toolbar = document.querySelector(".toolbar");
    if (!list.length) {
      toolbar.classList.add("hidden");
      foot.textContent = "";
      host.innerHTML = UI.emptyState({
        icon: "archive", title: "No lumber logged yet",
        text: "Add hardwood boards, sheet goods or offcuts with their grade, thickness, size, quantity and moisture. Wood Wise AI only recommends builds your real stock can cover.",
        actions: '<button class="btn btn-primary" data-open-add>' + UI.icon("plus") + "Log New Stock</button>"
      });
      return;
    }
    toolbar.classList.remove("hidden");
    var rows = [];
    for (var i = 0; i < list.length; i++) if (matches(list[i])) rows.push(list[i]);
    if (!rows.length) {
      foot.textContent = "";
      host.innerHTML = UI.emptyState({
        icon: "search", title: "No stock matches your filters",
        text: "Try a different search term or clear the filters to see all " + list.length + " lots.",
        actions: '<button class="btn btn-outline" id="clearFilters">Clear filters</button>'
      });
      document.getElementById("clearFilters").addEventListener("click", function () {
        filters = { q: "", cat: "all", grade: "all", species: "all" };
        document.getElementById("searchInput").value = "";
        renderFilters(); renderTable();
      });
      return;
    }
    var html = '<div class="table-wrap"><table class="table"><thead><tr><th>Species</th><th>Grade &amp; Cut</th><th>Moisture</th><th>Status</th><th style="text-align:right">Available</th><th style="text-align:right">Action</th></tr></thead><tbody>';
    for (var r = 0; r < rows.length; r++) {
      var it = rows[r];
      var st = Store.stockStatus(it);
      html += '<tr data-id="' + esc(it.id) + '" style="cursor:pointer"' + (it.id === lastAddedId ? ' class="fade-in"' : "") + ">" +
        '<td class="species-cell">' + esc(it.species) + "<small>" + esc(Store.CATEGORY_LABEL[it.category]) + (it.notes ? " · " + esc(it.notes) : "") + "</small></td>" +
        "<td>" + esc(Store.gradeLine(it)) + "</td>" +
        '<td class="mono">' + it.moisture.toFixed(1) + "% MC</td>" +
        '<td><span class="badge badge-' + st.tone + '">' + st.label + "</span></td>" +
        '<td class="num strong">' + Store.availableLabel(it) + "</td>" +
        '<td><div class="action-cell">' +
        '<button type="button" class="link-arrow" data-act="prompt" title="Ask AI what to build with this stock">Prompt AI' + UI.icon("arrowRight") + "</button>" +
        '<button type="button" class="icon-action" data-act="view" aria-label="View details of ' + esc(it.species) + '">' + UI.icon("eye") + "</button>" +
        '<button type="button" class="icon-action" data-act="edit" aria-label="Edit ' + esc(it.species) + '">' + UI.icon("edit") + "</button>" +
        '<button type="button" class="icon-action danger" data-act="delete" aria-label="Delete ' + esc(it.species) + '">' + UI.icon("trash") + "</button>" +
        "</div></td></tr>";
    }
    host.innerHTML = html + "</tbody></table></div>";
    foot.textContent = "Showing " + rows.length + " of " + list.length + " lots · click a row for details · status is calculated from quantity, moisture and category.";
    lastAddedId = null;
  }

  function refreshAll() {
    renderSummary(); renderFilters(); renderTable();
    UI.refreshNavbar("wood-stock");
  }

  /* ---------- Form tambah / edit ---------- */
  function openForm(item) {
    var isEdit = !!item;
    var d = item || { species: "", category: "hardwood", grade: "", cut: "Kiln-Dried", thickness: "", width: "", length: "", quantity: "", moisture: "", notes: "" };
    var cutOptions = ["Kiln-Dried", "Air-Dried", "Green", ""];
    var cutHtml = "";
    for (var i = 0; i < cutOptions.length; i++) cutHtml += '<option value="' + cutOptions[i] + '"' + (d.cut === cutOptions[i] ? " selected" : "") + ">" + (cutOptions[i] || "— not specified —") + "</option>";

    function field(id, label, input, hint, full) {
      return '<div class="field' + (full ? " full" : "") + '"><label for="' + id + '">' + label + "</label>" + input + (hint ? '<div class="hint">' + hint + "</div>" : "") + '<div class="error-text" data-error-for="' + id + '"></div></div>';
    }
    function num(id, value, ph, step) {
      return '<input class="input mono" id="' + id + '" type="number" inputmode="decimal" step="' + (step || "1") + '" value="' + esc(value) + '" placeholder="' + ph + '">';
    }
    var body = '<form id="stockForm" novalidate><div class="form-grid">' +
      field("fSpecies", "Wood species *", '<input class="input" id="fSpecies" list="speciesList" value="' + esc(d.species) + '" placeholder="e.g. American White Oak">', null, true) +
      field("fCategory", "Material category *", '<select class="select" id="fCategory"><option value="hardwood"' + (d.category === "hardwood" ? " selected" : "") + '>Hardwood</option><option value="sheet"' + (d.category === "sheet" ? " selected" : "") + '>Sheet Goods</option><option value="offcut"' + (d.category === "offcut" ? " selected" : "") + ">Offcut Bin</option></select>") +
      field("fGrade", "Grade *", '<input class="input" id="fGrade" list="gradeList" value="' + esc(d.grade) + '" placeholder="e.g. FAS, #1 Common, B/BB">') +
      field("fCut", "Drying / cut", '<select class="select" id="fCut">' + cutHtml + "</select>") +
      field("fThickness", "Thickness (mm) *", num("fThickness", d.thickness, "e.g. 50 (= 8/4)", "0.5"), "4/4 ≈ 25 mm · 6/4 ≈ 38 mm · 8/4 ≈ 50 mm") +
      field("fLength", "Length (mm) *", num("fLength", d.length, "e.g. 2440")) +
      field("fWidth", "Width (mm) *", num("fWidth", d.width, "e.g. 230")) +
      field("fQuantity", "Quantity (boards / sheets / pieces) *", num("fQuantity", d.quantity, "e.g. 12")) +
      field("fMoisture", "Moisture content (%) *", num("fMoisture", d.moisture, "e.g. 7.5", "0.1"), "Furniture-ready: 6–10% MC") +
      field("fNotes", "Notes", '<input class="input" id="fNotes" value="' + esc(d.notes) + '" placeholder="Rack location, figure, supplier…">', null, true) +
      '</div><div class="alert alert-info mt-16" id="fPreview"></div></form>';

    UI.modal({
      title: isEdit ? "Edit stock lot" : "Log new stock",
      size: "lg",
      body: body,
      actions: [
        { label: "Cancel", className: "btn-outline" },
        { label: isEdit ? "Save changes" : "Add to inventory", className: "btn-primary", onClick: function (close) { submitForm(item, close); } }
      ],
      onOpen: function (el) {
        var form = el.querySelector("#stockForm");
        UI.liveClear(form);
        form.addEventListener("input", updatePreview);
        form.addEventListener("submit", function (e) { e.preventDefault(); });
        el.querySelector("#fCategory").addEventListener("change", function (e) {
          var cat = e.target.value;
          if (cat === "sheet") {
            if (!UI.val("fWidth")) document.getElementById("fWidth").value = 1220;
            if (!UI.val("fLength")) document.getElementById("fLength").value = 2440;
            if (!UI.val("fThickness")) document.getElementById("fThickness").value = 18;
            if (!UI.val("fGrade")) document.getElementById("fGrade").value = "B/BB Grade";
          }
          if (cat === "offcut" && !UI.val("fGrade")) document.getElementById("fGrade").value = "Offcut Bin";
          updatePreview();
        });
        updatePreview();
      }
    });
  }

  function readForm() {
    return {
      species: UI.val("fSpecies"), category: document.getElementById("fCategory").value, grade: UI.val("fGrade"),
      cut: document.getElementById("fCut").value, thickness: UI.val("fThickness"), length: UI.val("fLength"),
      width: UI.val("fWidth"), quantity: UI.val("fQuantity"), moisture: UI.val("fMoisture"), notes: UI.val("fNotes")
    };
  }

  function updatePreview() {
    var d = readForm();
    var box = document.getElementById("fPreview");
    if (!box) return;
    var t = Number(d.thickness), w = Number(d.width), l = Number(d.length), q = Number(d.quantity), m = Number(d.moisture);
    if (!(t > 0 && w > 0 && l > 0 && q > 0)) {
      box.innerHTML = UI.icon("info") + "<div>Fill in thickness, width, length and quantity to preview board feet and status.</div>";
      return;
    }
    var item = { category: d.category, thickness: t, width: w, length: l, quantity: q, moisture: m || 0 };
    var st = Store.stockStatus(item);
    var amount = d.category === "sheet" ? q + " sheets · " + (w * l * q / 1e6).toFixed(2) + " m²" : UI.num(Store.boardFeet(item)) + " bd ft (" + UI.num(Store.boardFeetOfPiece(t, w, l), 2) + " per piece)";
    box.innerHTML = UI.icon("checkCircle") + "<div><strong>" + amount + "</strong> · " + Store.quarterLabel(t) + " · status will be <strong>" + st.label + "</strong></div>";
  }

  var savingStock = false;
  function submitForm(item, close) {
    var d = readForm();
    UI.clearErrors(document.getElementById("stockForm"));
    var errs = 0;
    function err(id, msg) { UI.setFieldError(id, msg); errs++; }
    var t = Number(d.thickness), w = Number(d.width), l = Number(d.length), q = Number(d.quantity), m = Number(d.moisture);

    if (d.species.length < 2) err("fSpecies", "Enter the wood species (min. 2 characters).");
    else if (d.species.length > 60) err("fSpecies", "Species name is too long (max. 60 characters).");
    if (!d.grade) err("fGrade", "Enter a grade, e.g. FAS, #1 Common, or B/BB Grade.");
    if (d.thickness === "" || isNaN(t)) err("fThickness", "Thickness is required.");
    else if (t < 3 || t > 150) err("fThickness", "Thickness must be between 3 and 150 mm.");
    if (d.length === "" || isNaN(l)) err("fLength", "Length is required.");
    else if (l < 100 || l > 6000) err("fLength", "Length must be between 100 and 6000 mm.");
    if (d.width === "" || isNaN(w)) err("fWidth", "Width is required.");
    else if (w < 20 || w > 1600) err("fWidth", "Width must be between 20 and 1600 mm.");
    else if (!isNaN(l) && w > l) err("fWidth", "Width can't be larger than length — check the two values.");
    if (d.quantity === "" || isNaN(q)) err("fQuantity", "Quantity is required.");
    else if (Math.round(q) !== q || q < (item ? 0 : 1) || q > 9999) err("fQuantity", item ? "Use a whole number from 0 to 9999." : "Use a whole number from 1 to 9999.");
    if (d.moisture === "" || isNaN(m)) err("fMoisture", "Moisture content is required (use a moisture meter reading).");
    else if (m < 0 || m > 40) err("fMoisture", "Moisture must be between 0 and 40%.");

    // Cegah duplikasi lot yang identik
    if (!errs && !item) {
      var list = Store.listStock();
      for (var i = 0; i < list.length; i++) {
        var x = list[i];
        if (x.species.toLowerCase() === d.species.toLowerCase() && x.grade.toLowerCase() === d.grade.toLowerCase() && x.category === d.category &&
          Math.abs(x.thickness - t) < 0.5 && x.length === l && x.width === w) {
          err("fSpecies", "An identical lot already exists (" + Store.availableLabel(x) + "). Edit that lot to change its quantity.");
          break;
        }
      }
    }
    if (errs) {
      var bad = document.querySelector("#stockForm .invalid");
      if (bad) bad.focus();
      return;
    }
    // Cegah tombol simpan diklik dua kali saat menunggu server
    if (savingStock) return;
    savingStock = true;
    var request = item ? Store.updateStock(item.id, d) : Store.addStock(d);
    request.then(function (saved) {
      savingStock = false;
      if (item) {
        UI.toast("Stock updated: " + d.species + ". Dashboard and AI Studio now use the new values.", "success");
      } else {
        lastAddedId = saved.id;
        UI.toast("Stock logged: " + d.species + " (" + Store.availableLabel(saved) + ").", "success");
      }
      close();
      refreshAll();
    }, function (err) {
      savingStock = false;
      // Tampilkan error per kolom dari server jika ada
      var shown = false;
      if (err.fields) {
        for (var f in err.fields) {
          if (document.getElementById(f)) { UI.setFieldError(f, err.fields[f]); shown = true; }
        }
      }
      if (!shown) UI.toast("Stock was not saved. " + err.message, "error");
    });
  }

  /* ---------- Detail ---------- */
  function usedBy(id) {
    var builds = Store.listBuilds(), names = [];
    for (var i = 0; i < builds.length; i++) {
      var d = builds[i].design;
      if (d && (d.stockId === id || d.offcutStockId === id)) names.push(builds[i].name);
    }
    return names;
  }
  function openDetail(item) {
    var st = Store.stockStatus(item);
    var area = item.category === "sheet" ? (item.width * item.length * item.quantity / 1e6).toFixed(2) + " m²" : UI.num(Store.boardFeet(item)) + " bd ft";
    var used = usedBy(item.id);
    var body = '<div class="row" style="justify-content:space-between;flex-wrap:wrap"><div><h2 style="font-size:20px">' + esc(item.species) + '</h2><p class="muted" style="font-size:13px;margin-top:2px">' + esc(Store.CATEGORY_LABEL[item.category]) + " · " + esc(Store.gradeLine(item)) + '</p></div><span class="badge badge-' + st.tone + '">' + st.label + "</span></div>" +
      '<div class="detail-list mt-16">' +
      dl("Piece size", item.length + " × " + item.width + " × " + item.thickness + " mm") +
      dl("Nominal thickness", Store.quarterLabel(item.thickness)) +
      dl("Quantity", item.quantity + (item.category === "sheet" ? " sheets" : " pieces")) +
      dl("Total available", area) +
      dl("Moisture content", item.moisture.toFixed(1) + "% " + (item.moisture <= 10 ? "(ready)" : "(acclimating)")) +
      dl("Grade & drying", item.grade + (item.cut ? " · " + item.cut : "")) +
      dl("Used by builds", used.length ? used.join(", ") : "Not used yet") +
      dl("Last updated", item.updatedAt ? new Date(item.updatedAt).toLocaleString() : "—") +
      "</div>" + (item.notes ? '<p class="soft mt-16" style="font-size:14px"><strong>Notes:</strong> ' + esc(item.notes) + "</p>" : "");
    UI.modal({
      title: "Stock details",
      body: body,
      actions: [
        { label: UI.icon("trash") + "Delete", className: "btn-ghost", onClick: function (close) { close(); confirmDelete(item); } },
        { label: UI.icon("edit") + "Edit", className: "btn-outline", onClick: function (close) { close(); openForm(item); } },
        { label: UI.icon("sparkles") + "Prompt AI", className: "btn-primary", onClick: function () { promptAI(item); } }
      ]
    });
  }
  function dl(k, v) { return '<div><div class="k">' + k + '</div><div class="v">' + esc(v) + "</div></div>"; }

  function confirmDelete(item) {
    var used = usedBy(item.id);
    UI.confirm({
      title: "Delete this stock lot?",
      message: "<strong>" + esc(item.species) + "</strong> · " + esc(Store.gradeLine(item)) + " (" + Store.availableLabel(item) + ") will be removed from your inventory." +
        (used.length ? "<br><br>⚠ It is used by: " + esc(used.join(", ")) + ". Those plans will ask you to choose new material." : "") + "<br><br>This cannot be undone.",
      confirmText: "Delete lot", danger: true
    }).then(function (yes) {
      if (!yes) return;
      Store.deleteStock(item.id).then(function () {
        UI.toast("Deleted " + item.species + " from stock.", "success");
        refreshAll();
      }, function (err) {
        UI.toast("Stock was not deleted. " + err.message, "error");
      });
    });
  }

  function promptAI(item) {
    var name = Planner.shortSpecies(item.species).toLowerCase();
    var prompt;
    if (item.category === "offcut") prompt = "What can I build from my " + name + " offcuts?";
    else if (item.category === "sheet") prompt = "What can I build with my " + Math.round(item.thickness) + "mm " + name + " sheets?";
    else prompt = "What can I build with my " + name + " " + Store.quarterLabel(item.thickness) + " lumber?";
    sessionStorage.setItem("ww_pending_prompt", prompt);
    Store.startNewChatOnNextVisit();   // pertanyaan tentang lot ini dimulai di chat baru
    window.location.href = "ai-studio.html";
  }

  WW.Pages["wood-stock"] = {
    init: function () {
      document.getElementById("addStockBtn").innerHTML = UI.icon("plus") + "Log New Stock";
      document.getElementById("searchIcon").outerHTML = UI.icon("search");
      refreshAll();

      document.getElementById("addStockBtn").addEventListener("click", function () { openForm(null); });
      document.getElementById("searchInput").addEventListener("input", function (e) { filters.q = e.target.value.trim(); renderTable(); });
      document.getElementById("gradeFilter").addEventListener("change", function (e) { filters.grade = e.target.value; renderTable(); });
      document.getElementById("speciesFilter").addEventListener("change", function (e) { filters.species = e.target.value; renderTable(); });
      document.getElementById("categoryChips").addEventListener("click", function (e) {
        var b = e.target.closest("[data-cat]");
        if (!b) return;
        filters.cat = b.getAttribute("data-cat");
        renderFilters(); renderTable();
      });
      document.getElementById("stockTable").addEventListener("click", function (e) {
        if (e.target.closest("[data-open-add]")) { openForm(null); return; }
        var row = e.target.closest("tr[data-id]");
        if (!row) return;
        var item = Store.getStock(row.getAttribute("data-id"));
        if (!item) return;
        var act = e.target.closest("[data-act]");
        var action = act ? act.getAttribute("data-act") : "view";
        if (action === "prompt") promptAI(item);
        else if (action === "edit") openForm(item);
        else if (action === "delete") confirmDelete(item);
        else openDetail(item);
      });

      var params = new URLSearchParams(window.location.search);
      if (params.get("add") === "1") openForm(null);
    }
  };
})();
