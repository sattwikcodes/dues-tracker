/* Dues cloud sync: Firebase Auth + Firestore over REST. Local-first, merges per entry. */
(function (g) {
  "use strict";
  var KEYS = ["id", "kind", "dir", "amt", "note", "date", "g", "u", "del"], KEEP = 30 * 864e5;
  function byId(a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; }
  function pick(x, y) {
    if (!x) return y; if (!y) return x;
    var a = x.u || 0, b = y.u || 0;
    if (a !== b) return a > b ? x : y;
    return JSON.stringify(x) >= JSON.stringify(y) ? x : y;
  }
  function normItem(i) {
    var o = {}; KEYS.forEach(function (k) { if (i[k] !== undefined) o[k] = i[k]; });
    o.u = o.u || 0; if (!o.del) delete o.del;
    if (o.del && o.u < Date.now() - KEEP) return { id: o.id, u: o.u, del: true };
    return o;
  }
  function normPerson(p) {
    var o = { id: p.id, name: p.name, u: p.u || 0, del: !!p.del, items: (p.items || []).map(normItem).sort(byId) };
    if (p.ph) o.ph = p.ph; if (p.rm) o.rm = p.rm;
    if (o.del && o.u < Date.now() - KEEP) return { id: o.id, name: "", u: o.u, del: true, items: o.items.map(function (i) { return { id: i.id, u: i.u, del: true }; }) };
    return o;
  }
  function norm(d) {
    return { me: d.me || "", pay: d.pay || "", mu: d.mu || 0, pu: d.pu || 0, people: (d.people || []).map(normPerson).sort(byId) };
  }
  function canon(d) { return JSON.stringify(norm(d)); }
  function mergeItems(a, b) {
    var m = {};
    (a || []).concat(b || []).forEach(function (i) { i = normItem(i); m[i.id] = pick(m[i.id], i); });
    return Object.keys(m).map(function (k) { return m[k]; });
  }
  function merge(a, b) {
    a = norm(a); b = norm(b);
    var out = { me: a.me, pay: a.pay, mu: a.mu, pu: a.pu };
    if (b.mu > a.mu || (b.mu === a.mu && b.me > a.me)) { out.me = b.me; out.mu = b.mu; }
    if (b.pu > a.pu || (b.pu === a.pu && b.pay > a.pay)) { out.pay = b.pay; out.pu = b.pu; }
    var pm = {};
    a.people.concat(b.people).forEach(function (p) {
      var o = pm[p.id];
      if (!o) { pm[p.id] = p; return; }
      var w = pick({ id: o.id, name: o.name, u: o.u, del: o.del, ph: o.ph, rm: o.rm }, { id: p.id, name: p.name, u: p.u, del: p.del, ph: p.ph, rm: p.rm });
      var r = { id: p.id, name: w.name, u: w.u, del: w.del, items: mergeItems(o.items, p.items) };
      if (w.ph) r.ph = w.ph; if (w.rm) r.rm = w.rm; pm[p.id] = r;
    });
    out.people = Object.keys(pm).map(function (k) { return pm[k]; });
    return norm(out);
  }

  function create(o) {
    var cfg = o.cfg, st = o.storage, F0 = o.fetch, auth = null;
    var busy = false, busySince = 0, again = false, lastKey = "", timer = null;
    function F(u, opt) {
      var ms = g.__SYNC_TIMEOUT || 20000, ctl = null; try { ctl = new AbortController(); } catch (e) {}
      if (ctl) opt = Object.assign({}, opt, { signal: ctl.signal });
      return new Promise(function (res, rej) {
        var done = false, t = setTimeout(function () { if (done) return; done = true; if (ctl) { try { ctl.abort(); } catch (e) {} } rej(new Error("NET timeout")); }, ms);
        F0(u, opt).then(function (r) { if (done) return; done = true; clearTimeout(t); res(r); }, function (e) { if (done) return; done = true; clearTimeout(t); rej(e); });
      });
    }
    try { auth = JSON.parse(st.getItem("dues-auth") || "null"); } catch (e) { auth = null; }
    function saveAuth() { try { auth ? st.setItem("dues-auth", JSON.stringify(auth)) : st.removeItem("dues-auth"); } catch (e) {} }
    function jsonOrEmpty(r) { return r.json().catch(function () { return {}; }); }
    function idt(path, body) {
      return F("https://identitytoolkit.googleapis.com/v1/accounts:" + path + "?key=" + encodeURIComponent(cfg.apiKey),
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
        .then(function (r) { return jsonOrEmpty(r).then(function (j) { if (!r.ok) throw new Error((j.error && j.error.message) || "ERROR"); return j; }); });
    }
    function setAuth(j) {
      auth = { uid: j.localId, email: j.email, idToken: j.idToken, refreshToken: j.refreshToken,
        exp: o.now() + (parseInt(j.expiresIn, 10) || 3600) * 1000 };
      saveAuth();
    }
    function signIn(e, p) { return idt("signInWithPassword", { email: e, password: p, returnSecureToken: true }).then(setAuth); }
    function signUp(e, p) { return idt("signUp", { email: e, password: p, returnSecureToken: true }).then(setAuth); }
    function reset(e) { return idt("sendOobCode", { requestType: "PASSWORD_RESET", email: e }); }
    function signOut() { auth = null; saveAuth(); lastKey = ""; }
    function token() {
      if (!auth) return Promise.reject(new Error("AUTH_EXPIRED"));
      if (auth.exp - 60000 > o.now()) return Promise.resolve(auth.idToken);
      return F("https://securetoken.googleapis.com/v1/token?key=" + encodeURIComponent(cfg.apiKey), {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "grant_type=refresh_token&refresh_token=" + encodeURIComponent(auth.refreshToken)
      }).then(function (r) {
        return jsonOrEmpty(r).then(function (j) {
          if (!r.ok) {
            var m = (j.error && j.error.message) || "";
            if (/TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND|INVALID_REFRESH_TOKEN/.test(m)) { signOut(); throw new Error("AUTH_EXPIRED"); }
            throw new Error("NET");
          }
          auth.idToken = j.id_token; auth.refreshToken = j.refresh_token;
          auth.exp = o.now() + (parseInt(j.expires_in, 10) || 3600) * 1000; saveAuth();
          return auth.idToken;
        });
      });
    }
    function url() {
      return "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(cfg.projectId) +
        "/databases/(default)/documents/users/" + encodeURIComponent(auth.uid);
    }
    function getDoc(t) {
      return F(url(), { headers: { Authorization: "Bearer " + t } }).then(function (r) {
        if (r.status === 404) return { data: null, ut: null };
        return jsonOrEmpty(r).then(function (j) {
          if (!r.ok) throw new Error((j.error && j.error.message) || "HTTP" + r.status);
          var s = j.fields && j.fields.d && j.fields.d.stringValue;
          return { data: s ? JSON.parse(s) : null, ut: j.updateTime };
        });
      });
    }
    function putDoc(t, ut, d) {
      var q = "?updateMask.fieldPaths=d&" + (ut ? "currentDocument.updateTime=" + encodeURIComponent(ut) : "currentDocument.exists=false");
      return F(url() + q, {
        method: "PATCH", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" },
        body: JSON.stringify({ fields: { d: { stringValue: JSON.stringify(norm(d)) } } })
      }).then(function (r) {
        if (r.ok) return true;
        return jsonOrEmpty(r).then(function (j) {
          var s = j.error && j.error.status;
          if (r.status === 409 || s === "FAILED_PRECONDITION" || s === "ABORTED" || s === "ALREADY_EXISTS") return false;
          throw new Error((j.error && j.error.message) || "HTTP" + r.status);
        });
      });
    }
    function sync() {
      if (!auth) return Promise.resolve();
      if (busy) { if (Date.now() - busySince > 90000) busy = false; else { again = true; return Promise.resolve(); } }
      busy = true; busySince = Date.now(); o.status("syncing");
      var n = 0;
      function round() {
        return token().then(function (t) {
          return getDoc(t).then(function (r) {
            var local = o.get(), m = r.data ? merge(local, r.data) : norm(local);
            if (canon(m) !== canon(local)) o.set(m);
            if (r.data && canon(m) === canon(r.data)) { lastKey = canon(m); return; }
            return putDoc(t, r.ut, m).then(function (ok) {
              if (ok) { lastKey = canon(m); return; }
              if (++n < 4) return round();
              throw new Error("CONFLICT");
            });
          });
        });
      }
      return round().then(function () { o.status("synced"); }, function (e) {
        var m = (e && e.message) || ""; g.__lastSyncError = e;
        o.status(m === "AUTH_EXPIRED" ? "signin" : /fetch|network|NET|Load failed/i.test(m) || e instanceof TypeError ? "offline" : "error");
      }).then(function () {
        busy = false; if (again) { again = false; setTimeout(sync, 300); }
      });
    }
    function delData() {
      return token().then(function (t) {
        return F(url() + "?updateMask.fieldPaths=d", { method: "PATCH", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify({ fields: {} }) })
          .then(function (r) { if (r.ok || r.status === 404) { lastKey = ""; return true; } return j0(r).then(function (j) { throw new Error((j.error && j.error.message) || "HTTP" + r.status); }); });
      });
    }
    function delAccount(pw) {
      var email = auth && auth.email;
      return signIn(email, pw).then(function () { return token(); }).then(function (t) {
        return F(url(), { method: "DELETE", headers: { Authorization: "Bearer " + t } }).then(function (r) {
          if (!(r.ok || r.status === 404)) return j0(r).then(function (j) { throw new Error((j.error && j.error.message) || "HTTP" + r.status); });
          return idt("delete", { idToken: auth.idToken });
        });
      }).then(function () { signOut(); return true; });
    }
    function changed() { return canon(o.get()) !== lastKey; }
    function schedule() { clearTimeout(timer); timer = setTimeout(sync, 300); }
    return { signIn: signIn, signUp: signUp, reset: reset, signOut: signOut, sync: sync, changed: changed, delData: delData, delAccount: delAccount,
      schedule: schedule, user: function () { return auth ? { uid: auth.uid, email: auth.email } : null; } };
  }

  var API = { merge: merge, canon: canon, norm: norm, create: create };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  g.DuesSyncCore = API;

  /* ---------- browser UI ---------- */
  if (typeof window === "undefined" || !window.document) return;
  var d = document, cfg = window.DUES_CFG || {}, enabled = !!(cfg.apiKey && cfg.projectId);
  var css = d.createElement("style");
  css.textContent = ".au{position:fixed;inset:0;z-index:50;background:var(--bg);display:flex;align-items:center;justify-content:center;padding:24px;overflow:auto}" +
    ".au .box{width:100%;max-width:400px}.au h3{font-size:32px;font-weight:800;letter-spacing:-.035em;margin:0 0 6px}" +
    ".au .in{margin-top:10px}.au .er{color:var(--red);min-height:20px;font-size:14px;margin:10px 2px 0}" +
    ".au .lk{background:none;color:var(--blue);padding:8px;min-height:36px;font-weight:500}" +
    ".au .logo{width:64px;height:64px;border-radius:18px;background:linear-gradient(135deg,#64d2ff,#0a84ff);color:#fff;display:flex;align-items:center;justify-content:center;font-size:34px;font-weight:700;margin-bottom:18px}" +
    ".chip{display:inline-flex;align-items:center;gap:6px;margin-top:10px;font-size:12px;font-weight:600;padding:6px 11px;border-radius:999px;background:var(--fill);color:var(--mute);cursor:pointer;user-select:none}.chip.ok{color:var(--green)}.chip.bad{color:var(--red)}" +
    ".acct{margin-top:14px;padding-top:14px;border-top:1px solid var(--line)}.acct .row{margin-top:10px;gap:8px}.acct .row button{flex:1}";
  d.head.appendChild(css);
  var box = d.querySelector(".fc"), acct = d.createElement("div");
  acct.className = "acct"; if (box) { var mo = d.getElementById("more"); if (mo) box.insertBefore(acct, mo); else box.appendChild(acct); }
  if (!enabled) { acct.innerHTML = '<div class="sub" style="font-size:13px">Cloud sync isn\'t set up on this copy.</div>'; return; }

  var state = "idle", stamp = "";
  function now() { return new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }); }
  function statusText() {
    return { syncing: "Syncing…", synced: "Synced · " + stamp, offline: "Offline. Will sync when you're back online.",
      signin: "Please sign in again.", error: "Sync problem. Will retry.", idle: "" }[state];
  }
  var sync = create({
    cfg: cfg, storage: localStorage, fetch: window.fetch.bind(window), now: Date.now,
    get: function () { return { me: S.me, pay: S.pay, mu: S.mu, pu: S.pu, people: S.people }; },
    set: function (m) {
      S.me = m.me; S.pay = m.pay; S.mu = m.mu; S.pu = m.pu; S.people = m.people;
      var live = S.people.filter(function (p) { return !p.del; });
      if (!live.some(function (p) { return p.id === S.sel; })) S.sel = live.length ? live[0].id : null;
      try { grab(); } catch (e) {}
      window.__noHook = true; save(); window.__noHook = false; render();
    },
    status: function (s) { state = s; if (s === "synced") { stamp = now(); S.lastSync = Date.now(); window.__noHook = true; save(); window.__noHook = false; if (window.onSyncOk) window.onSyncOk(); } if (s === "signin") showAuth(); draw(); }
  });

  var chip = d.createElement("span"), subEl = d.querySelector(".top .sub");
  chip.className = "chip"; if (subEl) subEl.parentNode.appendChild(chip);
  chip.addEventListener("click", function () { if (sync.user()) sync.sync(); else showAuth(); });
  function drawChip() {
    var u = sync.user(), t = "Not syncing · tap to sign in", c = "chip bad";
    if (u && (navigator.onLine === false || state === "offline")) { var n = window.pendingCount ? pendingCount() : 0; t = "○ Offline · " + (n ? n + (n === 1 ? " change" : " changes") + " saved on this device" : "everything is saved on this device"); c = "chip bad"; }
    else if (u) {
      var m = { syncing: ["↻ Syncing…", "chip"], synced: ["● Synced", "chip ok"], offline: ["○ Offline · will sync later", "chip bad"],
        error: ["! Sync issue · tap to retry", "chip bad"], signin: ["Sign in again", "chip bad"], idle: ["↻ Syncing…", "chip"] }[state] || ["↻ Syncing…", "chip"];
      t = m[0]; c = m[1];
    }
    chip.textContent = t; chip.className = c;
  }
  function draw() {
    drawChip();
    var u = sync.user();
    if (u) {
      acct.innerHTML = '<div class="sub" style="font-size:13px">Signed in as <b style="color:var(--ink)">' + esc(u.email) + '</b></div>' +
        '<div class="sub" style="font-size:13px;margin-top:2px">' + esc(statusText()) + '</div>' +
        '<div class="row"><button class="ghost" data-sy="now">Sync now</button><button class="ghost" data-sy="out">Sign out</button></div>';
    } else {
      acct.innerHTML = '<div class="sub" style="font-size:13px">Sync your dues across your phone and computer.</div>' +
        '<div class="row"><button data-sy="show">Sign in to sync</button></div>';
    }
  }
  acct.addEventListener("click", function (e) {
    var b = e.target.closest("[data-sy]"); if (!b) return; var a = b.dataset.sy;
    if (a === "now") sync.sync();
    else if (a === "out") { sync.signOut(); S.localOnly = true; save(); state = "idle"; draw(); toast("Signed out. Your data stays on this device."); }
    else if (a === "show") showAuth();
  });

  var au = null;
  function friendly(e) {
    var m = (e && e.message) || "";
    if (/EMAIL_EXISTS/.test(m)) return "That email already has an account. Try signing in.";
    if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/.test(m)) return "Wrong email or password.";
    if (/WEAK_PASSWORD/.test(m)) return "Password needs at least 6 characters.";
    if (/INVALID_EMAIL|MISSING_EMAIL/.test(m)) return "Enter a valid email address.";
    if (/MISSING_PASSWORD/.test(m)) return "Enter your password.";
    if (/TOO_MANY_ATTEMPTS/.test(m)) return "Too many attempts. Wait a bit and try again.";
    if (/OPERATION_NOT_ALLOWED|CONFIGURATION_NOT_FOUND/.test(m)) return "Email sign-in isn't turned on in Firebase yet.";
    if (/API key/i.test(m)) return "The Firebase API key looks wrong.";
    if (/fetch|network|Load failed/i.test(m) || e instanceof TypeError) return "No internet connection.";
    return "Couldn't continue (" + m + ").";
  }
  function hideAuth() { if (au) { au.remove(); au = null; } }
  function showAuth() {
    if (au) return;
    au = d.createElement("div"); au.className = "au";
    au.innerHTML = '<div class="box"><div class="logo">₹</div><h3>Sign in</h3><div class="sub">Keep your dues in sync on every device.</div>' +
      '<input class="in" id="ae" type="email" inputmode="email" autocomplete="email" autocapitalize="off" placeholder="Email">' +
      '<input class="in" id="ap" type="password" autocomplete="current-password" placeholder="Password">' +
      '<div class="er" id="aer"></div>' +
      '<div class="row" style="margin-top:6px"><button id="a1" style="flex:1">Sign in</button><button id="a2" class="ghost" style="flex:1">Create account</button></div>' +
      '<div class="row" style="margin-top:10px;justify-content:space-between"><button id="a3" class="lk">Forgot password?</button><button id="a4" class="lk">Continue without sync</button></div></div>';
    d.body.appendChild(au);
    var E = function (i) { return d.getElementById(i); }, busy = false;
    function go(fn, ok) {
      if (busy) return; var em = E("ae").value.trim(), pw = E("ap").value;
      busy = true; E("aer").style.color = ""; E("aer").textContent = "";
      fn(em, pw).then(function () { ok && ok(); }, function (e) { E("aer").textContent = friendly(e); }).then(function () { busy = false; });
    }
    function after() {
      var u = sync.user();
      if (S.uid && S.uid !== u.uid) { S.people = []; S.me = ""; S.pay = ""; S.mu = 0; S.pu = 0; S.sel = null; }
      S.uid = u.uid; S.localOnly = false; save(); hideAuth(); draw(); render(); sync.sync();
    }
    E("a1").onclick = function () { go(sync.signIn, after); };
    E("a2").onclick = function () { go(sync.signUp, after); };
    E("a3").onclick = function () {
      var em = E("ae").value.trim(); if (!em) { E("aer").textContent = "Type your email first."; return; }
      sync.reset(em).then(function () { E("aer").style.color = "var(--green)"; E("aer").textContent = "Reset link sent. Check your email."; },
        function (e) { E("aer").textContent = friendly(e); });
    };
    E("a4").onclick = function () { S.localOnly = true; save(); hideAuth(); };
    E("ap").onkeydown = function (e) { if (e.key === "Enter") E("a1").click(); };
  }

  window.onSaved = function () { if (sync.user() && (navigator.onLine === false || state === "offline")) draw(); if (sync.user() && sync.changed()) sync.schedule(); };
  setInterval(function () { if (sync.user() && d.visibilityState === "visible") sync.sync(); }, 4000);
  d.addEventListener("visibilitychange", function () { if (sync.user() && (d.visibilityState === "visible" || sync.changed())) sync.sync(); });
  window.addEventListener("app-pause", function () { if (sync.user() && sync.changed()) sync.sync(); });
  window.addEventListener("pagehide", function () { if (sync.user() && sync.changed()) sync.sync(); });
  window.addEventListener("online", function () { draw(); if (sync.user()) sync.sync().then(function () { if (state === "synced") toast("Back online. Your records are synced safely."); }); });
  window.addEventListener("offline", function () { draw(); });
  window.addEventListener("focus", function () { if (sync.user()) sync.sync(); });

  window.DuesSync = sync; window.DuesCore = API; window.redrawSync = draw;
  draw();
  if (sync.user()) sync.sync(); else if (!S.localOnly) showAuth();
})(typeof window !== "undefined" ? window : globalThis);
