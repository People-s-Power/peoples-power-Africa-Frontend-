/*
 * People Power app pop-up: "Install the app" + "Turn on notifications".
 * peoplespower.live only (its own app, its own notifications; not the ExpertHub app).
 *
 * - Signed-in users only (cookie __ed_KEY), a few seconds after the page loads.
 * - Android Chrome/Edge: one button installs (beforeinstallprompt) and turns on notifications.
 * - Other Android browsers: how to install from the menu, plus a notifications button.
 * - iPhone/iPad: Share -> Add to Home Screen (iPhones only allow notifications in the installed app).
 * - Inside the installed app: "Turn on notifications" if they are still off.
 * - In-app browsers (Telegram, WhatsApp, Instagram...): open in Chrome/Safari + Copy link.
 * - Hidden when there is nothing to do. "Not now" / x snoozes it for 7 days. ?install=1 forces it.
 * - When notifications are already allowed, the phone is (re)subscribed silently.
 */
(function () {
  if (typeof window === "undefined" || window.__ppApp) return;
  window.__ppApp = true;

  var script = document.currentScript;
  var API = (script && script.getAttribute("data-api")) || "https://people-powapi-v5-5ifxz.ondigitalocean.app/api/v5";
  var SNOOZE_KEY = "pp-app-snooze";
  var SNOOZE_DAYS = 7;
  var SKIP = /^\/(login|auth|signup|register|buildprofile|startcamp|create|editcamp|promote|wallet|checkout|payment|live\/studio)(\/|$)/i;
  var G = "#18C73E", D = "#0B6E4F";

  var ua = navigator.userAgent || "";
  var isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/i.test(ua);
  var isMobile = isIOS || isAndroid || /Mobi/i.test(ua);
  var inApp = /Telegram|WhatsApp|FBAN|FBAV|Instagram|Line\/|; wv\)/i.test(ua);
  var isSamsung = /SamsungBrowser/i.test(ua);
  var force = /[?&]install=1\b/.test(location.search);

  function token() {
    var m = document.cookie.match(/(?:^|; )__ed_KEY=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : "";
  }
  function installed() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
  }
  function pushSupported() {
    return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  }
  function snoozed() {
    if (force) return false;
    try {
      var t = +localStorage.getItem(SNOOZE_KEY) || 0;
      return Date.now() < t;
    } catch (e) {
      return false;
    }
  }
  function snooze() {
    try {
      localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 864e5));
    } catch (e) {}
  }

  // ---- service worker + push -------------------------------------------------
  var swReady = null;
  if ("serviceWorker" in navigator) {
    swReady = navigator.serviceWorker.register("/sw.js").then(function () {
      return navigator.serviceWorker.ready;
    }).catch(function () { return null; });
  }

  function b64ToBytes(b64) {
    var pad = "=".repeat((4 - (b64.length % 4)) % 4);
    var raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function api(path, body) {
    return fetch(API + path, {
      method: body ? "POST" : "GET",
      headers: Object.assign({ Authorization: "Bearer " + token() }, body ? { "Content-Type": "application/json" } : {}),
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); });
  }
  var pushConfig = null;
  function getPushConfig() {
    if (!pushConfig) pushConfig = api("/push/config").catch(function () { return { enabled: false }; });
    return pushConfig;
  }
  // Subscribe this phone to People Power notifications (stored as the People Power app on the server).
  function subscribe() {
    if (!pushSupported() || !swReady || !token()) return Promise.resolve(false);
    return Promise.all([getPushConfig(), swReady]).then(function (r) {
      var cfg = r[0], reg = r[1];
      if (!cfg || !cfg.enabled || !cfg.publicKey || !reg) return false;
      return reg.pushManager.getSubscription().then(function (sub) {
        return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(cfg.publicKey) });
      }).then(function (sub) {
        return api("/push/subscribe", { subscription: sub.toJSON(), ua: ua.slice(0, 300) }).then(function () { return true; });
      });
    }).catch(function () { return false; });
  }
  function askNotifications() {
    if (!pushSupported()) return Promise.resolve(false);
    if (Notification.permission === "granted") return subscribe();
    if (Notification.permission === "denied") return Promise.resolve(false);
    return Promise.resolve(Notification.requestPermission()).then(function (p) {
      return p === "granted" ? subscribe() : false;
    });
  }

  var deferred = null;
  var ready = false; // start() has run for this page
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
    var v0 = card && card.getAttribute("data-v");
    if (v0 === "manual" || v0 === "desktop-push") render(); // upgrade to one-tap install
    else if (!card && ready && !snoozed()) render(); // Chrome's install event came after the check
  });
  window.addEventListener("appinstalled", function () { hide(); });

  // ---- UI --------------------------------------------------------------------
  var css =
    "#pp-app{position:fixed;inset:0;z-index:2147483000;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;opacity:0;transition:opacity .25s}" +
    "#pp-app.on{opacity:1}#pp-app *{box-sizing:border-box}" +
    "#pp-app .dim{position:absolute;inset:0;background:rgba(6,40,28,.55)}" +
    "#pp-app .sheet{position:absolute;left:0;right:0;bottom:0;background:#fff;border-radius:22px 22px 0 0;overflow:hidden;box-shadow:0 -10px 40px rgba(0,0,0,.25);padding-bottom:env(safe-area-inset-bottom,0);transform:translateY(30px);transition:transform .3s}" +
    "#pp-app.on .sheet{transform:none}" +
    "#pp-app.desk .dim{display:none}#pp-app.desk{inset:auto 24px 24px auto;width:400px}#pp-app.desk .sheet{position:relative;border-radius:20px}" +
    "#pp-app .hero{background:linear-gradient(150deg," + D + " 0%," + G + " 100%);color:#fff;padding:22px 20px 18px;position:relative;text-align:center}" +
    "#pp-app .grab{width:44px;height:5px;border-radius:3px;background:rgba(255,255,255,.55);margin:-10px auto 14px}" +
    "#pp-app .x{position:absolute;top:12px;right:14px;width:30px;height:30px;border-radius:50%;border:0;background:rgba(255,255,255,.2);color:#fff;font-size:18px;line-height:30px;cursor:pointer}" +
    "#pp-app .icon{width:68px;height:68px;border-radius:17px;background:#fff;margin:0 auto 10px;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 18px rgba(0,0,0,.2)}" +
    "#pp-app .icon img{width:50px;height:50px}" +
    "#pp-app h2{margin:0;font-size:20px;font-weight:800;color:#fff!important;letter-spacing:-.2px}" +
    "#pp-app .tag{margin-top:3px;font-size:13px;font-weight:600;color:#fff!important;opacity:.95}" +
    "#pp-app .body{padding:16px 18px 4px}" +
    "#pp-app .lead{font-size:14px;line-height:1.45;color:#374151;margin:0 0 12px;text-align:center}" +
    "#pp-app .row{display:flex;align-items:center;gap:12px;padding:11px 12px;border:1px solid #e6efe9;border-radius:14px;margin-bottom:10px;background:#fbfefc}" +
    "#pp-app .ic{width:36px;height:36px;border-radius:11px;background:#e7f9ec;display:flex;align-items:center;justify-content:center;flex-shrink:0}" +
    "#pp-app .n{width:24px;height:24px;border-radius:50%;background:" + D + ";color:#fff;font-size:12px;font-weight:800;display:flex;align-items:center;justify-content:center;flex-shrink:0}" +
    "#pp-app .t{flex:1;font-size:12.5px;color:#6b7280;line-height:1.35}" +
    "#pp-app .t b{display:block;font-size:14.5px;color:#111827;margin-bottom:1px}" +
    "#pp-app .chip{display:inline-flex;align-items:center;gap:4px;background:#f3f4f6;border-radius:6px;padding:1px 6px;font-weight:700;color:#111}" +
    "#pp-app .cta{display:block;width:100%;border:0;border-radius:14px;padding:14px;font-size:16px;font-weight:800;background:" + G + ";color:#fff;margin:6px 0 6px;box-shadow:0 6px 16px rgba(24,199,62,.35);cursor:pointer}" +
    "#pp-app .cta[disabled]{opacity:.7}" +
    "#pp-app .later{display:block;width:100%;border:0;background:transparent;color:#6b7280;font-size:14px;padding:8px 0 14px;cursor:pointer}" +
    "#pp-app .ok{color:#0B6E4F;font-weight:700;text-align:center;font-size:14px;margin:4px 0 8px}";

  var BELL = '<svg width="20" height="20" viewBox="0 0 16 16" fill="' + D + '"><path d="M8 16a2 2 0 0 0 2-2H6a2 2 0 0 0 2 2zM8 1.9l-.8.2A4 4 0 0 0 4 6c0 .6-.1 2.2-.5 3.7-.2.8-.4 1.6-.7 2.3h10.4c-.3-.7-.5-1.5-.7-2.3C12.1 8.2 12 6.6 12 6a4 4 0 0 0-3.2-3.9L8 1.9z"/></svg>';
  var PHONE = '<svg width="18" height="20" viewBox="0 0 16 16" fill="none" stroke="' + D + '" stroke-width="1.6"><rect x="3.5" y="1" width="9" height="14" rx="2"/><path d="M7 12.5h2"/></svg>';
  var SHARE = '<svg width="12" height="14" viewBox="0 0 13 15" fill="none" stroke="#0a84ff" stroke-width="1.7"><path d="M6.5 1v9M3 4.5 6.5 1 10 4.5"/><path d="M2 7H1v7h11V7h-1"/></svg>';

  function row(icon, title, text) {
    return '<div class="row"><div class="' + (/^\d$/.test(icon) ? "n" : "ic") + '">' + icon + '</div><div class="t"><b>' + title + "</b>" + text + "</div></div>";
  }
  function hero(title) {
    return '<div class="hero">' + (isMobile ? '<div class="grab"></div>' : "") + '<button class="x" aria-label="Close">×</button>' +
      '<div class="icon"><img src="/images/logo.svg" alt=""></div><h2>' + title + '</h2><div class="tag">Speak. File. Be Heard.</div></div>';
  }

  var card = null;
  var canPush = false; // notifications can still be turned on here

  function variant() {
    if (installed()) return canPush ? "inapp" : "";
    if (inApp) return "browser";
    if (isIOS) return "iphone";
    if (deferred) return "install";
    return isMobile ? "manual" : (canPush ? "desktop-push" : "");
  }

  function render() {
    var v = variant();
    if (!v) return hide();
    var html = "";
    if (v === "install") {
      html = hero("People Power on your " + (isMobile ? "phone" : "computer")) + '<div class="body">' +
        '<p class="lead">Your petitions, Go Live and messages, one tap away. Know the moment someone signs or replies.</p>' +
        row(PHONE, "Install the free app", "Opens from your " + (isMobile ? "home screen" : "desktop") + ", like any app") +
        (canPush ? row(BELL, "Get notifications", "New signatures, comments, followers and messages") : "") +
        '<button class="cta" data-a="install">' + (canPush ? "Install &amp; turn on notifications" : "Install the app") + '</button><button class="later">Not now</button></div>';
    } else if (v === "manual") {
      var menu = isSamsung ? '<span class="chip">☰</span> then <span class="chip">Add page to</span> → <span class="chip">Home screen</span>' : '<span class="chip">⋮</span> then <span class="chip">Install app</span> or <span class="chip">Add to Home screen</span>';
      html = hero("People Power on your phone") + '<div class="body">' +
        '<p class="lead">Your petitions, Go Live and messages, one tap away.</p>' +
        row("1", "Install the free app", "Tap " + menu) +
        (canPush ? row("2", "Get notifications", "New signatures, comments, followers and messages") : "") +
        (canPush ? '<button class="cta" data-a="push">Turn on notifications</button>' : '<button class="cta" data-a="close">Got it</button>') +
        '<button class="later">Not now</button></div>';
    } else if (v === "iphone") {
      html = hero("Add People Power to your iPhone") + '<div class="body">' +
        "<p class=\"lead\">Two taps, then you'll get notifications when someone signs, comments or messages you.</p>" +
        row("1", 'Tap <span class="chip">' + SHARE + " Share</span>", /CriOS/i.test(ua) ? "At the top right of Chrome" : "At the bottom of Safari") +
        row("2", 'Tap <span class="chip">Add to Home Screen</span>', "Then open People Power from your home screen and allow notifications") +
        '<button class="cta" data-a="close">Got it</button><button class="later">Not now</button></div>';
    } else if (v === "inapp" || v === "desktop-push") {
      html = hero("Turn on notifications") + '<div class="body">' +
        "<p class=\"lead\">" + (v === "inapp" ? "You're in the People Power app. " : "") + "Allow notifications so you never miss a signature, reply or message.</p>" +
        row(BELL, "Signatures and updates", "On your petitions and the ones you support") +
        row(BELL, "Messages and followers", "When experts reply or people follow you") +
        '<button class="cta" data-a="push">Allow notifications</button><button class="later">Not now</button></div>';
    } else if (v === "browser") {
      html = hero("Get the People Power app") + '<div class="body">' +
        "<p class=\"lead\">This app's browser can't install People Power. Open this page in " + (isIOS ? "Safari" : "Chrome") + " to install it and get notifications.</p>" +
        row("1", "Copy the link", "Tap the button below") +
        row("2", "Open " + (isIOS ? "Safari" : "Chrome"), "Paste the link, then install People Power") +
        '<button class="cta" data-a="copy">Copy link</button><button class="later">Not now</button></div>';
    }
    if (!card) {
      card = document.createElement("div");
      card.id = "pp-app";
      if (!isMobile) card.className = "desk";
      document.body.appendChild(card);
      setTimeout(function () { card && card.classList.add("on"); }, 30);
    }
    card.setAttribute("data-v", v);
    card.innerHTML = "<style>" + css + '</style><div class="dim"></div><div class="sheet" role="dialog" aria-label="Get the People Power app">' + html + "</div>";
    card.querySelector(".x").onclick = dismiss;
    card.querySelector(".later").onclick = dismiss;
    var dim = card.querySelector(".dim");
    if (dim) dim.onclick = dismiss;
    var cta = card.querySelector(".cta");
    if (cta) cta.onclick = function () { act(cta.getAttribute("data-a"), cta); };
  }

  function done(msg) {
    var body = card && card.querySelector(".body");
    if (!body) return hide();
    body.innerHTML = '<p class="ok">' + msg + '</p><button class="later">Close</button>';
    body.querySelector(".later").onclick = hide;
    setTimeout(hide, 2500);
  }

  function act(a, btn) {
    if (a === "close") return dismiss();
    if (a === "copy") {
      var url = location.origin + location.pathname;
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () {
        btn.textContent = "Link copied";
      }).catch(function () { prompt("Copy this link", url); });
      return;
    }
    btn.disabled = true;
    if (a === "install" && deferred) {
      var ev = deferred;
      deferred = null;
      ev.prompt();
      Promise.resolve(ev.userChoice).catch(function () { return {}; }).then(function (c) {
        if (!canPush) return done(c && c.outcome === "accepted" ? "People Power is installed ✓" : "You can install it anytime from the menu.");
        return askNotifications().then(function (ok) {
          done(ok ? "All set: app installed and notifications on ✓" : c && c.outcome === "accepted" ? "People Power is installed ✓" : "Okay, maybe later.");
        });
      });
      return;
    }
    if (a === "push") {
      askNotifications().then(function (ok) {
        if (ok) return done("Notifications are on ✓");
        if ("Notification" in window && Notification.permission === "denied") return done("Notifications are blocked. You can allow them in your browser's site settings.");
        done("Okay, maybe later.");
      });
    }
  }

  function dismiss() { snooze(); hide(); }
  function hide() {
    if (!card) return;
    var c = card;
    card = null;
    c.classList.remove("on");
    setTimeout(function () { c.remove(); }, 250);
  }

  function start() {
    if (!token()) return; // signed-in users only
    if (SKIP.test(location.pathname)) return;
    // Notifications already allowed: keep this phone subscribed, nothing to show for that part.
    if (pushSupported() && Notification.permission === "granted") subscribe();
    if (snoozed()) return;
    var pushCheck = pushSupported() && Notification.permission === "default" && (!isIOS || installed())
      ? getPushConfig().then(function (c) { return !!(c && c.enabled); })
      : Promise.resolve(false);
    pushCheck.then(function (p) {
      canPush = p;
      ready = true;
      if (variant()) render();
    });
  }

  // Show a few seconds after the page loads (later on Android so Chrome's own install event can arrive).
  // Signing in happens without a page reload, so keep watching for the sign-in cookie.
  var started = false;
  function tryStart() {
    if (started || !token() || SKIP.test(location.pathname)) return;
    started = true;
    setTimeout(start, force ? 300 : isAndroid ? 3500 : 2500);
  }
  function schedule() {
    tryStart();
    var n = 0;
    var t = setInterval(function () {
      if (started || ++n > 600) return clearInterval(t);
      tryStart();
    }, 2000);
  }
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule);
})();
