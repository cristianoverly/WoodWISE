/* =========================================================
   auth-pages.js — Controller halaman Login & Register.
   ========================================================= */
window.WW = window.WW || {};
WW.Pages = WW.Pages || {};

(function () {
  "use strict";
  var UI = WW.UI;

  /* Tombol mata untuk show/hide password */
  function setupPasswordToggle(btnId, inputIds) {
    var btn = document.getElementById(btnId);
    if (!btn) return;
    btn.innerHTML = UI.icon("eye");
    btn.addEventListener("click", function () {
      var first = document.getElementById(inputIds[0]);
      var show = first.type === "password";
      for (var i = 0; i < inputIds.length; i++) {
        var el = document.getElementById(inputIds[i]);
        if (el) el.type = show ? "text" : "password";
      }
      btn.innerHTML = UI.icon(show ? "eyeOff" : "eye");
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
    });
  }

  /* Ke halaman tujuan setelah login (?next=...) — hanya halaman lokal */
  function nextPage() {
    var params = new URLSearchParams(window.location.search);
    var next = params.get("next") || "";
    var allowed = ["main-menu.html", "mission-vision.html", "ai-studio.html", "cutting-optimizer.html", "wood-stock.html", "shipping-payment.html", "account.html"];
    return allowed.indexOf(next) >= 0 ? next : "main-menu.html";
  }

  /* ---------- LOGIN ---------- */
  WW.Pages.login = {
    init: function () {
      setupPasswordToggle("togglePw", ["password"]);
      var form = document.getElementById("loginForm");
      var alertBox = document.getElementById("loginAlert");
      UI.liveClear(form);

      document.getElementById("fillDemo").addEventListener("click", function () {
        document.getElementById("email").value = "demo@woodwise.app";
        document.getElementById("password").value = "woodwise123";
        UI.clearErrors(form);
        document.getElementById("loginBtn").focus();
      });

      document.getElementById("forgotBtn").addEventListener("click", openForgot);

      form.addEventListener("submit", function (e) {
        e.preventDefault();
        UI.clearErrors(form);
        alertBox.classList.add("hidden");
        var email = UI.val("email");
        var password = document.getElementById("password").value;
        var ok = true;
        if (!email) { UI.setFieldError("email", "Please enter your email."); ok = false; }
        else if (!WW.Auth.isValidEmail(email)) { UI.setFieldError("email", "Please enter a valid email, e.g. name@workshop.com."); ok = false; }
        if (!password) { UI.setFieldError("password", "Please enter your password."); ok = false; }
        if (!ok) return;

        var btn = document.getElementById("loginBtn");
        UI.setLoading(btn, true, "Signing in…");
        setTimeout(function () {
          var res = WW.Auth.login(email, password, document.getElementById("remember").checked);
          if (!res.ok) {
            UI.setLoading(btn, false);
            UI.setFieldError(res.field, res.error);
            alertBox.innerHTML = UI.icon("alert") + "<div>" + UI.escapeHtml(res.error) + "</div>";
            alertBox.classList.remove("hidden");
            return;
          }
          UI.toast("Welcome back, " + res.user.name.split(" ")[0] + "!", "success");
          window.location.href = nextPage();
        }, 550);
      });
    }
  };

  function openForgot() {
    UI.modal({
      title: "Reset your password",
      body:
        '<p class="soft" style="font-size:14px">Enter your account email. <strong>Prototype note:</strong> no email server exists yet, so you can set a new password directly here.</p>' +
        '<div class="field mt-16"><label for="fpEmail">Email</label><input class="input" id="fpEmail" type="email" placeholder="you@workshop.com"><div class="error-text" data-error-for="fpEmail"></div></div>' +
        '<div class="field mt-12"><label for="fpNew">New password</label><input class="input" id="fpNew" type="password" placeholder="At least 8 characters"><div class="error-text" data-error-for="fpNew"></div></div>',
      actions: [
        { label: "Cancel", className: "btn-outline" },
        {
          label: "Reset password", className: "btn-primary", onClick: function (close) {
            var email = UI.val("fpEmail"), pw = document.getElementById("fpNew").value;
            var ok = true;
            if (!WW.Auth.isValidEmail(email)) { UI.setFieldError("fpEmail", "Enter a valid email."); ok = false; }
            else if (!WW.Auth.findByEmail(email)) { UI.setFieldError("fpEmail", "No account found for this email."); ok = false; }
            if (pw.length < 8) { UI.setFieldError("fpNew", "Password must be at least 8 characters."); ok = false; }
            if (!ok) return;
            WW.Auth.resetPassword(email, pw);
            close();
            document.getElementById("email").value = email;
            UI.toast("Password updated. You can sign in now.", "success");
          }
        }
      ]
    });
  }

  /* ---------- REGISTER ---------- */
  WW.Pages.register = {
    init: function () {
      setupPasswordToggle("togglePw", ["password", "confirm"]);
      var form = document.getElementById("registerForm");
      UI.liveClear(form);

      var meter = document.getElementById("pwMeter");
      var hint = document.getElementById("pwHint");
      document.getElementById("password").addEventListener("input", function (e) {
        var score = WW.Auth.passwordScore(e.target.value);
        var colors = ["#b2392b", "#c07a3a", "#c9a227", "#5d7f3a", "#1d4a2c"];
        var labels = ["Too weak", "Weak", "Fair", "Good", "Strong"];
        meter.style.width = (e.target.value ? (score + 1) * 20 : 0) + "%";
        meter.style.background = colors[score];
        hint.textContent = e.target.value ? "Strength: " + labels[score] : "Use 8+ characters with letters and numbers.";
      });

      document.getElementById("termsLink").addEventListener("click", function () {
        UI.modal({
          title: "Prototype Terms & Conditions",
          body: '<ol class="soft" style="padding-left:18px;font-size:14px;line-height:1.7">' +
            "<li>Wood Wise is a front-end prototype for demonstration and coursework.</li>" +
            "<li>Account data, stock and orders are stored only in this browser's localStorage.</li>" +
            "<li>Authentication is simulated and not secure — do not reuse real passwords.</li>" +
            "<li>Payments are simulated; never enter real card details.</li>" +
            "<li>AI recommendations are rule-based estimates. Verify dimensions, structural safety and moisture before milling.</li></ol>",
          actions: [{ label: "I understand", className: "btn-primary", onClick: function (close) { document.getElementById("terms").checked = true; UI.setFieldError("terms", ""); close(); } }]
        });
      });

      form.addEventListener("submit", function (e) {
        e.preventDefault();
        UI.clearErrors(form);
        var data = {
          name: UI.val("name"), email: UI.val("email"), workshop: UI.val("workshop"),
          password: document.getElementById("password").value, confirm: document.getElementById("confirm").value
        };
        var ok = true;
        if (data.name.length < 2) { UI.setFieldError("name", "Please enter your full name (min. 2 characters)."); ok = false; }
        if (!data.email) { UI.setFieldError("email", "Please enter your email."); ok = false; }
        else if (!WW.Auth.isValidEmail(data.email)) { UI.setFieldError("email", "Please enter a valid email address."); ok = false; }
        else if (WW.Auth.findByEmail(data.email)) { UI.setFieldError("email", "An account with this email already exists."); ok = false; }
        if (data.workshop.length < 2) { UI.setFieldError("workshop", "Please enter your company or workshop name."); ok = false; }
        if (data.password.length < 8) { UI.setFieldError("password", "Password must be at least 8 characters."); ok = false; }
        else if (WW.Auth.passwordScore(data.password) < 2) { UI.setFieldError("password", "Add numbers or mixed-case letters to strengthen it."); ok = false; }
        if (!data.confirm) { UI.setFieldError("confirm", "Please confirm your password."); ok = false; }
        else if (data.confirm !== data.password) { UI.setFieldError("confirm", "Passwords do not match."); ok = false; }
        if (!document.getElementById("terms").checked) { UI.setFieldError("terms", "You need to accept the terms to continue."); ok = false; }
        if (!ok) {
          var firstBad = form.querySelector(".invalid");
          if (firstBad) firstBad.focus();
          return;
        }
        var btn = document.getElementById("registerBtn");
        UI.setLoading(btn, true, "Creating account…");
        setTimeout(function () {
          var res = WW.Auth.register(data);
          if (!res.ok) { UI.setLoading(btn, false); UI.setFieldError(res.field, res.error); return; }
          WW.Auth.login(data.email, data.password, true);
          UI.toast("Account created. Welcome to Wood Wise!", "success");
          window.location.href = "main-menu.html";
        }, 600);
      });
    }
  };
})();
