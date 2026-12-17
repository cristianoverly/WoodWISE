/* =========================================================
   planner.js — "Otak perhitungan" Wood Wise.

   Isi file ini:
   1. TEMPLATE furniture parametrik (meja, bangku, kabinet, dst).
      Setiap template menghasilkan daftar part + posisi 3D (box).
   2. compute(design)  → cut list, board nesting, yield, offcut,
      ketersediaan stok, kebutuhan material.
   3. optimize(design) → mencoba beberapa alternatif agar
      papan yang dipakai lebih sedikit / yield lebih tinggi.

   Satuan: milimeter (mm). Sumbu 3D: x = panjang, y = tinggi, z = kedalaman.
   ========================================================= */
window.WW = window.WW || {};

(function () {
  "use strict";

  /* ---------- Helper membuat part ---------- */
  // box: posisi & ukuran di ruang 3D (x,y,z = sudut kiri-bawah-belakang; sx,sy,sz = ukuran)
  function box(x, y, z, sx, sy, sz) { return { x: x, y: y, z: z, sx: sx, sy: sy, sz: sz }; }

  // l = panjang (searah serat), w = lebar, t = tebal
  function part(name, l, w, t, boxes, extra) {
    var p = { name: name, l: Math.round(l), w: Math.round(w), t: Math.round(t), boxes: boxes, qty: boxes.length, source: "primary", note: "" };
    if (extra) { for (var k in extra) p[k] = extra[k]; }
    return p;
  }

  /* Panel lebar (misal top meja) dipecah jadi beberapa papan (glue-up)
     jika lebih lebar dari papan stok. axis: "z" = panel membentang di sumbu z */
  function plankedPanel(name, length, width, thick, maxWidth, x, y, z) {
    var count = Math.max(1, Math.ceil(width / maxWidth));
    var plankW = width / count;
    var boxes = [];
    for (var i = 0; i < count; i++) boxes.push(box(x, y, z + i * plankW, length, thick, plankW));
    var note = count > 1 ? "Edge-glued from " + count + " planks" : "";
    return part(name, length, plankW, thick, boxes, { note: note, glued: count });
  }

  /* =========================================================
     1. TEMPLATE FURNITURE
     p = { L, W, H, T, N } ; ctx = { maxW (lebar maks per part) }
     ========================================================= */
  var TEMPLATES = {
    trestleTable: {
      label: "Trestle Table",
      keywords: ["trestle", "dining table", "dining", "meja makan", "farmhouse table"],
      prefer: "hardwood",
      defaults: { L: 2100, W: 950, H: 750, T: 42 },
      limits: { L: [900, 3200], W: [500, 1300], H: [600, 1000], T: [18, 60] },
      parts: function (p, ctx) {
        var legT = 45, footH = 90, cleatH = 70, legW = 110, ovh = Math.round(Math.min(180, p.L * 0.09));
        var legH = p.H - p.T - cleatH - footH;
        var trestleLen = p.W - 170;
        var z0 = (p.W - trestleLen) / 2;
        var xs = [ovh + 40, p.L - ovh - 40 - legT];
        var legs = [], feet = [], cleats = [], wedges = [];
        for (var i = 0; i < 2; i++) {
          var x = xs[i];
          feet.push(box(x - 12, 0, z0, legT + 24, footH, trestleLen));
          cleats.push(box(x - 6, footH + legH, z0 + 20, legT + 12, cleatH, trestleLen - 40));
          legs.push(box(x, footH, p.W / 2 - 150, legT, legH, legW));
          legs.push(box(x, footH, p.W / 2 + 40, legT, legH, legW));
        }
        var strY = footH + legH * 0.3;
        var strLen = xs[1] - xs[0] + legT + 120;
        var stretcher = [box(xs[0] - 60, strY, p.W / 2 - 21, strLen, 95, 42)];
        wedges.push(box(xs[0] - 50, strY + 20, p.W / 2 - 30, 18, 60, 12));
        wedges.push(box(xs[1] + legT + 32, strY + 20, p.W / 2 - 30, 18, 60, 12));
        wedges.push(box(xs[0] - 50, strY + 20, p.W / 2 + 18, 18, 60, 12));
        wedges.push(box(xs[1] + legT + 32, strY + 20, p.W / 2 + 18, 18, 60, 12));
        return [
          plankedPanel("Tabletop Planks", p.L, p.W, p.T, ctx.maxW, 0, p.H - p.T, 0),
          part("Trestle Leg", legH, legW, legT, legs),
          part("Trestle Foot", trestleLen, footH, legT, feet),
          part("Top Cleat", trestleLen - 40, cleatH, legT, cleats),
          part("Lower Stretcher", strLen, 95, 42, stretcher),
          part("Tenon Wedge", 60, 18, 12, wedges, { source: "offcut" })
        ];
      },
      hardware: function () {
        return [
          { name: "Figure-8 Tabletop Fasteners", spec: "Steel · #8 × 19 mm screws", qty: 8, price: 18, kind: "Hardware" },
          { name: "PVA Glue & Hardwax Oil", spec: "Type II PVA · Satin finish", qty: 1, price: 42, kind: "Shop Supply" }
        ];
      },
      joinery: [
        "Edge-glue the tabletop planks with alternating growth rings to keep the top flat.",
        "Wedged through mortise-and-tenon joints on the lower stretcher allow knock-down assembly.",
        "Attach the top with figure-8 fasteners so the panel can move seasonally."
      ],
      sequence: [
        "Mill all tabletop planks to final thickness, joint edges and glue up the top.",
        "Cut through-mortises in both trestle legs for the lower stretcher tenons.",
        "Assemble feet, legs and top cleats; dry-fit the stretcher and wedges.",
        "Attach the top with figure-8 fasteners and finish with hardwax oil."
      ]
    },

    legTable: {
      label: "Table",
      keywords: ["desk", "coffee table", "side table", "workbench", "work bench", "meja kerja", "meja", "table", "console"],
      prefer: "hardwood",
      defaults: { L: 1400, W: 700, H: 750, T: 32 },
      limits: { L: [400, 2800], W: [300, 1200], H: [350, 1000], T: [18, 80] },
      parts: function (p, ctx) {
        var leg = p.H > 600 ? 60 : 45, inset = 40, apronH = Math.min(100, Math.round(p.H * 0.13)), apronT = 22;
        var legH = p.H - p.T;
        var legs = [box(inset, 0, inset, leg, legH, leg), box(p.L - inset - leg, 0, inset, leg, legH, leg),
          box(inset, 0, p.W - inset - leg, leg, legH, leg), box(p.L - inset - leg, 0, p.W - inset - leg, leg, legH, leg)];
        var longA = p.L - 2 * inset - 2 * leg + 40, shortA = p.W - 2 * inset - 2 * leg + 40;
        var aY = legH - apronH;
        var longAprons = [box(inset + leg - 20, aY, inset + 10, longA, apronH, apronT), box(inset + leg - 20, aY, p.W - inset - 10 - apronT, longA, apronH, apronT)];
        var shortAprons = [box(inset + 10, aY, inset + leg - 20, apronT, apronH, shortA), box(p.L - inset - 10 - apronT, aY, inset + leg - 20, apronT, apronH, shortA)];
        var list = [
          plankedPanel("Top Planks", p.L, p.W, p.T, ctx.maxW, 0, legH, 0),
          part("Leg", legH, leg, leg, legs),
          part("Long Apron", longA, apronH, apronT, longAprons),
          part("Short Apron", shortA, apronH, apronT, shortAprons)
        ];
        if (p.H >= 600) {
          var st = [box(inset + leg - 20, 140, p.W / 2 - 11, longA, 70, apronT)];
          list.push(part("Lower Stretcher", longA, 70, apronT, st));
        }
        return list;
      },
      hardware: function () {
        return [
          { name: "Tabletop Buttons", spec: "Hardwood buttons + #10 screws", qty: 10, price: 12, kind: "Hardware" },
          { name: "PVA Glue & Finish", spec: "Type II PVA · Oil-varnish", qty: 1, price: 38, kind: "Shop Supply" }
        ];
      },
      joinery: [
        "Haunched mortise-and-tenon joints connect aprons to legs.",
        "Top attached with wooden buttons in an apron groove for wood movement."
      ],
      sequence: [
        "Glue up the top from jointed planks and flatten after cure.",
        "Taper or chamfer legs, then cut mortises for aprons.",
        "Cut apron tenons and the button groove; dry-fit the base.",
        "Glue the base, attach the top with buttons and finish."
      ]
    },

    bench: {
      label: "Bench",
      keywords: ["bench", "bangku", "kursi panjang", "seat", "entryway bench", "hall bench"],
      prefer: "hardwood",
      defaults: { L: 1350, W: 380, H: 450, T: 30 },
      limits: { L: [500, 2400], W: [250, 600], H: [300, 600], T: [18, 50] },
      parts: function (p) {
        var gap = 8, legW = 60, legT = 40;
        var n = Math.max(3, Math.round((p.W + gap) / 78));
        var slatW = (p.W - (n - 1) * gap) / n;
        var slats = [];
        for (var i = 0; i < n; i++) slats.push(box(0, p.H - p.T, i * (slatW + gap), p.L, p.T, slatW));
        var legH = p.H - p.T, inset = 90;
        var legs = [], rails = [], lowRails = [];
        var xs = [inset, p.L - inset - legT];
        for (var j = 0; j < 2; j++) {
          legs.push(box(xs[j], 0, 25, legT, legH, legW));
          legs.push(box(xs[j], 0, p.W - 25 - legW, legT, legH, legW));
          rails.push(box(xs[j], legH - 60, 25, legT, 60, p.W - 50));
          lowRails.push(box(xs[j], 90, 25, legT, 50, p.W - 50));
        }
        var str = [box(xs[0] + legT - 15, 100, p.W / 2 - 11, xs[1] - xs[0] - legT + 30, 70, 22)];
        return [
          part("Seat Slat", p.L, slatW, p.T, slats),
          part("Leg", legH, legW, legT, legs),
          part("Top Rail", p.W - 50, 60, legT, rails),
          part("Lower Rail", p.W - 50, 50, legT, lowRails),
          part("Long Stretcher", xs[1] - xs[0] - legT + 30, 70, 22, str)
        ];
      },
      hardware: function () {
        return [
          { name: "Stainless Slat Screws", spec: "#8 × 40 mm, plugged", qty: 24, price: 14, kind: "Hardware" },
          { name: "Hardwax Oil", spec: "Satin · 250 ml", qty: 1, price: 24, kind: "Shop Supply" }
        ];
      },
      joinery: [
        "Leg frames use bridle joints at the top rail and mortise-and-tenon at the lower rail.",
        "Seat slats are screwed from below with an 8 mm drainage gap."
      ],
      sequence: [
        "Cut and plane seat slats; ease all edges with a 3 mm roundover.",
        "Build both leg frames and glue them square.",
        "Connect frames with the long stretcher, then fix the slats from below."
      ]
    },

    cabinet: {
      label: "Shop Cabinet",
      keywords: ["cabinet", "lemari", "cupboard", "base cabinet", "shop cabinet", "storage"],
      prefer: "sheet",
      defaults: { L: 900, W: 500, H: 880, T: 18 },
      limits: { L: [300, 1800], W: [250, 800], H: [400, 2200], T: [12, 25] },
      parts: function (p, ctx) {
        var T = p.T, kick = 80;
        var inner = p.L - 2 * T;
        var sides = [box(0, 0, 0, T, p.H, p.W), box(p.L - T, 0, 0, T, p.H, p.W)];
        var bottom = [box(T, kick, 0, inner, T, p.W - T)];
        var top = [box(T, p.H - T, 0, inner, T, p.W - T)];
        var back = [box(T, kick, p.W - T, inner, p.H - kick, T)];
        var shelf = [box(T, kick + (p.H - kick) / 2, 20, inner, T, p.W - T - 20)];
        var toe = [box(T, 0, 40, inner, kick, T)];
        var doorW = p.L / 2 - 3;
        var doors = [box(1, kick + 2, -T, doorW, p.H - kick - 4, T), box(p.L / 2 + 2, kick + 2, -T, doorW, p.H - kick - 4, T)];
        return [
          part("Side Panel", p.H, p.W, T, sides),
          part("Bottom Panel", inner, p.W - T, T, bottom),
          part("Top Panel", inner, p.W - T, T, top),
          part("Back Panel", p.H - kick, inner, T, back),
          part("Adjustable Shelf", inner, p.W - T - 20, T, shelf),
          part("Toe Kick", inner, kick, T, toe),
          part("Door", p.H - kick - 4, doorW, T, doors)
        ];
      },
      hardware: function () {
        return [
          { name: "Concealed Hinges", spec: "35 mm soft-close · full overlay", qty: 4, price: 22, kind: "Hardware" },
          { name: "Shelf Pins & Pulls", spec: "5 mm pins · 128 mm pulls", qty: 1, price: 16, kind: "Hardware" },
          { name: "Confirmat Screws & Edge Tape", spec: "7 × 50 mm · birch veneer tape", qty: 1, price: 19, kind: "Shop Supply" }
        ];
      },
      joinery: [
        "Dados (6 mm deep) for top and bottom panels; rabbet for the back panel.",
        "Line-bore 5 mm shelf-pin holes at 32 mm spacing for the adjustable shelf."
      ],
      sequence: [
        "Break down sheets on the panel saw following the nesting layout.",
        "Cut dados and rabbets, then line-bore shelf-pin holes.",
        "Assemble the carcass square with glue and confirmat screws.",
        "Hang doors on concealed hinges, edge-band exposed plies and finish."
      ]
    },

    bookshelf: {
      label: "Bookshelf",
      keywords: ["bookshelf", "bookcase", "rak buku", "shelving unit", "book shelf"],
      prefer: "sheet",
      defaults: { L: 900, W: 300, H: 1800, T: 18 },
      limits: { L: [400, 1600], W: [180, 450], H: [600, 2400], T: [12, 32] },
      parts: function (p, ctx) {
        var T = p.T, kick = 70, inner = p.L - 2 * T;
        var n = Math.max(2, Math.round((p.H - kick - T) / 340));
        var spacing = (p.H - kick - T) / n;
        var sides = [box(0, 0, 0, T, p.H, p.W), box(p.L - T, 0, 0, T, p.H, p.W)];
        var shelves = [];
        for (var i = 0; i < n; i++) shelves.push(box(T, kick + i * spacing, 0, inner, T, p.W - 10));
        var top = [box(T, p.H - T, 0, inner, T, p.W)];
        var rails = [box(T, p.H - T - 80, p.W - T, inner, 80, T), box(T, kick + 40, p.W - T, inner, 80, T)];
        var kickB = [box(T, 0, 20, inner, kick, T)];
        var shelfW = Math.min(p.W - 10, ctx.maxW);
        return [
          part("Side Panel", p.H, Math.min(p.W, ctx.maxW), T, sides, { note: p.W > ctx.maxW ? "Width limited by stock" : "" }),
          part("Fixed Shelf", inner, shelfW, T, shelves),
          part("Top Panel", inner, Math.min(p.W, ctx.maxW), T, top),
          part("Back Rail", inner, 80, T, rails),
          part("Kick Board", inner, kick, T, kickB)
        ];
      },
      hardware: function () {
        return [
          { name: "Wall Anchor Kit", spec: "Anti-tip strap · 2 anchors", qty: 1, price: 9, kind: "Hardware" },
          { name: "Glue, Dowels & Finish", spec: "8 mm dowels · water-based lacquer", qty: 1, price: 27, kind: "Shop Supply" }
        ];
      },
      joinery: [
        "Shelves housed in 6 mm stopped dados for stiffness.",
        "Back rails screwed into rabbets — anchor to the wall with the anti-tip strap."
      ],
      sequence: [
        "Cut panels per the nesting layout and mark shelf positions from one story stick.",
        "Rout stopped dados in both sides, then dry-fit shelves.",
        "Glue up, install back rails and the kick board, then finish."
      ]
    },

    wallShelf: {
      label: "Wall Shelves",
      keywords: ["wall shelf", "wall shelves", "floating shelf", "floating shelves", "rak dinding", "shelf", "shelves", "ambalan"],
      prefer: "offcut",
      defaults: { L: 900, W: 220, H: 38, T: 38, N: 2 },
      limits: { L: [250, 2000], W: [100, 350], H: [18, 60], T: [18, 60], N: [1, 6] },
      parts: function (p, ctx) {
        var count = p.N || 2, gapY = 300;
        var plankCount = Math.max(1, Math.ceil(p.W / ctx.maxW));
        var plankW = p.W / plankCount;
        var shelfBoxes = [], cleats = [];
        for (var i = 0; i < count; i++) {
          for (var k = 0; k < plankCount; k++) shelfBoxes.push(box(0, i * gapY, k * plankW, p.L, p.T, plankW));
          cleats.push(box(50, i * gapY + 4, p.W - 2, p.L - 100, p.T - 8, 24));
        }
        return [
          part("Shelf Board", p.L, plankW, p.T, shelfBoxes, { note: plankCount > 1 ? "Edge-glued pairs" : "" }),
          part("Hidden French Cleat", p.L - 100, Math.max(30, p.T - 8), 24, cleats)
        ];
      },
      hardware: function (p) {
        return [
          { name: "Lag Screws & Anchors", spec: "6 × 80 mm · stud mount", qty: (p.N || 2) * 3, price: 11, kind: "Hardware" },
          { name: "Hardwax Oil", spec: "Natural · 125 ml", qty: 1, price: 14, kind: "Shop Supply" }
        ];
      },
      joinery: [
        "Each shelf hangs on a 45° French cleat hidden in a rear groove.",
        "Offcut pieces are edge-glued with book-matched figure where possible."
      ],
      sequence: [
        "Select offcuts with matching colour; joint and edge-glue pairs.",
        "Plough the rear groove and bevel-rip the French cleats.",
        "Sand to 180 grit, oil, and mount cleats into studs."
      ]
    }
  };

  /* =========================================================
     2. HARGA (untuk Shipping & Payment, estimasi prototype)
     ========================================================= */
  var PRICE_BDFT = [
    { key: "walnut", price: 16 }, { key: "teak", price: 28 }, { key: "jati", price: 28 }, { key: "cherry", price: 12.5 },
    { key: "oak", price: 11.5 }, { key: "mahogany", price: 14 }, { key: "maple", price: 8.5 }, { key: "ash", price: 7.5 },
    { key: "pine", price: 4 }
  ];
  function priceFor(stock) {
    if (!stock) return 0;
    var s = stock.species.toLowerCase();
    if (stock.category === "sheet") return s.indexOf("birch") >= 0 ? 95 : 70; // per lembar
    for (var i = 0; i < PRICE_BDFT.length; i++) { if (s.indexOf(PRICE_BDFT[i].key) >= 0) return PRICE_BDFT[i].price; }
    return 9;
  }
  var MILLING_FEE_PER_PART = 12;

  /* Nama pendek spesies, contoh "American White Oak" → "White Oak" */
  function shortSpecies(species) {
    return String(species || "").replace("American ", "").replace(" Plywood", "").trim();
  }

  /* =========================================================
     3. NESTING / PACKING (algoritma rak "shelf packing")
     Papan dibagi menjadi baris (row) sepanjang papan.
     Tiap baris setinggi part terlebar pertamanya; part ditaruh
     berjajar di baris itu, dipisah oleh kerf (tebal gergaji).
     ========================================================= */
  function packPieces(pieces, boardL, boardW, kerf, allowRotate, sortMode) {
    var list = pieces.slice();
    list.sort(function (a, b) {
      if (sortMode === "length") return (b.l - a.l) || (b.w - a.w);
      return (b.w - a.w) || (b.l - a.l);
    });
    var boards = [];
    var unplaced = [];

    function tryRow(board, piece, l, w) {
      for (var r = 0; r < board.rows.length; r++) {
        var row = board.rows[r];
        var start = row.used + (row.items.length ? kerf : 0);
        if (w <= row.h && start + l <= boardL) {
          row.items.push({ name: piece.name, partIndex: piece.partIndex, x: start, y: row.y, l: l, w: w, rotated: l !== piece.l });
          row.used = start + l;
          return true;
        }
      }
      var y = board.usedW + (board.rows.length ? kerf : 0);
      if (y + w <= boardW && l <= boardL) {
        var newRow = { y: y, h: w, used: l, items: [{ name: piece.name, partIndex: piece.partIndex, x: 0, y: y, l: l, w: w, rotated: l !== piece.l }] };
        board.rows.push(newRow);
        board.usedW = y + w;
        return true;
      }
      return false;
    }

    for (var i = 0; i < list.length; i++) {
      var pc = list[i];
      var fitsEmpty = (pc.l <= boardL && pc.w <= boardW) || (allowRotate && pc.w <= boardL && pc.l <= boardW);
      if (!fitsEmpty) { unplaced.push(pc); continue; }
      var placed = false;
      for (var b = 0; b < boards.length && !placed; b++) {
        placed = tryRow(boards[b], pc, pc.l, pc.w);
        if (!placed && allowRotate) placed = tryRow(boards[b], pc, pc.w, pc.l);
      }
      if (!placed) {
        var nb = { rows: [], usedW: 0 };
        boards.push(nb);
        placed = tryRow(nb, pc, pc.l, pc.w);
        if (!placed && allowRotate) placed = tryRow(nb, pc, pc.w, pc.l);
        if (!placed) { boards.pop(); unplaced.push(pc); }
      }
    }
    return { boards: boards, unplaced: unplaced };
  }

  /* Hitung area part, offcut usable, dan kerf/trim untuk hasil packing */
  function analyzeLayout(layout, boardL, boardW, kerf, settings) {
    var minL = settings.minOffcutLength, minW = settings.minOffcutWidth;
    var partArea = 0, offcutArea = 0, offcuts = [];
    for (var b = 0; b < layout.boards.length; b++) {
      var board = layout.boards[b];
      board.offcuts = [];
      for (var r = 0; r < board.rows.length; r++) {
        var row = board.rows[r];
        for (var i = 0; i < row.items.length; i++) {
          var it = row.items[i];
          partArea += it.l * it.w;
          var strip = row.h - it.w - kerf;
          if (strip >= minW && it.l >= minL) board.offcuts.push({ x: it.x, y: it.y + it.w + kerf, l: it.l, w: strip });
        }
        var tail = boardL - row.used - kerf;
        if (tail >= minL && row.h >= minW) board.offcuts.push({ x: row.used + kerf, y: row.y, l: tail, w: row.h });
      }
      var restW = boardW - board.usedW - kerf;
      if (restW >= minW) board.offcuts.push({ x: 0, y: board.usedW + kerf, l: boardL, w: restW });
      for (var o = 0; o < board.offcuts.length; o++) {
        offcutArea += board.offcuts[o].l * board.offcuts[o].w;
        offcuts.push({ board: b + 1, l: Math.round(board.offcuts[o].l), w: Math.round(board.offcuts[o].w) });
      }
    }
    var boardArea = layout.boards.length * boardL * boardW;
    return { partArea: partArea, offcutArea: offcutArea, boardArea: boardArea, offcuts: offcuts };
  }

  /* =========================================================
     4. COMPUTE — dari desain → hasil lengkap
     ========================================================= */
  function ctxFor(stock) {
    if (!stock) return { maxW: 99999 };
    if (stock.category === "sheet") return { maxW: stock.width };
    return { maxW: Math.max(40, stock.width - 10) }; // sisakan 10 mm untuk jointing tepi
  }

  /* Ubah part template jadi potongan individual + cek tebal (laminasi) */
  function expandPieces(parts, stock) {
    var pieces = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      p.layers = 1;
      if (stock && stock.category !== "sheet" && p.t > stock.thickness + 0.5) {
        p.layers = Math.ceil(p.t / (stock.thickness - 2)); // sisakan ±2 mm untuk meratakan permukaan
        p.note = (p.note ? p.note + " · " : "") + "Laminated from " + p.layers + " layers";
      }
      p.cutQty = p.qty * p.layers;
      for (var q = 0; q < p.cutQty; q++) pieces.push({ name: p.name, partIndex: i, l: p.l, w: p.w, source: p.source });
    }
    return pieces;
  }

  function compute(design) {
    var tpl = TEMPLATES[design.type];
    var settings = WW.Store.getSettings();
    var kerf = Number(settings.kerf) || 3.2;
    var stock = WW.Store.getStock(design.stockId);
    var offStock = design.offcutStockId ? WW.Store.getStock(design.offcutStockId) : null;
    var ctx = ctxFor(stock);
    var parts = tpl.parts(design.params, ctx);
    var pieces = expandPieces(parts, stock);

    // Pisahkan potongan berdasarkan sumber material
    var primaryPieces = [], offcutPieces = [];
    for (var i = 0; i < pieces.length; i++) {
      var pc = pieces[i];
      var canUseOffcut = offStock && offStock.quantity > 0 && pc.l <= offStock.length && pc.w <= offStock.width;
      if (pc.source === "offcut" && canUseOffcut) offcutPieces.push(pc);
      else primaryPieces.push(pc);
    }
    // Part yang seharusnya dari offcut tapi tidak ada offcut → pakai stok utama
    for (var pi = 0; pi < parts.length; pi++) {
      if (parts[pi].source === "offcut") parts[pi].usesOffcut = offcutPieces.length > 0;
    }

    var groups = [];
    // Papan yang sudah di-reserve untuk desain ini tetap dihitung sebagai "tersedia"
    var reserved = design.reserved || {};
    if (stock) groups.push(packGroup(stock, primaryPieces, kerf, settings, "primary", reserved[stock.id] || 0));
    if (offStock && offcutPieces.length) groups.push(packGroup(offStock, offcutPieces, kerf, settings, "offcut", reserved[offStock.id] || 0));

    // Ringkasan total
    var totals = { partArea: 0, offcutArea: 0, boardArea: 0, bdftUsed: 0, sheetsUsed: 0, boardsUsed: 0, unplaced: [], offcuts: [] };
    var inStock = !!stock;
    for (var g = 0; g < groups.length; g++) {
      var gr = groups[g];
      totals.partArea += gr.stats.partArea;
      totals.offcutArea += gr.stats.offcutArea;
      totals.boardArea += gr.stats.boardArea;
      totals.boardsUsed += gr.boardsUsed;
      if (gr.stock.category === "sheet") totals.sheetsUsed += gr.boardsUsed;
      else totals.bdftUsed += gr.bdftUsed;
      for (var u = 0; u < gr.unplaced.length; u++) totals.unplaced.push(gr.unplaced[u]);
      for (var o = 0; o < gr.stats.offcuts.length; o++) {
        var oc = gr.stats.offcuts[o]; oc.species = gr.stock.species; oc.t = gr.stock.thickness; oc.stockId = gr.stock.id;
        totals.offcuts.push(oc);
      }
      if (gr.shortage > 0) inStock = false;
    }
    if (totals.unplaced.length) inStock = false;

    var area = totals.boardArea || 1;
    var partsPct = totals.partArea / area * 100;
    var offcutPct = totals.offcutArea / area * 100;
    var kerfPct = Math.max(0, 100 - partsPct - offcutPct);

    var hardware = tpl.hardware(design.params);
    var woodParts = 0;
    for (var c = 0; c < parts.length; c++) woodParts += parts[c].qty;

    // Kotak 3D (dipakai renderer 3D & gambar 2D)
    var boxes = [];
    for (var b = 0; b < parts.length; b++) {
      for (var bx = 0; bx < parts[b].boxes.length; bx++) {
        var item = parts[b].boxes[bx];
        item.part = parts[b].name; item.partIndex = b;
        item.dims = parts[b].l + " × " + parts[b].w + " × " + parts[b].t + " mm";
        item.offcut = parts[b].source === "offcut" && parts[b].usesOffcut;
        boxes.push(item);
      }
    }

    return {
      design: design, template: tpl, stock: stock, offcutStock: offStock,
      parts: parts, hardware: hardware, groups: groups, boxes: boxes, kerf: kerf,
      woodPartCount: woodParts, pieceCount: pieces.length,
      totals: totals, inStock: inStock,
      yield: { parts: partsPct, offcuts: offcutPct, kerf: kerfPct, net: partsPct + offcutPct },
      price: estimatePrice(groups, woodParts, hardware)
    };
  }

  function packGroup(stock, pieces, kerf, settings, role, reservedBoards) {
    var reservedN = reservedBoards || 0;
    var rotate = stock.category === "sheet"; // plywood boleh diputar, kayu solid ikut arah serat
    // Coba 2 strategi urutan, pilih yang memakai papan paling sedikit lalu yield tertinggi
    var a = packPieces(pieces, stock.length, stock.width, kerf, rotate, "width");
    var b = packPieces(pieces, stock.length, stock.width, kerf, rotate, "length");
    var sa = analyzeLayout(a, stock.length, stock.width, kerf, settings);
    var sb = analyzeLayout(b, stock.length, stock.width, kerf, settings);
    var useB = b.boards.length < a.boards.length || (b.boards.length === a.boards.length && sb.partArea / (sb.boardArea || 1) > sa.partArea / (sa.boardArea || 1) + 0.0001 && b.unplaced.length <= a.unplaced.length);
    var layout = useB ? b : a;
    var stats = useB ? sb : sa;
    var used = layout.boards.length;
    var perBoardBdft = WW.Store.boardFeetOfPiece(stock.thickness, stock.width, stock.length);
    return {
      role: role, stock: stock, layout: layout, stats: stats, unplaced: layout.unplaced,
      boardsUsed: used, available: stock.quantity + reservedN, reserved: reservedN, shortage: Math.max(0, used - stock.quantity - reservedN),
      bdftUsed: stock.category === "sheet" ? 0 : used * perBoardBdft,
      bdftAvailable: stock.category === "sheet" ? 0 : WW.Store.boardFeet(stock) + reservedN * perBoardBdft
    };
  }

  function estimatePrice(groups, woodParts, hardware) {
    var wood = 0;
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      var unit = priceFor(g.stock);
      wood += g.stock.category === "sheet" ? unit * g.boardsUsed : unit * g.bdftUsed;
    }
    var milling = woodParts * MILLING_FEE_PER_PART;
    var hw = 0;
    for (var h = 0; h < hardware.length; h++) hw += hardware[h].price;
    return { wood: wood, milling: milling, kit: wood + milling, hardware: hw };
  }

  /* =========================================================
     5. MEMBUAT & MEREVISI DESAIN
     ========================================================= */
  function clampParams(type, params) {
    var tpl = TEMPLATES[type];
    var out = {};
    for (var k in tpl.defaults) {
      var v = params && params[k] !== undefined && params[k] !== null && !isNaN(params[k]) ? Number(params[k]) : tpl.defaults[k];
      var lim = tpl.limits[k];
      if (lim) v = Math.min(lim[1], Math.max(lim[0], v));
      out[k] = Math.round(v);
    }
    return out;
  }

  function createDesign(type, params, stockId, opts) {
    var options = opts || {};
    var stock = WW.Store.getStock(stockId);
    var p = clampParams(type, params);
    // Tebal part utama tidak boleh melebihi stok (kecuali kaki laminasi)
    if (stock) {
      if (stock.category === "sheet") p.T = Math.round(stock.thickness);
      else if (p.T > stock.thickness - 3) p.T = Math.max(12, Math.round(stock.thickness - (stock.thickness >= 30 ? 8 : 3)));
      if (type === "wallShelf") p.H = p.T;
    }
    var now = new Date().toISOString();
    return {
      id: options.id || WW.Store.uid("dsg"),
      type: type,
      name: options.name || (stock ? shortSpecies(stock.species) + " " : "") + TEMPLATES[type].label,
      params: p,
      stockId: stockId,
      offcutStockId: options.offcutStockId || null,
      revision: options.revision || 1,
      notes: options.notes || [],
      prompt: options.prompt || "",
      committed: false,
      reserved: options.reserved || null,       // { stockId: jumlahPapan } yang sudah dipotong dari stok
      offcutsLogged: !!options.offcutsLogged,
      createdAt: options.createdAt || now,
      updatedAt: now
    };
  }

  /* Revisi = desain baru dengan id sama, nomor revisi +1 */
  function reviseDesign(design, newParams, extra) {
    var merged = {};
    for (var k in design.params) merged[k] = design.params[k];
    for (var n in newParams) merged[n] = newParams[n];
    var e = extra || {};
    var next = createDesign(design.type, merged, e.stockId || design.stockId, {
      id: design.id, name: e.name || design.name, offcutStockId: e.offcutStockId !== undefined ? e.offcutStockId : design.offcutStockId,
      revision: (design.revision || 1) + 1, notes: (design.notes || []).concat(e.notes || []), prompt: design.prompt, createdAt: design.createdAt,
      reserved: design.reserved, offcutsLogged: design.offcutsLogged
    });
    if (design.kind) next.kind = design.kind;
    // Jika user secara eksplisit minta tebal tertentu, hormati (dalam batas stok)
    if (newParams.T !== undefined) {
      var st = WW.Store.getStock(next.stockId);
      var maxT = st ? (st.category === "sheet" ? st.thickness : st.thickness - 3) : 999;
      next.params.T = Math.round(Math.min(newParams.T, maxT));
      if (next.type === "wallShelf") next.params.H = next.params.T;
    }
    return next;
  }

  /* Simpan sebagai desain aktif + riwayat build */
  function commitDesign(design) {
    var result = compute(design);
    WW.Store.saveDesign(design);
    WW.Store.saveBuild(buildSummary(design, result));
    return result;
  }

  function buildSummary(design, r) {
    var badge = "AI Draft";
    if (r.offcutStock && design.type === "wallShelf") badge = "Offcut Build";
    else if (r.stock && r.stock.category === "offcut") badge = "Offcut Build";
    else if (r.stock && r.stock.category === "sheet") badge = "Sheet Nest";
    else if (r.inStock) badge = "In Stock";
    if (!r.inStock) badge = "Short Stock";
    var usage = r.stock && r.stock.category === "sheet"
      ? r.totals.sheetsUsed + " sheets " + Math.round(r.stock.thickness) + "mm " + shortSpecies(r.stock.species)
      : WW.UI.num(r.totals.bdftUsed, 1) + " bd ft " + (r.stock ? WW.Store.quarterLabel(r.stock.thickness) + " " + shortSpecies(r.stock.species) : "");
    return {
      id: design.id, name: design.name, type: design.type, revision: design.revision,
      usage: usage, yield: r.yield.net, partsYield: r.yield.parts, parts: r.woodPartCount, boards: r.totals.boardsUsed,
      bdftUsed: r.totals.bdftUsed, sheetsUsed: r.totals.sheetsUsed, species: r.stock ? r.stock.species : "",
      badge: badge, inStock: r.inStock, design: design, updatedAt: new Date().toISOString()
    };
  }

  /* =========================================================
     6. OPTIMASI — coba alternatif stok & sedikit variasi ukuran
     ========================================================= */
  function score(r) {
    // Prioritas: semua part muat & stok cukup → papan sedikit → yield tinggi
    var penalty = (r.inStock ? 0 : 1000) + r.totals.unplaced.length * 500;
    return penalty + r.totals.boardsUsed * 10 - r.yield.parts / 10;
  }

  function optimize(design, options) {
    var opts = options || {};
    var base = compute(design);
    var best = { design: design, result: base, label: "Current layout" };
    var tried = [];

    // (a) Variasi kedalaman / lebar ±6% (step 10 mm) agar strip pas lebar papan
    if (opts.allowResize !== false) {
      var W = design.params.W;
      for (var d = -6; d <= 6; d += 1) {
        if (d === 0) continue;
        var newW = Math.round(W * (1 + d / 100) / 10) * 10;
        if (newW === W) continue;
        var cand = reviseDesign(design, { W: newW });
        cand.revision = design.revision;
        var r = compute(cand);
        tried.push({ label: "Depth " + newW + " mm", result: r });
        if (score(r) < score(best.result) - 0.05) best = { design: cand, result: r, label: "Adjust depth to " + newW + " mm" };
      }
    }
    // (b) Stok alternatif dengan kategori sama
    if (opts.allowStockSwap !== false && base.stock) {
      var all = WW.Store.listStock();
      for (var i = 0; i < all.length; i++) {
        var s = all[i];
        if (s.id === design.stockId || s.category !== base.stock.category || s.quantity <= 0) continue;
        if (opts.sameSpecies && s.species !== base.stock.species) continue;
        var alt = createDesign(design.type, design.params, s.id, { id: design.id, name: design.name, offcutStockId: design.offcutStockId, revision: design.revision, notes: design.notes, reserved: design.reserved, offcutsLogged: design.offcutsLogged });
        var ra = compute(alt);
        tried.push({ label: "Use " + s.species + " " + WW.Store.quarterLabel(s.thickness), result: ra });
        if (score(ra) < score(best.result) - 0.05) best = { design: alt, result: ra, label: "Switch to " + s.species + " (" + WW.Store.quarterLabel(s.thickness) + ")" };
      }
    }
    return { base: base, best: best, improved: best.design !== design, tried: tried.length };
  }

  /* =========================================================
     7. PILIH STOK TERBAIK UNTUK SEBUAH TEMPLATE
     ========================================================= */
  function pickStock(type, opts) {
    var o = opts || {};
    var tpl = TEMPLATES[type];
    var list = WW.Store.listStock();
    var candidates = [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (s.quantity <= 0) continue;
      if (o.speciesWord && s.species.toLowerCase().indexOf(o.speciesWord) === -1) continue;
      if (o.category && s.category !== o.category) continue;
      candidates.push(s);
    }
    if (!candidates.length) return null;
    var prefer = o.category || tpl.prefer;
    var best = null, bestScore = -1e9;
    for (var c = 0; c < candidates.length; c++) {
      var st = candidates[c];
      var sc = 0;
      if (st.category === prefer) sc += 50;
      if (prefer === "offcut" && st.category === "hardwood") sc += 20; // fallback wajar
      if (st.moisture <= 10) sc += 15; else sc -= 15;
      if (st.category !== "sheet") {
        sc += Math.min(30, WW.Store.boardFeet(st) / 5);
        if (type === "trestleTable" || type === "legTable") sc += st.thickness >= 40 ? 25 : 0;
      } else {
        sc += Math.min(20, st.quantity * 2) + (st.thickness >= 18 ? 10 : 0);
      }
      if (sc > bestScore) { bestScore = sc; best = st; }
    }
    return best;
  }

  function findOffcutStock(speciesWord) {
    var list = WW.Store.listStock();
    var best = null;
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (s.category !== "offcut" || s.quantity <= 0) continue;
      if (speciesWord && s.species.toLowerCase().indexOf(speciesWord) === -1) continue;
      if (!best || WW.Store.boardFeet(s) > WW.Store.boardFeet(best)) best = s;
    }
    return best;
  }

  /* =========================================================
     8. PAKAI STOK (Reserve) + catat offcut ke Offcut Bin
     ========================================================= */
  function reserveStock(design) {
    var r = compute(design);
    if (!r.inStock) return { ok: false, error: "Not enough stock to reserve this build." };
    var settings = WW.Store.getSettings();
    var logged = 0;
    var reserved = design.reserved || {};
    var nextReserved = {};
    // Kurangi stok hanya sebesar selisih dari reservasi sebelumnya (revisi tidak memotong dua kali)
    for (var g = 0; g < r.groups.length; g++) {
      var gr = r.groups[g];
      var already = reserved[gr.stock.id] || 0;
      var extra = gr.boardsUsed - already;
      WW.Store.updateStock(gr.stock.id, { quantity: gr.stock.quantity - extra });
      nextReserved[gr.stock.id] = gr.boardsUsed;
    }
    // Stok yang tidak dipakai lagi (misal setelah ganti material) dikembalikan
    for (var sid in reserved) {
      if (nextReserved[sid] === undefined) {
        var back = WW.Store.getStock(sid);
        if (back) WW.Store.updateStock(sid, { quantity: back.quantity + reserved[sid] });
      }
    }
    design.reserved = nextReserved;
    if (settings.autoLogOffcuts && !design.offcutsLogged) {
      design.offcutsLogged = true;
      // Kelompokkan offcut dengan ukuran sama (dibulatkan 10 mm)
      var map = {};
      for (var i = 0; i < r.totals.offcuts.length; i++) {
        var oc = r.totals.offcuts[i];
        if (oc.w < settings.minOffcutWidth || oc.l < settings.minOffcutLength) continue;
        var l = Math.floor(oc.l / 10) * 10, w = Math.floor(oc.w / 10) * 10;
        var key = oc.species + "|" + oc.t + "|" + l + "|" + w;
        if (!map[key]) map[key] = { species: oc.species, t: oc.t, l: l, w: w, qty: 0, srcId: oc.stockId };
        map[key].qty++;
      }
      for (var k in map) {
        var m = map[k];
        var src = WW.Store.getStock(m.srcId);
        WW.Store.addStock({
          species: m.species, category: "offcut", grade: "Offcut Bin", cut: "",
          thickness: m.t, length: m.l, width: m.w, quantity: m.qty, moisture: src ? src.moisture : 8,
          notes: "Logged from " + design.name + " (rev " + design.revision + ")"
        });
        logged += m.qty;
      }
    }
    design.committed = true;
    WW.Store.saveDesign(design);
    WW.Store.saveBuild(buildSummary(design, compute(design)));
    return { ok: true, offcutsLogged: logged, result: r };
  }

  /* =========================================================
     9. BUILD DEMO (dihitung sungguhan dari stok demo)
     ========================================================= */
  function seedDemoBuilds() {
    var walnutOff = findOffcutStock("walnut");
    var demo = [
      { type: "wallShelf", params: { L: 580, W: 220, N: 2 }, stock: walnutOff ? walnutOff.id : null, name: "Walnut Wall Shelves", prompt: "Walnut shelves from offcuts" },
      { type: "cabinet", params: { L: 900, W: 500, H: 880 }, stock: "stk_demo_3", name: "Baltic Birch Shop Cabinet", prompt: "Baltic birch shop cabinet (18mm)" },
      { type: "trestleTable", params: { L: 2100, W: 950, H: 750, T: 42 }, stock: "stk_demo_1", name: "White Oak Trestle Table", offcut: walnutOff ? walnutOff.id : null, prompt: "6-seat white oak trestle table (8/4)" }
    ];
    var last = null;
    for (var i = 0; i < demo.length; i++) {
      var d = demo[i];
      if (!d.stock) continue;
      var des = createDesign(d.type, d.params, d.stock, { name: d.name, offcutStockId: d.offcut || null, prompt: d.prompt });
      des.revision = i === 2 ? 2 : 1;
      commitDesign(des);
      last = des;
    }
    if (last) WW.Store.saveDesign(last);
  }

  /* =========================================================
     10. EXPORT CUT SHEET (CSV)
     ========================================================= */
  function csvCell(v) {
    var s = String(v === undefined || v === null ? "" : v);
    if (s.indexOf(",") >= 0 || s.indexOf('"') >= 0 || s.indexOf("\n") >= 0) s = '"' + s.split('"').join('""') + '"';
    return s;
  }
  function toCSV(r) {
    var d = r.design, rows = [];
    rows.push(["Wood Wise Cut Sheet"]);
    rows.push(["Furniture", d.name]);
    rows.push(["Revision", "v1." + d.revision]);
    rows.push(["Overall size (mm)", d.params.L + " x " + d.params.W + " x " + d.params.H]);
    rows.push(["Primary material", r.stock ? r.stock.species + " " + WW.Store.gradeLine(r.stock) : "n/a"]);
    if (r.offcutStock) rows.push(["Offcut material", r.offcutStock.species + " " + WW.Store.gradeLine(r.offcutStock)]);
    rows.push(["Blade kerf (mm)", r.kerf]);
    rows.push([]);
    rows.push(["CUT LIST"]);
    rows.push(["Part", "Qty", "Length (mm)", "Width (mm)", "Thickness (mm)", "Source", "Notes"]);
    for (var i = 0; i < r.parts.length; i++) {
      var p = r.parts[i];
      rows.push([p.name, p.cutQty, p.l, p.w, p.layers > 1 ? Math.round(p.t / p.layers) + " (x" + p.layers + " lam.)" : p.t, p.source === "offcut" && p.usesOffcut ? "Offcut Bin" : "Primary stock", p.note]);
    }
    rows.push([]);
    rows.push(["CUTTING PLAN"]);
    rows.push(["Material", "Board #", "Part", "X (mm)", "Y (mm)", "Length", "Width", "Rotated"]);
    for (var g = 0; g < r.groups.length; g++) {
      var gr = r.groups[g];
      for (var b = 0; b < gr.layout.boards.length; b++) {
        var board = gr.layout.boards[b];
        for (var rr = 0; rr < board.rows.length; rr++) {
          for (var it = 0; it < board.rows[rr].items.length; it++) {
            var item = board.rows[rr].items[it];
            rows.push([gr.stock.species, b + 1, item.name, Math.round(item.x), Math.round(item.y), item.l, item.w, item.rotated ? "yes" : "no"]);
          }
        }
      }
    }
    rows.push([]);
    rows.push(["ESTIMATED OFFCUTS"]);
    rows.push(["Species", "Board #", "Length (mm)", "Width (mm)", "Thickness (mm)"]);
    for (var o = 0; o < r.totals.offcuts.length; o++) {
      var oc = r.totals.offcuts[o];
      rows.push([oc.species, oc.board, oc.l, oc.w, oc.t]);
    }
    rows.push([]);
    rows.push(["MATERIAL UTILIZATION"]);
    rows.push(["Boards / sheets used", r.totals.boardsUsed]);
    rows.push(["Board feet consumed", r.totals.bdftUsed.toFixed(1)]);
    rows.push(["Finished parts (%)", r.yield.parts.toFixed(1)]);
    rows.push(["Saved offcuts (%)", r.yield.offcuts.toFixed(1)]);
    rows.push(["Kerf & trim (%)", r.yield.kerf.toFixed(1)]);
    rows.push(["Net yield (%)", r.yield.net.toFixed(1)]);
    var out = [];
    for (var x = 0; x < rows.length; x++) {
      var line = [];
      for (var y = 0; y < rows[x].length; y++) line.push(csvCell(rows[x][y]));
      out.push(line.join(","));
    }
    return out.join("\r\n");
  }

  /* Preset build (dipakai Dashboard & AI Studio) */
  var PRESETS = [
    {
      title: "6-Seat Oak Dining Table", type: "trestleTable", params: { L: 2100, W: 950, H: 750 },
      match: { speciesWord: "oak", category: "hardwood", thickness: 50 },
      desc: "Classic trestle base with an edge-glued 8/4 White Oak top and wedged through-tenon stretcher.",
      prompt: "Design a 6-seat white oak trestle dining table 2100 x 950 x 750 mm using my 8/4 kiln-dried stock, maximizing yield and saving usable offcuts",
      short: "White oak trestle table (8/4)"
    },
    {
      title: "Birch Shop Cabinet", type: "cabinet", params: { L: 900, W: 500, H: 880 },
      match: { speciesWord: "birch", category: "sheet", thickness: 18 },
      desc: "Carcass, adjustable shelf and full-overlay doors nested from 18 mm Baltic Birch sheets.",
      prompt: "Baltic birch shop cabinet 900 x 500 x 880 mm from my 18mm sheets",
      short: "Baltic birch shop cabinet (18mm)"
    },
    {
      title: "Walnut Wall Shelves", type: "wallShelf", params: { L: 580, W: 220, N: 2 },
      match: { speciesWord: "walnut", category: "offcut" },
      desc: "Pair of floating shelves on hidden French cleats, sized to use up 6/4 Black Walnut pieces from your offcut rack.",
      prompt: "Build 2 walnut wall shelves from offcuts, 220 mm deep",
      short: "Walnut shelves from offcuts"
    }
  ];

  /* Cari stok yang cocok untuk preset (null jika tidak ada) */
  function stockForPreset(preset) {
    var list = WW.Store.listStock();
    var best = null;
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (s.quantity <= 0 || s.category !== preset.match.category) continue;
      if (s.species.toLowerCase().indexOf(preset.match.speciesWord) === -1) continue;
      if (!best) { best = s; continue; }
      if (preset.match.thickness && Math.abs(s.thickness - preset.match.thickness) < Math.abs(best.thickness - preset.match.thickness)) best = s;
    }
    if (!best) best = pickStock(preset.type, { category: preset.match.category });
    return best;
  }

  WW.Planner = {
    TEMPLATES: TEMPLATES, PRESETS: PRESETS, stockForPreset: stockForPreset, compute: compute, createDesign: createDesign, reviseDesign: reviseDesign,
    commitDesign: commitDesign, optimize: optimize, pickStock: pickStock, findOffcutStock: findOffcutStock,
    reserveStock: reserveStock, seedDemoBuilds: seedDemoBuilds, toCSV: toCSV, shortSpecies: shortSpecies,
    clampParams: clampParams, priceFor: priceFor, buildSummary: buildSummary
  };
})();
