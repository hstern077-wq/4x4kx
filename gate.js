const TX = {
  he: { title: "קוד משפחתי", sub: "12 ספרות. מקלידים פעם אחת במכשיר הזה.", go: "כניסה", wait: "רגע, פותח...", bad: "הקוד לא נכון. בדקו את הספרות ונסו שוב.", len: "צריך 12 ספרות.", net: "אין חיבור לאינטרנט. נסו שוב בעוד רגע.", old: "הדפדפן הזה לא מתאים. פתחו את הקישור בספארי או בכרום, לא בחלון פרטי." },
  en: { title: "Family code", sub: "12 digits. You type it once on this device.", go: "Enter", wait: "One moment, opening...", bad: "Wrong code. Check the digits and try again.", len: "The code has 12 digits.", net: "No internet connection. Try again in a moment.", old: "This browser will not work. Open the link in Safari or Chrome, not in a private window." },
  ru: { title: "Семейный код", sub: "12 цифр. На этом устройстве вводится один раз.", go: "Войти", wait: "Минуту, открываю...", bad: "Неверный код. Проверьте цифры и попробуйте снова.", len: "Нужно 12 цифр.", net: "Нет интернета. Попробуйте чуть позже.", old: "Этот браузер не подходит. Откройте ссылку в Safari или Chrome, не в приватном окне." },
  lt: { title: "Šeimos kodas", sub: "12 skaitmenų. Šiame įrenginyje vedama vieną kartą.", go: "Įeiti", wait: "Akimirką, atidaroma...", bad: "Neteisingas kodas. Patikrinkite skaitmenis ir bandykite dar kartą.", len: "Reikia 12 skaitmenų.", net: "Nėra interneto. Bandykite po akimirkos.", old: "Ši naršyklė netinka. Atidarykite nuorodą „Safari“ arba „Chrome“, ne privačiame lange." },
};
const $ = (id) => document.getElementById(id);
let lang = "he";
try { lang = localStorage.getItem("lang") || (["he", "en", "ru", "lt"].find((l) => (navigator.language || "").toLowerCase().startsWith(l)) || "he"); } catch (_) {}
if (!TX[lang]) lang = "he";
let msg = "";
function draw() {
  const t = TX[lang];
  document.documentElement.lang = lang; document.documentElement.dir = lang === "he" ? "rtl" : "ltr";
  $("title").textContent = t.title; $("sub").textContent = t.sub; $("go").textContent = t.go; $("msg").textContent = msg ? t[msg] : "";
  document.querySelectorAll("[data-l]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.l === lang)));
}
function say(m) { msg = m; draw(); }
$("langs").addEventListener("click", (e) => { const l = e.target.dataset.l; if (!l) return; lang = l; try { localStorage.setItem("lang", l); } catch (_) {} draw(); });

function db(mode, fn) {
  return new Promise((ok, no) => {
    const r = indexedDB.open("4z4kx-key", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("k");
    r.onerror = () => no(r.error);
    r.onsuccess = () => { const d = r.result, t = d.transaction("k", mode), q = fn(t.objectStore("k")); t.oncomplete = () => { ok(q.result); d.close(); }; t.onerror = () => { no(t.error); d.close(); }; };
  });
}
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function meta() { const r = await fetch("m.json", { cache: "no-store" }); if (!r.ok) throw new Error("net"); return r.json(); }
async function unlock(m, code) { // the key it returns can only decrypt and cannot be exported
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveKey"]);
  const kek = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: b64(m.salt), iterations: m.iter }, base, { name: "AES-GCM", length: 256 }, false, ["unwrapKey"]);
  return crypto.subtle.unwrapKey("raw", b64(m.wrap), kek, { name: "AES-GCM", iv: b64(m.iv) }, { name: "AES-GCM" }, false, ["decrypt"]);
}
async function enter() {
  await navigator.serviceWorker.register("sw.js"); await navigator.serviceWorker.ready;
  const n = +(sessionStorage.getItem("tries") || 0);
  if (n >= 3) { sessionStorage.removeItem("tries"); say("net"); $("go").disabled = false; return; }
  sessionStorage.setItem("tries", n + 1);
  location.reload();
}
const digits = (s) => s.replace(/\D/g, "").slice(0, 12);
$("code").addEventListener("input", () => { $("code").value = digits($("code").value).replace(/(\d{4})(?=\d)/g, "$1 "); if (msg) say(""); });
async function submit(code) {
  if (code.length !== 12) return say("len");
  $("go").disabled = true; say("wait");
  await new Promise((r) => setTimeout(r, 50));
  let m;
  try { m = await meta(); } catch (_) { $("go").disabled = false; return say("net"); }
  let key;
  try { key = await unlock(m, code); } catch (_) { $("go").disabled = false; return say("bad"); }
  try {
    await db("readwrite", (s) => { s.clear(); return s.put(key, m.kid); });
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    sessionStorage.removeItem("tries");
    await enter();
  } catch (_) { $("go").disabled = false; say("old"); }
}
$("form").addEventListener("submit", (e) => { e.preventDefault(); submit(digits($("code").value)); });

(async () => {
  draw();
  if (!("serviceWorker" in navigator) || !window.crypto || !crypto.subtle || !window.indexedDB) return say("old");
  // invitation link: #code=... stays in the browser (never sent to the server) and leaves the address bar at once
  const inv = location.hash.match(/^#code=([\d-]{12,14})$/);
  if (inv) history.replaceState(null, "", location.pathname + location.search);
  try { const m = await meta(); if (await db("readonly", (s) => s.getKey(m.kid))) { say("wait"); $("go").disabled = true; await enter(); return; } } catch (_) {}
  if (inv) { const c = digits(inv[1]); $("code").value = c.replace(/(\d{4})(?=\d)/g, "$1 "); submit(c); }
})();
