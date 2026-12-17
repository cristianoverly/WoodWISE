/* =========================================================
   account.js — Controller halaman Account.
   Profil + foto, ganti password, pengaturan workshop,
   data demo / kosong, export data, dan logout (dengan konfirmasi).
   ========================================================= */
window.WW = window.WW || {};
WW.Pages = WW.Pages || {};

(function () {
  "use strict";
  var UI = WW.UI, Store = WW.Store;
  var esc = UI.escapeHtml;
  var pendingAvatar = null; // null = tidak berubah, "" = dihapus, dataURL = foto baru

  function showTab(name) {
    var links = document.querySelectorAll("#accountNav [data-tab]");
    for (var i = 0; i < links.length; i++) links[i].classList.toggle("active", links[i].getAttribute("data-tab") === name);
    var panels = document.querySelectorAll("[data-panel]");
    for (var p = 0; p < panels.length; p++) panels[p].classList.toggle("hidden", panels[p].getAttribute("data-panel") !== name);
    if (name === "data") renderData();
    history.replaceState(null, "", "#" + name);
  }

  /* ---------- PROFIL ---------- */
  function fillProfile() {
    var u = WW.Auth.currentUser();
    pendingAvatar = null;
    document.getElementById("pName").value = u.name;
    document.getElementById("pEmail").value = u.email;
    document.getElementById("pWorkshop").value = u.workshop;
    document.getElementById("memberSince").textContent = "Member since " + new Date(u.createdAt).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    renderPic(u.avatar, u.name);
    UI.clearErrors(document.getElementById("profileForm"));
  }
  function renderPic(src, name) {
    document.getElementById("picPreview").innerHTML = src ? '<img src="' + src + '" alt="Profile picture">' : esc(UI.initials(name));
  }

  /* Perkecil foto ke 256px agar muat di localStorage */
  function handlePic(e) {
    var file = e.target.files[0];
    UI.setFieldError("picInput", "");
    if (!file) return;
    var okTypes = ["image/png", "image/jpeg", "image/webp"];
    if (okTypes.indexOf(file.type) === -1) { UI.setFieldError("picInput", "Please choose a PNG, JPG or WEBP image."); e.target.value = ""; return; }
    if (file.size > 3 * 1024 * 1024) { UI.setFieldError("picInput", "Image is larger than 3 MB."); e.target.value = ""; return; }
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var size = 256;
        var canvas = document.createElement("canvas");
        canvas.width = size; canvas.height = size;
        var ctx = canvas.getContext("2d");
        var side = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
        pendingAvatar = canvas.toDataURL("image/jpeg", 0.85);
        renderPic(pendingAvatar, UI.val("pName"));
        UI.toast("Photo ready — press Save changes to keep it.", "info");
      };
      img.onerror = function () { UI.setFieldError("picInput", "This image couldn't be read."); };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  function saveProfile(e) {
    e.preventDefault();
    var form = document.getElementById("profileForm");
    UI.clearErrors(form);
    var name = UI.val("pName"), email = UI.val("pEmail"), workshop = UI.val("pWorkshop");
    var ok = true;
    if (name.length < 2) { UI.setFieldError("pName", "Name must be at least 2 characters."); ok = false; }
    if (!WW.Auth.isValidEmail(email)) { UI.setFieldError("pEmail", "Enter a valid email address."); ok = false; }
    if (workshop.length < 2) { UI.setFieldError("pWorkshop", "Workshop name must be at least 2 characters."); ok = false; }
    if (!ok) return;
    var patch = { name: name, email: email, workshop: workshop };
    if (pendingAvatar !== null) patch.avatar = pendingAvatar;
    var btn = document.getElementById("profileSave");
    UI.setLoading(btn, true, "Saving…");
    setTimeout(function () {
      var res = WW.Auth.updateUser(patch);
      UI.setLoading(btn, false);
      if (!res.ok) { if (res.field === "email") UI.setFieldError("pEmail", res.error); else UI.toast(res.error, "error"); return; }
      pendingAvatar = null;
      UI.refreshNavbar("account");
      UI.toast("Profile saved.", "success");
    }, 400);
  }

  /* ---------- PASSWORD ---------- */
  function savePassword(e) {
    e.preventDefault();
    var form = document.getElementById("pwForm");
    UI.clearErrors(form);
    var cur = document.getElementById("pwCurrent").value, next = document.getElementById("pwNew").value, conf = document.getElementById("pwConfirm").value;
    var ok = true;
    if (!cur) { UI.setFieldError("pwCurrent", "Enter your current password."); ok = false; }
    if (next.length < 8) { UI.setFieldError("pwNew", "New password must be at least 8 characters."); ok = false; }
    else if (WW.Auth.passwordScore(next) < 2) { UI.setFieldError("pwNew", "Add numbers or mixed-case letters to strengthen it."); ok = false; }
    else if (next === cur) { UI.setFieldError("pwNew", "New password must be different from the current one."); ok = false; }
    if (conf !== next) { UI.setFieldError("pwConfirm", "Passwords do not match."); ok = false; }
    if (!ok) return;
    var res = WW.Auth.changePassword(cur, next);
    if (!res.ok) { UI.setFieldError("pwCurrent", res.error); return; }
    form.reset();
    document.getElementById("pwMeter").style.width = "0";
    UI.toast("Password updated.", "success");
  }

  /* ---------- PENGATURAN ---------- */
  function fillSettings() {
    var s = Store.getSettings();
    document.getElementById("sKerf").value = s.kerf;
    document.getElementById("sMinL").value = s.minOffcutLength;
    document.getElementById("sMinW").value = s.minOffcutWidth;
    document.getElementById("sPrefer").checked = !!s.preferOffcuts;
    document.getElementById("sAutoLog").checked = !!s.autoLogOffcuts;
    UI.clearErrors(document.getElementById("settingsForm"));
  }
  function saveSettings(e) {
    e.preventDefault();
    UI.clearErrors(document.getElementById("settingsForm"));
    var kerf = Number(UI.val("sKerf")), minL = Number(UI.val("sMinL")), minW = Number(UI.val("sMinW"));
    var ok = true;
    if (isNaN(kerf) || kerf < 0.5 || kerf > 10) { UI.setFieldError("sKerf", "0.5 – 10 mm"); ok = false; }
    if (isNaN(minL) || minL < 50 || minL > 2000) { UI.setFieldError("sMinL", "50 – 2000"); ok = false; }
    if (isNaN(minW) || minW < 10 || minW > 600) { UI.setFieldError("sMinW", "10 – 600"); ok = false; }
    if (!ok) return;
    Store.saveSettings({ kerf: Math.round(kerf * 10) / 10, minOffcutLength: Math.round(minL), minOffcutWidth: Math.round(minW), preferOffcuts: document.getElementById("sPrefer").checked, autoLogOffcuts: document.getElementById("sAutoLog").checked });
    // Kerf ikut tampil di footer
    var footer = document.querySelector(".footer .kerf");
    if (footer) footer.textContent = "Kerf " + UI.num(Store.getSettings().kerf, 1) + " mm";
    UI.toast("Workshop settings saved. New cut plans use kerf " + UI.num(kerf, 1) + " mm.", "success");
  }

  /* ---------- DATA ---------- */
  function renderData() {
    var mode = Store.getDataMode();
    document.getElementById("dataModeBadge").textContent = mode === "demo" ? "Demo data loaded" : "Own data";
    var stats = Store.stockStats();
    function tile(k, v) { return '<div class="mini-stat"><div class="label">' + k + '</div><div class="val" style="font-size:18px">' + v + "</div></div>"; }
    document.getElementById("dataStats").innerHTML =
      tile("Stock lots", stats.items) + tile("Builds", Store.listBuilds().length) + tile("Orders", Store.listOrders().length) + tile("Chat messages", Store.getChat().length);
  }
  function resetData(mode) {
    var demo = mode === "demo";
    UI.confirm({
      title: demo ? "Load demo workshop?" : "Reset to an empty inventory?",
      message: (demo ? "Your current stock, builds, chat and orders will be replaced by the demo workshop." : "All stock, builds, chat history and orders for this account will be deleted.") + " This cannot be undone.",
      confirmText: demo ? "Load demo data" : "Reset everything", danger: !demo
    }).then(function (yes) {
      if (!yes) return;
      Store.initData(mode);
      UI.refreshNavbar("account");
      renderData();
      UI.toast(demo ? "Demo workshop loaded." : "Inventory reset — start logging your own stock.", "success");
    });
  }
  function exportData() {
    var u = WW.Auth.currentUser();
    var data = {
      exportedAt: new Date().toISOString(),
      user: { name: u.name, email: u.email, workshop: u.workshop },
      settings: Store.getSettings(), stock: Store.listStock(), builds: Store.listBuilds(), orders: Store.listOrders(), activeDesign: Store.getDesign()
    };
    UI.downloadFile("wood-wise-data.json", JSON.stringify(data, null, 2), "application/json");
    UI.toast("Data exported as JSON.", "success");
  }

  function logout() {
    UI.confirm({ title: "Log out of Wood Wise?", message: "You'll return to the sign-in page. Your workshop data stays saved in this browser.", confirmText: "Log out", danger: true }).then(function (yes) {
      if (!yes) return;
      WW.Auth.logout();
      window.location.href = "login.html";
    });
  }

  WW.Pages.account = {
    init: function () {
      var icons = document.querySelectorAll("[data-icon]");
      for (var i = 0; i < icons.length; i++) icons[i].innerHTML = UI.icon(icons[i].getAttribute("data-icon"));
      fillProfile();
      fillSettings();

      document.getElementById("accountNav").addEventListener("click", function (e) {
        var link = e.target.closest("[data-tab]");
        if (link) { showTab(link.getAttribute("data-tab")); return; }
        if (e.target.closest("#logoutLink")) logout();
      });
      var links = document.querySelectorAll("#accountNav a");
      for (var l = 0; l < links.length; l++) { links[l].setAttribute("tabindex", "0"); links[l].setAttribute("role", "button"); }
      document.getElementById("accountNav").addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.closest("a")) e.target.click(); });

      document.getElementById("picInput").addEventListener("change", handlePic);
      document.getElementById("picRemove").addEventListener("click", function () { pendingAvatar = ""; renderPic("", UI.val("pName")); UI.toast("Photo removed — press Save changes to confirm.", "info"); });
      document.getElementById("profileForm").addEventListener("submit", saveProfile);
      document.getElementById("profileCancel").addEventListener("click", function () { fillProfile(); UI.toast("Changes discarded.", "info"); });
      UI.liveClear(document.getElementById("profileForm"));

      document.getElementById("pwForm").addEventListener("submit", savePassword);
      UI.liveClear(document.getElementById("pwForm"));
      document.getElementById("pwNew").addEventListener("input", function (e) {
        var sc = WW.Auth.passwordScore(e.target.value);
        var colors = ["#b2392b", "#c07a3a", "#c9a227", "#5d7f3a", "#1d4a2c"];
        var m = document.getElementById("pwMeter");
        m.style.width = (e.target.value ? (sc + 1) * 20 : 0) + "%";
        m.style.background = colors[sc];
      });

      document.getElementById("settingsForm").addEventListener("submit", saveSettings);
      document.getElementById("settingsDefaults").addEventListener("click", function () {
        Store.saveSettings({ kerf: 3.2, minOffcutLength: 250, minOffcutWidth: 40, preferOffcuts: true, autoLogOffcuts: true });
        fillSettings();
        UI.toast("Defaults restored.", "success");
      });

      document.getElementById("loadDemo").addEventListener("click", function () { resetData("demo"); });
      document.getElementById("startEmpty").addEventListener("click", function () { resetData("empty"); });
      document.getElementById("clearChat").addEventListener("click", function () {
        UI.confirm({ title: "Clear AI conversation?", message: "Chat history will be deleted. Stock and builds are kept.", confirmText: "Clear chat", danger: true }).then(function (yes) {
          if (!yes) return;
          Store.saveChat([]); renderData(); UI.toast("Conversation cleared.", "success");
        });
      });
      document.getElementById("exportData").addEventListener("click", exportData);

      var hash = window.location.hash.replace("#", "");
      if (["profile", "security", "settings", "data"].indexOf(hash) >= 0) showTab(hash);
    }
  };
})();
