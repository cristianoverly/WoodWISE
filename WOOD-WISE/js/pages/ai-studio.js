/* =========================================================
   ai-studio.js — Controller halaman AI Studio & Data.
   Kiri : chatbot (riwayat disimpan di localStorage)
   Kanan: gambar 2D desain aktif + analitik stok & yield
   ========================================================= */
window.WW = window.WW || {};
WW.Pages = WW.Pages || {};

(function () {
  "use strict";
  var UI = WW.UI, Store = WW.Store, Planner = WW.Planner;
  var esc = UI.escapeHtml;
  var busy = false;

  /* ---------- Chat ---------- */
  function timeLabel(iso) {
    var d = new Date(iso);
    var h = d.getHours(), m = d.getMinutes();
    return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m;
  }

  function aiBubble(html, steps, time) {
    var stepHtml = "";
    if (steps && steps.length) {
      stepHtml = '<div class="agent-steps">';
      for (var i = 0; i < steps.length; i++) stepHtml += '<span class="ok">' + esc(steps[i]) + "</span>";
      stepHtml += "</div>";
    }
    return '<div class="msg ai"><div class="ai-label">' + UI.icon("sparkles") + "Wood Wise AI" + (time ? " · " + timeLabel(time) : "") + "</div>" + html + stepHtml + "</div>";
  }

  function welcomeHtml() {
    var stats = Store.stockStats();
    var html;
    if (!stats.items) {
      html = "<p><strong>Welcome to AI Studio.</strong> I design furniture from your real lumber stock — but your inventory is empty right now.</p>" +
        "<p>Log at least one stock lot in Wood Stock, then come back and describe what you want to build.</p>" +
        '<div class="mt-12"><a class="btn btn-primary btn-sm" href="wood-stock.html?add=1">' + UI.icon("plus") + "Log New Stock</a></div>";
    } else {
      html = "<p><strong>Welcome to AI Studio.</strong> I'm synced with <strong>" + stats.items + " stock lots</strong> (" + UI.num(stats.hardwoodBdft) + " bd ft hardwood, " + stats.sheetCount + " sheets, " + UI.num(stats.offcutBdft) + " bd ft offcuts).</p>" +
        "<p>Describe a piece — type, size, and preferred wood — and I'll check stock, draft a 2D concept, nest every part, and estimate yield and offcuts. Try one of the suggestions below.</p>";
    }
    return aiBubble(html, null, null);
  }

  function renderChat() {
    var host = document.getElementById("chatScroll");
    var chat = Store.getChat();
    if (!chat.length) {
      host.innerHTML = welcomeHtml();
    } else {
      var html = "";
      for (var i = 0; i < chat.length; i++) {
        var m = chat[i];
        if (m.role === "user") html += '<div class="msg user">' + esc(m.text) + '<div class="time">' + timeLabel(m.time) + "</div></div>";
        else html += aiBubble(m.html, m.steps, m.time);
      }
      host.innerHTML = html;
    }
    host.scrollTop = host.scrollHeight;
    renderSuggestions();
  }

  function renderSuggestions() {
    var stats = Store.stockStats();
    var design = Store.getDesign();
    var list = [];
    if (stats.items) {
      if (design) {
        list.push("Make it 200 mm longer");
        list.push("Optimize the cutting plan");
        list.push("Which wood is best for this?");
      } else {
        for (var i = 0; i < Planner.PRESETS.length; i++) list.push(Planner.PRESETS[i].short);
      }
      list.push("What wood do I have?");
      if (stats.offcutPieces) list.push("What can I build from my offcuts?");
    }
    var html = "";
    for (var j = 0; j < list.length && j < 5; j++) html += '<button type="button" class="chip" data-prompt="' + esc(list[j]) + '">' + esc(list[j]) + "</button>";
    document.getElementById("chatSuggest").innerHTML = html;
  }

  function send(text) {
    var clean = String(text || "").trim();
    var input = document.getElementById("chatInput");
    if (busy) return;
    if (!clean) {
      input.classList.add("invalid");
      UI.toast("Type a message first — for example “What wood do I have?”", "error");
      input.focus();
      return;
    }
    if (clean.length > 500) clean = clean.slice(0, 500);
    input.classList.remove("invalid");
    input.value = "";
    busy = true;
    var sendBtn = document.getElementById("sendBtn");
    UI.setLoading(sendBtn, true, "");

    var chat = Store.getChat();
    chat.push({ role: "user", text: clean, time: new Date().toISOString() });
    Store.saveChat(chat);
    renderChat();

    var host = document.getElementById("chatScroll");
    var typing = document.createElement("div");
    typing.className = "typing";
    typing.innerHTML = "<i></i><i></i><i></i><span style='margin-left:6px'>Checking stock &amp; planning…</span>";
    host.appendChild(typing);
    host.scrollTop = host.scrollHeight;

    // Simulasi waktu berpikir agar terasa seperti AI sungguhan
    var delay = 650 + Math.round(Math.random() * 650);
    setTimeout(function () {
      var res;
      try {
        res = WW.Agent.respond(clean);
      } catch (err) {
        console.error(err);
        res = { html: "<p>Sorry — I hit an error while planning: <code>" + esc(err.message) + "</code>. Please try rephrasing.</p>", steps: ["Error"] };
      }
      var list = Store.getChat();
      list.push({ role: "ai", html: res.html, steps: res.steps, time: new Date().toISOString() });
      Store.saveChat(list);
      busy = false;
      UI.setLoading(sendBtn, false);
      renderChat();
      if (res.designChanged) {
        renderConcept();
        renderAnalytics();
        updateHeader();
        UI.toast("Build plan saved — 2D concept and analytics updated.", "success");
      }
      input.focus();
    }, delay);
  }

  /* ---------- Panel kanan: konsep 2D ---------- */
  function renderConcept() {
    var host = document.getElementById("conceptBody");
    var dims = document.getElementById("conceptDims");
    var design = Store.getDesign();
    if (!design) {
      dims.textContent = "";
      var hasStock = Store.stockStats().items > 0;
      host.innerHTML = UI.emptyState({
        icon: "compass", title: "No concept yet",
        text: hasStock ? "Send a prompt and Wood Wise will draft front and side elevations with overall dimensions and stock sizes." : "Log lumber in Wood Stock first — concepts are only drafted from real stock.",
        actions: hasStock ? '<button class="btn btn-outline btn-sm" data-prompt="' + esc(Planner.PRESETS[0].prompt) + '">' + UI.icon("sparkles") + "Try the dining table preset</button>" : '<a class="btn btn-primary btn-sm" href="wood-stock.html?add=1">Log New Stock</a>'
      });
      return;
    }
    var r = Planner.compute(design);
    var drawing = WW.Drawing2D.elevation(r, { withScale: true });
    dims.textContent = design.params.L + " × " + design.params.W + " × " + design.params.H + " mm";
    var s = r.stock;
    var stockLine = s ? Planner.shortSpecies(s.species) + " " + (s.category === "sheet" ? Math.round(s.thickness) + " mm sheet" : Store.quarterLabel(s.thickness)) + " · stock " + s.length + "×" + s.width + "×" + Math.round(s.thickness) + " mm" : "Stock item was removed — revise material";
    host.innerHTML =
      '<div class="drawing-box">' + drawing.svg + "</div>" +
      '<div class="card-body" style="padding-top:12px;padding-bottom:12px">' +
      '<div class="row-between" style="font-size:13px"><span class="soft">Front &amp; side elevation · Scale 1:' + drawing.scale + "</span>" +
      '<a class="link-arrow" href="cutting-optimizer.html">Open in 3D' + UI.icon("arrowRight") + "</a></div>" +
      '<div class="row-between mt-8" style="font-size:12.5px"><span class="mono muted">' + esc(stockLine) + "</span>" +
      '<span class="mono muted">T ' + design.params.T + " mm · " + r.woodPartCount + " parts</span></div></div>";
  }

  /* ---------- Panel kanan: analitik ---------- */
  function renderAnalytics() {
    var host = document.getElementById("analyticsBody");
    var list = Store.listStock();
    if (!list.length) {
      host.innerHTML = '<div class="empty-inline">No stock data to analyze. <a class="text-link" href="wood-stock.html?add=1">Log your first lot</a>.</div>';
      return;
    }
    var design = Store.getDesign();
    var r = design ? Planner.compute(design) : null;
    var usedMap = {};
    if (r) for (var g = 0; g < r.groups.length; g++) usedMap[r.groups[g].stock.id] = r.groups[g];

    var items = list.slice().sort(function (a, b) {
      var ua = usedMap[a.id] ? 1 : 0, ub = usedMap[b.id] ? 1 : 0;
      if (ua !== ub) return ub - ua;
      return Store.boardFeet(b) - Store.boardFeet(a);
    });
    var html = "";
    var shown = Math.min(4, items.length);
    for (var i = 0; i < shown; i++) {
      var s = items[i];
      var grp = usedMap[s.id];
      var label = Planner.shortSpecies(s.species) + " " + (s.category === "sheet" ? Math.round(s.thickness) + "mm" : Store.quarterLabel(s.thickness)) + " (" + (s.category === "offcut" ? "Offcuts" : s.grade) + ")";
      var used, avail, unit, pct;
      if (s.category === "sheet") {
        used = grp ? grp.boardsUsed : 0; avail = s.quantity; unit = " sheets";
        pct = avail ? used / avail * 100 : 0;
        html += barRow(label, used + " / " + avail + unit, pct, s.category === "offcut");
      } else {
        used = grp ? grp.bdftUsed : 0; avail = Store.boardFeet(s); unit = " bd ft";
        pct = avail ? used / avail * 100 : 0;
        html += barRow(label, UI.num(used) + " / " + UI.num(avail) + unit, pct, s.category === "offcut");
      }
    }
    if (items.length > shown) html += '<p class="muted mt-8" style="font-size:12px">+ ' + (items.length - shown) + ' more lots in <a class="text-link" href="wood-stock.html">Wood Stock</a></p>';

    if (!r) {
      html += '<div class="empty-inline mt-16">Material utilization, projected yield and estimated offcuts appear after the AI generates a build plan.</div>';
      host.innerHTML = html;
      return;
    }
    var y = r.yield;
    html += '<div style="border-top:1px solid var(--border);margin-top:16px;padding-top:14px">' +
      '<div class="row-between"><h3 style="font-size:15px">Material Utilization</h3><span class="mono" style="font-size:12.5px">' + UI.pct(y.net) + " net yield</span></div>" +
      '<div class="bar mt-8" style="height:12px"><span style="width:' + y.parts.toFixed(1) + '%"></span><span class="brown" style="width:' + y.offcuts.toFixed(1) + '%"></span><span class="gray" style="width:' + y.kerf.toFixed(1) + '%"></span></div>' +
      '<div class="legend"><span><i style="background:var(--green-800)"></i>Finished parts (' + UI.pct(y.parts) + ')</span><span><i style="background:var(--brown-600)"></i>Saved offcuts (' + UI.pct(y.offcuts) + ')</span><span><i style="background:#8d8273"></i>Kerf &amp; trim (' + UI.pct(y.kerf) + ")</span></div></div>";

    var availability = r.inStock ? "100%" : "Short";
    var offArea = r.totals.offcutArea / 1e6;
    html += '<div class="grid grid-3 mt-16" style="gap:10px">' +
      '<div class="mini-stat"><div class="label">Stock availability</div><div class="val" style="font-size:17px;color:' + (r.inStock ? "var(--green-800)" : "var(--red-600)") + '">' + availability + '</div><div class="note">' + r.totals.boardsUsed + " " + (r.stock && r.stock.category === "sheet" ? "sheets" : "boards") + " needed</div></div>" +
      '<div class="mini-stat"><div class="label">Projected yield</div><div class="val brown" style="font-size:17px">' + UI.pct(y.parts) + '</div><div class="note">finished parts only</div></div>' +
      '<div class="mini-stat"><div class="label">Est. offcuts</div><div class="val" style="font-size:17px">' + r.totals.offcuts.length + '</div><div class="note">' + offArea.toFixed(2) + " m² reusable</div></div></div>";
    host.innerHTML = html;
  }
  function barRow(label, value, pct, brown) {
    return '<div class="analytics-row"><div class="row-between"><span>' + esc(label) + '</span><span class="mono">' + value + '</span></div>' +
      '<div class="bar"><span class="' + (brown ? "brown" : "") + '" style="width:' + Math.min(100, pct).toFixed(1) + '%"></span></div></div>';
  }

  function updateHeader() {
    var stats = Store.stockStats();
    document.getElementById("syncBadge").textContent = "Synced: " + stats.species.length + " Species";
    var btn = document.getElementById("sendTo3d");
    btn.innerHTML = UI.icon("cube") + "Send to 3D Optimizer";
    btn.disabled = !Store.getDesign();
    btn.title = btn.disabled ? "Generate a build plan first" : "";
  }

  WW.Pages["ai-studio"] = {
    init: function () {
      document.getElementById("chatTitle").innerHTML = UI.icon("bot") + "Wood Wise AI";
      document.getElementById("conceptTitle").innerHTML = UI.icon("compass") + "2D Woodwork Concept";
      document.getElementById("analyticsTitle").innerHTML = UI.icon("chart") + "Stock &amp; Yield Analytics";
      document.getElementById("sendBtn").innerHTML = UI.icon("send") + "Send";
      updateHeader();
      renderChat();
      renderConcept();
      renderAnalytics();

      document.getElementById("chatForm").addEventListener("submit", function (e) {
        e.preventDefault();
        send(document.getElementById("chatInput").value);
      });
      document.getElementById("chatInput").addEventListener("input", function (e) { e.target.classList.remove("invalid"); });

      document.addEventListener("click", function (e) {
        var p = e.target.closest("[data-prompt]");
        if (p) { send(p.getAttribute("data-prompt")); return; }
        var a = e.target.closest('[data-action="open-3d"]');
        if (a) window.location.href = "cutting-optimizer.html";
      });

      document.getElementById("clearChat").addEventListener("click", function () {
        if (!Store.getChat().length) { UI.toast("The conversation is already empty.", "info"); return; }
        UI.confirm({ title: "Clear conversation?", message: "This removes the chat history. Your saved designs, builds and stock are not affected.", confirmText: "Clear chat", danger: true }).then(function (yes) {
          if (!yes) return;
          Store.saveChat([]);
          renderChat();
          UI.toast("Conversation cleared.", "success");
        });
      });

      document.getElementById("sendTo3d").addEventListener("click", function () {
        if (!Store.getDesign()) { UI.toast("Generate a build plan first, then open it in 3D.", "error"); return; }
        window.location.href = "cutting-optimizer.html";
      });

      // Prompt yang dikirim dari Main Menu / Wood Stock
      var pending = sessionStorage.getItem("ww_pending_prompt");
      if (pending) {
        sessionStorage.removeItem("ww_pending_prompt");
        setTimeout(function () { send(pending); }, 250);
      }
    }
  };
})();
