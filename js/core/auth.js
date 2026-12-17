/* =========================================================
   auth.js — Login, daftar, logout lewat BACKEND.

   - Password di-hash di server (PBKDF2), tidak pernah disimpan di browser.
   - Setelah login, server memberi TOKEN (kunci acak). Token disimpan di:
       localStorage   → jika "Remember me" dicentang (bertahan setelah browser ditutup)
       sessionStorage → jika tidak (hilang saat tab/browser ditutup)
   - Setiap panggilan API mengirim token di header "Authorization".
   ========================================================= */
window.WW = window.WW || {};

(function () {
  "use strict";

  var TOKEN_KEY = "ww_token";
  var user = null;   // data user yang sedang login (diisi oleh load/login)

  function getToken() {
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
  }
  function setToken(token, remember) {
    clearToken();
    if (remember) localStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.setItem(TOKEN_KEY, token);
  }
  function clearToken() {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
  }

  /* Ambil data user dari server. Hasil: user, atau null jika belum login / token kedaluwarsa. */
  function load() {
    if (!getToken()) {
      user = null;
      return Promise.resolve(null);
    }
    return WW.Store.request("GET", "/api/me").then(function (res) {
      user = res.user;
      return user;
    }, function (err) {
      if (err.status === 401) {
        clearToken();
        user = null;
        return null;
      }
      throw err;   // server mati → app.js menampilkan pesan error
    });
  }

  function currentUser() { return user; }
  function setUser(next) { user = next; }
  function isAdmin() { return !!user && user.role === "admin"; }

  /* Dipanggil store.js jika server menjawab 401 di tengah pemakaian */
  var redirecting = false;
  function handleExpired() {
    if (redirecting) return;
    redirecting = true;
    clearToken();
    var page = document.body.getAttribute("data-page") || "main-menu";
    window.location.replace("login.html?next=" + encodeURIComponent(page + ".html"));
  }

  /* Ubah error server menjadi { ok:false, field, error } yang mudah ditampilkan di form */
  function failure(err, defaultField) {
    var field = defaultField || null;
    if (err.fields) {
      for (var k in err.fields) { field = k; break; }
    }
    return { ok: false, field: field, error: err.message, code: err.code };
  }

  function isValidEmail(email) {
    // Pola sederhana: ada teks, lalu @, lalu teks, titik, teks
    var at = email.indexOf("@");
    var dot = email.lastIndexOf(".");
    return at > 0 && dot > at + 1 && dot < email.length - 1 && email.indexOf(" ") === -1;
  }

  /* Semua fungsi di bawah mengembalikan Promise berisi { ok: true, user } atau { ok: false, field, error } */
  function register(data) {
    return WW.Store.request("POST", "/api/auth/register", {
      name: data.name.trim(), email: data.email.trim(), workshop: data.workshop.trim(), password: data.password
    }).then(function (res) {
      setToken(res.token, true);
      user = res.user;
      return { ok: true, user: user };
    }, function (err) { return failure(err, "email"); });
  }

  function login(email, password, remember) {
    return WW.Store.request("POST", "/api/auth/login", { email: email, password: password, remember: !!remember }).then(function (res) {
      setToken(res.token, remember);
      user = res.user;
      return { ok: true, user: user };
    }, function (err) { return failure(err, err.code === "bad_credentials" ? "password" : null); });
  }

  function logout() {
    return WW.Store.request("POST", "/api/auth/logout").then(null, function () { return null; }).then(function () {
      clearToken();
      user = null;
    });
  }

  function updateUser(patch) {
    return WW.Store.request("PATCH", "/api/me", patch).then(function (res) {
      user = res.user;
      return { ok: true, user: user };
    }, function (err) { return failure(err); });
  }

  function changePassword(current, next) {
    return WW.Store.request("POST", "/api/me/password", { current: current, next: next }).then(function () {
      return { ok: true };
    }, function (err) { return failure(err, "current"); });
  }

  /* Skor kekuatan password 0–4 untuk indikator di form */
  function passwordScore(pw) {
    var score = 0;
    if (pw.length >= 8) score++;
    if (pw.length >= 12) score++;
    var hasLower = false, hasUpper = false, hasDigit = false, hasSymbol = false;
    for (var i = 0; i < pw.length; i++) {
      var c = pw.charAt(i);
      if (c >= "a" && c <= "z") hasLower = true;
      else if (c >= "A" && c <= "Z") hasUpper = true;
      else if (c >= "0" && c <= "9") hasDigit = true;
      else hasSymbol = true;
    }
    if (hasLower && hasUpper) score++;
    if (hasDigit || hasSymbol) score++;
    return Math.min(score, 4);
  }

  WW.Auth = {
    load: load, getToken: getToken, currentUser: currentUser, setUser: setUser, isAdmin: isAdmin,
    handleExpired: handleExpired, register: register, login: login, logout: logout,
    updateUser: updateUser, changePassword: changePassword,
    isValidEmail: isValidEmail, passwordScore: passwordScore
  };
})();
