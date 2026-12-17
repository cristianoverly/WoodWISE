/* =========================================================
   auth.js — Autentikasi DEMO (hanya untuk prototype).

   ⚠ PENTING: ini BUKAN sistem login yang aman.
   Password hanya di-"hash" dengan fungsi sederhana dan disimpan di
   localStorage browser. Untuk produk sungguhan, login harus
   ditangani backend (misal FastAPI + hashing bcrypt/argon2 + token).
   ========================================================= */
window.WW = window.WW || {};

(function () {
  "use strict";

  var SESSION_KEY = "ww_session";

  /* Hash sederhana (djb2) — hanya agar password tidak tersimpan
     sebagai teks polos. TIDAK aman untuk produksi. */
  function demoHash(text) {
    var hash = 5381;
    for (var i = 0; i < text.length; i++) {
      hash = ((hash << 5) + hash) + text.charCodeAt(i);
      hash = hash & 0xffffffff;
    }
    return "djb2_" + (hash >>> 0).toString(16);
  }

  function listUsers() { return WW.Store.getGlobal("users", []); }
  function saveUsers(list) { WW.Store.setGlobal("users", list); }

  function findByEmail(email) {
    var list = listUsers();
    var target = String(email || "").trim().toLowerCase();
    for (var i = 0; i < list.length; i++) {
      if (list[i].email === target) return list[i];
    }
    return null;
  }

  /* Akun demo dibuat otomatis agar prototype bisa langsung dicoba */
  function ensureDemoUser() {
    if (findByEmail("demo@woodwise.app")) return;
    var list = listUsers();
    list.push({
      id: "usr_demo",
      name: "Marcus Vance",
      email: "demo@woodwise.app",
      workshop: "Vance Custom Joinery",
      password: demoHash("woodwise123"),
      avatar: "",
      createdAt: new Date().toISOString()
    });
    saveUsers(list);
  }

  function isValidEmail(email) {
    // Pola sederhana: ada teks, lalu @, lalu teks, titik, teks
    var at = email.indexOf("@");
    var dot = email.lastIndexOf(".");
    return at > 0 && dot > at + 1 && dot < email.length - 1 && email.indexOf(" ") === -1;
  }

  function register(data) {
    var email = String(data.email || "").trim().toLowerCase();
    if (findByEmail(email)) return { ok: false, field: "email", error: "An account with this email already exists." };
    var user = {
      id: WW.Store.uid("usr"),
      name: data.name.trim(),
      email: email,
      workshop: data.workshop.trim(),
      password: demoHash(data.password),
      avatar: "",
      createdAt: new Date().toISOString()
    };
    var list = listUsers();
    list.push(user);
    saveUsers(list);
    return { ok: true, user: user };
  }

  function login(email, password, remember) {
    var user = findByEmail(email);
    if (!user) return { ok: false, field: "email", error: "No account found for this email." };
    if (user.password !== demoHash(password)) return { ok: false, field: "password", error: "Incorrect password. Please try again." };
    var session = { userId: user.id, at: Date.now() };
    // "Remember me" → localStorage (bertahan setelah browser ditutup)
    // Tanpa remember → sessionStorage (hilang saat tab/browser ditutup)
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    if (remember) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return { ok: true, user: user };
  }

  function getSession() {
    var raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }

  function currentUser() {
    var s = getSession();
    if (!s) return null;
    var list = listUsers();
    for (var i = 0; i < list.length; i++) { if (list[i].id === s.userId) return list[i]; }
    return null;
  }

  function logout() {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
  }

  function updateUser(patch) {
    var me = currentUser();
    if (!me) return { ok: false, error: "Not signed in." };
    if (patch.email) {
      var email = patch.email.trim().toLowerCase();
      var other = findByEmail(email);
      if (other && other.id !== me.id) return { ok: false, field: "email", error: "This email is used by another account." };
      patch.email = email;
    }
    var list = listUsers();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === me.id) {
        for (var k in patch) list[i][k] = patch[k];
        saveUsers(list);
        return { ok: true, user: list[i] };
      }
    }
    return { ok: false, error: "User not found." };
  }

  function changePassword(current, next) {
    var me = currentUser();
    if (!me) return { ok: false, error: "Not signed in." };
    if (me.password !== demoHash(current)) return { ok: false, field: "current", error: "Current password is incorrect." };
    return updateUser({ password: demoHash(next) });
  }

  /* Prototype: tidak ada server email, jadi reset langsung di browser */
  function resetPassword(email, next) {
    var user = findByEmail(email);
    if (!user) return { ok: false, error: "No account found for this email." };
    var list = listUsers();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === user.id) list[i].password = demoHash(next);
    }
    saveUsers(list);
    return { ok: true };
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
    ensureDemoUser: ensureDemoUser, register: register, login: login, logout: logout,
    getSession: getSession, currentUser: currentUser, updateUser: updateUser,
    changePassword: changePassword, resetPassword: resetPassword, findByEmail: findByEmail,
    isValidEmail: isValidEmail, passwordScore: passwordScore
  };
})();
