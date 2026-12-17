/* =========================================================
   ai-agent.js — Simulasi AI Agent berbasis aturan (rule-based).

   Alur agent (sesuai framework):
   1. Terima instruksi           → parse()
   2. Cek kelengkapan input      → ada jenis furniture? ada stok?
   3. Minta info jika kurang     → askFor...()
   4. Analisis kebutuhan         → detectIntent()
   5. Cek stok & offcut          → WW.Store + WW.Planner.pickStock()
   6. Buat rekomendasi           → WW.Planner.createDesign()
   7. Visualisasi                → halaman AI Studio menggambar ulang
   8. Revisi                     → handleResize / handleSwap
   9. Hitung utilization & waste → WW.Planner.compute()
   10. Simpan hasil              → WW.Planner.commitDesign()

   🔌 Integrasi LLM nanti: ganti isi respond() dengan
      fetch("/api/agent", { method: "POST", body: JSON.stringify({ text, stock, design }) })
      Backend (FastAPI) yang memegang API key — JANGAN taruh API key di frontend.
   ========================================================= */
window.WW = window.WW || {};

(function () {
  "use strict";
  // Script ini dimuat setelah ui.js, store.js dan planner.js, jadi modulnya sudah tersedia
  var UI = WW.UI, Store = WW.Store, Planner = WW.Planner;
  function esc(t) { return UI.escapeHtml(t); }

  /* ---------- Kamus kata kunci ---------- */
  var SPECIES_WORDS = [
    { key: "white oak", aliases: ["white oak"] },
    { key: "oak", aliases: ["oak", "kayu ek"] },
    { key: "walnut", aliases: ["walnut", "kenari"] },
    { key: "maple", aliases: ["maple"] },
    { key: "birch", aliases: ["birch", "baltic"] },
    { key: "cherry", aliases: ["cherry"] },
    { key: "teak", aliases: ["teak", "jati"] },
    { key: "mahogany", aliases: ["mahogany", "mahoni"] },
    { key: "pine", aliases: ["pine", "pinus"] },
    { key: "ash", aliases: [" ash ", "ash wood"] }
  ];
  var SHEET_WORDS = ["plywood", "ply", "sheet", "multiplek", "triplek", "panel"];
  var OFFCUT_WORDS = ["offcut", "off-cut", "offcuts", "scrap", "leftover", "sisa", "limbah", "remnant"];
  var INVENTORY_WORDS = ["what wood", "which wood do i have", "what do i have", "inventory", "in stock", "available", "list stock", "show stock", "my stock", "stok", "tersedia", "how much wood", "lumber do i have"];
  var OPTIMIZE_WORDS = ["optimize", "optimise", "optimization", "yield", "reduce waste", "less waste", "minimize waste", "save a board", "save board", "nesting", "hemat", "efisien", "optimasi", "cut plan better"];
  var RECOMMEND_WORDS = ["which wood", "what wood should", "recommend material", "recommend wood", "best wood", "what material", "which material", "material recommendation", "rekomendasi kayu", "kayu apa", "suggest wood", "suggest material", "best species"];
  var SWAP_WORDS = ["swap", "switch", "instead", "use my", "change material", "ganti", "pakai", "change species", "use the", "use walnut", "use maple", "use oak", "use birch"];
  var RESIZE_WORDS = ["longer", "shorter", "wider", "narrower", "deeper", "shallower", "taller", "higher", "lower", "thicker", "thinner", "resize", "dimension", "length", "width", "height", "depth", "thickness", "make it", "change size", "ubah", "panjang", "lebar", "tinggi", "tebal", "bigger", "smaller"];
  var GREET_WORDS = ["hello", " hi ", " hey", "halo", " hai ", "help", "what can you do", "bantuan", "how does this work"];

  function has(text, words) {
    for (var i = 0; i < words.length; i++) { if (text.indexOf(words[i]) >= 0) return words[i]; }
    return null;
  }

  /* ---------- Konversi angka + satuan ke mm ---------- */
  function toMm(value, unit) {
    var v = parseFloat(value);
    if (unit === "cm") return v * 10;
    if (unit === "m") return v * 1000;
    if (!unit && v < 4) return v * 1000; // "1.8" tanpa satuan → anggap meter
    return v;
  }

  /* ---------- 1. PARSE: ambil informasi dari teks ---------- */
  function parse(raw) {
    var text = " " + raw.toLowerCase().split("×").join("x") + " ";
    var info = { text: text, raw: raw, dims: {}, rel: {}, type: null, species: null, missingSpecies: null };

    // Jenis furniture: pilih kata kunci TERPANJANG yang cocok (agar "workbench" ≠ "bench")
    var bestLen = 0;
    for (var key in Planner.TEMPLATES) {
      var kws = Planner.TEMPLATES[key].keywords;
      for (var k = 0; k < kws.length; k++) {
        if (text.indexOf(kws[k]) >= 0 && kws[k].length > bestLen) { bestLen = kws[k].length; info.type = key; }
      }
    }

    // Spesies kayu
    for (var s = 0; s < SPECIES_WORDS.length; s++) {
      var sp = SPECIES_WORDS[s];
      for (var a = 0; a < sp.aliases.length; a++) {
        if (text.indexOf(sp.aliases[a]) >= 0) { info.species = sp.key; break; }
      }
      if (info.species) break;
    }
    info.sheet = !!has(text, SHEET_WORDS);
    // "saving usable offcuts" = menyimpan sisa, BUKAN memakai offcut sebagai bahan
    info.offcut = !!has(text, OFFCUT_WORDS) && !has(text, ["saving", "save usable", "save offcut", "keep offcut", "saved offcut", "less offcut", "minimize offcut"]);

    // Tebal nominal "8/4" → 8 quarter inch
    var q = text.match(/(\d{1,2})\/4/);            // contoh: "8/4"
    if (q) info.quarters = parseInt(q[1], 10);
    // Angka 1–2 digit + "mm" yang berdiri sendiri, contoh "(18mm)" → tebal lembaran
    var smallMm = text.match(/(?:^|[^\d.])(\d{1,2})\s?mm/);
    if (smallMm) info.sheetThickness = parseInt(smallMm[1], 10);

    // Tiga dimensi "2100 x 950 x 750 mm" → L, W, H
    var tri = text.match(/(\d+(?:\.\d+)?)\s*(mm|cm|m)?\s*x\s*(\d+(?:\.\d+)?)\s*(mm|cm|m)?\s*x\s*(\d+(?:\.\d+)?)\s*(mm|cm|m)?/);
    if (tri) {
      var unit = tri[6] || tri[4] || tri[2];
      info.dims.L = toMm(tri[1], tri[2] || unit);
      info.dims.W = toMm(tri[3], tri[4] || unit);
      info.dims.H = toMm(tri[5], tri[6] || unit);
    } else {
      var duo = text.match(/(\d+(?:\.\d+)?)\s*(mm|cm|m)?\s*x\s*(\d+(?:\.\d+)?)\s*(mm|cm|m)?/);
      if (duo) {
        var u2 = duo[4] || duo[2];
        info.dims.L = toMm(duo[1], duo[2] || u2);
        info.dims.W = toMm(duo[3], duo[4] || u2);
      }
    }

    // Dimensi dengan kata: "1800 mm long", "length 1800", "panjang 180 cm"
    var words = [
      { p: "L", w: ["long", "length", "panjang"] },
      { p: "WIDTH", w: ["wide", "width", "lebar"] },
      { p: "W", w: ["deep", "depth", "kedalaman"] },
      { p: "H", w: ["tall", "height", "high", "tinggi"] },
      { p: "T", w: ["thick", "thickness", "tebal"] }
    ];
    for (var d = 0; d < words.length; d++) {
      for (var wi = 0; wi < words[d].w.length; wi++) {
        var word = words[d].w[wi];
        // angka SEBELUM kata, contoh "1800 mm long" (tapi bukan "15 mm thicker")
        var before = text.match(new RegExp("(\\d+(?:\\.\\d+)?)\\s*(mm|cm|m)?\\s+" + word + "(?![a-z])"));
        // angka SESUDAH kata, contoh "length 1800" / "panjang 180 cm"
        var after = text.match(new RegExp(word + "(?![a-z])\\s*(?:of|to|=|:|jadi|menjadi)?\\s*(\\d+(?:\\.\\d+)?)\\s*(mm|cm|m)?"));
        var m = before || after;
        if (m) { info.dims[words[d].p] = toMm(m[1], m[2]); break; }
      }
    }

    // Perubahan relatif: "200 mm longer", "longer by 200", "15 mm thicker"
    var relWords = ["longer", "shorter", "wider", "narrower", "deeper", "shallower", "taller", "higher", "lower", "thicker", "thinner", "bigger", "smaller"];
    for (var r = 0; r < relWords.length; r++) {
      var rw = relWords[r];
      if (text.indexOf(rw) < 0) continue;
      var m1 = text.match(new RegExp("(\\d+(?:\\.\\d+)?)\\s*(mm|cm|m|%)?\\s+" + rw));
      var m2 = text.match(new RegExp(rw + "\\s*(?:by)?\\s*(\\d+(?:\\.\\d+)?)\\s*(mm|cm|m|%)?"));
      var mm = m1 || m2;
      if (mm) info.rel[rw] = mm[2] === "%" ? { pct: parseFloat(mm[1]) } : { mm: toMm(mm[1], mm[2] || "mm") };
      else info.rel[rw] = { pct: 10 };
    }

    // Jumlah kursi → panjang meja
    var seat = text.match(/(\d+)\s*-?\s*(seat|seater|person|people|orang|kursi)/);
    if (seat) info.seats = parseInt(seat[1], 10);
    var cnt = text.match(/(\d+)\s*(shelves|shelf|rak|tier|level)/);
    if (cnt && parseInt(cnt[1], 10) <= 6) info.count = parseInt(cnt[1], 10);
    return info;
  }

  /* ---------- Cocokkan spesies ke stok ---------- */
  function stockMatching(info, extraFilter) {
    var list = Store.listStock();
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (s.quantity <= 0) continue;
      var name = s.species.toLowerCase();
      if (info.species && name.indexOf(info.species) === -1) continue;
      if (extraFilter && !extraFilter(s)) continue;
      out.push(s);
    }
    return out;
  }
  function closestThickness(list, mm) {
    var best = null;
    for (var i = 0; i < list.length; i++) {
      if (!best || Math.abs(list[i].thickness - mm) < Math.abs(best.thickness - mm)) best = list[i];
    }
    return best;
  }

  /* =========================================================
     RESPON — setiap handler mengembalikan { html, steps, designChanged }
     ========================================================= */
  function geminiTextReply(text, steps) {
    var clean = String(text || "").trim();
    if (!clean) clean = "Tell me a little more about the woodworking task you have in mind.";
    var paragraphs = clean.split(/\n{2,}/);
    var html = "";
    for (var i = 0; i < paragraphs.length; i++) {
      var line = esc(paragraphs[i]).replace(/\n/g, "<br>");
      if (line) html += "<p>" + line + "</p>";
    }
    return { html: html, steps: steps || ["Gemini response"] };
  }

  function withGeminiStep(result) {
    if (!result) return result;
    result.steps = ["Gemini interpreted request"].concat(result.steps || []);
    return result;
  }

  function applyGeminiIntent(info, rawText, intent) {
    var normalized = String(intent.normalized_prompt || "").trim();
    var parsed = normalized ? parse(normalized) : null;
    if (parsed) {
      if (parsed.type) info.type = parsed.type;
      if (parsed.species) info.species = parsed.species;
      for (var key in parsed.dims) if (parsed.dims[key]) info.dims[key] = parsed.dims[key];
      for (var rel in parsed.rel) info.rel[rel] = parsed.rel[rel];
      if (parsed.sheet) info.sheet = true;
      if (parsed.offcut) info.offcut = true;
      if (parsed.seats) info.seats = parsed.seats;
      if (parsed.count) info.count = parsed.count;
      if (parsed.quarters) info.quarters = parsed.quarters;
      if (parsed.sheetThickness) info.sheetThickness = parsed.sheetThickness;
    }

    if (intent.furniture_type && Planner.TEMPLATES[intent.furniture_type]) info.type = intent.furniture_type;
    if (intent.species) info.species = String(intent.species).trim().toLowerCase();
    var dimensions = intent.dimensions_mm || {};
    ["L", "W", "H", "T"].forEach(function (key) {
      var value = Number(dimensions[key]);
      if (Number.isFinite(value) && value > 0 && value <= 5000) info.dims[key] = Math.round(value);
    });
    if (Number(intent.seats) > 0 && Number(intent.seats) <= 24) info.seats = Math.round(Number(intent.seats));
    if (intent.stock_category === "sheet") info.sheet = true;
    if (intent.stock_category === "offcut") info.offcut = true;

    // Keep original words for variants such as coffee table, console, and workbench.
    info.text = " " + (String(rawText || "") + " " + normalized).toLowerCase() + " ";
    info.raw = rawText;
    return info;
  }

  function unsupportedFurnitureReply(intent) {
    var reply = intent && intent.reply ? intent.reply : "That furniture type is not supported by the current Wood Wise templates yet. I can currently design tables, benches, cabinets, bookshelves, and wall shelves.";
    return geminiTextReply(reply + "\n\nChoose one of the supported models to continue.", ["Gemini identified an unsupported furniture type"]);
  }

  /* =========================================================
     RESPON — Gemini memahami bahasa bebas; planner tetap menghitung.
     Jika Gemini tidak tersedia, halaman memanggil fungsi ini tanpa intent
     dan parser rule-based lama tetap menjadi cadangan.
     ========================================================= */
  function respond(rawText, geminiIntent) {
    var info = parse(rawText);
    var stats = Store.stockStats();
    var design = Store.getDesign();
    var steps = ["Parsed intent"];

    if (geminiIntent && typeof geminiIntent === "object") {
      var action = geminiIntent.action || "clarify";
      if (action === "general") {
        return geminiTextReply(geminiIntent.reply, ["Gemini answered woodworking question"]);
      }
      if (action === "unsupported") return unsupportedFurnitureReply(geminiIntent);
      if (action === "clarify") {
        if (geminiIntent.reply) {
          var clarification = geminiTextReply(geminiIntent.reply, ["Gemini needs clarification"]);
          clarification.html += chips(design ? ["Make it 200 mm longer", "Optimize the cutting plan"] : ["Design a dining table", "What wood do I have?"]);
          return clarification;
        }
        return clarify(design);
      }

      info = applyGeminiIntent(info, rawText, geminiIntent);
      var intentSteps = ["Gemini interpreted request"];

      if (action === "inventory") return withGeminiStep(inventoryReply(info, stats, intentSteps));
      if (action === "offcut_ideas") return withGeminiStep(offcutIdeas(info, intentSteps));
      if (action === "optimize") return withGeminiStep(optimizeCurrent(design, intentSteps));
      if (action === "recommend_material") {
        if (stats.items === 0 || totalQty() === 0) return withGeminiStep(emptyStockReply(info));
        return withGeminiStep(recommendMaterial(info, design, intentSteps));
      }
      if (action === "change_material") {
        if (!design) {
          if (info.species || info.sheet) return withGeminiStep(askWhatToBuild(info, intentSteps));
          return geminiTextReply(geminiIntent.reply || "Which wood or sheet material would you like to use?", ["Gemini needs a material choice"]);
        }
        if (!info.species && !info.sheet) return geminiTextReply(geminiIntent.reply || "Which wood should I switch the current design to?", ["Gemini needs a material choice"]);
        return withGeminiStep(swapMaterial(info, design, intentSteps));
      }
      if (action === "revise_design") {
        if (!design) return geminiTextReply(geminiIntent.reply || "There is no active design to revise yet. Describe a furniture piece first.", ["No active design"]);
        // Never invent a percentage for vague requests such as 'make it a bit bigger'.
        if (!/\d/.test(String(rawText || ""))) {
          return geminiTextReply(geminiIntent.reply || "How much should I change the dimension? For example, 100 mm longer or 5% wider.", ["Gemini needs a revision amount"]);
        }
        var resizeWords = has(info.text, RESIZE_WORDS) || Object.keys(info.dims).length > 0 || Object.keys(info.rel).length > 0;
        if (!resizeWords) return geminiTextReply(geminiIntent.reply || "Which dimension should change: length, depth, height, or thickness?", ["Gemini needs a dimension"]);
        return withGeminiStep(resizeDesign(info, design, intentSteps));
      }
      if (action === "create_design") {
        if (!info.type || !Planner.TEMPLATES[info.type]) return unsupportedFurnitureReply(geminiIntent);
        if (stats.items === 0 || totalQty() === 0) return withGeminiStep(emptyStockReply(info));
        return withGeminiStep(createFurniture(info, intentSteps));
      }
    }

    // Rule-based fallback / legacy path.
    var t = info.text;
    if (has(t, GREET_WORDS) && !info.type && !has(t, INVENTORY_WORDS)) return greet(stats);

    // Langkah 2: cek kelengkapan — stok kosong?
    if (stats.items === 0 || totalQty() === 0) return emptyStockReply(info);
    steps.push("Read " + stats.items + " stock items");

    var swapWord = has(t, SWAP_WORDS);
    var wantsResize = has(t, RESIZE_WORDS) || Object.keys(info.dims).length > 0;

    if (has(t, RECOMMEND_WORDS)) return recommendMaterial(info, design, steps);
    if (has(t, OPTIMIZE_WORDS) && !info.type) return optimizeCurrent(design, steps);
    if (info.offcut && !info.type) return offcutIdeas(info, steps);
    if (has(t, INVENTORY_WORDS) && !info.type) return inventoryReply(info, stats, steps);

    // Revisi desain yang sedang aktif (tanpa menyebut furniture baru)
    if (design && !info.type) {
      if ((info.species || info.sheet) && swapWord) return swapMaterial(info, design, steps);
      if (wantsResize) return resizeDesign(info, design, steps);
    }
    if (info.type) return createFurniture(info, steps);
    if (info.species || info.sheet) return askWhatToBuild(info, steps);
    return clarify(design);
  }

  function totalQty() {
    var list = Store.listStock(), q = 0;
    for (var i = 0; i < list.length; i++) q += list[i].quantity;
    return q;
  }

  function chips(prompts) {
    var h = '<div class="agent-quick mt-12" style="display:flex;gap:8px;flex-wrap:wrap">';
    for (var i = 0; i < prompts.length; i++) h += '<button type="button" class="chip" data-prompt="' + esc(prompts[i]) + '">' + UI.icon("sparkles") + esc(prompts[i]) + "</button>";
    return h + "</div>";
  }

  /* ---------- Sapaan / bantuan ---------- */
  function greet(stats) {
    var html = "<p>Hi! I'm Wood Wise AI. I plan furniture from <strong>your real lumber stock</strong>, then prepare a 2D concept, a 3D model, and an optimized cut plan.</p>" +
      "<p>You can ask me to:</p><ul>" +
      "<li>Design a piece — e.g. <em>“6-seat white oak trestle table 2100 x 950 x 750 mm”</em></li>" +
      "<li>Check what's available — <em>“What wood do I have?”</em></li>" +
      "<li>Reuse offcuts — <em>“What can I build from my offcuts?”</em></li>" +
      "<li>Revise a design — <em>“Make it 1800 mm long”</em> or <em>“15 mm thicker”</em></li>" +
      "<li>Pick a material — <em>“Which wood is best for a bench?”</em></li>" +
      "<li>Improve the cut plan — <em>“Optimize the cutting”</em></li></ul>";
    if (stats.items === 0) html += '<p class="mt-8">Your inventory is empty, so start by logging lumber in <a class="text-link" href="wood-stock.html">Wood Stock</a>.</p>';
    return { html: html + chips(["What wood do I have?", "Design a walnut wall shelf from offcuts"]), steps: ["Parsed intent", "Help"] };
  }

  function emptyStockReply(info) {
    var html = "<p><strong>I can't plan this build yet — your workshop inventory is empty.</strong></p>" +
      "<p>Wood Wise only recommends designs that your real stock can cover. Log at least one hardwood, sheet good, or offcut entry (species, grade, thickness, length, width, quantity and moisture), then ask again.</p>" +
      '<div class="mt-12"><a class="btn btn-primary btn-sm" href="wood-stock.html?add=1">' + UI.icon("plus") + "Log New Stock</a></div>";
    if (info.type) html += '<p class="muted mt-8" style="font-size:12.5px">I noted you want a ' + esc(Planner.TEMPLATES[info.type].label.toLowerCase()) + " — I'll use that once stock is available.</p>";
    return { html: html, steps: ["Parsed intent", "Stock check: 0 items", "Needs input"] };
  }

  /* ---------- Inventaris ---------- */
  function inventoryReply(info, stats, steps) {
    var list = Store.listStock();
    var rows = "";
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (info.species && s.species.toLowerCase().indexOf(info.species) === -1) continue;
      var st = Store.stockStatus(s);
      rows += "<tr><td class='strong'>" + esc(s.species) + "<div class='muted' style='font-size:11.5px'>" + esc(Store.gradeLine(s)) + "</div></td><td class='num'>" + s.moisture.toFixed(1) + "% MC</td><td><span class='badge badge-" + st.tone + "'>" + st.label + "</span></td><td class='num'>" + Store.availableLabel(s) + "</td></tr>";
    }
    if (!rows) return { html: "<p>You don't have any <strong>" + esc(info.species) + "</strong> logged right now.</p>" + chips(["What wood do I have?"]), steps: steps.concat(["Filtered stock"]) };
    var acclimating = [];
    for (var a = 0; a < list.length; a++) { if (list[a].moisture > 10 && list[a].quantity > 0) acclimating.push(list[a].species); }
    var html = "<p>Here's your live workshop inventory: <strong>" + UI.num(stats.hardwoodBdft) + " bd ft</strong> of hardwood, <strong>" + stats.sheetCount + " sheets</strong>, and <strong>" + UI.num(stats.offcutBdft) + " bd ft</strong> of offcuts across " + stats.species.length + " species.</p>" +
      '<div class="plan-card"><div class="parts" style="margin-top:0"><div class="table-wrap"><table class="table"><thead><tr><th>Species</th><th>Moisture</th><th>Status</th><th style="text-align:right">Available</th></tr></thead><tbody>' + rows + "</tbody></table></div></div></div>";
    if (acclimating.length) html += '<p class="mt-8"><strong>Heads-up:</strong> ' + esc(acclimating.join(", ")) + " is above 10% moisture — I'll avoid it for fine joinery until it acclimates.</p>";
    var ideas = [];
    if (stats.hardwoodBdft >= 50) ideas.push("Design a dining table from my thickest hardwood");
    if (stats.sheetCount >= 3) ideas.push("Baltic birch shop cabinet (18mm)");
    if (stats.offcutBdft > 5) ideas.push("What can I build from my offcuts?");
    return { html: html + chips(ideas), steps: steps.concat(["Summarized stock"]) };
  }

  /* ---------- Ide dari offcut ---------- */
  function offcutIdeas(info, steps) {
    var offs = stockMatching(info, function (s) { return s.category === "offcut"; });
    if (!offs.length) {
      return { html: "<p>Your Offcut Bin is empty" + (info.species ? " for " + esc(info.species) : "") + ". When you reserve stock for a build in the 3D Optimizer, usable trimmings are logged there automatically.</p>" + chips(["What wood do I have?"]), steps: steps.concat(["Offcut bin: 0"]) };
    }
    var html = "<p>I found <strong>" + offs.length + "</strong> offcut lot" + (offs.length > 1 ? "s" : "") + " you can turn into finished pieces:</p><ul>";
    var prompts = [];
    for (var i = 0; i < offs.length; i++) {
      var o = offs[i];
      var maxLen = o.length - 20;
      html += "<li><strong>" + esc(o.species) + "</strong> — " + o.quantity + " pcs, up to " + o.length + " × " + o.width + " × " + Math.round(o.thickness) + " mm (" + UI.num(Store.boardFeet(o)) + " bd ft). ";
      if (o.length >= 300) {
        html += "Good for wall shelves up to " + maxLen + " mm long, tenon wedges, or drawer pulls.</li>";
        prompts.push("Build " + Planner.shortSpecies(o.species).toLowerCase() + " wall shelves from offcuts");
      } else {
        html += "Best for small parts: wedges, pulls, or edge banding.</li>";
      }
    }
    html += "</ul><p>Offcut-first builds keep usable trimmings out of the dumpster and protect your full-length boards for bigger projects.</p>";
    return { html: html + chips(prompts.slice(0, 3)), steps: steps.concat(["Scanned offcut bin"]) };
  }

  /* ---------- Rekomendasi material ---------- */
  function recommendMaterial(info, design, steps) {
    var type = info.type || (design ? design.type : null);
    if (!type) {
      return { html: "<p>Happy to recommend a material — <strong>what are you building?</strong> The right species depends on the piece (load, wear, indoor/outdoor).</p>" + chips(["Which wood is best for a dining table?", "Which wood is best for a bench?", "Which material for a shop cabinet?"]), steps: steps.concat(["Needs input: furniture type"]) };
    }
    var tpl = Planner.TEMPLATES[type];
    var params = design && design.type === type ? design.params : tpl.defaults;
    var list = Store.listStock();
    var scored = [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (s.quantity <= 0) continue;
      var dsg = Planner.createDesign(type, params, s.id, {});
      var r = Planner.compute(dsg);
      var sc = (r.inStock ? 100 : 0) + r.yield.parts * 0.6 + (s.moisture <= 10 ? 20 : -30) + (s.category === tpl.prefer ? 25 : 0);
      scored.push({ s: s, r: r, score: sc });
    }
    scored.sort(function (a, b) { return b.score - a.score; });
    var top = scored.slice(0, 3);
    var html = "<p>For a <strong>" + esc(tpl.label.toLowerCase()) + "</strong> at " + params.L + " × " + params.W + " × " + params.H + " mm, I simulated a full cut plan with each stock item. Best options:</p><ol>";
    var prompts = [];
    for (var t = 0; t < top.length; t++) {
      var it = top[t];
      var why = [];
      if (it.r.inStock) why.push("fully covered by stock"); else why.push("short " + shortText(it.r));
      why.push(UI.pct(it.r.yield.parts) + " part yield");
      if (it.s.moisture > 10) why.push("still acclimating (" + it.s.moisture + "% MC)");
      if (it.s.category === tpl.prefer) why.push("ideal category for this piece");
      html += "<li><strong>" + esc(it.s.species) + "</strong> · " + esc(Store.gradeLine(it.s)) + " — " + why.join(", ") + ".</li>";
      prompts.push("Build the " + tpl.label.toLowerCase() + " in " + Planner.shortSpecies(it.s.species).toLowerCase() + (it.s.category === "sheet" ? " " + Math.round(it.s.thickness) + "mm" : " " + Store.quarterLabel(it.s.thickness)));
    }
    html += "</ol>";
    if (top.length) html += "<p>My pick: <strong>" + esc(top[0].s.species) + "</strong>.</p>";
    return { html: html + chips(prompts.slice(0, 2)), steps: steps.concat(["Simulated " + scored.length + " cut plans", "Ranked materials"]) };
  }
  function shortText(r) {
    var parts = [];
    for (var g = 0; g < r.groups.length; g++) if (r.groups[g].shortage > 0) parts.push(r.groups[g].shortage + (r.groups[g].stock.category === "sheet" ? " sheets" : " boards"));
    if (r.totals.unplaced.length) parts.push(r.totals.unplaced.length + " parts too large");
    return parts.join(", ") || "stock";
  }

  /* ---------- Tanya: mau buat apa? ---------- */
  function askWhatToBuild(info, steps) {
    var matches = stockMatching(info, info.sheet ? function (s) { return s.category === "sheet"; } : null);
    if (!matches.length) return notInStock(info, steps);
    var s = matches[0];
    if (info.quarters) s = closestThickness(matches, info.quarters * 6.35);
    else if (info.sheetThickness && info.sheet) s = closestThickness(matches, info.sheetThickness);
    var ideas = [];
    if (s.category === "sheet") ideas = ["Shop cabinet", "Bookshelf"];
    else if (s.category === "offcut") ideas = ["Wall shelves"];
    else ideas = s.thickness >= 40 ? ["Trestle dining table", "Workbench", "Bench"] : ["Bench", "Coffee table", "Wall shelves"];
    var prompts = [];
    var suffix = s.category === "sheet" ? " " + Math.round(s.thickness) + "mm" : (s.category === "offcut" ? " offcuts" : " " + Store.quarterLabel(s.thickness));
    for (var i = 0; i < ideas.length; i++) prompts.push(ideas[i] + " in " + Planner.shortSpecies(s.species).toLowerCase() + suffix);
    var html = "<p>You have <strong>" + Store.availableLabel(s) + "</strong> of " + esc(s.species) + " (" + esc(Store.gradeLine(s)) + ", " + s.moisture + "% MC).</p>" +
      "<p><strong>What would you like to build with it?</strong> Tell me the piece and, if you know them, the overall dimensions (L × W × H in mm). Some ideas that fit this stock:</p>";
    return { html: html + chips(prompts), steps: steps.concat(["Matched stock", "Needs input: furniture type"]) };
  }

  function notInStock(info, steps) {
    var alt = Planner.pickStock(info.type || "legTable", {});
    var html = "<p>I couldn't find any <strong>" + esc(info.species || "sheet goods") + "</strong> in your Wood Stock, so I can't plan with it.</p>";
    if (alt) html += "<p>Closest available option: <strong>" + esc(alt.species) + "</strong> (" + Store.availableLabel(alt) + "). You can also log new stock first.</p>";
    return { html: html + '<div class="mt-12"><a class="btn btn-outline btn-sm" href="wood-stock.html?add=1">' + UI.icon("plus") + "Log New Stock</a></div>", steps: steps.concat(["Species not in stock"]) };
  }

  function clarify(design) {
    var html = "<p>I'm not sure what you'd like me to do yet. Could you tell me <strong>which piece of furniture</strong> to plan (table, bench, cabinet, bookshelf, wall shelves, desk/workbench) and roughly how big?</p>";
    var prompts = ["Design a 6-seat dining table", "What wood do I have?"];
    if (design) {
      html += "<p>Or I can revise your current design: <strong>" + esc(design.name) + "</strong>.</p>";
      prompts.push("Optimize the cutting plan");
    }
    return { html: html + chips(prompts), steps: ["Parsed intent", "Needs input"] };
  }

  /* ---------- Buat furniture baru ---------- */
  function createFurniture(info, steps) {
    var type = info.type;
    var tpl = Planner.TEMPLATES[type];
    var notes = [];
    var stock = null;

    // Pilih stok
    if (info.offcut || (type === "wallShelf" && !info.species && !info.sheet)) {
      var offs = stockMatching(info, function (s) { return s.category === "offcut"; });
      if (offs.length) stock = offs[0];
      else if (info.offcut) notes.push("No matching offcuts in the bin, so I used full boards instead.");
    }
    if (!stock && (info.species || info.sheet)) {
      var filter = null;
      if (info.sheet) filter = function (s) { return s.category === "sheet"; };
      var cands = stockMatching(info, filter);
      // Spesies hanya ada sebagai offcut pendek → tidak cocok untuk furniture besar
      var onlyOffcuts = cands.length > 0;
      for (var oc = 0; oc < cands.length; oc++) if (cands[oc].category !== "offcut") onlyOffcuts = false;
      if (onlyOffcuts && type !== "wallShelf" && !info.offcut) {
        notes.push("Your only " + info.species + " is in the Offcut Bin (max " + cands[0].length + " mm long) — too short for a " + tpl.label.toLowerCase() + ", so I substituted the best available material.");
        cands = [];
      } else if (!cands.length && info.species) {
        // Spesies diminta tapi tidak ada → beri tahu & pakai alternatif terbaik
        notes.push("You have no " + info.species + " in stock — substituted the best available material.");
      } else if (cands.length) {
        if (info.quarters) stock = closestThickness(cands, info.quarters * 6.35);
        else if (info.sheetThickness) stock = closestThickness(cands, info.sheetThickness);
        else {
          var nonOff = [];
          for (var c = 0; c < cands.length; c++) if (cands[c].category !== "offcut" || type === "wallShelf") nonOff.push(cands[c]);
          var pool = nonOff.length ? nonOff : cands;
          stock = pool[0];
          for (var c2 = 0; c2 < pool.length; c2++) {
            if (Store.boardFeet(pool[c2]) + pool[c2].thickness > Store.boardFeet(stock) + stock.thickness && pool[c2].moisture <= 10) stock = pool[c2];
          }
        }
      }
    }
    if (!stock && info.quarters) {
      var byQ = stockMatching({}, function (s) { return s.category === "hardwood"; });
      if (byQ.length) stock = closestThickness(byQ, info.quarters * 6.35);
    }
    if (!stock) stock = Planner.pickStock(type, {});
    if (!stock) return emptyStockReply(info);
    steps.push("Selected " + Planner.shortSpecies(stock.species));

    // Parameter dimensi
    var params = {};
    var assumed = [];
    var d = info.dims;
    if (d.L) params.L = d.L;
    if (d.W) params.W = d.W;
    if (d.H) params.H = d.H;
    if (d.T) params.T = d.T;
    if (d.WIDTH) { if (type === "cabinet" || type === "bookshelf" || type === "wallShelf") params.L = params.L || d.WIDTH; else params.W = d.WIDTH; }
    if (info.seats && (type === "trestleTable" || type === "legTable") && !params.L) {
      params.L = Math.ceil(info.seats / 2) * 600 + 300;
      notes.push(info.seats + " seats → " + params.L + " mm length (600 mm per diner + end overhangs).");
    }
    if (info.count && type === "wallShelf") params.N = info.count;
    if (!d.L && !d.W && !d.H && !info.seats && !d.WIDTH) assumed.push("No dimensions given, so I used a standard " + tpl.label.toLowerCase() + " size: " + tpl.defaults.L + " × " + tpl.defaults.W + " × " + tpl.defaults.H + " mm. Tell me your sizes to revise.");

    // Offcut: batasi panjang sesuai potongan terpanjang
    if (stock.category === "offcut") {
      var maxL = stock.length - 20;
      var wantL = params.L || tpl.defaults.L;
      if (wantL > maxL) { params.L = maxL; notes.push("Offcuts are max " + stock.length + " mm long, so length is set to " + maxL + " mm."); }
    }
    var offcutFor = null;
    var settings = Store.getSettings();
    if (settings.preferOffcuts && type === "trestleTable") {
      var oc = Planner.findOffcutStock(null);
      if (oc) offcutFor = oc.id;
    }

    // Varian meja: ukuran default berbeda untuk coffee table, side table, desk, workbench
    var variant = null;
    if (type === "legTable") {
      var VARIANTS = [
        { word: "coffee table", label: "Coffee Table", p: { L: 1100, W: 600, H: 450, T: 32 } },
        { word: "side table", label: "Side Table", p: { L: 550, W: 450, H: 550, T: 25 } },
        { word: "console", label: "Console Table", p: { L: 1200, W: 380, H: 800, T: 28 } },
        { word: "workbench", label: "Workbench", p: { L: 1800, W: 700, H: 900, T: 45 } },
        { word: "work bench", label: "Workbench", p: { L: 1800, W: 700, H: 900, T: 45 } },
        { word: "meja kerja", label: "Workbench", p: { L: 1800, W: 700, H: 900, T: 45 } },
        { word: "desk", label: "Desk", p: { L: 1400, W: 700, H: 750, T: 32 } }
      ];
      for (var v = 0; v < VARIANTS.length; v++) { if (info.text.indexOf(VARIANTS[v].word) >= 0) { variant = VARIANTS[v]; break; } }
      if (variant) {
        for (var vk in variant.p) if (params[vk] === undefined) params[vk] = variant.p[vk];
        if (assumed.length) assumed[0] = "No dimensions given, so I used a standard " + variant.label.toLowerCase() + " size: " + params.L + " × " + params.W + " × " + params.H + " mm. Tell me your sizes to revise.";
      }
    }
    var clamped = Planner.clampParams(type, params);
    for (var key in params) {
      if (Math.abs(clamped[key] - params[key]) > 1 && key !== "T") notes.push(key + " adjusted to " + clamped[key] + " mm (practical limit for this piece).");
    }

    var design = Planner.createDesign(type, params, stock.id, { offcutStockId: offcutFor, prompt: info.raw, name: variant ? Planner.shortSpecies(stock.species) + " " + variant.label : undefined });
    if (d.T && design.params.T < d.T) notes.push("Requested " + Math.round(d.T) + " mm thickness exceeds this stock — finished at " + design.params.T + " mm.");
    if (info.seats) design.name = info.seats + "-Seat " + design.name;
    if (variant) design.kind = variant.label;
    design.notes = notes.slice();
    var result = Planner.commitDesign(design);
    steps.push("Nested " + result.pieceCount + " parts");
    steps.push("Saved rev " + design.revision);

    var extra = assumed.concat(notes);
    if (stock.moisture > 10) extra.push(stock.species + " is at " + stock.moisture + "% MC — let it acclimate below 10% before final milling.");
    // Substitusi spesies ditampilkan paling atas agar user langsung tahu
    var intro = null;
    for (var x = 0; x < extra.length; x++) {
      if (extra[x].indexOf("substituted") >= 0) { intro = extra[x].replace("the best available material", stock.species + " (" + Store.quarterLabel(stock.thickness) + ")"); extra.splice(x, 1); break; }
    }
    return { html: planCard(result, extra, intro), steps: steps, designChanged: true };
  }

  /* ---------- Revisi ukuran ---------- */
  function resizeDesign(info, design, steps) {
    var p = design.params;
    var tplType = design.type;
    var widthKey = (tplType === "cabinet" || tplType === "bookshelf") ? "L" : "W";
    var change = {};
    var d = info.dims;
    if (d.L) change.L = d.L;
    if (d.W) change.W = d.W;
    if (d.H) change.H = d.H;
    if (d.T) change.T = d.T;
    if (d.WIDTH) change[widthKey] = d.WIDTH;
    var map = { longer: ["L", 1], shorter: ["L", -1], wider: [widthKey, 1], narrower: [widthKey, -1], deeper: ["W", 1], shallower: ["W", -1],
      taller: ["H", 1], higher: ["H", 1], lower: ["H", -1], thicker: ["T", 1], thinner: ["T", -1], bigger: ["ALL", 1], smaller: ["ALL", -1] };
    for (var rw in info.rel) {
      var spec = map[rw];
      if (!spec) continue;
      var keys = spec[0] === "ALL" ? ["L", "W", "H"] : [spec[0]];
      for (var k = 0; k < keys.length; k++) {
        var base = change[keys[k]] !== undefined ? change[keys[k]] : p[keys[k]];
        var delta = info.rel[rw].mm !== undefined ? info.rel[rw].mm : base * info.rel[rw].pct / 100;
        change[keys[k]] = base + spec[1] * delta;
      }
    }
    if (!Object.keys(change).length) {
      return { html: "<p>I can resize <strong>" + esc(design.name) + "</strong> (currently " + p.L + " × " + p.W + " × " + p.H + " mm, " + p.T + " mm stock). Which dimension should change?</p>" + chips(["Make it 200 mm longer", "Make it 1800 x 900 x 750 mm", "10 mm thicker top"]), steps: steps.concat(["Needs input: dimension"]) };
    }
    var before = Planner.compute(design);
    var next = Planner.reviseDesign(design, change);
    var after = Planner.commitDesign(next);
    var diff = [];
    var labels = { L: "Length", W: "Depth", H: "Height", T: "Thickness" };
    for (var key in labels) if (p[key] !== next.params[key]) diff.push(labels[key] + " " + p[key] + " → " + next.params[key] + " mm");
    var notes = [];
    if (!diff.length) notes.push("The requested size is outside the practical limits or stock thickness, so dimensions stayed the same.");
    if (change.T !== undefined && next.params.T < Math.round(change.T)) notes.push("Thickness capped at " + next.params.T + " mm by your " + Store.quarterLabel(after.stock.thickness) + " stock. Laminate or choose thicker stock for more.");
    var intro = diff.length ? "Revision v1." + next.revision + ": " + diff.join(", ") + ". Yield " + UI.pct(before.yield.net) + " → " + UI.pct(after.yield.net) + ", boards " + before.totals.boardsUsed + " → " + after.totals.boardsUsed + "." : null;
    return { html: planCard(after, notes, intro), steps: steps.concat(["Revised dimensions", "Re-nested parts", "Saved rev " + next.revision]), designChanged: true };
  }

  /* ---------- Ganti material ---------- */
  function swapMaterial(info, design, steps) {
    var cands = stockMatching(info, info.sheet ? function (s) { return s.category === "sheet"; } : null);
    if (!cands.length) return notInStock(info, steps);
    // Utamakan papan utuh; offcut hanya jika tidak ada pilihan lain
    var full = [];
    for (var c = 0; c < cands.length; c++) if (cands[c].category !== "offcut") full.push(cands[c]);
    var pool = full.length ? full : cands;
    var stock = info.quarters ? closestThickness(pool, info.quarters * 6.35) : (info.sheetThickness && info.sheet ? closestThickness(pool, info.sheetThickness) : pool[0]);
    var oldStock = Store.getStock(design.stockId);
    var tpl = Planner.TEMPLATES[design.type];
    var name = Planner.shortSpecies(stock.species) + " " + tpl.label;
    var next = Planner.reviseDesign(design, {}, { stockId: stock.id, name: name });
    // Cek dulu: jangan ganti material jika hasilnya justru tidak bisa dibuat
    var before = Planner.compute(design);
    var trial = Planner.compute(next);
    if (trial.totals.unplaced.length && !before.totals.unplaced.length) {
      var html = "<p>I checked <strong>" + esc(stock.species) + "</strong> (" + esc(Store.gradeLine(stock)) + "), but its pieces are only " + stock.length + " × " + stock.width + " mm — " +
        trial.totals.unplaced.length + " parts of your " + esc(design.name) + " wouldn't fit. <strong>I kept the current material.</strong></p>";
      var ideas = [];
      if (stock.category === "offcut") ideas.push("Build " + Planner.shortSpecies(stock.species).toLowerCase() + " wall shelves from offcuts");
      ideas.push("Make it " + Math.max(500, stock.length - 40) + " mm long");
      return { html: html + chips(ideas), steps: steps.concat(["Simulated swap", "Rejected: parts too large"]) };
    }
    var r = Planner.commitDesign(next);
    var intro = "Switched from " + (oldStock ? oldStock.species : "previous stock") + " to " + stock.species + " (" + Store.gradeLine(stock) + ").";
    return { html: planCard(r, [], intro), steps: steps.concat(["Swapped material", "Re-nested parts", "Saved rev " + next.revision]), designChanged: true };
  }

  /* ---------- Optimasi pemotongan ---------- */
  function optimizeCurrent(design, steps) {
    if (!design) {
      return { html: "<p>There's no active design to optimize yet. Describe a piece first and I'll nest it against your stock.</p>" + chips(["Design a 6-seat white oak trestle table", "Baltic birch shop cabinet (18mm)"]), steps: steps.concat(["Needs input: design"]) };
    }
    var opt = Planner.optimize(design);
    var b = opt.base, best = opt.best;
    if (!opt.improved) {
      return {
        html: "<p>I tested <strong>" + opt.tried + "</strong> alternatives (depth adjustments and other stock items). Your current plan for <strong>" + esc(design.name) + "</strong> is already the best: " + b.totals.boardsUsed + " " + (b.stock && b.stock.category === "sheet" ? "sheets" : "boards") + ", " + UI.pct(b.yield.parts) + " part yield, " + UI.pct(b.yield.net) + " net yield including saved offcuts.</p>" +
          "<p>Further gains usually come from logging longer boards or letting me use the offcut bin for small parts.</p>",
        steps: steps.concat(["Tested " + opt.tried + " layouts", "No better layout"])
      };
    }
    var next = best.design;
    next.revision = design.revision + 1;
    next.notes = (design.notes || []).concat(["Optimizer: " + best.label]);
    var r = Planner.commitDesign(next);
    var intro = "Optimization applied — " + best.label + ". Boards " + b.totals.boardsUsed + " → " + r.totals.boardsUsed + ", part yield " + UI.pct(b.yield.parts) + " → " + UI.pct(r.yield.parts) + ".";
    return { html: planCard(r, [], intro), steps: steps.concat(["Tested " + opt.tried + " layouts", "Applied best", "Saved rev " + next.revision]), designChanged: true };
  }

  /* =========================================================
     KARTU RENCANA (seperti screenshot "Recommended Build Plan")
     ========================================================= */
  function planCard(r, extraNotes, intro) {
    var d = r.design, s = r.stock, p = d.params;
    var short = !r.inStock;
    var badge = short ? '<span class="badge badge-red">Short: ' + esc(shortText(r)) + "</span>" : '<span class="badge badge-green">100% In Stock</span>';
    var primary = r.groups[0];
    var stockReq, stockSub;
    if (s.category === "sheet") {
      stockReq = r.totals.sheetsUsed + " sheets";
      stockSub = Math.max(0, s.quantity - primary.boardsUsed) + " sheets remaining";
    } else {
      stockReq = UI.num(primary.bdftUsed) + " bd ft";
      stockSub = UI.num(Math.max(0, primary.bdftAvailable - primary.bdftUsed)) + " bd ft remaining";
    }
    var savedOff = r.totals.offcuts.length;
    var html = '<div class="plan-card"><div class="plan-head"><h4>Recommended Build Plan · ' + esc(d.name) + "</h4>" + badge + "</div>";
    if (intro) html += '<p class="plan-intro" style="margin-bottom:8px"><strong>' + esc(intro) + "</strong></p>";
    html += '<p class="plan-intro">You have <span class="mono"><strong>' + esc(Store.availableLabel(s)) + "</strong></span> of " + esc((s.grade ? s.grade + " " : "") + s.species) +
      " (" + esc(Store.quarterLabel(s.thickness)) + ", <span class='mono'>" + s.moisture.toFixed(1) + "% MC</span>), which " + (short ? "<strong>does not fully cover</strong>" : "comfortably covers") +
      " this <span class='mono'><strong>" + p.L + " × " + p.W + " × " + p.H + " mm</strong></span> " + esc((d.kind || Planner.TEMPLATES[d.type].label).toLowerCase()) + ".</p>";
    html += '<div class="stats3">' +
      '<div class="mini-stat"><div class="label">Stock Required</div><div class="val">' + stockReq + '</div><div class="note">' + stockSub + "</div></div>" +
      '<div class="mini-stat"><div class="label">Wood Quality</div><div class="val" style="font-family:var(--font);font-size:17px">' + esc(s.grade || Store.stockStatus(s).label) + '</div><div class="note">' + s.moisture.toFixed(1) + "% MC · " + (s.moisture <= 10 ? "ready" : "acclimating") + "</div></div>" +
      '<div class="mini-stat"><div class="label">Projected Yield</div><div class="val brown">' + UI.pct(r.yield.net) + '</div><div class="note">' + savedOff + " offcut" + (savedOff === 1 ? "" : "s") + " saved · " + UI.pct(r.yield.parts) + " parts</div></div></div>";

    var notes = [];
    for (var n = 0; n < (extraNotes || []).length; n++) notes.push(extraNotes[n]);
    for (var j = 0; j < r.template.joinery.length; j++) notes.push(r.template.joinery[j]);
    for (var pn = 0; pn < r.parts.length; pn++) if (r.parts[pn].note) notes.push(r.parts[pn].name + ": " + r.parts[pn].note + ".");
    html += "<h5>Joinery &amp; Milling Notes</h5><ul class='notes'>";
    for (var k = 0; k < notes.length; k++) html += "<li>" + esc(notes[k]) + "</li>";
    html += "</ul>";

    html += '<div class="row-between" style="margin-top:14px"><h5 style="margin:0">Parts &amp; Hardware Needed</h5><span class="mono muted" style="font-size:11.5px">' + r.woodPartCount + " wood parts · " + r.hardware.length + " hardware items</span></div>";
    html += '<div class="parts"><div class="table-wrap"><table class="table"><thead><tr><th>Item</th><th>Material / Spec</th><th>Qty</th><th style="text-align:right">Status</th></tr></thead><tbody>';
    var unplacedNames = {};
    for (var u = 0; u < r.totals.unplaced.length; u++) unplacedNames[r.totals.unplaced[u].name] = true;
    for (var i = 0; i < r.parts.length; i++) {
      var part = r.parts[i];
      var fromOff = part.source === "offcut" && part.usesOffcut;
      var mat = fromOff ? Planner.shortSpecies(r.offcutStock.species) + " Offcut" : Planner.shortSpecies(s.species) + " " + (s.category === "sheet" ? Math.round(s.thickness) + "mm" : Store.quarterLabel(s.thickness));
      var status;
      if (unplacedNames[part.name]) status = '<span class="badge badge-red">Too large</span>';
      else if (fromOff) status = '<span class="badge badge-orange">Offcut Bin</span>';
      else if (short) status = '<span class="badge badge-amber">Check stock</span>';
      else status = '<span class="badge badge-green">In Stock</span>';
      html += "<tr><td>" + esc(part.name) + "</td><td class='mono' style='font-size:11.5px'>" + esc(mat) + " · " + part.l + "×" + part.w + "×" + part.t + " mm</td><td class='mono'>×" + part.cutQty + "</td><td style='text-align:right'>" + status + "</td></tr>";
    }
    for (var h = 0; h < r.hardware.length; h++) {
      var hw = r.hardware[h];
      html += "<tr><td>" + esc(hw.name) + "</td><td class='mono' style='font-size:11.5px'>" + esc(hw.spec) + "</td><td class='mono'>×" + hw.qty + "</td><td style='text-align:right'><span class='badge badge-neutral'>" + esc(hw.kind) + "</span></td></tr>";
    }
    html += "</tbody></table></div></div>";
    html += '<div class="plan-foot"><span>Rev v1.' + d.revision + " saved · ready to generate interactive 3D model &amp; cut sheet</span>" +
      '<button type="button" class="btn btn-brown btn-sm" data-action="open-3d">' + UI.icon("cube") + "Generate 3D Model</button></div></div>";
    if (short) html += chips(["Optimize the cutting plan", "Which wood is best for this?"]);
    return html;
  }

  WW.Agent = { respond: respond, parse: parse, planCard: function (r) { return planCard(r, [], null); } };
})();
