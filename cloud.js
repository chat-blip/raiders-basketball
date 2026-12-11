/* PIN gate + GitHub playbook save. One book, one repo. */
(function () {
  const UNLOCK = "raiders-bball-unlock";
  const api = "https://api.github.com";

  function cfg() {
    return window.RAIDERS_CLOUD || null;
  }

  function pinValue() {
    const c = cfg();
    return (c && c.pin) || "Raiders10";
  }

  function isOffline() {
    return typeof navigator !== "undefined" && navigator.onLine === false;
  }

  function canPush() {
    if (isOffline()) return false;
    const c = cfg();
    return !!(c && c.token && c.owner && c.repo && c.path);
  }

  function bookPath() {
    const c = cfg();
    return (c && c.path) || "playbook.json";
  }

  function contentsUrl() {
    const c = cfg();
    return api + "/repos/" + c.owner + "/" + c.repo + "/contents/" + bookPath();
  }

  function authHeaders(extra) {
    const c = cfg();
    const headers = { Accept: "application/vnd.github+json" };
    if (c && c.token) headers.Authorization = "Bearer " + c.token;
    return Object.assign(headers, extra || {});
  }

  function fetchOk(url, opts, ms) {
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, ms || 8000);
    return fetch(url, Object.assign({}, opts || {}, { signal: ctrl.signal })).finally(function () {
      clearTimeout(timer);
    });
  }

  function showGate() {
    const gate = document.getElementById("pinGate");
    if (gate) gate.hidden = false;
    document.body.classList.add("locked");
    const input = document.getElementById("pinInput");
    if (input) setTimeout(function () { input.focus(); }, 40);
  }

  function hideGate() {
    const gate = document.getElementById("pinGate");
    if (gate) gate.hidden = true;
    document.body.classList.remove("locked");
  }

  function remembered() {
    try {
      return localStorage.getItem(UNLOCK) === pinValue();
    } catch (e) {
      return false;
    }
  }

  function unlock() {
    return new Promise(function (resolve) {
      if (remembered()) {
        hideGate();
        resolve(true);
        return;
      }
      showGate();
      const form = document.getElementById("pinForm");
      const input = document.getElementById("pinInput");
      const err = document.getElementById("pinErr");
      if (!form || !input) {
        hideGate();
        resolve(true);
        return;
      }
      form.onsubmit = function (e) {
        e.preventDefault();
        const pin = String(input.value || "");
        if (pin === pinValue()) {
          try { localStorage.setItem(UNLOCK, pin); } catch (err2) {}
          if (err) err.textContent = "";
          hideGate();
          resolve(true);
          return;
        }
        if (err) err.textContent = "Wrong PIN";
        input.select();
      };
    });
  }

  function signOut() {
    try { localStorage.removeItem(UNLOCK); } catch (e) {}
    location.replace(location.pathname + "?t=" + Date.now());
  }

  function refreshApp() {
    function go() {
      location.replace(location.pathname + "?t=" + Date.now());
    }
    var clearing = Promise.resolve();
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
      clearing = navigator.serviceWorker.getRegistrations().then(function (regs) {
        return Promise.all(regs.map(function (r) { return r.unregister(); }));
      });
    }
    clearing.then(function () {
      if (!window.caches || !caches.keys) return;
      return caches.keys().then(function (keys) {
        return Promise.all(keys.map(function (k) { return caches.delete(k); }));
      });
    }).then(go, go);
  }

  function decodeB64(s) {
    const bin = atob(String(s || "").replace(/\n/g, ""));
    try { return decodeURIComponent(escape(bin)); } catch (e) { return bin; }
  }

  function toB64(text) {
    const bytes = new TextEncoder().encode(text);
    let bin = "";
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    }
    return btoa(bin);
  }

  function parseBook(b64) {
    if (!b64) return null;
    try {
      const book = JSON.parse(decodeB64(b64));
      return book && Array.isArray(book.plays) ? book : null;
    } catch (e) {
      return null;
    }
  }

  async function pullFromApi() {
    const c = cfg();
    if (!c || !c.owner || !c.repo) return null;
    const r = await fetchOk(contentsUrl(), { headers: authHeaders(), cache: "no-store" }, 15000);
    if (!r.ok) return null;
    const meta = await r.json();
    if (meta && meta.sha) window.BBallCloud.sha = meta.sha;
    const book = parseBook(meta && meta.content);
    if (book) return book;
    const raw = await fetchOk(contentsUrl(), {
      headers: authHeaders({ Accept: "application/vnd.github.raw" }),
      cache: "no-store",
    }, 20000);
    if (!raw.ok) return null;
    try {
      const parsed = await raw.json();
      return parsed && Array.isArray(parsed.plays) ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  async function pullFromRaw() {
    const c = cfg();
    const path = bookPath();
    const owner = (c && c.owner) || "chat-blip";
    const repo = (c && c.repo) || "raiders-basketball";
    const urls = [
      "https://raw.githubusercontent.com/" + owner + "/" + repo + "/main/" + path + "?t=" + Date.now(),
      path + "?t=" + Date.now(),
    ];
    for (let i = 0; i < urls.length; i++) {
      try {
        const r = await fetchOk(urls[i], { cache: "no-store" }, 12000);
        if (!r.ok) continue;
        const book = await r.json();
        if (book && Array.isArray(book.plays)) return book;
      } catch (e) {}
    }
    return null;
  }

  async function pull() {
    if (isOffline()) return null;
    try {
      const fromApi = await pullFromApi();
      if (fromApi) return fromApi;
    } catch (e) {}
    try { return await pullFromRaw(); } catch (e) { return null; }
  }

  async function latestSha() {
    const r = await fetchOk(contentsUrl(), { headers: authHeaders(), cache: "no-store" }, 12000);
    if (!r.ok) return null;
    const meta = await r.json();
    if (meta && meta.sha) window.BBallCloud.sha = meta.sha;
    return (meta && meta.sha) || null;
  }

  async function push(book) {
    if (!canPush() || !book) return { ok: false, reason: "offline" };
    let content = "";
    try { content = toB64(JSON.stringify(book)); } catch (e) { return { ok: false, reason: "encode" }; }
    try {
      const sha = window.BBallCloud.sha || (await latestSha());
      const payload = { message: "Update basketball playbook", content: content, sha: sha || undefined };
      const headers = authHeaders({ "Content-Type": "application/json" });
      let r = await fetchOk(contentsUrl(), { method: "PUT", headers: headers, body: JSON.stringify(payload) }, 25000);
      if (r.status === 409 || r.status === 422) {
        const fresh = await latestSha();
        if (fresh) {
          payload.sha = fresh;
          r = await fetchOk(contentsUrl(), { method: "PUT", headers: headers, body: JSON.stringify(payload) }, 25000);
        }
      }
      if (!r.ok) return { ok: false, reason: "http-" + r.status };
      const out = await r.json();
      if (out && out.content && out.content.sha) window.BBallCloud.sha = out.content.sha;
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: "network" };
    }
  }

  window.BBallCloud = {
    sha: null,
    canPush: canPush,
    isOffline: isOffline,
    unlock: unlock,
    signOut: signOut,
    pull: pull,
    push: push,
  };

  function wire() {
    const out = document.getElementById("btnSignOut");
    if (out) out.addEventListener("click", function (e) { e.preventDefault(); signOut(); });
    const refresh = document.getElementById("btnRefresh");
    if (refresh) refresh.addEventListener("click", function (e) { e.preventDefault(); refreshApp(); });
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
})();
