/* Dues v2 features: sheets, reminders, undo, lock, search, backup, split, summary */
var SH = "", D = {};
var __render0 = render;
render = function () {
  var ae = document.activeElement, id = ae && ae.id, typing = ae && /^(INPUT|TEXTAREA)$/.test(ae.tagName) && id, ss = null, se = null;
  if (typing) { try { ss = ae.selectionStart; se = ae.selectionEnd; } catch (e) {} }
  __render0();
  if (typing) { var n = document.getElementById(id); if (n && n !== ae) { n.focus(); try { if (ss != null) n.setSelectionRange(ss, se); } catch (e) {} } }
};
/* ---------- shared UI ---------- */
function openSheet(title, kind) {
  SH = kind || "";
  $("sheet").innerHTML = '<div class="sbg" data-act="sclose"></div><div class="sh"><div class="grab"></div><div class="sht"><b>' + esc(title) + '</b><button class="x2" data-act="sclose" aria-label="Close">✕</button></div><div id="shb"></div></div>';
  document.body.classList.add("so");
  requestAnimationFrame(function () { var e = $("sheet"); if (e) e.classList.add("on"); });
}
function sbody(h) { var b = $("shb"); if (b) b.innerHTML = h; }
function closeSheet() {
  $("sheet").classList.remove("on"); document.body.classList.remove("so"); SH = "";
  setTimeout(function () { var e = $("sheet"); if (e && !e.classList.contains("on")) e.innerHTML = ""; }, 260);
}
function toastA(msg, label, fn, ms) {
  var old = document.querySelector(".toast"); if (old) old.remove();
  var o = document.createElement("div"); o.className = "toast act";
  var sp = document.createElement("span"); sp.textContent = msg;
  var b = document.createElement("button"); b.textContent = label; b.onclick = function () { o.remove(); fn(); };
  o.appendChild(sp); o.appendChild(b); document.body.appendChild(o); setTimeout(function () { o.remove(); }, ms || 6000);
}
function ago(ts) {
  var s = Math.floor((Date.now() - ts) / 1000); if (s < 60) return "just now";
  var m = Math.floor(s / 60); if (m < 60) return m + " min ago";
  var h = Math.floor(m / 60); if (h < 24) return h + (h === 1 ? " hour" : " hours") + " ago";
  var d = Math.floor(h / 24); return d + (d === 1 ? " day" : " days") + " ago";
}
function openExternal(url) {
  try { if (window.AndroidApp && AndroidApp.openUrl) { AndroidApp.openUrl(url); return; } } catch (e) {}
  var w = null; try { w = window.open(url, "_blank", "noopener"); } catch (e) {}
  if (!w) location.href = url;
}
function findP(id) { return S.people.find(function (x) { return x.id === id && !x.del; }); }
/* ---------- entries: add guard, delete with undo ---------- */
var lastAdd = { k: "", t: 0 };
function addEntry(p, rec) {
  var k = p.id + "|" + rec.kind + "|" + rec.dir + "|" + rec.amt + "|" + rec.note + "|" + rec.date;
  if (k === lastAdd.k && Date.now() - lastAdd.t < 2500) { toast("Already added"); return false; }
  lastAdd = { k: k, t: Date.now() }; rec.id = uid(); rec.u = Date.now(); p.items.push(rec); save(); return true;
}
function itemBy(pid, iid) { var p = S.people.find(function (x) { return x.id === pid; }); return p && p.items.find(function (x) { return x.id === iid; }); }
function delEntry(pid, iid) {
  var it = itemBy(pid, iid); if (!it) return; it.del = true; it.u = tick(it.u); save(); render();
  toastA("Entry deleted", "Undo", function () { var i2 = itemBy(pid, iid); if (!i2) return; delete i2.del; i2.u = tick(i2.u); save(); render(); toast("Restored"); });
}
function delPerson(pid) {
  var p = S.people.find(function (x) { return x.id === pid; }); if (!p) return; var nm = p.name;
  p.del = true; p.u = tick(p.u); var lv = live(S.people); S.sel = lv.length ? lv[0].id : null; save(); render();
  toastA(nm + " removed", "Undo", function () { var p2 = S.people.find(function (x) { return x.id === pid; }); if (!p2) return; delete p2.del; p2.u = tick(p2.u); S.sel = pid; save(); render(); toast("Restored"); });
}
/* ---------- contact + WhatsApp reminder ---------- */
function waNum(ph) { var d = String(ph || "").replace(/\D/g, ""); if (!d) return ""; if (d.length === 10) return "91" + d; if (d.length === 11 && d[0] === "0") return "91" + d.slice(1); return d; }
function remMsg(p, withUpi) {
  var first = (p.name.trim().split(/\s+/)[0] || "there"), m = "Hey " + first + "! Just a friendly reminder that you have an outstanding balance of " + inr(bal(p)) + ". Please settle it whenever possible.";
  if (withUpi && S.pay.trim()) m += "\n\nYou can pay to my UPI ID: " + S.pay.trim();
  return m + "\n\nSent via Dues.";
}
function remindSheet(id) {
  var p = findP(id); if (!p) return;
  if (!(bal(p) > 0)) { toast(p.name + " doesn't owe you anything right now"); return; }
  D = { id: id, upi: !!S.pay.trim(), msg: remMsg(p, !!S.pay.trim()), ph: p.ph || "" };
  openSheet("Send reminder", "rem"); drawRem();
}
function drawRem() {
  var p = findP(D.id); if (!p) return;
  sbody('<div class="sub" style="margin-bottom:10px">To <b style="color:var(--ink)">' + esc(p.name) + '</b> · ' + inr(bal(p)) + ' outstanding</div>' +
    '<input data-f="ph" type="tel" inputmode="tel" placeholder="WhatsApp number (optional)" value="' + esc(D.ph) + '"><div class="note2">With a number, WhatsApp opens their chat directly. Without one, you choose the contact in WhatsApp.</div>' +
    '<textarea data-f="msg">' + esc(D.msg) + '</textarea>' +
    (S.pay.trim() ? '<div class="seg" style="margin-top:12px"><button data-act="rupi" data-v="1" class="' + (D.upi ? "on" : "") + '">With my UPI ID</button><button data-act="rupi" data-v="0" class="' + (D.upi ? "" : "on") + '">Without</button></div>' : '') +
    (p.rm ? '<div class="note2">Last reminded ' + esc(ago(p.rm)) + '. A gentle gap between reminders works best.</div>' : '') +
    '<button class="wide" style="margin-top:10px" data-act="rsend">Open WhatsApp</button><div class="row" style="margin-top:8px;gap:8px"><button class="ghost" style="flex:1" data-act="rcopy">Copy message</button><button class="ghost" style="flex:1" data-act="rpdf">Download PDF</button></div>');
}
function sendReminder() {
  var p = findP(D.id); if (!p) return;
  var ph = waNum(D.ph); if (D.ph && (ph.length < 8 || ph.length > 15)) { toast("That number doesn't look right"); return; }
  var url = "https://wa.me/" + ph + "?text=" + encodeURIComponent(D.msg);
  if ((D.ph || "") !== (p.ph || "")) p.ph = D.ph;
  p.rm = Date.now(); p.u = tick(p.u); save(); closeSheet(); render(); openExternal(url);
}
function copyText(t) {
  if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(function () { toast("Message copied"); }, function () { toast("Couldn't copy"); });
  var a = document.createElement("textarea"); a.value = t; document.body.appendChild(a); a.select(); try { document.execCommand("copy"); toast("Message copied"); } catch (e) { toast("Couldn't copy"); } a.remove();
}
function personSheet(id) {
  var p = findP(id); if (!p) return; D = { id: id, n: p.name, ph: p.ph || "" }; openSheet("Edit contact", "pers");
  sbody('<input data-f="n" placeholder="Name" value="' + esc(D.n) + '"><input data-f="ph" type="tel" inputmode="tel" placeholder="WhatsApp number (optional)" value="' + esc(D.ph) + '" style="margin-top:10px"><div class="note2">The number is only used to open their WhatsApp chat when you send a reminder.</div><button class="wide" style="margin-top:6px" data-act="psave">Save</button>');
}
function savePerson() {
  var p = findP(D.id), n = (D.n || "").trim(); if (!p) return; if (!n) { toast("Enter a name"); return; }
  var dup = live(S.people).find(function (x) { return x.id !== p.id && x.name.trim().toLowerCase() === n.toLowerCase(); }); if (dup) { toast("You already have a " + dup.name); return; }
  p.name = n; p.ph = (D.ph || "").trim(); p.u = tick(p.u); save(); closeSheet(); render(); toast("Saved");
}
/* ---------- events ---------- */
document.addEventListener("click", function (e) {
  var b = e.target.closest("[data-act]"); if (!b) return; var a = b.dataset.act, v = b.dataset.v;
  if (a === "sclose") closeSheet();
  else if (a === "rem") remindSheet(b.dataset.id);
  else if (a === "rupi") { D.upi = v === "1"; var p = findP(D.id); D.msg = remMsg(p, D.upi); drawRem(); }
  else if (a === "rsend") sendReminder();
  else if (a === "rcopy") copyText(D.msg);
  else if (a === "rpdf") { var p2 = findP(D.id); if (p2) makePdf(p2); }
  else if (a === "pedit") personSheet(b.dataset.id);
  else if (a === "psave") savePerson();
});
document.addEventListener("input", function (e) { var t = e.target; if (t.dataset && t.dataset.f) D[t.dataset.f] = t.value; });
document.addEventListener("keydown", function (e) { if (e.key === "Escape" && SH) closeSheet(); });
/* ---------- app lock (Android biometrics / web Touch ID & Face ID) ---------- */
var LK = { locked: false, busy: false, hiddenAt: 0 };
function lockOn() { return !!(S.lock && S.lock.on); }
function nativeAuth() { return !!(window.AndroidApp && AndroidApp.authenticate); }
function b64e(buf) { var b = new Uint8Array(buf), s = ""; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
function b64d(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; var r = atob(s), a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a.buffer; }
function rnd(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return a; }
function lockSupport() {
  if (nativeAuth()) { var ok = false; try { ok = AndroidApp.canAuth(); } catch (e) {} return Promise.resolve(ok ? { ok: true } : { ok: false, why: "Set a screen lock (PIN, pattern or fingerprint) in your phone's settings first." }); }
  if (!window.isSecureContext || !window.PublicKeyCredential || !navigator.credentials) return Promise.resolve({ ok: false, why: "This browser can't use Touch ID or Face ID here. Try Safari or Chrome on the secure web link." });
  if (!PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) return Promise.resolve({ ok: true });
  return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then(function (a) { return a ? { ok: true } : { ok: false, why: "This device has no Touch ID, Face ID or screen lock set up." }; }, function () { return { ok: false, why: "Couldn't check this device's security." }; });
}
function authDevice() {
  return new Promise(function (res) {
    if (nativeAuth()) { window.__onAuth = function (ok, msg) { window.__onAuth = null; res({ ok: !!ok, msg: msg || "" }); }; try { AndroidApp.authenticate(); } catch (e) { window.__onAuth = null; res({ ok: false, msg: "Couldn't open the unlock screen." }); } return; }
    if (S.lock && S.lock.cred && window.PublicKeyCredential) {
      navigator.credentials.get({ publicKey: { challenge: rnd(32), allowCredentials: [{ type: "public-key", id: b64d(S.lock.cred) }], userVerification: "required", timeout: 60000 } })
        .then(function () { res({ ok: true }); }, function (e) { res({ ok: false, msg: e && e.name === "NotAllowedError" ? "Unlock was cancelled." : "Couldn't unlock. Try again." }); });
      return;
    }
    res({ ok: false, msg: "Couldn't unlock on this device." });
  });
}
function showLock(msg) {
  LK.locked = true; document.documentElement.classList.add("locked");
  if (!$("lockscr")) {
    var o = document.createElement("div"); o.id = "lockscr"; o.className = "lockscr";
    o.innerHTML = '<div class="box"><div class="logo">₹</div><h3>Dues is locked</h3><div class="sub">Unlock to see your balances.</div><div class="er" id="lker"></div><button class="wide" data-act="unlock">Unlock</button></div>';
    document.body.appendChild(o);
  }
  if ($("lker")) $("lker").textContent = msg || "";
}
function hideLock() { LK.locked = false; document.documentElement.classList.remove("locked"); var o = $("lockscr"); if (o) o.remove(); }
function tryUnlock() {
  if (LK.busy) return; LK.busy = true;
  authDevice().then(function (r) { LK.busy = false; if (r.ok) hideLock(); else showLock(r.msg); });
}
function lockNow() { if (lockOn()) { showLock(""); } }
function onAway() { if (lockOn() && !LK.locked && !LK.busy && !LK.hiddenAt) LK.hiddenAt = Date.now(); }
function onBack() {
  var at = LK.hiddenAt; LK.hiddenAt = 0;
  if (!lockOn() || LK.locked || LK.busy || !at) return;
  var g = (S.lock.grace == null ? 30 : S.lock.grace) * 1000; if (Date.now() - at >= g) { showLock(""); tryUnlock(); }
}
document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") onAway(); else onBack(); });
window.addEventListener("app-pause", onAway); window.addEventListener("app-resume", onBack);
function securitySheet() { openSheet("Security", "sec"); drawSec(); }
function drawSec(msg) {
  var on = lockOn(), g = on && S.lock.grace != null ? S.lock.grace : 30, nat = nativeAuth();
  sbody('<div class="mrow" style="margin-top:0;border-top:0;cursor:default"><div><b>App lock</b><small>' + (nat ? "Fingerprint, face or your phone PIN" : "Touch ID, Face ID or your device passcode") + '</small></div><button class="sm ' + (on ? "ghost" : "") + '" data-act="lktoggle">' + (on ? "Turn off" : "Turn on") + '</button></div>' +
    (msg ? '<div class="note2" style="color:var(--red)">' + esc(msg) + '</div>' : '') +
    (on ? '<div class="note2" style="margin-top:14px">Lock the app after being away for</div><div class="seg"><button data-act="lkgrace" data-v="0" class="' + (g === 0 ? "on" : "") + '">Right away</button><button data-act="lkgrace" data-v="30" class="' + (g === 30 ? "on" : "") + '">30 seconds</button><button data-act="lkgrace" data-v="300" class="' + (g === 300 ? "on" : "") + '">5 minutes</button></div><button class="ghost wide" data-act="lknow">Lock now</button>' : '<div class="note2">When on, Dues asks you to verify it\'s you every time it opens, so people who borrow your unlocked phone can\'t see your balances.</div>') +
    (nat ? '<div class="mrow" style="cursor:default"><div><b>Hide in recent apps</b><small>Also blocks screenshots while on</small></div><button class="sm ' + (S.secure ? "" : "ghost") + '" data-act="lksecure">' + (S.secure ? "On" : "Off") + '</button></div>' : '') +
    (!nat ? '<div class="note2">On the web, this lock keeps casual viewers out. It isn\'t a substitute for your device passcode.</div>' : ''));
}
function toggleLock() {
  if (!lockOn()) {
    lockSupport().then(function (sp) {
      if (!sp.ok) { drawSec(sp.why); return; }
      if (nativeAuth()) { LK.busy = true; authDevice().then(function (r) { LK.busy = false; if (!r.ok) { drawSec(r.msg || "Couldn't confirm it's you."); return; } S.lock = { on: true, mode: "native", grace: 30 }; save(); drawSec(); toast("App lock is on"); }); }
      else navigator.credentials.create({ publicKey: { challenge: rnd(32), rp: { name: "Dues" }, user: { id: rnd(16), name: "dues-lock", displayName: "Dues lock" }, pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }], authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" }, timeout: 60000, attestation: "none" } })
        .then(function (c) { S.lock = { on: true, mode: "web", cred: b64e(c.rawId), grace: 30 }; save(); drawSec(); toast("App lock is on"); }, function (e) { drawSec(e && e.name === "NotAllowedError" ? "Setup was cancelled." : "Couldn't set up the lock on this device."); });
    });
  } else {
    LK.busy = true; authDevice().then(function (r) { LK.busy = false; if (!r.ok) { drawSec(r.msg || "Couldn't confirm it's you."); return; } S.lock = { on: false }; save(); drawSec(); toast("App lock is off"); });
  }
}
function setSecure(v) { S.secure = !!v; save(); try { if (window.AndroidApp && AndroidApp.setSecure) AndroidApp.setSecure(!!v); } catch (e) {} }
document.addEventListener("click", function (e) {
  var b = e.target.closest("[data-act]"); if (!b) return; var a = b.dataset.act;
  if (a === "unlock") tryUnlock();
  else if (a === "lktoggle") toggleLock();
  else if (a === "lkgrace") { S.lock.grace = +b.dataset.v; save(); drawSec(); }
  else if (a === "lknow") { closeSheet(); lockNow(); tryUnlock(); }
  else if (a === "lksecure") { setSecure(!S.secure); drawSec(); }
  else if (a === "sec") securitySheet();
});
if (lockOn()) { showLock(""); setTimeout(tryUnlock, 250); }
if (S.secure) setSecure(true);
/* ---------- backup, export, restore, deletion, recently deleted ---------- */
function saveBlob(blob, name, mime) {
  if (window.AndroidApp && AndroidApp.saveFile) { var fr = new FileReader(); fr.onload = function () { try { AndroidApp.saveFile(name, mime, String(fr.result).split(",")[1], false); } catch (e) { toast("Couldn't save the file"); } }; fr.readAsDataURL(blob); }
  else { var u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); toast("Saved " + name); }
}
function ymdNow() { return today(); }
function liveData() {
  return { app: "dues", v: 2, exported: new Date().toISOString(), me: S.me || "", pay: S.pay || "", people: live(S.people).map(function (p) { var o = { id: p.id, name: p.name, u: p.u || 0, items: live(p.items).map(function (i) { return { id: i.id, kind: i.kind, dir: i.dir, amt: i.amt, note: i.note || "", date: i.date, g: i.g, u: i.u || 0 }; }) }; if (p.ph) o.ph = p.ph; return o; }) };
}
function exportJSON() { saveBlob(new Blob([JSON.stringify(liveData(), null, 2)], { type: "application/json" }), "Dues-backup-" + ymdNow() + ".json", "application/json"); }
function exportCSV() {
  var q = function (s) { s = String(s == null ? "" : s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }, rows = ["Date,Person,Type,Direction,Amount,Note"];
  live(S.people).forEach(function (p) { live(p.items).forEach(function (i) { rows.push([i.date, p.name, i.kind === "due" ? "Due" : "Payment", i.dir === "they" ? (i.kind === "due" ? "They owe me" : "They paid me") : (i.kind === "due" ? "I owe them" : "I paid them"), i.amt, i.note || ""].map(q).join(",")); }); });
  saveBlob(new Blob([rows.join("\n")], { type: "text/csv" }), "Dues-entries-" + ymdNow() + ".csv", "text/csv");
}
function sanitizeBackup(txt) {
  var j; try { j = JSON.parse(txt); } catch (e) { return { error: "That file isn't a valid Dues backup." }; }
  if (!j || j.app !== "dues" || !Array.isArray(j.people)) return { error: "That doesn't look like a Dues backup file." };
  var n = 0, str = function (x, m) { return String(x == null ? "" : x).slice(0, m); }, ok = [];
  j.people.slice(0, 500).forEach(function (p) {
    if (!p || typeof p.id !== "string" || !p.id || p.id.length > 40 || typeof p.name !== "string" || !p.name.trim()) return;
    var items = [];
    (Array.isArray(p.items) ? p.items : []).slice(0, 10000).forEach(function (i) {
      if (!i || typeof i.id !== "string" || !i.id || i.id.length > 40 || (i.kind !== "due" && i.kind !== "pay") || (i.dir !== "they" && i.dir !== "me")) return;
      var a = Number(i.amt); if (!isFinite(a) || a <= 0 || a > 1e10) return;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(i.date || ""))) return;
      var r = { id: i.id, kind: i.kind, dir: i.dir, amt: Math.round(a * 100) / 100, note: str(i.note, 200), date: i.date, u: Number(i.u) || 1 }; if (i.g) r.g = str(i.g, 40); items.push(r); n++;
    });
    var o = { id: p.id, name: str(p.name, 100).trim(), u: Number(p.u) || 1, items: items }; if (p.ph) o.ph = str(p.ph, 25); ok.push(o);
  });
  if (!ok.length) return { error: "No people or entries were found in that file." };
  return { people: ok, me: str(j.me, 100), pay: str(j.pay, 100), count: n };
}
function restoreSheet() { D = {}; openSheet("Restore from backup", "rest"); drawRest0(); }
function drawRest0(msg) {
  sbody('<div class="note2" style="margin-top:0">Pick a Dues backup file (.json). It is merged with what you already have, so nothing is overwritten or duplicated.</div><label class="chip2" style="cursor:pointer;background:var(--blue);color:#fff;font-weight:600;padding:10px 20px;margin-top:8px">Choose backup file<input id="bkf" type="file" accept=".json,application/json" style="display:none"></label>' + (msg ? '<div class="note2" style="color:var(--red)">' + esc(msg) + '</div>' : ''));
}
function previewRestore(txt) {
  var r = sanitizeBackup(txt); if (r.error) { drawRest0(r.error); return; }
  var mine = {}, minePeople = {}; S.people.forEach(function (p) { minePeople[p.id] = 1; p.items.forEach(function (i) { mine[i.id] = 1; }); });
  var newP = r.people.filter(function (p) { return !minePeople[p.id]; }).length, newE = 0, allE = 0;
  r.people.forEach(function (p) { p.items.forEach(function (i) { allE++; if (!mine[i.id]) newE++; }); });
  D.restore = r; sbody('<div class="kv"><div class="t2"><small>People in file</small><b>' + r.people.length + '</b></div><div class="t2"><small>Entries in file</small><b>' + allE + '</b></div><div class="t2"><small>New people</small><b>' + newP + '</b></div><div class="t2"><small>New entries</small><b>' + newE + '</b></div></div><div class="note2">' + (newE || newP ? 'Only the new items will be added. Anything you deleted after this backup stays deleted.' : 'Everything in this file is already in your app. Nothing to add.') + '</div>' + (newE || newP ? '<button class="wide" data-act="rest-go" style="margin-top:6px">Add ' + newE + ' new ' + (newE === 1 ? "entry" : "entries") + '</button>' : '<button class="ghost wide" data-act="sclose">Close</button>'));
}
function applyRestore() {
  var r = D.restore, C = window.DuesSyncCore; if (!r || !C) return;
  var m = C.merge({ me: S.me, pay: S.pay, mu: S.mu, pu: S.pu, people: S.people }, { me: r.me, pay: r.pay, mu: S.me ? 0 : 1, pu: S.pay ? 0 : 1, people: r.people });
  S.people = m.people; S.me = m.me; S.pay = m.pay; S.mu = m.mu; S.pu = m.pu; var lv = live(S.people); if (!lv.some(function (p) { return p.id === S.sel; })) S.sel = lv.length ? lv[0].id : null;
  save(); closeSheet(); render(); toast("Backup restored");
}
function backupSheet() { openSheet("Backup & data", "bk"); drawBk(); }
function counts() { var pe = live(S.people), n = 0; pe.forEach(function (p) { n += live(p.items).length; }); return { p: pe.length, e: n }; }
function drawBk(msg) {
  var u = window.DuesSync && DuesSync.user && DuesSync.user(), c = counts(), pend = window.pendingCount ? pendingCount() : 0;
  var cloud = u ? '<div class="sub" style="font-size:14px">Backed up to <b style="color:var(--ink);overflow-wrap:anywhere">' + esc(u.email) + '</b></div><div class="note2" style="margin-top:2px">' + (S.lastSync ? "Last synced " + esc(ago(S.lastSync)) + "." : "Not synced yet.") + (pend ? " " + pend + (pend === 1 ? " change is" : " changes are") + " waiting to upload." : " Everything is up to date.") + '</div><button class="wide" data-act="bksync" style="margin-top:4px">Back up now</button>'
    : window.DuesSync ? '<div class="note2" style="margin-top:0">You\'re not signed in, so your records live only on this device. Sign in to back them up and open them on a new phone.</div><button class="wide" data-sy="show">Sign in to back up</button>'
    : '<div class="note2" style="margin-top:0">Cloud backup isn\'t set up on this copy. Your records live only on this device.</div>';
  var priv = window.DuesSync ? '<div class="note2">Your records are stored in your own private account. Only you can read them, because access is tied to your sign-in. They are encrypted in transit and at rest by Google. Dues can\'t read your password.</div>' : '';
  sbody('<div class="kv"><div class="t2"><small>People</small><b>' + c.p + '</b></div><div class="t2"><small>Entries</small><b>' + c.e + '</b></div></div>' + cloud + priv +
    '<div class="mrow" data-act="bkjson"><div><b>Download backup</b><small>Everything in one file (JSON)</small></div><span>›</span></div>' +
    '<div class="mrow" data-act="bkcsv"><div><b>Download entries</b><small>A spreadsheet (CSV)</small></div><span>›</span></div>' +
    '<div class="mrow" data-act="bkrest"><div><b>Restore from backup</b><small>Merge a backup file into this app</small></div><span>›</span></div>' +
    '<div class="mrow" data-act="bkprof"><div><b>Edit profile</b><small>Your name and UPI ID on statements</small></div><span>›</span></div>' +
    '<div class="mrow" data-act="delask" data-v="data"><div><b style="color:var(--red)">Delete all my Dues data</b><small>People, entries and profile</small></div><span>›</span></div>' +
    (u ? '<div class="mrow" data-act="delask" data-v="account"><div><b style="color:var(--red)">Delete my account</b><small>Account and all cloud data</small></div><span>›</span></div>' : '') +
    (msg ? '<div class="note2" style="color:var(--red)">' + esc(msg) + '</div>' : ''));
}
function deleteSheet(kind) {
  var u = window.DuesSync && DuesSync.user && DuesSync.user(); D = { kind: kind, cf: "", pw: "" }; openSheet(kind === "account" ? "Delete account" : "Delete my data", "del");
  drawDel();
}
function drawDel(msg) {
  var acc = D.kind === "account";
  sbody('<div class="note2" style="margin-top:0;color:var(--ink)">' + (acc ? "This permanently deletes your account and every record stored in the cloud, then clears this device. Your Finance app uses the same account, so its data is deleted too. Other devices will be signed out." : "This permanently deletes every person, entry and profile detail, on this device and in your cloud backup. Your sign-in stays. Your Finance app isn't touched.") + '</div>' +
    '<button class="ghost wide" data-act="bkjson">Export my data first</button>' +
    (acc ? '<div class="note2" style="margin-bottom:4px">Enter your password to confirm it\'s you.</div><input data-f="pw" type="password" autocomplete="current-password" placeholder="Password" value="' + esc(D.pw) + '">' : '') +
    '<div class="note2" style="margin-bottom:4px">Type <b>DELETE</b> to confirm.</div><input data-f="cf" autocapitalize="characters" autocomplete="off" placeholder="DELETE" value="' + esc(D.cf) + '">' +
    (msg ? '<div class="note2" style="color:' + (/^Deleting/.test(msg) ? "var(--mute)" : "var(--red)") + '">' + esc(msg) + '</div>' : '') +
    '<button class="wide dng" style="margin-top:12px" data-act="delgo">' + (acc ? "Delete my account" : "Delete all my data") + '</button>');
}
function wipeLocal() {
  var now = Date.now(); S.people.forEach(function (p) { p.name = ""; delete p.ph; delete p.rm; p.del = true; p.u = Math.max(now, (p.u || 0) + 1); p.items = p.items.map(function (i) { return { id: i.id, del: true, u: Math.max(now, (i.u || 0) + 1) }; }); });
  S.me = ""; S.pay = ""; S.mu = tick(S.mu); S.pu = tick(S.pu); S.sel = null; F.a = ""; F.n = ""; save();
}
function doDelete() {
  if ((D.cf || "").trim() !== "DELETE") { drawDel("Type DELETE to confirm."); return; }
  var u = window.DuesSync && DuesSync.user && DuesSync.user();
  if (D.kind === "account") {
    if (!D.pw) { drawDel("Enter your password."); return; }
    D.busy = true; drawDel("Deleting…");
    DuesSync.delAccount(D.pw).then(function () {
      window.__deleted = true; try { ["dues-v2", "dues-v1", "dues-auth"].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}
      closeSheet(); document.body.innerHTML = '<div style="padding:40px 24px;text-align:center;font:16px -apple-system,sans-serif;color:#888">Your account and data were deleted.<br><br><button onclick="location.reload()" style="font:inherit;padding:12px 22px;border:0;border-radius:99px;background:#0071e3;color:#fff">Start fresh</button></div>';
    }, function (e) { var m = (e && e.message) || ""; drawDel(/INVALID_LOGIN|INVALID_PASSWORD/.test(m) ? "That password isn't right." : /fetch|network/i.test(m) || e instanceof TypeError ? "No internet connection. Try again when you're online." : "Couldn't delete the account (" + m + ").") ; });
    return;
  }
  wipeLocal(); closeSheet(); render();
  if (u) DuesSync.sync().then(function () { toast(window.pendingCount && pendingCount() ? "Deleted here. The cloud copy clears when you're online." : "All your Dues data was deleted."); });
  else toast("All your Dues data was deleted.");
}
/* recently deleted (30 days) */
var KEEP_MS = 30 * 864e5;
function deletedList() {
  var out = [], cut = Date.now() - KEEP_MS;
  S.people.forEach(function (p) {
    if (p.del) { if (p.name && p.u >= cut) out.push({ key: "p:" + p.id, u: p.u, label: p.name, sub: live(p.items).length + " entries · " + inr(Math.abs(bal(p))) }); return; }
    p.items.forEach(function (i) { if (i.del && i.amt && i.u >= cut) out.push({ key: "i:" + p.id + ":" + i.id, u: i.u, label: i.note || (i.kind === "due" ? "Due" : "Payment"), sub: p.name + " · " + inr(i.amt) }); });
  });
  return out.sort(function (a, b) { return b.u - a.u; });
}
function recentSheet() { openSheet("Recently deleted", "rd"); drawRd(); }
function drawRd() {
  var L = deletedList();
  sbody('<div class="note2" style="margin-top:0">Deleted people and entries can be restored for 30 days. After that they are removed for good.</div>' + (L.length ? L.map(function (x) { return '<div class="age"><div class="m"><div style="font-weight:600;overflow-wrap:anywhere">' + esc(x.label) + '</div><div class="sub" style="font-size:13px">' + esc(x.sub) + ' · deleted ' + esc(ago(x.u)) + '</div></div><button class="ghost sm" data-act="rdrest" data-v="' + esc(x.key) + '">Restore</button></div>'; }).join("") : '<div class="empty" style="padding:24px 0">Nothing deleted recently.</div>'));
}
function restoreItem(key) {
  var a = String(key).split(":");
  if (a[0] === "p") { var p = S.people.find(function (x) { return x.id === a[1]; }); if (!p || !p.del) return; delete p.del; p.u = tick(p.u); S.sel = p.id; }
  else { var it = itemBy(a[1], a[2]); if (!it || !it.del) return; delete it.del; it.u = tick(it.u); }
  save(); render(); drawRd(); toast("Restored");
}
function drawMore() {
  var el = $("more"); if (!el) return; var n = deletedList().length;
  el.innerHTML = '<div class="mrow" data-act="bk"><div><b>Backup & data</b><small>Export, restore and delete</small></div><span>›</span></div><div class="mrow" data-act="sec"><div><b>Security</b><small>' + (lockOn() ? "App lock is on" : "App lock is off") + '</small></div><span>›</span></div><div class="mrow" data-act="rd"><div><b>Recently deleted</b><small>' + (n ? n + (n === 1 ? " item" : " items") + " you can restore" : "Nothing to restore") + '</small></div><span>›</span></div>';
}
document.addEventListener("click", function (e) {
  var b = e.target.closest("[data-act]"); if (!b) return; var a = b.dataset.act;
  if (a === "bk") backupSheet(); else if (a === "rd") recentSheet();
  else if (a === "bksync") { if (window.DuesSync) DuesSync.sync().then(function () { drawBk(); }); }
  else if (a === "bkjson") exportJSON(); else if (a === "bkcsv") exportCSV(); else if (a === "bkrest") restoreSheet();
  else if (a === "bkprof") { closeSheet(); setTimeout(function () { var m = $("me"); m.scrollIntoView({ behavior: "smooth", block: "center" }); m.focus(); }, 280); }
  else if (a === "rest-go") applyRestore();
  else if (a === "delask") deleteSheet(b.dataset.v); else if (a === "delgo") doDelete();
  else if (a === "rdrest") restoreItem(b.dataset.v);
});
document.addEventListener("change", function (e) {
  var t = e.target;
  if (t.id === "bkf" && t.files && t.files[0]) { var fr = new FileReader(); fr.onload = function () { previewRestore(String(fr.result)); }; fr.onerror = function () { drawRest0("Couldn't read that file."); }; fr.readAsText(t.files[0]); }
});
/* ---------- search & filters ---------- */
var FL = { q: "", s: "all", d1: "", d2: "", a1: "", a2: "", adv: false };
function advActive() { return !!(FL.d1 || FL.d2 || FL.a1 || FL.a2); }
function filtersActive() { return !!(FL.q.trim() || FL.s !== "all" || advActive()); }
function inRange(i) {
  if (FL.d1 && i.date < FL.d1) return false; if (FL.d2 && i.date > FL.d2) return false;
  var a1 = parseFloat(FL.a1), a2 = parseFloat(FL.a2); if (!isNaN(a1) && i.amt < a1) return false; if (!isNaN(a2) && i.amt > a2) return false; return true;
}
function entryHit(i, q) {
  if ((i.note || "").toLowerCase().indexOf(q) >= 0) return true;
  if (/^[₹\d.,\s]+$/.test(q) && /\d/.test(q)) { var n = parseFloat(q.replace(/[₹,\s]/g, "")); return !isNaN(n) && Math.abs(i.amt - n) < 0.005; }
  return false;
}
function peopleView() {
  var q = FL.q.trim().toLowerCase();
  return live(S.people).filter(function (p) {
    var b = bal(p), its = live(p.items);
    if (FL.s === "rec" && !(b > 0)) return false; if (FL.s === "owe" && !(b < 0)) return false; if (FL.s === "set" && !(b === 0 && its.length > 0)) return false;
    if (advActive() && !its.some(inRange)) return false;
    if (q && p.name.toLowerCase().indexOf(q) < 0 && !its.some(function (i) { return (!advActive() || inRange(i)) && entryHit(i, q); })) return false;
    return true;
  });
}
function matchEntries() {
  var q = FL.q.trim().toLowerCase(); if (!q && !advActive()) return []; var out = [];
  peopleView().forEach(function (p) { live(p.items).forEach(function (i) { if (advActive() && !inRange(i)) return; if (q && !entryHit(i, q)) return; out.push({ p: p, i: i }); }); });
  return out.sort(function (a, b) { return a.i.date < b.i.date ? 1 : a.i.date > b.i.date ? -1 : 0; });
}
function drawFilters() {
  var el = $("fch"); if (!el) return; var ae = document.activeElement; if (ae && ae.tagName === "INPUT" && el.contains(ae)) return;
  var chips = [["all", "All"], ["rec", "Receive"], ["owe", "Owe"], ["set", "Settled"]].map(function (c) { return '<button class="fchip' + (FL.s === c[0] ? " on" : "") + '" data-act="fs" data-v="' + c[0] + '">' + c[1] + '</button>'; }).join("");
  el.innerHTML = '<div class="fchips">' + chips + '<button class="fchip' + (FL.adv || advActive() ? " on" : "") + '" data-act="fadv">Date & amount' + (advActive() ? " •" : "") + '</button>' + (filtersActive() ? '<button class="fchip" style="color:var(--red)" data-act="fclr">Clear</button>' : '') + '</div>' +
    (FL.adv ? '<div class="adv"><div><label>From date</label><input data-fl="d1" type="date" value="' + esc(FL.d1) + '"></div><div><label>To date</label><input data-fl="d2" type="date" value="' + esc(FL.d2) + '"></div><div><label>Min amount</label><input data-fl="a1" type="text" inputmode="decimal" autocomplete="off" placeholder="₹ 0" value="' + esc(FL.a1) + '"></div><div><label>Max amount</label><input data-fl="a2" type="text" inputmode="decimal" autocomplete="off" placeholder="₹ any" value="' + esc(FL.a2) + '"></div></div>' : '');
}
function drawMatches() {
  var el = $("mres"); if (!el) return; var L = matchEntries();
  if (!filtersActive() || (!FL.q.trim() && !advActive())) { el.innerHTML = ""; return; }
  el.innerHTML = '<div class="mres"><h4>' + (L.length ? L.length + (L.length === 1 ? " matching entry" : " matching entries") : "No matching entries") + '</h4>' + L.slice(0, 8).map(function (x) {
    return '<div class="mi" data-act="gosel" data-id="' + x.p.id + '"><div class="m"><div class="n">' + esc(x.i.note || (x.i.kind === "due" ? "Due" : "Payment")) + '</div><div class="t">' + esc(x.p.name) + ' · ' + esc(dfmt(x.i.date)) + '</div></div><span class="amt ' + (x.i.kind === "pay" ? "pay" : sg(x.i) > 0 ? "pos" : "neg") + '">' + (sg(x.i) > 0 ? "+" : "−") + inr(x.i.amt) + '</span></div>';
  }).join("") + (L.length > 8 ? '<div class="note2">Showing the 8 newest. Narrow the search to see others.</div>' : '') + '</div>';
}
function dfmt(d) { var x = new Date(d + "T00:00:00"); return isNaN(x) ? d : x.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }); }
document.addEventListener("click", function (e) {
  var b = e.target.closest("[data-act]"); if (!b) return; var a = b.dataset.act;
  if (a === "fs") { FL.s = b.dataset.v; render(); }
  else if (a === "fadv") { FL.adv = !FL.adv; render(); }
  else if (a === "fclr") { FL = { q: "", s: "all", d1: "", d2: "", a1: "", a2: "", adv: false }; $("ps").value = ""; render(); }
  else if (a === "gosel") { S.sel = b.dataset.id; save(); render(); var m = $("main"); if (m && m.scrollIntoView) m.scrollIntoView({ behavior: "smooth", block: "start" }); }
});
document.addEventListener("input", function (e) {
  var t = e.target; if (t.id === "ps") { FL.q = t.value; render(); } else if (t.dataset && t.dataset.fl) { if (/^a[12]$/.test(t.dataset.fl)) cleanAmt(t); FL[t.dataset.fl] = t.value; render(); }
});
/* ---------- offline & sync status ---------- */
function pendingCount() {
  var ls = S.lastSync || 0, n = 0; S.people.forEach(function (p) { if ((p.u || 0) > ls) n++; p.items.forEach(function (i) { if ((i.u || 0) > ls) n++; }); }); return n;
}
window.addEventListener("online", function () { if (window.redrawSync) redrawSync(); });
window.addEventListener("offline", function () { if (window.redrawSync) redrawSync(); toast("You're offline. Changes are saved on this device."); });
/* ---------- group expense splitting ---------- */
function splitSheet() { D = { tot: "", note: "", date: today(), payer: "me", who: {}, me: true, mode: "eq", cust: {}, nn: "" }; openSheet("Split a bill", "split"); drawSplit(); }
function paise(x) { var n = parseFloat(x); return isFinite(n) && n > 0 ? Math.round(n * 100) : 0; }
function parts() {
  var out = []; if (D.payer === "me" || D.me) out.push({ k: "me", name: "You" });
  live(S.people).forEach(function (p) { if (D.who[p.id] || D.payer === p.id) out.push({ k: p.id, name: p.name }); });
  return out;
}
function shares() {
  var P = parts(), T = paise(D.tot), N = P.length, out = {}; if (!N || !T) return out;
  if (D.mode === "cust") { P.forEach(function (x) { out[x.k] = paise(D.cust[x.k]); }); return out; }
  var base = Math.floor(T / N), rem = T - base * N; P.forEach(function (x) { out[x.k] = base; });
  var absorb = D.payer; out[absorb] = (out[absorb] || 0) + rem; return out;
}
function splitDyn() {
  var P = parts(), SH2 = shares(), T = paise(D.tot), sum = 0; P.forEach(function (x) { sum += SH2[x.k] || 0; });
  var rows = D.mode === "cust" ? "" : P.map(function (x) { return '<div class="sprow"><span class="nm">' + esc(x.name) + (x.k === D.payer ? ' <span class="sub" style="font-size:12px">paid</span>' : '') + '</span><b class="amt">' + inr((SH2[x.k] || 0) / 100) + '</b></div>'; }).join("");
  var summ = "", ok = T > 0 && P.length >= 2;
  if (T && D.mode === "cust") { var diff = T - sum; summ = diff === 0 ? "" : (diff > 0 ? inr(diff / 100) + " still to assign" : inr(-diff / 100) + " too much"); if (diff !== 0) ok = false; }
  if (ok) { if (D.payer === "me") { var rec = 0; P.forEach(function (x) { if (x.k !== "me") rec += SH2[x.k] || 0; }); summ = "You'll receive " + inr(rec / 100) + " in total"; } else { var py = findP(D.payer), mine = SH2.me || 0; summ = mine > 0 ? "You'll owe " + (py ? py.name : "them") + " " + inr(mine / 100) : "Nothing for you to pay"; } }
  return { rows: rows, summ: summ, ok: ok };
}
function splitSum(d, msg) { return (d.summ ? '<div class="note2" style="font-weight:600;color:' + (d.ok ? "var(--ink)" : "var(--red)") + '">' + esc(d.summ) + '</div>' : '') + (msg ? '<div class="note2" style="color:var(--red)">' + esc(msg) + '</div>' : ''); }
function custRows() { return parts().map(function (x) { return '<div class="sprow"><span class="nm">' + esc(x.name) + (x.k === D.payer ? ' <span class="sub" style="font-size:12px">paid</span>' : '') + '</span><input data-cu="' + x.k + '" type="text" inputmode="decimal" autocomplete="off" placeholder="0" value="' + (D.cust[x.k] == null ? "" : esc(D.cust[x.k])) + '"></div>'; }).join(""); }
/* full redraw: only for structural changes (who paid, who shares, mode). Typing never calls this. */
function drawSplit(msg) {
  var people = live(S.people), dyn = splitDyn();
  var chip = function (k, name, on, locked) { return '<button class="chip2' + (on ? " on" : "") + '" data-act="spt" data-v="' + k + '"' + (locked ? ' style="opacity:.75"' : '') + '>' + esc(name) + '</button>'; };
  var h = '<div style="display:flex;align-items:center;gap:8px;margin:2px 0 8px"><span style="font-size:30px;font-weight:700;color:var(--mute)">₹</span><input id="sptot" data-f="tot" type="text" inputmode="decimal" autocomplete="off" placeholder="Total bill" value="' + esc(D.tot) + '" style="font-size:28px;font-weight:700;background:none;border:0;padding:0;min-height:52px"></div>' +
    '<input data-f="note" placeholder="What was it for? (e.g. Dinner)" value="' + esc(D.note) + '"><input data-f="date" type="date" value="' + esc(D.date) + '" style="margin-top:8px">' +
    '<div class="note2" style="margin-bottom:4px">Who paid the bill?</div><div class="seg"><button data-act="sppay" data-v="me" class="' + (D.payer === "me" ? "on" : "") + '">I paid</button><button data-act="sppay" data-v="x" class="' + (D.payer !== "me" ? "on" : "") + '">Someone else paid</button></div>';
  if (D.payer !== "me") h += '<div class="chips">' + people.map(function (p) { return chip("pay:" + p.id, p.name, D.payer === p.id); }).join("") + '</div>' + (people.length ? '' : '<div class="note2">Add a person below first.</div>');
  h += '<div class="note2" style="margin-bottom:4px">Who is sharing it?</div><div class="chips">' + (D.payer === "me" ? chip("me", "You (paid)", true, true) : chip("me", "You", D.me)) + people.map(function (p) { return chip(p.id, p.name, !!D.who[p.id] || D.payer === p.id, D.payer === p.id); }).join("") + '</div>' +
    '<div class="fx" style="margin-bottom:10px"><input data-f="nn" placeholder="Add someone new" value="' + esc(D.nn) + '"><button class="ghost sm" data-act="spnew" style="flex:none">Add</button></div>' +
    '<div class="seg"><button data-act="spmode" data-v="eq" class="' + (D.mode === "eq" ? "on" : "") + '">Split equally</button><button data-act="spmode" data-v="cust" class="' + (D.mode === "cust" ? "on" : "") + '">Custom amounts</button></div>' +
    '<div id="spshares">' + (D.mode === "cust" ? custRows() : dyn.rows) + '</div><div id="spsum">' + splitSum(dyn, msg) + '</div><button class="wide" style="margin-top:10px" data-act="spgo">Create split</button>';
  sbody(h);
}
/* light update: refresh only the computed numbers, leave every input untouched */
function updSplit(msg) { var d = splitDyn(), sh = $("spshares"), sm = $("spsum"); if (D.mode !== "cust" && sh) sh.innerHTML = d.rows; if (sm) sm.innerHTML = splitSum(d, msg); }
function createSplit() {
  if (D.busy) return; var P = parts(), SH2 = shares(), T = paise(D.tot);
  if (!(T > 0)) { drawSplit("Enter the total bill."); return; } if (P.length < 2) { drawSplit("Choose at least one other person to share with."); return; }
  var sum = 0; P.forEach(function (x) { sum += SH2[x.k] || 0; }); if (sum !== T) { drawSplit("The shares don't add up to the total yet."); return; }
  D.busy = true; var g = "s" + uid(), note = ((D.note || "Split").trim() || "Split") + " (split " + P.length + ")", made = [], now = Date.now();
  var refs = [], push = function (p, dir, amt) { var rec = { id: uid(), kind: "due", dir: dir, amt: amt / 100, note: note, date: D.date || today(), g: g, u: now }; p.items.push(rec); made.push(rec); refs.push([p.id, rec.id]); };
  if (D.payer === "me") P.forEach(function (x) { if (x.k !== "me" && SH2[x.k] > 0) push(findP(x.k), "they", SH2[x.k]); });
  else if (SH2.me > 0) push(findP(D.payer), "me", SH2.me);
  if (!made.length) { D.busy = false; drawSplit("There's nothing to record: your share is ₹0."); return; }
  var first = D.payer === "me" ? (P.find(function (x) { return x.k !== "me"; }) || {}).k : D.payer; if (first) S.sel = first;
  save(); closeSheet(); render();
  toastA("Split created · " + made.length + (made.length === 1 ? " entry" : " entries"), "Undo", function () { refs.forEach(function (r) { var it = itemBy(r[0], r[1]); if (it) { it.del = true; it.u = tick(it.u); } }); save(); render(); toast("Split undone"); }, 8000);
}
document.addEventListener("click", function (e) {
  var b = e.target.closest("[data-act]"); if (!b) return; var a = b.dataset.act, v = b.dataset.v;
  if (a === "split") splitSheet();
  else if (a === "sppay") { if (v === "me") { D.payer = "me"; } else { var f = live(S.people)[0]; D.payer = f ? f.id : "me"; if (f) D.who[f.id] = true; } drawSplit(); }
  else if (a === "spt") { if (v.indexOf("pay:") === 0) { D.payer = v.slice(4); D.who[D.payer] = true; } else if (v === "me") { if (D.payer !== "me") D.me = !D.me; } else if (D.payer !== v) D.who[v] = !D.who[v]; drawSplit(); }
  else if (a === "spmode") { D.mode = v; drawSplit(); }
  else if (a === "spnew") { var n = (D.nn || "").trim(); if (!n) return; var ex = live(S.people).find(function (x) { return x.name.trim().toLowerCase() === n.toLowerCase(); }), p = ex; if (!p) { p = { id: uid(), name: n, items: [], u: Date.now() }; S.people.push(p); save(); render(); } D.who[p.id] = true; D.nn = ""; drawSplit(); }
  else if (a === "spgo") createSplit();
});
document.addEventListener("input", function (e) {
  var t = e.target; if (SH !== "split") return;
  if (t.dataset && t.dataset.f === "tot") { D.tot = cleanAmt(t); updSplit(); }
  else if (t.dataset && t.dataset.cu) { D.cust[t.dataset.cu] = cleanAmt(t); updSplit(); }
});
/* ---------- monthly summary ---------- */
function curM() { return today().slice(0, 7); }
function msh(m, d) { var p = m.split("-"), x = new Date(+p[0], +p[1] - 1 + d, 1); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0"); }
function mlab(m) { var p = m.split("-"); return new Date(+p[0], +p[1] - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" }); }
function mshortL(m) { var p = m.split("-"); return new Date(+p[0], +p[1] - 1, 1).toLocaleDateString("en-IN", { month: "short" }); }
function sumFor(m) {
  var r = { lent: 0, borrowed: 0, received: 0, repaid: 0 }, end = m + "-31", recv = 0, pay = 0;
  live(S.people).forEach(function (p) {
    var net = 0; live(p.items).forEach(function (i) {
      if (i.date.slice(0, 7) === m) { if (i.kind === "due") { if (i.dir === "they") r.lent += i.amt; else r.borrowed += i.amt; } else { if (i.dir === "they") r.received += i.amt; else r.repaid += i.amt; } }
      if (i.date <= end) net += sg(i) * i.amt;
    }); net = Math.round(net * 100) / 100; if (net > 0) recv += net; else if (net < 0) pay -= net;
  });
  r.recv = Math.round(recv * 100) / 100; r.pay = Math.round(pay * 100) / 100; r.lent = Math.round(r.lent * 100) / 100; r.borrowed = Math.round(r.borrowed * 100) / 100; r.received = Math.round(r.received * 100) / 100; r.repaid = Math.round(r.repaid * 100) / 100; return r;
}
function agingList() {
  var out = [], now = new Date(today() + "T00:00:00");
  live(S.people).forEach(function (p) {
    var net = bal(p); if (!(net > 0)) return;
    var L = live(p.items).filter(function (i) { return i.kind === "due" && i.dir === "they"; }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }), acc = 0, oldest = null;
    for (var k = 0; k < L.length; k++) { acc += L[k].amt; oldest = L[k].date; if (acc >= net - 0.005) break; }
    if (!oldest) return; out.push({ p: p, amt: net, days: Math.max(0, Math.floor((now - new Date(oldest + "T00:00:00")) / 864e5)), since: oldest });
  });
  return out.sort(function (a, b) { return b.days - a.days; });
}
function drawSumCard() {
  var el = $("sumcard"); if (!el) return; var m = curM(), r = sumFor(m), n = counts();
  el.innerHTML = '<div class="sumc" data-act="sum"><div class="m"><b>Monthly summary</b><small>' + (n.e ? esc(mlab(m)) + " · lent " + inr(r.lent) + " · received " + inr(r.received) : "Add entries to see your monthly trends") + '</small></div><span class="ch">›</span></div>';
}
function sumSheet() { D = { m: curM() }; openSheet("Monthly summary", "sum"); drawSum(); }
function drawSum() {
  var m = D.m, r = sumFor(m), ag = agingList(), series = [];
  for (var k = 5; k >= 0; k--) { var mm = msh(m, -k), s2 = sumFor(mm); series.push({ m: mm, l: s2.lent, r: s2.received }); }
  var mx = Math.max.apply(null, series.map(function (x) { return Math.max(x.l, x.r); }).concat([1])), svg = '<svg viewBox="0 0 300 130" width="100%" style="max-width:420px;display:block;margin:6px auto 0">';
  series.forEach(function (x, i) { var X = i * 50 + 8, hl = x.l / mx * 84, hr = x.r / mx * 84; svg += '<rect x="' + (X + 4) + '" y="' + (96 - hl) + '" width="15" height="' + Math.max(hl, 1.5) + '" rx="4" fill="var(--blue)"/><rect x="' + (X + 23) + '" y="' + (96 - hr) + '" width="15" height="' + Math.max(hr, 1.5) + '" rx="4" fill="var(--green)"/><text x="' + (X + 21) + '" y="116" text-anchor="middle" font-size="11" fill="' + (x.m === m ? "var(--ink)" : "var(--mute)") + '" font-weight="' + (x.m === m ? 700 : 400) + '">' + mshortL(x.m) + '</text>'; });
  svg += '</svg><div style="display:flex;gap:16px;justify-content:center;color:var(--mute);font-size:12px;margin-top:4px"><span><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--blue);margin-right:6px"></i>Lent</span><span><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--green);margin-right:6px"></i>Received</span></div>';
  sbody('<div class="fx" style="justify-content:space-between;margin-bottom:10px"><button class="ic-btn" style="width:44px;min-width:44px;padding:0;background:var(--fill);color:var(--blue);box-shadow:none" data-act="sm" data-v="-1" aria-label="Previous month">‹</button><b style="font-size:17px">' + esc(mlab(m)) + '</b><button class="ic-btn" style="width:44px;min-width:44px;padding:0;background:var(--fill);color:var(--blue);box-shadow:none" data-act="sm" data-v="1" aria-label="Next month">›</button></div>' +
    '<div class="kv"><div class="t2"><small>Money lent</small><b>' + inr(r.lent) + '</b></div><div class="t2"><small>Money borrowed</small><b>' + inr(r.borrowed) + '</b></div><div class="t2"><small>Payments received</small><b class="pos">' + inr(r.received) + '</b></div><div class="t2"><small>Payments made</small><b>' + inr(r.repaid) + '</b></div></div>' +
    '<div class="kv"><div class="t2"><small>Outstanding to receive</small><b class="pos">' + inr(r.recv) + '</b></div><div class="t2"><small>Outstanding to pay</small><b class="neg">' + inr(r.pay) + '</b></div></div><div class="note2" style="margin-top:0">Outstanding balances are as of the end of ' + esc(mshortL(m)) + ', counting everything before it.</div>' +
    '<h2 style="margin:14px 0 0">Lending and repayments</h2>' + svg +
    '<h2 style="margin:18px 0 4px">Delayed repayments</h2>' + (ag.length ? ag.slice(0, 5).map(function (x) { return '<div class="age"><div class="m"><div style="font-weight:600;overflow-wrap:anywhere">' + esc(x.p.name) + '</div><div class="sub" style="font-size:13px">Owes ' + inr(x.amt) + ' · oldest since ' + esc(dfmt(x.since)) + '</div></div><b class="' + (x.days > 30 ? "r" : x.days > 14 ? "o" : "") + '">' + (x.days === 0 ? "Today" : x.days + (x.days === 1 ? " day" : " days")) + '</b></div>'; }).join("") + '<div class="note2">Repayments are counted against the oldest amount first.</div>' : '<div class="note2" style="margin-top:4px">No one owes you anything right now.</div>') +
    '<button class="ghost wide" style="margin-top:12px" data-act="sumpdf">Download summary (PDF)</button>');
}
function makeSummaryPdf() {
  var J = window.jspdf; if (!J) { toast("PDF tool didn't load. Reload and try again."); return; }
  var m = D.m, r = sumFor(m), ag = agingList(), d = new J.jsPDF({ unit: "mm", format: "a4" }), W = 210, M = 18, y = 24, G = [134, 134, 139], K = [29, 29, 31], rs2 = function (n) { return "Rs. " + num(n); };
  function T(x, yy, s, o) { d.text(String(s), x, yy, o); } function need(h) { if (y + h > 276) { d.addPage(); y = 24; } }
  d.setFont("helvetica", "bold"); d.setFontSize(9); d.setTextColor(G[0], G[1], G[2]); T(M, y, "MONTHLY SUMMARY"); y += 10; d.setFontSize(24); d.setTextColor(K[0], K[1], K[2]); T(M, y, mlab(m)); y += 8;
  d.setFont("helvetica", "normal"); d.setFontSize(9); d.setTextColor(G[0], G[1], G[2]); T(M, y, (S.me ? "Prepared for " + S.me + " on " : "Prepared on ") + dfmt(today())); y += 10;
  [["MONEY LENT", r.lent, [0, 113, 227]], ["MONEY BORROWED", r.borrowed, K], ["PAYMENTS RECEIVED", r.received, [36, 138, 61]], ["PAYMENTS MADE", r.repaid, K]].forEach(function (c, i) { var x = M + (i % 2) * 88, yy = y + Math.floor(i / 2) * 26; d.setFillColor(245, 245, 247); d.roundedRect(x, yy, 84, 22, 4, 4, "F"); d.setFont("helvetica", "bold"); d.setFontSize(7.5); d.setTextColor(G[0], G[1], G[2]); T(x + 6, yy + 8, c[0]); d.setFontSize(13); d.setTextColor(c[2][0], c[2][1], c[2][2]); T(x + 6, yy + 17, rs2(c[1])); }); y += 58;
  d.setFont("helvetica", "bold"); d.setFontSize(8); d.setTextColor(G[0], G[1], G[2]); T(M, y, "OUTSTANDING AT END OF " + mshortL(m).toUpperCase()); y += 3; d.setDrawColor(232, 232, 237); d.line(M, y, W - M, y); y += 8;
  d.setFontSize(10); d.setFont("helvetica", "normal"); d.setTextColor(K[0], K[1], K[2]); T(M, y, "To receive"); d.setFont("helvetica", "bold"); d.setTextColor(36, 138, 61); T(W - M, y, rs2(r.recv), { align: "right" }); y += 8; d.setFont("helvetica", "normal"); d.setTextColor(K[0], K[1], K[2]); T(M, y, "To pay"); d.setFont("helvetica", "bold"); d.setTextColor(215, 0, 21); T(W - M, y, rs2(r.pay), { align: "right" }); y += 14;
  d.setFont("helvetica", "bold"); d.setFontSize(8); d.setTextColor(G[0], G[1], G[2]); T(M, y, "LAST 6 MONTHS"); y += 3; d.line(M, y, W - M, y); y += 7;
  for (var k = 5; k >= 0; k--) { need(8); var mm = msh(m, -k), s2 = sumFor(mm); d.setFont("helvetica", mm === m ? "bold" : "normal"); d.setFontSize(10); d.setTextColor(K[0], K[1], K[2]); T(M, y, mlab(mm)); d.setFont("helvetica", "normal"); d.setTextColor(G[0], G[1], G[2]); T(M + 78, y, "Lent " + rs2(s2.lent)); T(W - M, y, "Received " + rs2(s2.received), { align: "right" }); y += 7.5; }
  y += 6; need(20); d.setFont("helvetica", "bold"); d.setFontSize(8); d.setTextColor(G[0], G[1], G[2]); T(M, y, "DELAYED REPAYMENTS"); y += 3; d.line(M, y, W - M, y); y += 7;
  if (!ag.length) { d.setFont("helvetica", "normal"); d.setFontSize(10); T(M, y, "No one owes you anything right now."); y += 8; }
  ag.slice(0, 8).forEach(function (x) { need(8); d.setFont("helvetica", "normal"); d.setFontSize(10); d.setTextColor(K[0], K[1], K[2]); T(M, y, x.p.name.slice(0, 30)); d.setTextColor(G[0], G[1], G[2]); T(M + 78, y, rs2(x.amt)); d.setFont("helvetica", "bold"); var c = x.days > 30 ? [215, 0, 21] : x.days > 14 ? [201, 52, 0] : K; d.setTextColor(c[0], c[1], c[2]); T(W - M, y, x.days + (x.days === 1 ? " day" : " days"), { align: "right" }); y += 7.5; });
  need(14); y += 8; d.setFont("helvetica", "normal"); d.setFontSize(8); d.setTextColor(G[0], G[1], G[2]); T(W / 2, y, "Created by Sattwik Samanta", { align: "center" });
  saveBlob(d.output("blob"), "Dues-summary-" + m + ".pdf", "application/pdf");
}
document.addEventListener("click", function (e) {
  var b = e.target.closest("[data-act]"); if (!b) return; var a = b.dataset.act;
  if (a === "sum") sumSheet(); else if (a === "sm") { D.m = msh(D.m, +b.dataset.v); drawSum(); } else if (a === "sumpdf") makeSummaryPdf();
});
function flushNow() { if (window.DuesSync && DuesSync.user() && DuesSync.changed()) DuesSync.sync(); }
window.addEventListener("app-pause", flushNow);
window.__back = function () { if (typeof LK !== "undefined" && LK.locked) return false; if (SH) { closeSheet(); return true; } return false; };
render();
