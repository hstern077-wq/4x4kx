// Serves the encrypted app. Without the key on this device it only shows the code screen.
const CACHE = "4z4kx-web-1", BASE = new URL(self.registration.scope).pathname;
const PUBLIC = ["gate.js", "manifest.webmanifest", "icon-180_v3.png", "icon-192_v3.png", "icon-512_v3.png"];
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'";
let mem = null; // {m, key, idx}

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["index.html", ...PUBLIC].map((f) => new Request(BASE + f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

function idbGet(id) {
  return new Promise((ok) => {
    const r = indexedDB.open("4z4kx-key", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("k");
    r.onerror = () => ok(null);
    r.onsuccess = () => { const db = r.result, q = db.transaction("k").objectStore("k").get(id); q.onsuccess = () => { ok(q.result || null); db.close(); }; q.onerror = () => { ok(null); db.close(); }; };
  });
}
async function blob(name) {
  const url = BASE + "e/" + name, c = await caches.open(CACHE);
  let r = await c.match(url);
  if (!r) { r = await fetch(url); if (!r.ok) throw new Error("blob " + r.status); await c.put(url, r.clone()); }
  return r.arrayBuffer();
}
async function open(key, name) {
  const b = new Uint8Array(await blob(name));
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: b.subarray(0, 12) }, key, b.subarray(12));
}
async function load(m) {
  if (mem && mem.m.idx === m.idx && mem.m.kid === m.kid) return mem;
  const key = await idbGet(m.kid);
  if (!key) return null;
  const idx = JSON.parse(new TextDecoder().decode(await open(key, m.idx)));
  return (mem = { m, key, idx });
}
async function state(refresh) {
  const c = await caches.open(CACHE), mu = BASE + "m.json";
  if (refresh) {
    try {
      const r = await fetch(mu, { cache: "no-store", signal: AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined });
      if (r.ok) {
        const copy = r.clone(), m = await r.json(), s = await load(m);
        await c.put(mu, copy);
        if (!s) mem = null;
        return s;
      }
    } catch (_) {} // offline or half-published update: use what is already on the device
  }
  if (mem) return mem;
  const old = await c.match(mu);
  if (!old && !refresh) return state(true);
  try { return old ? await load(await old.json()) : null; } catch (_) { return null; }
}
async function serve(s, rel) {
  const f = s.idx.f[rel];
  if (!f) return new Response("", { status: 404 });
  const h = { "content-type": f[1], "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin" };
  if (rel === "index.html") h["content-security-policy"] = CSP;
  return new Response(await open(s.key, f[0]), { headers: h });
}
async function warm(s) { // code, texts and logos work offline; photos are kept once seen
  const c = await caches.open(CACHE), live = new Set([s.m.idx, ...Object.values(s.idx.f).map((f) => f[0])]);
  for (const q of await c.keys()) { const p = new URL(q.url).pathname; if (p.startsWith(BASE + "e/") && !live.has(p.slice(BASE.length + 2))) await c.delete(q); }
  for (const f of s.idx.core) await blob(s.idx.f[f][0]).catch(() => {});
}
async function gate() {
  const c = await caches.open(CACHE);
  try { const r = await fetch(BASE + "index.html", { cache: "no-store" }); if (r.ok) { await c.put(BASE + "index.html", r.clone()); return r; } } catch (_) {}
  return (await c.match(BASE + "index.html")) || Response.error();
}
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin || !u.pathname.startsWith(BASE)) return;
  const rel = decodeURIComponent(u.pathname.slice(BASE.length));
  if (rel === "sw.js" || rel === "m.json" || rel.startsWith("e/")) return;
  if (rel.startsWith("api/")) { e.respondWith(new Response("", { status: 404 })); return; }
  if (rel === "" || rel === "index.html" || e.request.mode === "navigate") {
    e.respondWith((async () => {
      let s = null;
      try { s = await state(true); if (s) { const r = await serve(s, "index.html"); e.waitUntil(warm(s).catch(() => {})); return r; } } catch (_) {}
      return gate();
    })());
    return;
  }
  if (PUBLIC.includes(rel)) { e.respondWith(fetch(e.request).catch(() => caches.match(BASE + rel)).then((r) => r || Response.error())); return; }
  e.respondWith(state(false).then((s) => (s ? serve(s, rel) : new Response("", { status: 404 }))).catch(() => Response.error()));
});
