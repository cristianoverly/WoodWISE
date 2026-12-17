/* =========================================================
   shipping.js — Controller halaman Shipping & Payment.
   ⚠ Pembayaran adalah SIMULASI. Form kartu hanya menerima kartu
   uji 4242 4242 4242 4242 dan tidak menyimpan nomor kartu.
   ========================================================= */
window.WW = window.WW || {};
WW.Pages = WW.Pages || {};

(function () {
  "use strict";
  var UI = WW.UI, Store = WW.Store, Planner = WW.Planner;
  var esc = UI.escapeHtml;
  var DEMO_CARD = "4242424242424242";
  // Ongkos kirim & pajak diambil dari tabel harga admin (server). Di sini hanya teks tampilan.
  var DELIVERY = [
    { key: "freight", title: "Flatbed Freight", eta: "3–5 days", detail: "Moisture-sealed pallet", kit: true },
    { key: "pickup", title: "Workshop Pickup", eta: "Ready tomorrow", detail: "Mill Bay #2 dock", kit: true },
    { key: "parcel", title: "Hardware Parcel", eta: "2 days", detail: "Fasteners & finish only", kit: false }
  ];
  var TAX_RATE = 0;   // diisi dari server di init()
  var state = { delivery: "freight", pay: "card" };
  var result = null;
  // Kunci idempotensi: dibuat sekali per form. Klik "Pay" dua kali → server tetap membuat SATU order.
  var orderKey = Store.uid("ord");

  function deliveryOf(key) {
    for (var i = 0; i < DELIVERY.length; i++) if (DELIVERY[i].key === key) return DELIVERY[i];
    return DELIVERY[0];
  }

  /* ---------- Perhitungan total ---------- */
  function computeOrder() {
    var r = result, d = r.design, s = r.stock;
    var del = deliveryOf(state.delivery);
    var lines = [];
    if (del.kit) {
      var amount = s && s.category === "sheet" ? r.totals.sheetsUsed + " sheets " + Math.round(s.thickness) + "mm" : UI.num(r.totals.bdftUsed) + " bd ft " + (s ? (s.grade ? s.grade + " " : "") + Store.quarterLabel(s.thickness) : "");
      lines.push({ label: d.name + " Kit", sub: amount + " · " + r.woodPartCount + " CNC-milled parts", price: r.price.kit });
    }
    var hwNames = [];
    for (var h = 0; h < r.hardware.length; h++) hwNames.push(r.hardware[h].qty + "× " + r.hardware[h].name);
    lines.push({ label: "Hardware, Fasteners & Finish", sub: hwNames.join(" · "), price: r.price.hardware });
    var subtotal = 0;
    for (var l = 0; l < lines.length; l++) subtotal += lines[l].price;
    var tax = Math.round(subtotal * TAX_RATE);
    var total = subtotal + del.price + tax;
    return { lines: lines, delivery: del, subtotal: subtotal, tax: tax, total: total };
  }

  function renderDelivery() {
    var html = "";
    for (var i = 0; i < DELIVERY.length; i++) {
      var d = DELIVERY[i];
      var checked = state.delivery === d.key;
      html += '<label class="delivery-opt' + (checked ? " checked" : "") + '"><input type="radio" name="delivery" value="' + d.key + '"' + (checked ? " checked" : "") + '>' +
        '<span class="radio"></span><div class="t">' + d.title + '</div><div class="p">' + (d.price ? UI.money(d.price) : "Free") + " · " + d.eta + '</div><div class="d">' + d.detail + "</div></label>";
    }
    document.getElementById("deliveryOptions").innerHTML = html;
    var pickup = state.delivery === "pickup";
    var note = document.getElementById("pickupNote");
    note.classList.toggle("hidden", !pickup);
    note.textContent = "Workshop Pickup: collect at Mill Bay #2 dock. Street, city and postal code are optional (used for the invoice only).";
  }

  function renderSummary() {
    var o = computeOrder();
    var html = "";
    for (var i = 0; i < o.lines.length; i++) {
      html += '<div class="summary-line"><div><strong>' + esc(o.lines[i].label) + "</strong><small>" + esc(o.lines[i].sub) + '</small></div><span class="mono">' + UI.money(o.lines[i].price) + "</span></div>";
    }
    html += '<div style="border-top:1px solid var(--border);margin:8px 0 0;padding-top:6px">' +
      '<div class="summary-line"><span class="soft">' + esc(o.delivery.title) + " (" + esc(o.delivery.detail) + ')</span><span class="mono">' + UI.money(o.delivery.price) + "</span></div>" +
      '<div class="summary-line"><span class="soft">Estimated Tax' + (TAX_RATE ? " (" + (TAX_RATE * 100) + "%)" : " (trade account)") + '</span><span class="mono">' + UI.money(o.tax) + "</span></div></div>";
    if (!result.inStock && o.delivery.kit) html += '<div class="alert alert-warn mt-8" style="font-size:12.5px">' + UI.icon("alert") + "<div>Your stock doesn't fully cover this build — the mill will source the missing boards for this kit.</div></div>";
    document.getElementById("summaryLines").innerHTML = html;
    document.getElementById("totalAmt").textContent = UI.money(o.total);
    document.getElementById("payBtn").innerHTML = UI.icon("lock") + (state.pay === "card" ? "Pay " + UI.money(o.total) : "Place Net-30 order · " + UI.money(o.total));
    document.getElementById("insuredNote").innerHTML = UI.icon("shield") + "<div>" + (o.delivery.key === "freight" ? "Insured kiln-dried freight · moisture-sealed wrap guaranteed under 8% MC." : o.delivery.key === "pickup" ? "Kit is shrink-wrapped and held at the dock for 5 working days." : "Hardware ships separately; lumber is not included.") + "</div>";
  }

  function setPay(method) {
    state.pay = method;
    var chips = document.querySelectorAll("[data-pay]");
    for (var i = 0; i < chips.length; i++) {
      var on = chips[i].getAttribute("data-pay") === method;
      chips[i].classList.toggle("active", on);
      chips[i].setAttribute("aria-pressed", on ? "true" : "false");
    }
    document.getElementById("cardFields").classList.toggle("hidden", method !== "card");
    document.getElementById("netFields").classList.toggle("hidden", method !== "net30");
    document.getElementById("demoNotice").innerHTML = UI.icon("info") + "<div>" + (method === "card"
      ? "<strong>Demo payment — never enter a real card.</strong> This prototype only accepts the test card <span class='mono'>4242 4242 4242 4242</span>, any future expiry and any 3-digit CVC. Card numbers are not stored."
      : "<strong>Simulated trade invoice.</strong> A Net-30 order is recorded locally with your PO number; no invoice is actually sent.") + "</div>";
    UI.clearErrors(document.getElementById("checkoutForm"));
    renderSummary();
  }

  /* ---------- Format otomatis input kartu ---------- */
  function onlyDigits(text) {
    var out = "";
    for (var i = 0; i < text.length; i++) { var c = text.charAt(i); if (c >= "0" && c <= "9") out += c; }
    return out;
  }
  function formatCard(e) {
    var digits = onlyDigits(e.target.value).slice(0, 16);
    var groups = [];
    for (var i = 0; i < digits.length; i += 4) groups.push(digits.slice(i, i + 4));
    e.target.value = groups.join(" ");
  }
  function formatExp(e) {
    var digits = onlyDigits(e.target.value).slice(0, 4);
    e.target.value = digits.length > 2 ? digits.slice(0, 2) + " / " + digits.slice(2) : digits;
  }

  /* ---------- Validasi ---------- */
  function validate() {
    var form = document.getElementById("checkoutForm");
    UI.clearErrors(form);
    var ok = true;
    function err(id, msg) { UI.setFieldError(id, msg); ok = false; }
    var pickup = state.delivery === "pickup";
    if (UI.val("contactName").length < 2) err("contactName", "Enter the contact person's name.");
    if (UI.val("workshopName").length < 2) err("workshopName", "Enter the workshop or company name.");
    if (!pickup || UI.val("street")) { if (UI.val("street").length < 5) err("street", "Enter a full street address (number and street)."); }
    if (!pickup || UI.val("city")) { if (UI.val("city").length < 3) err("city", "Enter city and state, e.g. Portland, OR."); }
    var postal = UI.val("postal");
    if (!pickup || postal) {
      var digits = onlyDigits(postal);
      if (!postal) err("postal", "Enter the postal code.");
      else if (digits.length < 4 || digits.length > 10 || digits.length !== postal.split(" ").join("").split("-").join("").length) err("postal", "Postal code should be 4–10 digits.");
    }
    if (state.pay === "card") {
      var card = onlyDigits(UI.val("cardNumber"));
      if (!card) err("cardNumber", "Enter the demo card number.");
      else if (card !== DEMO_CARD) err("cardNumber", "This prototype only accepts the demo card 4242 4242 4242 4242. Never enter a real card.");
      var exp = onlyDigits(UI.val("cardExp"));
      if (exp.length !== 4) err("cardExp", "Use MM / YY format.");
      else {
        var mm = Number(exp.slice(0, 2)), yy = Number(exp.slice(2));
        var now = new Date(), curY = now.getFullYear() % 100, curM = now.getMonth() + 1;
        if (mm < 1 || mm > 12) err("cardExp", "Month must be 01–12.");
        else if (yy < curY || (yy === curY && mm < curM)) err("cardExp", "This expiry date is in the past.");
      }
      if (onlyDigits(UI.val("cardCvc")).length !== 3) err("cardCvc", "CVC must be 3 digits.");
    } else {
      if (UI.val("poNumber").length < 4) err("poNumber", "Enter your purchase order number (min. 4 characters).");
      if (!WW.Auth.isValidEmail(UI.val("billingEmail"))) err("billingEmail", "Enter a valid accounts payable email.");
    }
    if (!ok) {
      var bad = form.querySelector(".invalid");
      if (bad) bad.focus();
      UI.toast("Please fix the highlighted fields before paying.", "error");
    }
    return ok;
  }

  function submit(e) {
    e.preventDefault();
    if (!validate()) return;
    var o = computeOrder();
    UI.confirm({
      title: "Confirm demo order",
      message: "Place an order for <strong>" + esc(result.design.name) + "</strong> via <strong>" + esc(o.delivery.title) + "</strong> totalling <strong>" + UI.money(o.total) + "</strong>?<br><br>This is a simulation — no money is charged.",
      confirmText: state.pay === "card" ? "Pay " + UI.money(o.total) : "Place order"
    }).then(function (yes) {
      if (!yes) return;
      var btn = document.getElementById("payBtn");
      UI.setLoading(btn, true, "Processing demo payment…");
      // Nomor kartu TIDAK dikirim ke server — hanya 4 digit terakhir sebagai referensi
      var payload = {
        buildId: result.design.id,
        delivery: o.delivery.key,
        address: { contact: UI.val("contactName"), workshop: UI.val("workshopName"), street: UI.val("street"), city: UI.val("city"), postal: UI.val("postal") },
        payment: state.pay === "card" ? { method: "Demo card", ref: "•••• 4242" } : { method: "Net-30 Trade", ref: UI.val("poNumber") }
      };
      Store.placeOrder(payload, orderKey).then(function (order) {
        UI.setLoading(btn, false);
        document.getElementById("cardNumber").value = "";
        document.getElementById("cardCvc").value = "";
        orderKey = Store.uid("ord");   // order berikutnya memakai kunci baru
        showSuccess(order);
        renderOrders();
        if (order.total !== o.total) UI.toast("The total was updated to the latest workshop prices: " + UI.money(order.total) + ".", "info");
        else UI.toast("Order " + order.id + " confirmed (demo).", "success");
      }, function (err) {
        UI.setLoading(btn, false);
        UI.toast("Order not placed. " + err.message, "error");
      });
    });
  }

  function showSuccess(order) {
    document.getElementById("checkoutForm").classList.add("hidden");
    var host = document.getElementById("orderSuccess");
    host.className = "card card-pad fade-in";
    host.innerHTML = '<div class="empty-state" style="padding:20px 10px">' +
      '<div class="icon-circle" style="background:var(--green-200);color:var(--green-800)">' + UI.icon("checkCircle") + "</div>" +
      "<h3>Order " + esc(order.id) + " confirmed</h3>" +
      "<p>" + esc(order.name) + " (rev v1." + order.revision + ") · " + esc(deliveryOf(order.delivery).title) + " · ETA " + esc(deliveryOf(order.delivery).eta) + " · <strong>" + UI.money(order.total) + "</strong> via " + esc(order.payment.method) + " " + esc(order.payment.ref) + ".</p>" +
      '<p class="muted" style="font-size:12.5px">Simulated order — no payment was processed. A confirmation would be emailed to ' + esc(WW.Auth.currentUser().email) + " in the production system.</p>" +
      '<div class="actions"><a class="btn btn-primary" href="cutting-optimizer.html">' + UI.icon("scissors") + 'View cut plan</a><a class="btn btn-outline" href="ai-studio.html">' + UI.icon("sparkles") + 'Start a new build</a><button type="button" class="btn btn-ghost" id="newOrderBtn">Place another order</button></div></div>';
    document.getElementById("newOrderBtn").addEventListener("click", function () {
      host.className = "hidden";
      document.getElementById("checkoutForm").classList.remove("hidden");
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderOrders() {
    var orders = Store.listOrders();
    var section = document.getElementById("ordersSection");
    if (!orders.length) { section.classList.add("hidden"); return; }
    section.classList.remove("hidden");
    var html = '<thead><tr><th>Order</th><th>Build</th><th>Delivery</th><th>Payment</th><th style="text-align:right">Total</th><th>Date</th><th>Status</th></tr></thead><tbody>';
    for (var i = 0; i < orders.length; i++) {
      var o = orders[i];
      html += '<tr><td class="mono strong">' + esc(o.id) + "</td><td>" + esc(o.name) + "</td><td>" + esc(deliveryOf(o.delivery).title) + "</td><td>" + esc(o.payment.method + " " + o.payment.ref) + '</td><td class="num">' + UI.money(o.total) + "</td><td>" + new Date(o.createdAt).toLocaleDateString() + '</td><td><span class="badge badge-green">' + esc(o.status) + "</span></td></tr>";
    }
    document.getElementById("ordersTable").innerHTML = html + "</tbody>";
  }

  function prefill() {
    var user = WW.Auth.currentUser();
    var last = Store.listOrders()[0];
    var a = last ? last.address : {};
    document.getElementById("contactName").value = a.contact || user.name;
    document.getElementById("workshopName").value = a.workshop || user.workshop;
    document.getElementById("street").value = a.street || "";
    document.getElementById("city").value = a.city || "";
    document.getElementById("postal").value = a.postal || "";
    document.getElementById("billingEmail").value = user.email;
  }

  WW.Pages["shipping-payment"] = {
    init: function () {
      var icons = document.querySelectorAll("[data-icon]");
      for (var i = 0; i < icons.length; i++) icons[i].innerHTML = UI.icon(icons[i].getAttribute("data-icon"));
      document.getElementById("reviewBtn").innerHTML = UI.icon("arrowLeft") + "Review Parts List";
      renderOrders();

      var design = Store.getDesign();
      if (!design || !Planner.TEMPLATES[design.type]) {
        var host = document.getElementById("shipEmpty");
        host.className = "card";
        host.innerHTML = UI.emptyState({
          icon: "package", title: "No cut kit ready for checkout",
          text: "Shipping & Payment orders the milled kit for your active build plan. Generate a plan in AI Studio first, then review it in the 3D Cutting Optimizer.",
          actions: '<a class="btn btn-primary" href="ai-studio.html">' + UI.icon("sparkles") + 'Open AI Studio</a><a class="btn btn-outline" href="main-menu.html">Back to Main Menu</a>'
        });
        return;
      }
      // Harga baru tersedia setelah WW.Store.load() selesai (app.js), jadi diisi di sini
      for (var di = 0; di < DELIVERY.length; di++) DELIVERY[di].price = Store.exactPrice("delivery", DELIVERY[di].key);
      TAX_RATE = Store.getPrices().taxRate || 0;
      result = Planner.compute(design);
      var line = document.getElementById("orderingLine");
      line.innerHTML = "Ordering: <strong>" + esc(design.name) + "</strong> · rev v1." + design.revision;
      line.classList.remove("hidden");
      document.getElementById("checkoutForm").classList.remove("hidden");
      prefill();
      renderDelivery();
      setPay("card");

      document.getElementById("deliveryOptions").addEventListener("change", function (e) {
        if (e.target.name !== "delivery") return;
        state.delivery = e.target.value;
        renderDelivery();
        renderSummary();
      });
      document.querySelector(".pay-methods").addEventListener("click", function (e) {
        var c = e.target.closest("[data-pay]");
        if (c) setPay(c.getAttribute("data-pay"));
      });
      document.getElementById("cardNumber").addEventListener("input", formatCard);
      document.getElementById("cardExp").addEventListener("input", formatExp);
      document.getElementById("cardCvc").addEventListener("input", function (e) { e.target.value = onlyDigits(e.target.value).slice(0, 3); });
      UI.liveClear(document.getElementById("checkoutForm"));
      document.getElementById("checkoutForm").addEventListener("submit", submit);
    }
  };
})();
