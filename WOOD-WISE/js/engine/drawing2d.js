/* =========================================================
   drawing2d.js — Membuat gambar SVG:
   1. elevation(result) → gambar kerja tampak depan & samping
      lengkap dengan garis dimensi (gaya blueprint kertas).
   2. nesting(group)    → pola potong papan (board nesting).
   Semua gambar dibuat dari data "boxes" yang sama dengan 3D,
   jadi gambar 2D, 3D, dan cut list selalu konsisten.
   ========================================================= */
window.WW = window.WW || {};

(function () {
  "use strict";
  var esc = function (t) { return WW.UI.escapeHtml(t); };

  function dimLineH(x1, x2, y, label, color) {
    var c = color || "#5a4630";
    return '<g stroke="' + c + '" stroke-width="0.8" fill="none">' +
      '<line x1="' + x1 + '" y1="' + y + '" x2="' + x2 + '" y2="' + y + '"/>' +
      '<line x1="' + x1 + '" y1="' + (y - 5) + '" x2="' + x1 + '" y2="' + (y + 5) + '"/>' +
      '<line x1="' + x2 + '" y1="' + (y - 5) + '" x2="' + x2 + '" y2="' + (y + 5) + '"/>' +
      '<path d="M' + x1 + " " + y + " l6 -2.5 v5 z M" + x2 + " " + y + ' l-6 -2.5 v5 z" fill="' + c + '"/></g>' +
      '<rect x="' + ((x1 + x2) / 2 - 22) + '" y="' + (y - 8) + '" width="44" height="14" fill="#f7f2e8"/>' +
      '<text x="' + ((x1 + x2) / 2) + '" y="' + (y + 3.5) + '" text-anchor="middle" font-size="10" font-family="JetBrains Mono, monospace" fill="' + c + '">' + label + "</text>";
  }
  function dimLineV(x, y1, y2, label, color) {
    var c = color || "#5a4630";
    var my = (y1 + y2) / 2;
    return '<g stroke="' + c + '" stroke-width="0.8" fill="none">' +
      '<line x1="' + x + '" y1="' + y1 + '" x2="' + x + '" y2="' + y2 + '"/>' +
      '<line x1="' + (x - 5) + '" y1="' + y1 + '" x2="' + (x + 5) + '" y2="' + y1 + '"/>' +
      '<line x1="' + (x - 5) + '" y1="' + y2 + '" x2="' + (x + 5) + '" y2="' + y2 + '"/>' +
      '<path d="M' + x + " " + y1 + " l-2.5 6 h5 z M" + x + " " + y2 + ' l-2.5 -6 h5 z" fill="' + c + '"/></g>' +
      '<rect x="' + (x - 8) + '" y="' + (my - 20) + '" width="14" height="40" fill="#f7f2e8"/>' +
      '<text x="' + (x + 3.5) + '" y="' + my + '" text-anchor="middle" font-size="10" font-family="JetBrains Mono, monospace" fill="' + c + '" transform="rotate(-90 ' + (x + 3.5) + " " + my + ')">' + label + "</text>";
  }

  function niceScale(L) {
    var raw = L / 110;
    var options = [5, 10, 20, 25, 50];
    var best = options[0];
    for (var i = 0; i < options.length; i++) { if (Math.abs(options[i] - raw) < Math.abs(best - raw)) best = options[i]; }
    return best;
  }

  /* ---------- Gambar tampak depan & samping ---------- */
  function elevation(result, opts) {
    var o = opts || {};
    var d = result.design, p = d.params, boxes = result.boxes;
    var VW = 820, VH = 380;
    var min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      min[0] = Math.min(min[0], b.x); max[0] = Math.max(max[0], b.x + b.sx);
      min[1] = Math.min(min[1], b.y); max[1] = Math.max(max[1], b.y + b.sy);
      min[2] = Math.min(min[2], b.z); max[2] = Math.max(max[2], b.z + b.sz);
    }
    var sizeX = max[0] - min[0], sizeY = max[1] - min[1], sizeZ = max[2] - min[2];
    var s = Math.min(440 / sizeX, 200 / sizeZ, 250 / sizeY);
    var frontX = 60, sideX = 60 + sizeX * s + 70, baseY = 50 + sizeY * s;

    var svg = '<svg viewBox="0 0 ' + VW + " " + VH + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Front and side elevation of ' + esc(d.name) + '">';
    svg += '<defs><pattern id="ppr" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#e6dccb" stroke-width="0.6"/></pattern></defs>';
    svg += '<rect width="' + VW + '" height="' + VH + '" fill="#f7f2e8"/><rect width="' + VW + '" height="' + VH + '" fill="url(#ppr)"/>';
    svg += '<rect x="6" y="6" width="' + (VW - 12) + '" height="' + (VH - 12) + '" fill="none" stroke="#8b7a60" stroke-width="0.8"/>';

    // Tampak depan (x–y), gambar yang di belakang lebih dulu
    var front = boxes.slice().sort(function (a, b2) { return (b2.z + b2.sz) - (a.z + a.sz); });
    for (var f = 0; f < front.length; f++) {
      var fb = front[f];
      var fx = frontX + (fb.x - min[0]) * s, fy = baseY - (fb.y - min[1] + fb.sy) * s;
      svg += '<rect x="' + fx.toFixed(1) + '" y="' + fy.toFixed(1) + '" width="' + Math.max(0.6, fb.sx * s).toFixed(1) + '" height="' + Math.max(0.6, fb.sy * s).toFixed(1) + '" fill="' + (fb.offcut ? "#d9bfa6" : "#efe2c9") + '" stroke="#4d3b27" stroke-width="0.7"/>';
    }
    // Tampak samping (z–y)
    var side = boxes.slice().sort(function (a, b2) { return a.x - b2.x; });
    for (var sd = 0; sd < side.length; sd++) {
      var sb = side[sd];
      var sx = sideX + (sb.z - min[2]) * s, sy = baseY - (sb.y - min[1] + sb.sy) * s;
      svg += '<rect x="' + sx.toFixed(1) + '" y="' + sy.toFixed(1) + '" width="' + Math.max(0.6, sb.sz * s).toFixed(1) + '" height="' + Math.max(0.6, sb.sy * s).toFixed(1) + '" fill="' + (sb.offcut ? "#d9bfa6" : "#efe2c9") + '" stroke="#4d3b27" stroke-width="0.7"/>';
    }
    // Garis lantai
    svg += '<line x1="' + (frontX - 20) + '" y1="' + baseY + '" x2="' + (sideX + sizeZ * s + 20) + '" y2="' + baseY + '" stroke="#8b7a60" stroke-width="0.8" stroke-dasharray="6 4"/>';
    // Dimensi
    svg += dimLineH(frontX, frontX + sizeX * s, baseY + 22, Math.round(sizeX));
    svg += dimLineV(frontX - 26, baseY - sizeY * s, baseY, Math.round(sizeY));
    svg += dimLineH(sideX, sideX + sizeZ * s, baseY + 22, Math.round(sizeZ));
    // Label
    var title = esc(d.name.toUpperCase());
    svg += '<text x="' + frontX + '" y="' + (baseY + 50) + '" font-size="10" font-family="JetBrains Mono, monospace" fill="#4d3b27">FRONT ELEVATION | ' + title + "</text>";
    svg += '<text x="' + sideX + '" y="' + (baseY + 50) + '" font-size="10" font-family="JetBrains Mono, monospace" fill="#4d3b27">SIDE ELEVATION</text>';
    var scale = niceScale(sizeX);
    svg += '<g font-family="JetBrains Mono, monospace" font-size="8.5" fill="#4d3b27"><rect x="' + (VW - 186) + '" y="' + (VH - 52) + '" width="172" height="40" fill="#f2ebdd" stroke="#8b7a60" stroke-width="0.8"/>' +
      '<text x="' + (VW - 178) + '" y="' + (VH - 38) + '">WOOD WISE · DWG ' + esc(String(d.id).slice(-5).toUpperCase()) + "</text>" +
      '<text x="' + (VW - 178) + '" y="' + (VH - 26) + '">REV v1.' + d.revision + " · SCALE 1:" + scale + "</text>" +
      '<text x="' + (VW - 178) + '" y="' + (VH - 16) + '">UNITS mm · T ' + p.T + " mm</text></g>";
    svg += "</svg>";
    if (o.withScale) return { svg: svg, scale: scale };
    return svg;
  }

  /* ---------- Pola potong (nesting) satu kelompok material ---------- */
  var PART_COLORS = ["#2f6b43", "#a4521d", "#5d7f3a", "#c07a3a", "#3d5a6b", "#8a5a2b", "#6b8f5a", "#b5651d", "#4a6b55"];
  function nesting(group, maxBoards) {
    var st = group.stock;
    var L = st.length, Wd = st.width;
    var font = Math.max(26, L / 62);
    var html = "";
    var limit = maxBoards || group.layout.boards.length;
    for (var b = 0; b < group.layout.boards.length && b < limit; b++) {
      var board = group.layout.boards[b];
      var used = 0;
      var svg = '<svg viewBox="0 0 ' + L + " " + Wd + '" preserveAspectRatio="xMinYMin meet" xmlns="http://www.w3.org/2000/svg">';
      svg += '<defs><pattern id="hatch' + b + st.id + '" width="' + (font * 0.6) + '" height="' + (font * 0.6) + '" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="' + (font * 0.6) + '" stroke="#c98a55" stroke-width="' + (font * 0.12) + '"/></pattern></defs>';
      svg += '<rect width="' + L + '" height="' + Wd + '" fill="#d9cbb2"/>';
      for (var o = 0; o < board.offcuts.length; o++) {
        var oc = board.offcuts[o];
        svg += '<rect x="' + oc.x + '" y="' + oc.y + '" width="' + oc.l + '" height="' + oc.w + '" fill="#f6dcc7"/><rect x="' + oc.x + '" y="' + oc.y + '" width="' + oc.l + '" height="' + oc.w + '" fill="url(#hatch' + b + st.id + ')" opacity="0.45"/>';
      }
      for (var r = 0; r < board.rows.length; r++) {
        for (var i = 0; i < board.rows[r].items.length; i++) {
          var it = board.rows[r].items[i];
          used += it.l * it.w;
          var color = PART_COLORS[it.partIndex % PART_COLORS.length];
          svg += '<rect x="' + it.x + '" y="' + it.y + '" width="' + it.l + '" height="' + it.w + '" fill="' + color + '" stroke="#f7f2e8" stroke-width="' + (font * 0.08) + '"><title>' + esc(it.name) + " " + it.l + "×" + it.w + "</title></rect>";
          if (it.l > font * 5 && it.w > font * 1.25) {
            var size = Math.min(font, it.w * 0.55);
            svg += '<text x="' + (it.x + font * 0.4) + '" y="' + (it.y + it.w / 2 + size * 0.35) + '" font-size="' + size + '" fill="#fff" font-family="Schibsted Grotesk, sans-serif" font-weight="600">' + esc(it.name) + " · " + it.l + "×" + it.w + "</text>";
          }
        }
      }
      svg += "</svg>";
      var pctUsed = used / (L * Wd) * 100;
      html += '<div class="nest-board"><div class="cap"><span>' + esc(WW.Planner.shortSpecies(st.species)) + " · " + (st.category === "sheet" ? "Sheet" : "Board") + " " + (b + 1) + " (" + L + "×" + Wd + "×" + Math.round(st.thickness) + ")</span><span>" + pctUsed.toFixed(1) + "% used</span></div>" + svg + "</div>";
    }
    if (group.layout.boards.length > limit) {
      html += '<p class="muted" style="font-size:12px">+ ' + (group.layout.boards.length - limit) + " more boards — see Board Nesting view or export the cut sheet.</p>";
    }
    return html;
  }

  WW.Drawing2D = { elevation: elevation, nesting: nesting, PART_COLORS: PART_COLORS };
})();
