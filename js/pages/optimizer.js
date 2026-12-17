/* =========================================================
   optimizer.js — Controller halaman 3D Cutting Optimizer.
   Menampilkan model 3D, exploded view, board nesting, cut list,
   gambar kerja, form revisi (teks & angka), reservasi stok,
   dan export cut sheet (CSV / PDF via print).
   ========================================================= */
window.WW = window.WW || {};
WW.Pages = WW.Pages || {};

(function () {
  "use strict";
  var UI = WW.UI, Store = WW.Store, Planner = WW.Planner;
  var esc = UI.escapeHtml;
  var design = null, result = null, viewer = null, view = "iso";

  function materialLabel(s) {
    if (!s) return "Missing stock";
    return Planner.shortSpecies(s.species) + " " + (s.category === "sheet" ? Math.round(s.thickness) + " mm" : Store.quarterLabel(s.thickness));
  }

  /* ---------- Empty state ---------- */
  function showEmpty() {
    var builds = Store.listBuilds();
    var host = document.getElementById("optEmpty");
    host.className = "card";
    host.innerHTML = UI.emptyState({
      icon: "scan",
      title: "No design to optimize yet",
      text: "The 3D Cutting Optimizer shows the model, board nesting and cut list for the build plan you generate in AI Studio. " + (builds.length ? "You can also reopen your latest saved build." : "Start by describing a piece to Wood Wise AI."),
      actions: '<a class="btn btn-primary" href="ai-studio.html">' + UI.icon("sparkles") + "Open AI Studio</a>" +
        (builds.length ? '<button class="btn btn-outline" id="loadLatest">' + UI.icon("rotate") + "Load latest build</button>" : "")
    });
    var btn = document.getElementById("loadLatest");
    if (btn) btn.addEventListener("click", function () {
      Store.saveDesign(builds[0].design);
      Store.flush().then(function () { window.location.reload(); });
    });
  }

  /* ---------- Render semua bagian ---------- */
  function renderAll() {
    result = Planner.compute(design);
    var r = result, d = design, s = r.stock;
    document.getElementById("optTitle").textContent = d.name + " — 3D Model & Cut Plan";
    document.getElementById("optSub").textContent = "Generated from AI Studio prompt · Revision v1." + d.revision + " · " + (s ? (s.grade ? s.grade + " " : "") + Store.quarterLabel(s.thickness) + " " + Planner.shortSpecies(s.species) : "stock removed");
    document.getElementById("viewerDims").textContent = d.params.L + " × " + d.params.W + " × " + d.params.H + " mm";
    document.getElementById("viewerCount").textContent = r.woodPartCount + " parts · " + r.totals.boardsUsed + (s && s.category === "sheet" ? " sheets" : " boards");

    if (!viewer) {
      viewer = WW.Renderer3D.create(document.getElementById("viewerCanvas"), {
        boxes: r.boxes, species: s ? s.species : d.name, offcutSpecies: r.offcutStock ? r.offcutStock.species : "walnut", onPick: showTip
      });
    } else {
      viewer.setBoxes(r.boxes, s ? s.species : d.name, r.offcutStock ? r.offcutStock.species : null);
    }
    if (view === "nesting") renderNesting();

    renderOptimization();
    renderCutList();
    renderSchematic();
    fillDimForm();
  }

  function renderOptimization() {
    var r = result, s = r.stock, y = r.yield;
    var badge = document.getElementById("yieldBadge");
    badge.textContent = UI.pct(y.net) + " Yield";
    badge.className = "badge badge-mono " + (r.inStock ? "badge-green" : "badge-amber");
    var consumed = s && s.category === "sheet" ? r.totals.sheetsUsed + " sheets" : UI.num(r.totals.bdftUsed) + " bd ft";
    var primary = r.groups[0];
    document.getElementById("optKv").innerHTML =
      kv("Blade Kerf", UI.num(r.kerf, 1) + " mm") +
      kv("Grain Lock", s && s.category === "sheet" ? "Free rotation" : "Lengthwise") +
      kv("Stock Consumed", consumed) +
      kv("Saved Offcuts", r.totals.offcuts.length + " pieces", true) +
      kv(s && s.category === "sheet" ? "Sheets Used" : "Boards Used", primary ? primary.boardsUsed + " of " + primary.available : "—") +
      kv("Finished Parts", UI.pct(y.parts));
    document.getElementById("optBar").innerHTML =
      '<div class="row-between" style="font-size:13px;font-weight:600"><span>Material utilization</span><span class="mono muted" style="font-weight:400">' + (r.totals.boardArea / 1e6).toFixed(2) + " m² board area</span></div>" +
      '<div class="bar mt-8" style="height:12px"><span style="width:' + y.parts.toFixed(1) + '%"></span><span class="brown" style="width:' + y.offcuts.toFixed(1) + '%"></span><span class="gray" style="width:' + y.kerf.toFixed(1) + '%"></span></div>' +
      '<div class="legend"><span><i style="background:var(--green-800)"></i>Parts ' + UI.pct(y.parts) + '</span><span><i style="background:var(--brown-600)"></i>Offcuts ' + UI.pct(y.offcuts) + '</span><span><i style="background:#8d8273"></i>Kerf &amp; trim ' + UI.pct(y.kerf) + "</span></div>";

    var check = document.getElementById("stockCheck");
    if (r.inStock) {
      check.innerHTML = '<div class="alert alert-info">' + UI.icon("checkCircle") + "<div>All " + r.pieceCount + " cut pieces fit your current stock" + (d_reserved() ? " (stock reserved for this build)" : "") + ".</div></div>";
    } else {
      var lines = [];
      for (var g = 0; g < r.groups.length; g++) {
        var gr = r.groups[g];
        if (gr.shortage > 0) lines.push("Need " + gr.boardsUsed + " × " + materialLabel(gr.stock) + ", only " + gr.available + " available (short " + gr.shortage + ").");
      }
      var names = {};
      for (var u = 0; u < r.totals.unplaced.length; u++) names[r.totals.unplaced[u].name] = r.totals.unplaced[u];
      for (var n in names) lines.push(n + " (" + names[n].l + "×" + names[n].w + " mm) is larger than the stock board.");
      if (!s) lines.push("The primary stock item was deleted. Choose a new material below.");
      check.innerHTML = '<div class="alert alert-warn">' + UI.icon("alert") + "<div><strong>Stock check failed.</strong><br>" + esc(lines.join(" ")) + " Try “Save 1 board”, reduce dimensions, or log more stock.</div></div>";
    }

    var reserve = document.getElementById("reserveBtn");
    if (design.committed) {
      reserve.disabled = true;
      reserve.innerHTML = UI.icon("checkCircle") + "Stock reserved for rev v1." + design.revision;
    } else if (!r.inStock) {
      reserve.disabled = true;
      reserve.innerHTML = UI.icon("lock") + "Not enough stock to reserve";
    } else {
      reserve.disabled = false;
      reserve.innerHTML = UI.icon("archive") + (d_reserved() ? "Update stock reservation" : "Reserve stock & log offcuts");
    }
    document.getElementById("orderBtn").innerHTML = UI.icon("truck") + "Order milled cut kit" + UI.icon("arrowRight");
  }
  function d_reserved() { return design.reserved && Object.keys(design.reserved).length > 0; }
  function kv(k, v, brown) { return '<div><div class="k">' + k + '</div><div class="v' + (brown ? " brown" : "") + '">' + v + "</div></div>"; }

  function renderCutList() {
    var r = result;
    document.getElementById("cutListTitle").textContent = "Cut List (" + r.pieceCount + " pieces)";
    document.getElementById("cutListMat").textContent = materialLabel(r.stock);
    var html = '<thead><tr><th>Part</th><th>Qty</th><th style="text-align:right">L × W × T (mm)</th></tr></thead><tbody>';
    for (var i = 0; i < r.parts.length; i++) {
      var p = r.parts[i];
      var t = p.layers > 1 ? Math.round(p.t / p.layers) : p.t;
      var tag = p.source === "offcut" && p.usesOffcut ? ' <span class="badge badge-orange">Offcut</span>' : "";
      html += '<tr><td><span style="display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:7px;background:' + WW.Drawing2D.PART_COLORS[i % WW.Drawing2D.PART_COLORS.length] + '"></span>' + esc(p.name) + tag +
        (p.note ? '<div class="muted" style="font-size:11.5px;margin-left:16px">' + esc(p.note) + "</div>" : "") + "</td>" +
        '<td class="mono">×' + p.cutQty + '</td><td class="num">' + p.l + "×" + p.w + "×" + t + "</td></tr>";
    }
    document.getElementById("cutTable").innerHTML = html + "</tbody>";
  }

  function renderSchematic() {
    var r = result, d = design, s = r.stock;
    var drawing = WW.Drawing2D.elevation(r, { withScale: true });
    document.getElementById("schemDrawing").innerHTML = drawing.svg;
    document.getElementById("schemScale").textContent = "Scale 1:" + drawing.scale + " · Metric (mm)";
    document.getElementById("specTiles").innerHTML =
      spec("Overall Footprint", d.params.L + " × " + d.params.W + " mm") +
      spec("Finished Height", d.params.H + " mm") +
      spec("Stock Thickness", d.params.T + " mm" + (s && s.category !== "sheet" ? " from " + Store.quarterLabel(s.thickness) : "")) +
      spec("Est. Kit Value", UI.money(r.price.kit + r.price.hardware));
    var seq = r.template.sequence, html = "";
    for (var i = 0; i < seq.length; i++) html += "<li>" + esc(seq[i]) + "</li>";
    document.getElementById("sequence").innerHTML = html;
    var notes = d.notes || [], nh = "";
    for (var n = 0; n < notes.length; n++) nh += "<li>" + esc(notes[n]) + "</li>";
    document.getElementById("revNotes").innerHTML = nh;
    document.getElementById("revNotesBox").classList.toggle("hidden", !notes.length);
  }
  function spec(k, v) { return '<div class="spec-tile"><div class="k">' + k + '</div><div class="v">' + esc(v) + "</div></div>"; }

  /* ---------- Viewer ---------- */
  function setView(next) {
    view = next;
    var tabs = document.querySelectorAll(".viewer-tabs .tab");
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute("data-view") === next;
      tabs[i].classList.toggle("active", on);
      tabs[i].setAttribute("aria-selected", on ? "true" : "false");
    }
    var canvas = document.getElementById("viewerCanvas");
    var nest = document.getElementById("nestWrap");
    hideTip();
    if (next === "nesting") {
      canvas.classList.add("hidden");
      nest.classList.remove("hidden");
      renderNesting();
      document.getElementById("viewerHint").textContent = "Board nesting · coloured = parts, hatched = usable offcuts, grey = kerf & trim";
    } else {
      canvas.classList.remove("hidden");
      nest.classList.add("hidden");
      viewer.render();
      viewer.setMode(next === "exploded" ? "exploded" : "iso");
      document.getElementById("viewerHint").textContent = next === "exploded" ? "Exploded joinery · parts pulled apart from the assembly centre · drag to orbit" : "Drag to orbit · Scroll to zoom · Click any plank to inspect cut dimensions";
    }
  }
  function renderNesting() {
    var html = "";
    for (var g = 0; g < result.groups.length; g++) {
      var gr = result.groups[g];
      html += '<h3 style="font-size:13.5px;margin:0 0 8px">' + esc(gr.stock.species) + " — " + gr.boardsUsed + " " + (gr.stock.category === "sheet" ? "sheets" : "boards") + "</h3>";
      html += WW.Drawing2D.nesting(gr);
    }
    if (result.totals.unplaced.length) html += '<div class="alert alert-warn">' + UI.icon("alert") + "<div>" + result.totals.unplaced.length + " piece(s) are too large for the stock board and could not be nested.</div></div>";
    document.getElementById("nestWrap").innerHTML = html || '<div class="empty-inline">No stock assigned.</div>';
  }
  function showTip(box, x, y) {
    var tip = document.getElementById("partTip");
    if (!box) { hideTip(); return; }
    var mat = box.offcut && result.offcutStock ? result.offcutStock.species + " offcut" : (result.stock ? result.stock.species : "");
    tip.innerHTML = "<b>" + esc(box.part) + "</b>" + esc(box.dims) + "<br>" + esc(mat);
    tip.classList.remove("hidden");
    var wrap = document.getElementById("viewer").getBoundingClientRect();
    tip.style.left = Math.min(x + 14, wrap.width - 230) + "px";
    tip.style.top = Math.max(8, y - 10) + "px";
  }
  function hideTip() {
    document.getElementById("partTip").classList.add("hidden");
    if (viewer) viewer.clearSelection();
  }

  /* ---------- Form dimensi & material ---------- */
  function fillDimForm() {
    var p = design.params, tpl = Planner.TEMPLATES[design.type];
    document.getElementById("dimL").value = p.L;
    document.getElementById("dimW").value = p.W;
    document.getElementById("dimH").value = p.H;
    document.getElementById("dimT").value = p.T;
    var lim = tpl.limits;
    document.getElementById("limitsHint").textContent = "L " + lim.L[0] + "–" + lim.L[1] + " · D " + lim.W[0] + "–" + lim.W[1] + " · H " + lim.H[0] + "–" + lim.H[1];
    var list = Store.listStock();
    var opts = "";
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (s.quantity <= 0 && s.id !== design.stockId) continue;
      opts += '<option value="' + esc(s.id) + '"' + (s.id === design.stockId ? " selected" : "") + ">" + esc(s.species + " · " + Store.gradeLine(s) + " · " + Store.availableLabel(s)) + "</option>";
    }
    if (!result.stock) opts = '<option value="">— choose stock —</option>' + opts;
    document.getElementById("dimStock").innerHTML = opts;
    document.getElementById("dimError").textContent = "";
    var ids = ["dimL", "dimW", "dimH", "dimT"];
    for (var k = 0; k < ids.length; k++) document.getElementById(ids[k]).classList.remove("invalid");
  }

  function applyDims(e) {
    e.preventDefault();
    var tpl = Planner.TEMPLATES[design.type];
    var fields = [["dimL", "L", "Length"], ["dimW", "W", "Depth"], ["dimH", "H", "Height"], ["dimT", "T", "Thickness"]];
    var values = {}, errors = [];
    var stockId = document.getElementById("dimStock").value;
    var stock = Store.getStock(stockId);
    for (var i = 0; i < fields.length; i++) {
      var el = document.getElementById(fields[i][0]);
      var v = Number(el.value);
      var lim = tpl.limits[fields[i][1]];
      el.classList.remove("invalid");
      if (el.value === "" || isNaN(v)) { errors.push(fields[i][2] + " is required."); el.classList.add("invalid"); continue; }
      if (v < lim[0] || v > lim[1]) { errors.push(fields[i][2] + " must be between " + lim[0] + " and " + lim[1] + " mm."); el.classList.add("invalid"); continue; }
      values[fields[i][1]] = Math.round(v);
    }
    if (!stock) errors.push("Choose a stock item.");
    else if (values.T) {
      if (stock.category === "sheet" && values.T !== Math.round(stock.thickness)) { errors.push("Sheet goods are fixed at " + Math.round(stock.thickness) + " mm — thickness will follow the sheet."); values.T = Math.round(stock.thickness); }
      else if (stock.category !== "sheet" && values.T > stock.thickness - 2) { errors.push("Thickness can't exceed " + Math.round(stock.thickness - 2) + " mm after surfacing this " + Store.quarterLabel(stock.thickness) + " stock."); document.getElementById("dimT").classList.add("invalid"); }
    }
    var blocking = [];
    for (var b = 0; b < errors.length; b++) if (errors[b].indexOf("will follow") === -1) blocking.push(errors[b]);
    document.getElementById("dimError").textContent = blocking.join(" ");
    if (blocking.length) return;

    var changed = values.L !== design.params.L || values.W !== design.params.W || values.H !== design.params.H || values.T !== design.params.T || stockId !== design.stockId;
    if (!changed) { UI.toast("No changes to apply.", "info"); return; }
    var extra = { stockId: stockId };
    if (stockId !== design.stockId) extra.name = Planner.shortSpecies(stock.species) + " " + tpl.label;
    var before = result;
    var next = Planner.reviseDesign(design, values, extra);
    applyRevision(next, "Dimensions updated", before);
  }

  /* ---------- Revisi via teks ---------- */
  function handleRevision(text) {
    var clean = String(text || "").trim();
    var input = document.getElementById("reviseInput");
    if (clean.length < 3) {
      input.classList.add("invalid");
      UI.toast("Describe the change, e.g. “make it 150 mm shorter” or “save 1 board”.", "error");
      return;
    }
    input.classList.remove("invalid");
    var t = clean.toLowerCase();
    var btn = document.getElementById("reviseBtn");
    UI.setLoading(btn, true, "Revising…");
    setTimeout(function () {
      UI.setLoading(btn, false);
      var before = result;
      var notes = [];
      if (t.indexOf("chamfer") >= 0) notes.push("Chamfer 3 mm × 45° on the top's underside edges for a lighter look (no stock impact).");
      if (t.indexOf("wedge") >= 0) notes.push("Double wedged through-tenons on the stretcher — cut 2 extra wedges per joint from offcuts.");
      if (t.indexOf("round") >= 0 && t.indexOf("over") >= 0) notes.push("3 mm roundover on all exposed edges.");
      var p = WW.Agent.parse(clean);
      var needsAgent = Object.keys(p.dims).length > 0 || Object.keys(p.rel).length > 0 || p.species || p.sheet ||
        t.indexOf("save") >= 0 || t.indexOf("optimi") >= 0 || t.indexOf("yield") >= 0 || t.indexOf("waste") >= 0;

      var changed = false, message = "";
      if (notes.length) {
        var withNotes = Planner.reviseDesign(design, {}, { notes: notes });
        Planner.commitDesign(withNotes);
        design = withNotes;
        changed = true;
        message = notes.length + " joinery/finish note(s) added";
      }
      var res = null;
      if (needsAgent) {
        if (t.indexOf("save") >= 0 && t.indexOf("board") >= 0 && t.indexOf("optimi") === -1) clean = clean + " (optimize)";
        res = WW.Agent.respond(clean);
        if (res.designChanged) { changed = true; design = Store.getDesign(); message = message ? message + " + geometry revised" : "Geometry revised"; }
      }
      // Simpan percakapan ke riwayat AI Studio agar konsisten antar halaman
      var chat = Store.getChat();
      chat.push({ role: "user", text: "[3D Optimizer] " + clean, time: new Date().toISOString() });
      chat.push({ role: "ai", html: res ? res.html : "<p>Added to revision notes: " + esc(notes.join(" ")) + "</p>", steps: res ? res.steps : ["Revision notes"], time: new Date().toISOString() });
      Store.saveChat(chat);

      if (!changed) {
        // Ambil teks polos dari HTML jawaban AI (tanpa tag) untuk ditampilkan di toast
        var tmp = document.createElement("div");
        tmp.innerHTML = res ? res.html : "";
        var plain = tmp.textContent.trim();
        UI.toast(plain ? plain.slice(0, 220) : "I couldn't find a change in that request. Try “make it 1800 mm long”, “10 mm thicker”, or “save 1 board”.", "info");
        return;
      }
      input.value = "";
      design = Store.getDesign();
      renderAll();
      var after = result;
      UI.toast(message + " → rev v1." + design.revision + ". Boards " + before.totals.boardsUsed + " → " + after.totals.boardsUsed + ", yield " + UI.pct(before.yield.net) + " → " + UI.pct(after.yield.net) + ".", "success");
    }, 550);
  }

  function applyRevision(next, label, before) {
    Planner.commitDesign(next);
    design = next;
    renderAll();
    UI.toast(label + " → rev v1." + design.revision + ". Boards " + before.totals.boardsUsed + " → " + result.totals.boardsUsed + ", yield " + UI.pct(before.yield.net) + " → " + UI.pct(result.yield.net) + ".", "success");
  }

  /* ---------- Reservasi stok ---------- */
  function reserve() {
    var r = result;
    var parts = [];
    for (var g = 0; g < r.groups.length; g++) {
      var gr = r.groups[g];
      var extra = gr.boardsUsed - (gr.reserved || 0);
      if (extra !== 0) parts.push((extra > 0 ? "deduct " : "return ") + Math.abs(extra) + " × " + materialLabel(gr.stock));
    }
    var willLog = Store.getSettings().autoLogOffcuts && !design.offcutsLogged;
    UI.confirm({
      title: "Reserve stock for this build?",
      message: (parts.length ? "This will " + esc(parts.join(" and ")) + " in Wood Stock" : "Stock counts stay the same") +
        (willLog ? " and log " + r.totals.offcuts.length + " usable offcuts to the Offcut Bin" : "") + ". Dashboard, AI Studio and Wood Stock update immediately.",
      confirmText: "Reserve stock"
    }).then(function (yes) {
      if (!yes) return;
      var btn = document.getElementById("reserveBtn");
      if (btn) UI.setLoading(btn, true, "Reserving…");
      Planner.reserveStock(design).then(function (res) {
        if (btn) UI.setLoading(btn, false);
        if (!res.ok) { UI.toast(res.error, "error"); return; }
        design = Store.getDesign();
        UI.refreshNavbar("cutting-optimizer");
        renderAll();
        if (res.alreadyReserved) UI.toast("This revision is already reserved — stock was not deducted again.", "info");
        else UI.toast("Stock reserved" + (res.offcutsLogged ? " · " + res.offcutsLogged + " offcuts logged to the bin" : "") + ".", "success");
      });
    });
  }

  /* ---------- Export ---------- */
  function slug(text) {
    var out = "";
    var lower = text.toLowerCase();
    for (var i = 0; i < lower.length; i++) {
      var c = lower.charAt(i);
      out += (c >= "a" && c <= "z") || (c >= "0" && c <= "9") ? c : "-";
    }
    return out.split("--").join("-");
  }
  function openExport() {
    UI.modal({
      title: "Export Cut Sheet",
      body: '<p class="soft" style="font-size:14px">The cut sheet includes furniture name, materials, every component with dimensions and quantity, the board-by-board cutting plan, estimated offcuts and material utilization.</p>' +
        '<div class="grid grid-2 mt-16">' +
        '<button type="button" class="card card-pad" data-exp="csv" style="text-align:left;cursor:pointer"><div class="icon-tile green">' + UI.icon("file") + '</div><h3 class="mt-12">CSV spreadsheet</h3><p class="soft mt-4" style="font-size:13px">Open in Excel or Google Sheets.</p></button>' +
        '<button type="button" class="card card-pad" data-exp="pdf" style="text-align:left;cursor:pointer"><div class="icon-tile orange">' + UI.icon("printer") + '</div><h3 class="mt-12">PDF (print)</h3><p class="soft mt-4" style="font-size:13px">Printable shop sheet with drawings — choose “Save as PDF”.</p></button></div>',
      onOpen: function (el, close) {
        el.addEventListener("click", function (e) {
          var b = e.target.closest("[data-exp]");
          if (!b) return;
          if (b.getAttribute("data-exp") === "csv") {
            UI.downloadFile(slug(design.name) + "-cut-sheet-v1-" + design.revision + ".csv", Planner.toCSV(result), "text/csv;charset=utf-8");
            UI.toast("CSV cut sheet downloaded.", "success");
          } else {
            printSheet();
          }
          close();
        });
      }
    });
  }

  function printSheet() {
    var r = result, d = design;
    var w = window.open("", "_blank");
    if (!w) { UI.toast("Pop-up blocked. Allow pop-ups for this page to export PDF.", "error"); return; }
    var rows = "";
    for (var i = 0; i < r.parts.length; i++) {
      var p = r.parts[i];
      rows += "<tr><td>" + esc(p.name) + "</td><td>" + p.cutQty + "</td><td>" + p.l + "</td><td>" + p.w + "</td><td>" + (p.layers > 1 ? Math.round(p.t / p.layers) + " ×" + p.layers : p.t) + "</td><td>" + (p.source === "offcut" && p.usesOffcut ? "Offcut bin" : "Primary") + "</td><td>" + esc(p.note) + "</td></tr>";
    }
    var offs = "";
    for (var o = 0; o < r.totals.offcuts.length; o++) {
      var oc = r.totals.offcuts[o];
      offs += "<tr><td>" + esc(oc.species) + "</td><td>" + oc.board + "</td><td>" + oc.l + "</td><td>" + oc.w + "</td><td>" + Math.round(oc.t) + "</td></tr>";
    }
    var nest = "";
    for (var g = 0; g < r.groups.length; g++) nest += "<h3>" + esc(r.groups[g].stock.species) + "</h3>" + WW.Drawing2D.nesting(r.groups[g]);
    var doc = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(d.name) + ' — Cut Sheet</title><style>' +
      "body{font-family:Arial,sans-serif;color:#1f1b16;margin:28px;font-size:12px}h1{font-size:20px;margin:0}h2{font-size:14px;margin:22px 0 8px;border-bottom:1px solid #ccc;padding-bottom:4px}h3{font-size:12px;margin:10px 0 4px}" +
      "table{width:100%;border-collapse:collapse}th,td{border:1px solid #d8ccb6;padding:5px 7px;text-align:left}th{background:#f1e8d8}.meta{color:#555;margin-top:4px}" +
      ".nest-board{margin-bottom:10px;page-break-inside:avoid}.nest-board .cap{display:flex;justify-content:space-between;font-family:monospace;font-size:10px}.nest-board svg{width:100%;height:auto}.grid{display:flex;gap:16px}.box{border:1px solid #d8ccb6;padding:8px 12px;flex:1}" +
      "</style></head><body>" +
      "<h1>" + esc(d.name) + " — Cut Sheet</h1><div class='meta'>Wood Wise · Revision v1." + d.revision + " · Generated " + new Date().toLocaleString() + " · Kerf " + r.kerf + " mm</div>" +
      "<div class='grid' style='margin-top:14px'><div class='box'><b>Overall size</b><br>" + d.params.L + " × " + d.params.W + " × " + d.params.H + " mm</div>" +
      "<div class='box'><b>Material</b><br>" + esc(r.stock ? r.stock.species + " · " + Store.gradeLine(r.stock) : "n/a") + (r.offcutStock ? "<br>+ " + esc(r.offcutStock.species) + " offcuts" : "") + "</div>" +
      "<div class='box'><b>Utilization</b><br>Parts " + r.yield.parts.toFixed(1) + "% · Offcuts " + r.yield.offcuts.toFixed(1) + "% · Kerf/trim " + r.yield.kerf.toFixed(1) + "%<br>Net yield " + r.yield.net.toFixed(1) + "% · " + r.totals.boardsUsed + " boards/sheets · " + r.totals.bdftUsed.toFixed(1) + " bd ft</div></div>" +
      "<h2>Elevations</h2>" + WW.Drawing2D.elevation(r) +
      "<h2>Cut list</h2><table><thead><tr><th>Part</th><th>Qty</th><th>Length</th><th>Width</th><th>Thickness</th><th>Source</th><th>Notes</th></tr></thead><tbody>" + rows + "</tbody></table>" +
      "<h2>Cutting plan</h2>" + nest +
      "<h2>Estimated offcuts</h2><table><thead><tr><th>Species</th><th>Board</th><th>Length</th><th>Width</th><th>Thickness</th></tr></thead><tbody>" + (offs || "<tr><td colspan='5'>None</td></tr>") + "</tbody></table>" +
      "<script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>";
    w.document.open();
    w.document.write(doc);
    w.document.close();
  }

  WW.Pages["cutting-optimizer"] = {
    init: function () {
      design = Store.getDesign();
      if (!design || !Planner.TEMPLATES[design.type]) { showEmpty(); return; }
      document.getElementById("optContent").classList.remove("hidden");

      var tabs = document.querySelectorAll(".viewer-tabs .tab");
      var labels = { iso: ["cube", "3D Isometric"], exploded: ["expand", "Exploded Joinery"], nesting: ["grid", "Board Nesting"] };
      for (var i = 0; i < tabs.length; i++) {
        var l = labels[tabs[i].getAttribute("data-view")];
        tabs[i].innerHTML = UI.icon(l[0]) + l[1];
        tabs[i].addEventListener("click", function (e) { setView(e.currentTarget.getAttribute("data-view")); });
      }
      document.getElementById("resetView").innerHTML = UI.icon("rotate");
      document.getElementById("backBtn").innerHTML = UI.icon("arrowLeft") + "Back to AI Studio";
      document.getElementById("exportBtn").innerHTML = UI.icon("scissors") + "Export Cut Sheet";
      document.getElementById("reviseBtn").innerHTML = UI.icon("rotate") + "Revise 3D Model";
      document.getElementById("schemTitle").innerHTML = UI.icon("compass") + "Furniture Design Schematic &amp; Build Specs";

      renderAll();

      document.getElementById("resetView").addEventListener("click", function () { viewer.reset(); if (view !== "nesting") viewer.setMode(view === "exploded" ? "exploded" : "iso"); hideTip(); });
      document.getElementById("exportBtn").addEventListener("click", openExport);
      document.getElementById("reserveBtn").addEventListener("click", reserve);
      document.getElementById("reviseForm").addEventListener("submit", function (e) { e.preventDefault(); handleRevision(document.getElementById("reviseInput").value); });
      document.getElementById("reviseInput").addEventListener("input", function (e) { e.target.classList.remove("invalid"); });
      document.getElementById("reviseChips").addEventListener("click", function (e) {
        var c = e.target.closest("[data-revise]");
        if (!c) return;
        var map = { chamfer: "Chamfer the underside", wedged: "Add double wedged tenons", save: "Save 1 board" };
        handleRevision(map[c.getAttribute("data-revise")]);
      });
      document.getElementById("dimForm").addEventListener("submit", applyDims);
      document.getElementById("dimReset").addEventListener("click", fillDimForm);
      document.getElementById("viewer").addEventListener("mouseleave", function () { /* tooltip tetap sampai klik lain */ });
    }
  };
})();
