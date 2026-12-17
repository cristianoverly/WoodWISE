/* =========================================================
   ui.js — Komponen UI yang dipakai ulang di semua halaman:
   ikon SVG, navbar & footer, toast, modal, confirm dialog,
   helper form, dan format angka.
   ========================================================= */
window.WW = window.WW || {};

(function () {
  "use strict";

  /* ---------- 1. IKON (SVG inline, gaya garis) ---------- */
  var ICONS = {
    logo: '<path d="M5 19 15 9"/><path d="m14 5 5 5-3 3-5-5z"/><path d="M4 20l2-5 3 3z"/>',
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-6h4v6"/>',
    leaf: '<path d="M11 20A7 7 0 0 1 4 13c0-6 6-9 16-10-1 10-4 16-9 17Z"/><path d="M4 21c4-6 8-9 12-11"/>',
    chat: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/><path d="M7 9h6M7 12h9"/>',
    scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="m12 7 5 3v5l-5 3-5-3v-5z"/><path d="M7 10l5 3 5-3M12 13v5"/>',
    archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9"/><path d="M10 13h4"/>',
    truck: '<path d="M3 6h11v10H3z"/><path d="M14 9h4l3 3v4h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
    checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
    sparkles: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7z"/>',
    trees: '<path d="M8 3 3 11h3l-3 5h10l-3-5h3z"/><path d="M8 16v5"/><path d="M16 7l-2.5 4h2l-2.5 4h6l-2.5-4h2z"/><path d="M16 15v6"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
    pencil: '<path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="m14 7 3 3"/>',
    recycle: '<path d="M7 19H4.5a1.5 1.5 0 0 1-1.3-2.3L5.5 13"/><path d="M11 19h8.5a1.5 1.5 0 0 0 1.3-2.3L19 14"/><path d="m14 16-3 3 3 3"/><path d="M8.3 8.4 10.7 4.3a1.5 1.5 0 0 1 2.6 0l2 3.5"/><path d="m9.5 12-1.2-3.6L4.7 9.6"/><path d="m18.5 9.9-3.4-2.2 1.1-3.5"/>',
    flag: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.9M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 4.4-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
    arrowLeft: '<path d="M19 12H5"/><path d="m11 6-6 6 6 6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 8.1 20 20M8.1 15.9 20 4"/>',
    rotate: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/>',
    logout: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4"/><path d="M10 17l-5-5 5-5"/><path d="M5 12h11"/>',
    trash: '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.5"/>',
    mapPin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    shield: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z"/><path d="m9 12 2 2 4-4"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    send: '<path d="M4 12 20 4l-6 16-3-7z"/><path d="m11 13 9-9"/>',
    download: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    cube: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
    expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    compass: '<circle cx="12" cy="5" r="2"/><path d="m11 7-6 14M13 7l6 14M7 16h10"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
    bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 14v1M15 14v1"/><circle cx="12" cy="3.5" r="1"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
    package: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5"/><path d="m8 5.2 8 4.6"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/>',
    printer: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
    ruler: '<path d="m3 17 14-14 4 4L7 21z"/><path d="m7 13 2 2M10 10l2 2M13 7l2 2"/>'
  };

  function icon(name, cls) {
    var body = ICONS[name] || ICONS.info;
    return '<svg class="' + (cls || "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + "</svg>";
  }

  /* ---------- 2. FORMAT & KEAMANAN TEKS ---------- */
  function escapeHtml(value) {
    return String(value === undefined || value === null ? "" : value)
      .split("&").join("&amp;")
      .split("<").join("&lt;")
      .split(">").join("&gt;")
      .split('"').join("&quot;")
      .split("'").join("&#39;");
  }
  function num(value, decimals) {
    var d = decimals === undefined ? 1 : decimals;
    return Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  /* Format Rupiah tanpa desimal, contoh 1250000 → "Rp 1.250.000" */
  function money(value) {
    return "Rp " + Math.round(Number(value || 0)).toLocaleString("id-ID");
  }
  function pct(value, decimals) { return num(value, decimals === undefined ? 1 : decimals) + "%"; }
  function timeAgo(iso) {
    var diff = (Date.now() - new Date(iso).getTime()) / 1000;
    if (diff < 60) return "just now";
    if (diff < 3600) return Math.floor(diff / 60) + " min ago";
    if (diff < 86400) return Math.floor(diff / 3600) + " h ago";
    return Math.floor(diff / 86400) + " d ago";
  }
  function initials(name) {
    var parts = String(name || "?").trim().split(" ");
    var a = parts[0] ? parts[0].charAt(0) : "?";
    var b = parts.length > 1 ? parts[parts.length - 1].charAt(0) : "";
    return (a + b).toUpperCase();
  }

  /* ---------- 3. NAVBAR & FOOTER ---------- */
  var NAV = [
    { key: "main-menu", href: "main-menu.html", label: "Main Menu", icon: "home" },
    { key: "mission-vision", href: "mission-vision.html", label: "Mission & Vision", icon: "leaf" },
    { key: "ai-studio", href: "ai-studio.html", label: "AI Studio & Data", icon: "chat" },
    { key: "cutting-optimizer", href: "cutting-optimizer.html", label: "3D Cutting Optimizer", icon: "scan" },
    { key: "build-history", href: "build-history.html", label: "Build History", icon: "grid" },
    { key: "wood-stock", href: "wood-stock.html", label: "Wood Stock", icon: "archive" },
    { key: "shipping-payment", href: "shipping-payment.html", label: "Shipping & Payment", icon: "truck" }
  ];

  function readyBoardFeet() {
    var list = WW.Store.listStock();
    var total = 0;
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (it.category !== "sheet" && it.moisture <= 10) total += WW.Store.boardFeet(it);
    }
    return total;
  }

  function renderNavbar(activeKey) {
    var host = document.getElementById("app-nav");
    if (!host) return;
    var user = WW.Auth.currentUser();
    var links = "";
    for (var i = 0; i < NAV.length; i++) {
      var n = NAV[i];
      links += '<a href="' + n.href + '" class="' + (n.key === activeKey ? "active" : "") + '"' +
        (n.key === activeKey ? ' aria-current="page"' : "") + ">" + icon(n.icon) + "<span>" + n.label + "</span></a>";
    }
    // Di mobile, menu juga berisi Account & Logout
    links += '<a href="account.html" class="nav-mobile-only ' + (activeKey === "account" ? "active" : "") + '">' + icon("user") + "<span>Account</span></a>";

    var stats = WW.Store.stockStats();
    var ready = readyBoardFeet();
    var pill;
    if (stats.items === 0) {
      pill = '<a href="wood-stock.html" class="stock-pill empty" title="No lumber logged yet">' + icon("alert") + '<span class="lbl">No stock logged</span></a>';
    } else {
      pill = '<a href="wood-stock.html" class="stock-pill" title="Hardwood + offcuts at ≤10% moisture, ready to mill. Sheet goods: ' + stats.sheetCount + '">' +
        icon("checkCircle") + '<span>' + num(ready, 1) + '</span><span class="lbl">&nbsp;bd ft ready</span></a>';
    }

    var avatar = user && user.avatar ? '<img src="' + user.avatar + '" alt="">' : escapeHtml(initials(user ? user.name : "?"));

    host.outerHTML =
      '<header class="navbar"><div class="container">' +
      '<a href="main-menu.html" class="brand"><span class="brand-mark">' + icon("logo") + '</span><span class="brand-name">Wood Wise</span></a>' +
      '<button class="nav-toggle" id="navToggle" aria-label="Open menu" aria-expanded="false">' + icon("menu") + "</button>" +
      '<nav class="nav-links" id="navLinks" aria-label="Main navigation">' + links + "</nav>" +
      '<div class="nav-right">' + pill +
      '<a href="account.html" class="avatar-btn ' + (activeKey === "account" ? "active" : "") + '" title="Account: ' + escapeHtml(user ? user.name : "") + '">' + avatar + "</a>" +
      "</div></div></header>";

    var toggle = document.getElementById("navToggle");
    var navLinks = document.getElementById("navLinks");
    toggle.addEventListener("click", function () {
      var open = navLinks.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    // Sembunyikan link "Account" di desktop (sudah ada avatar)
    var style = document.createElement("style");
    style.textContent = "@media (min-width:1241px){.nav-mobile-only{display:none!important}}";
    document.head.appendChild(style);
  }

  function renderFooter() {
    var host = document.getElementById("app-footer");
    if (!host) return;
    var kerf = WW.Store.getSettings().kerf;
    var links = "";
    var order = ["main-menu", "ai-studio", "cutting-optimizer", "wood-stock", "shipping-payment", "mission-vision"];
    for (var i = 0; i < order.length; i++) {
      for (var j = 0; j < NAV.length; j++) {
        if (NAV[j].key === order[i]) links += '<a href="' + NAV[j].href + '">' + NAV[j].label + "</a>";
      }
    }
    host.outerHTML =
      '<footer class="footer"><div class="container">' +
      '<div class="foot-brand">' + icon("logo") + "<span>Wood Wise · AI-Powered Industrial Woodwork &amp; Cut Optimization</span></div>" +
      "<nav>" + links + "</nav>" +
      '<span class="kerf">Kerf ' + num(kerf, 1) + " mm</span>" +
      "</div></footer>";
  }

  /* Dipanggil setelah stok berubah, agar pill navbar ikut ter-update */
  function refreshNavbar(activeKey) {
    var header = document.querySelector(".navbar");
    if (!header) return;
    var holder = document.createElement("div");
    holder.id = "app-nav";
    header.parentNode.replaceChild(holder, header);
    renderNavbar(activeKey || document.body.getAttribute("data-page"));
  }

  /* ---------- 4. TOAST (notifikasi kecil) ---------- */
  function toast(message, type) {
    var kind = type || "success";
    var wrap = document.querySelector(".toast-wrap");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "toast-wrap";
      wrap.setAttribute("role", "status");
      wrap.setAttribute("aria-live", "polite");
      document.body.appendChild(wrap);
    }
    var iconName = kind === "error" ? "alert" : (kind === "info" ? "info" : "checkCircle");
    var el = document.createElement("div");
    el.className = "toast " + kind;
    el.innerHTML = icon(iconName) + "<div>" + escapeHtml(message) + "</div>";
    wrap.appendChild(el);
    setTimeout(function () {
      el.classList.add("hide");
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 300);
    }, kind === "error" ? 5200 : 3600);
  }

  /* ---------- 5. MODAL & CONFIRM ---------- */
  /* options: { title, body(html), size: "sm"|"lg", actions: [{label, className, onClick(close, modalEl)}], onOpen(modalEl), dismissible } */
  function modal(options) {
    var backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    var actionsHtml = "";
    var actions = options.actions || [];
    for (var i = 0; i < actions.length; i++) {
      actionsHtml += '<button type="button" class="btn ' + (actions[i].className || "btn-outline") + '" data-action="' + i + '">' + actions[i].label + "</button>";
    }
    backdrop.innerHTML =
      '<div class="modal ' + (options.size || "") + '" role="dialog" aria-modal="true" aria-label="' + escapeHtml(options.title || "Dialog") + '">' +
      '<div class="modal-head"><h3>' + (options.title || "") + "</h3>" +
      (options.dismissible === false ? "" : '<button type="button" class="btn btn-ghost btn-icon" data-close aria-label="Close">' + icon("x") + "</button>") +
      "</div>" +
      '<div class="modal-body">' + (options.body || "") + "</div>" +
      (actionsHtml ? '<div class="modal-foot">' + actionsHtml + "</div>" : "") +
      "</div>";
    document.body.appendChild(backdrop);
    document.body.style.overflow = "hidden";

    var modalEl = backdrop.querySelector(".modal");
    function close() {
      document.removeEventListener("keydown", onKey);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      if (!document.querySelector(".modal-backdrop")) document.body.style.overflow = "";
      if (options.onClose) options.onClose();
    }
    function onKey(e) { if (e.key === "Escape" && options.dismissible !== false) close(); }
    document.addEventListener("keydown", onKey);

    backdrop.addEventListener("click", function (e) {
      if (e.target === backdrop && options.dismissible !== false) close();
      if (e.target.closest("[data-close]")) close();
      var btn = e.target.closest("[data-action]");
      if (btn) {
        var action = actions[Number(btn.getAttribute("data-action"))];
        if (action && action.onClick) action.onClick(close, modalEl, btn);
        else close();
      }
    });
    if (options.onOpen) options.onOpen(modalEl, close);
    var firstInput = modalEl.querySelector("input, select, textarea");
    if (firstInput) setTimeout(function () { firstInput.focus(); }, 50);
    return { el: modalEl, close: close };
  }

  /* Confirm dialog → mengembalikan Promise<boolean> */
  function confirm(options) {
    return new Promise(function (resolve) {
      var answered = false;
      modal({
        title: options.title || "Are you sure?",
        size: "sm",
        body: '<p class="soft">' + (options.message || "") + "</p>",
        onClose: function () { if (!answered) resolve(false); },
        actions: [
          { label: options.cancelText || "Cancel", className: "btn-outline", onClick: function (close) { answered = true; close(); resolve(false); } },
          { label: options.confirmText || "Confirm", className: options.danger ? "btn-danger" : "btn-primary", onClick: function (close) { answered = true; close(); resolve(true); } }
        ]
      });
    });
  }

  /* ---------- 6. HELPER FORM ---------- */
  /* Tampilkan error di bawah input. Struktur HTML:
     <input id="email"> <div class="error-text" data-error-for="email"></div> */
  function setFieldError(inputId, message) {
    var input = document.getElementById(inputId);
    var holder = document.querySelector('[data-error-for="' + inputId + '"]');
    if (input) {
      if (message) { input.classList.add("invalid"); input.setAttribute("aria-invalid", "true"); }
      else { input.classList.remove("invalid"); input.removeAttribute("aria-invalid"); }
    }
    if (holder) holder.textContent = message || "";
  }
  function clearErrors(scope) {
    var root = scope || document;
    var inputs = root.querySelectorAll(".invalid");
    for (var i = 0; i < inputs.length; i++) { inputs[i].classList.remove("invalid"); inputs[i].removeAttribute("aria-invalid"); }
    var errs = root.querySelectorAll(".error-text");
    for (var j = 0; j < errs.length; j++) errs[j].textContent = "";
  }
  /* Hapus pesan error saat user mulai mengetik ulang */
  function liveClear(scope) {
    var root = scope || document;
    root.addEventListener("input", function (e) {
      if (e.target.id) setFieldError(e.target.id, "");
    });
  }
  function setLoading(button, loading, text) {
    if (loading) {
      button.dataset.label = button.innerHTML;
      button.disabled = true;
      button.innerHTML = '<span class="spinner"></span>' + (text || "Working…");
    } else {
      button.disabled = false;
      if (button.dataset.label) button.innerHTML = button.dataset.label;
    }
  }
  function val(id) {
    var el = document.getElementById(id);
    return el ? String(el.value).trim() : "";
  }

  /* Download teks (untuk export CSV) */
  function downloadFile(filename, content, mime) {
    var blob = new Blob([content], { type: mime || "text/plain" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 200);
  }

  /* Empty state reusable */
  function emptyState(opts) {
    return '<div class="empty-state">' +
      '<div class="icon-circle">' + icon(opts.icon || "info") + "</div>" +
      "<h3>" + opts.title + "</h3>" +
      "<p>" + opts.text + "</p>" +
      (opts.actions ? '<div class="actions">' + opts.actions + "</div>" : "") +
      "</div>";
  }

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  WW.UI = {
    icon: icon, escapeHtml: escapeHtml, num: num, money: money, pct: pct, timeAgo: timeAgo, initials: initials,
    renderNavbar: renderNavbar, renderFooter: renderFooter, refreshNavbar: refreshNavbar,
    toast: toast, modal: modal, confirm: confirm,
    setFieldError: setFieldError, clearErrors: clearErrors, liveClear: liveClear, setLoading: setLoading, val: val,
    downloadFile: downloadFile, emptyState: emptyState, wait: wait
  };
})();
