/* =========================================================
   renderer3d.js — Viewer 3D ringan tanpa library eksternal.

   Cara kerja singkat:
   1. Setiap part furniture adalah "box" (balok) dengan 8 titik sudut.
   2. Titik 3D diputar (yaw & pitch) lalu diproyeksikan ke layar 2D
      (proyeksi ortografis = gaya isometrik seperti gambar teknik).
   3. Sisi box yang menghadap kamera digambar dari yang terjauh ke
      terdekat (Painter's algorithm) dan diberi bayangan sesuai cahaya.
   4. Mouse/touch drag = memutar, scroll = zoom, klik = info part.

   Kenapa tidak Three.js? Agar project tetap jalan offline & tanpa
   build tool. Struktur data (boxes) sudah siap jika nanti ingin
   diganti Three.js — cukup buat BoxGeometry dari data yang sama.
   ========================================================= */
window.WW = window.WW || {};

(function () {
  "use strict";

  var WOOD = {
    oak: [212, 168, 116], walnut: [118, 76, 49], maple: [232, 206, 162], birch: [226, 200, 154],
    cherry: [188, 118, 82], teak: [176, 124, 72], mahogany: [150, 82, 58], pine: [230, 196, 140], ash: [222, 196, 152]
  };
  function woodColor(species) {
    var s = String(species || "").toLowerCase();
    for (var k in WOOD) { if (s.indexOf(k) >= 0) return WOOD[k]; }
    if (s.indexOf("jati") >= 0) return WOOD.teak;
    return WOOD.oak;
  }

  /* Normal & urutan sudut untuk 6 sisi balok */
  var FACES = [
    { n: [1, 0, 0], v: [1, 3, 7, 5] }, { n: [-1, 0, 0], v: [0, 4, 6, 2] },
    { n: [0, 1, 0], v: [2, 6, 7, 3] }, { n: [0, -1, 0], v: [0, 1, 5, 4] },
    { n: [0, 0, 1], v: [4, 5, 7, 6] }, { n: [0, 0, -1], v: [0, 2, 3, 1] }
  ];

  function create(canvas, options) {
    var opts = options || {};
    var state = {
      boxes: opts.boxes || [],
      yaw: opts.yaw !== undefined ? opts.yaw : -0.62,
      pitch: opts.pitch !== undefined ? opts.pitch : 0.5,
      zoom: 1,
      explode: opts.mode === "exploded" ? 1 : 0,
      explodeTarget: opts.mode === "exploded" ? 1 : 0,
      base: woodColor(opts.species),
      offcutColor: woodColor(opts.offcutSpecies || "walnut"),
      selected: -1,
      drawn: [] // daftar polygon terakhir (untuk deteksi klik)
    };
    var ctx = canvas.getContext("2d");
    var center = [0, 0, 0], extent = 1;

    function computeBounds() {
      var min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
      for (var i = 0; i < state.boxes.length; i++) {
        var b = state.boxes[i];
        min[0] = Math.min(min[0], b.x); max[0] = Math.max(max[0], b.x + b.sx);
        min[1] = Math.min(min[1], b.y); max[1] = Math.max(max[1], b.y + b.sy);
        min[2] = Math.min(min[2], b.z); max[2] = Math.max(max[2], b.z + b.sz);
      }
      if (!state.boxes.length) { min = [0, 0, 0]; max = [1, 1, 1]; }
      center = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
      extent = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) || 1;
      state.floorY = min[1];
      state.min = min; state.max = max;
    }

    /* Posisi box saat mode exploded: digeser menjauhi pusat */
    function offsetFor(b) {
      if (state.explode <= 0) return [0, 0, 0];
      var cx = b.x + b.sx / 2 - center[0], cy = b.y + b.sy / 2 - center[1], cz = b.z + b.sz / 2 - center[2];
      var k = 0.55 * state.explode;
      return [cx * k, cy * k * 1.4 + (cy > 0 ? extent * 0.05 * state.explode : 0), cz * k * 1.6];
    }

    function project(p, W, H, scale) {
      // geser ke pusat; z dibalik agar sisi depan (z kecil) menghadap kamera
      var x = p[0] - center[0], y = p[1] - center[1], z = -(p[2] - center[2]);
      var cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
      var x1 = x * cy - z * sy, z1 = x * sy + z * cy;
      var cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
      var y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
      return [state.ox + x1 * scale, state.oy - y2 * scale, z2];
    }

    /* Hitung skala & posisi agar model (bounding box) pas di kanvas */
    function fitView(W, H) {
      state.ox = 0; state.oy = 0;
      var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      for (var c = 0; c < 8; c++) {
        var p = [(c & 1) ? state.max[0] : state.min[0], (c & 2) ? state.max[1] : state.min[1], (c & 4) ? state.max[2] : state.min[2]];
        var s = project(p, W, H, 1);
        minX = Math.min(minX, s[0]); maxX = Math.max(maxX, s[0]);
        minY = Math.min(minY, s[1]); maxY = Math.max(maxY, s[1]);
      }
      var scale = Math.min(W * 0.84 / Math.max(1, maxX - minX), H * 0.8 / Math.max(1, maxY - minY));
      scale = scale * state.zoom * (1 - state.explode * 0.28);
      state.ox = W / 2 - (minX + maxX) / 2 * scale;
      state.oy = H / 2 - (minY + maxY) / 2 * scale;
      return scale;
    }
    function rotateNormal(n) {
      var x = n[0], y = n[1], z = -n[2];
      var cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
      var x1 = x * cy - z * sy, z1 = x * sy + z * cy;
      var cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
      return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
    }

    function render() {
      var dpr = window.devicePixelRatio || 1;
      var W = canvas.clientWidth, H = canvas.clientHeight;
      if (!W || !H) return;
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (!state.boxes.length) return;
      var scale = fitView(W, H);

      // Bayangan lantai
      var pad = extent * 0.08;
      var fl = [[state.min[0] - pad, state.floorY, state.min[2] - pad], [state.max[0] + pad, state.floorY, state.min[2] - pad],
        [state.max[0] + pad, state.floorY, state.max[2] + pad], [state.min[0] - pad, state.floorY, state.max[2] + pad]];
      ctx.beginPath();
      for (var f = 0; f < 4; f++) {
        var pf = project(fl[f], W, H, scale);
        if (f === 0) ctx.moveTo(pf[0], pf[1]); else ctx.lineTo(pf[0], pf[1]);
      }
      ctx.closePath();
      ctx.fillStyle = "rgba(90, 70, 40, 0.07)";
      ctx.fill();

      // Kumpulkan semua sisi yang terlihat
      var polys = [];
      var light = [-0.35, 0.8, 0.5];
      for (var i = 0; i < state.boxes.length; i++) {
        var b = state.boxes[i];
        var off = offsetFor(b);
        var x0 = b.x + off[0], y0 = b.y + off[1], z0 = b.z + off[2];
        var corners = [];
        for (var c = 0; c < 8; c++) {
          var px = x0 + ((c & 1) ? b.sx : 0);
          var py = y0 + ((c & 2) ? b.sy : 0);
          var pz = z0 + ((c & 4) ? b.sz : 0);
          corners.push({ w: [px, py, pz], s: project([px, py, pz], W, H, scale) });
        }
        for (var fi = 0; fi < 6; fi++) {
          var face = FACES[fi];
          var nr = rotateNormal(face.n);
          if (nr[2] <= 0.001) continue; // membelakangi kamera
          var pts = [], depth = 0;
          for (var v = 0; v < 4; v++) { var cs = corners[face.v[v]]; pts.push(cs); depth += cs.s[2]; }
          var shade = 0.58 + 0.42 * Math.max(0, nr[0] * light[0] + nr[1] * light[1] + nr[2] * light[2]);
          polys.push({ pts: pts, depth: depth / 4, shade: shade, box: i, face: fi });
        }
      }
      polys.sort(function (a, b2) { return a.depth - b2.depth; });

      for (var p = 0; p < polys.length; p++) {
        var poly = polys[p];
        var bx = state.boxes[poly.box];
        var col = bx.offcut ? state.offcutColor : state.base;
        var sel = poly.box === state.selected || (state.selected >= 0 && state.boxes[state.selected].part === bx.part);
        var r = col[0] * poly.shade, g = col[1] * poly.shade, bl = col[2] * poly.shade;
        if (sel) { r = r * 0.55 + 40 * 0.45; g = g * 0.55 + 110 * 0.45; bl = bl * 0.55 + 60 * 0.45; }
        ctx.beginPath();
        for (var k = 0; k < 4; k++) {
          if (k === 0) ctx.moveTo(poly.pts[k].s[0], poly.pts[k].s[1]); else ctx.lineTo(poly.pts[k].s[0], poly.pts[k].s[1]);
        }
        ctx.closePath();
        ctx.fillStyle = "rgb(" + Math.round(r) + "," + Math.round(g) + "," + Math.round(bl) + ")";
        ctx.fill();
        drawGrain(poly);
        ctx.strokeStyle = sel ? "rgba(22,58,34,0.8)" : "rgba(80,52,26,0.32)";
        ctx.lineWidth = sel ? 1.4 : 0.8;
        ctx.stroke();
      }
      state.drawn = polys;
    }

    /* Garis serat kayu tipis, searah sisi terpanjang */
    function drawGrain(poly) {
      var a = poly.pts[0].w, b = poly.pts[1].w, c = poly.pts[2].w;
      var lenAB = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
      var lenBC = Math.abs(b[0] - c[0]) + Math.abs(b[1] - c[1]) + Math.abs(b[2] - c[2]);
      var s = poly.pts;
      var p0 = s[0].s, p1 = s[1].s, p2 = s[2].s, p3 = s[3].s;
      var screenSize = Math.abs(p0[0] - p2[0]) + Math.abs(p0[1] - p2[1]);
      if (screenSize < 30) return;
      ctx.strokeStyle = "rgba(90,55,25,0.09)";
      ctx.lineWidth = 0.8;
      var lines = [0.18, 0.37, 0.55, 0.71, 0.86];
      for (var i = 0; i < lines.length; i++) {
        var t = lines[i];
        ctx.beginPath();
        if (lenAB >= lenBC) { // serat dari sisi 0-3 ke 1-2
          ctx.moveTo(p0[0] + (p3[0] - p0[0]) * t, p0[1] + (p3[1] - p0[1]) * t);
          ctx.lineTo(p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t);
        } else {
          ctx.moveTo(p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t);
          ctx.lineTo(p3[0] + (p2[0] - p3[0]) * t, p3[1] + (p2[1] - p3[1]) * t);
        }
        ctx.stroke();
      }
    }

    /* Cek titik (x,y) ada di dalam polygon (ray casting) */
    function pointInPoly(x, y, pts) {
      var inside = false;
      for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        var xi = pts[i].s[0], yi = pts[i].s[1], xj = pts[j].s[0], yj = pts[j].s[1];
        if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
      }
      return inside;
    }
    function pick(x, y) {
      for (var i = state.drawn.length - 1; i >= 0; i--) {
        if (pointInPoly(x, y, state.drawn[i].pts)) return state.drawn[i].box;
      }
      return -1;
    }

    /* ---------- Animasi exploded ---------- */
    var animId = null;
    function animate() {
      var diff = state.explodeTarget - state.explode;
      if (Math.abs(diff) < 0.01) { state.explode = state.explodeTarget; render(); animId = null; return; }
      state.explode += diff * 0.18;
      render();
      animId = requestAnimationFrame(animate);
    }

    /* ---------- Interaksi ---------- */
    var drag = null;
    function onDown(e) {
      drag = { x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch, moved: false };
      canvas.setPointerCapture(e.pointerId);
    }
    function onMove(e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) { drag.moved = true; canvas.classList.add("dragging"); }
      state.yaw = drag.yaw + dx * 0.008;
      state.pitch = Math.max(0.05, Math.min(1.45, drag.pitch + dy * 0.006));
      render();
    }
    function onUp(e) {
      canvas.classList.remove("dragging");
      if (drag && !drag.moved && opts.onPick) {
        var rect = canvas.getBoundingClientRect();
        var x = e.clientX - rect.left, y = e.clientY - rect.top;
        var idx = pick(x, y);
        state.selected = idx;
        render();
        opts.onPick(idx >= 0 ? state.boxes[idx] : null, x, y);
      }
      drag = null;
    }
    function onWheel(e) {
      e.preventDefault();
      state.zoom = Math.max(0.45, Math.min(3, state.zoom * (e.deltaY < 0 ? 1.1 : 0.9)));
      render();
    }
    if (opts.interactive !== false) {
      canvas.addEventListener("pointerdown", onDown);
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerup", onUp);
      canvas.addEventListener("pointercancel", function () { drag = null; canvas.classList.remove("dragging"); });
      canvas.addEventListener("wheel", onWheel, { passive: false });
    }
    var ro = null;
    if (window.ResizeObserver) { ro = new ResizeObserver(function () { render(); }); ro.observe(canvas); }

    computeBounds();
    render();

    return {
      render: render,
      setBoxes: function (boxes, species, offcutSpecies) {
        state.boxes = boxes || [];
        if (species) state.base = woodColor(species);
        if (offcutSpecies) state.offcutColor = woodColor(offcutSpecies);
        state.selected = -1;
        computeBounds(); render();
      },
      setMode: function (mode) {
        state.explodeTarget = mode === "exploded" ? 1 : 0;
        if (!animId) animId = requestAnimationFrame(animate);
      },
      reset: function () {
        state.yaw = opts.yaw !== undefined ? opts.yaw : -0.62;
        state.pitch = opts.pitch !== undefined ? opts.pitch : 0.5;
        state.zoom = 1; state.selected = -1; render();
      },
      clearSelection: function () { state.selected = -1; render(); },
      destroy: function () { if (ro) ro.disconnect(); }
    };
  }

  WW.Renderer3D = { create: create, woodColor: woodColor };
})();
