// Service Worker: يخلي التطبيق ينزل على الجوال ويفتح بسرعة وحتى بدون إنترنت
// ملفات الموقع: من الشبكة أولاً (عشان التحديثات توصل فوراً)، وإذا ما فيه نت من النسخة المحفوظة.
// مكتبات Firebase والخطوط (روابطها ثابتة بالإصدار): من المحفوظ أولاً.
// طلبات قاعدة البيانات وتسجيل الدخول: ما نلمسها أبداً.
const CACHE = "hr-app-v1";
const SHELL = [
  "./", "index.html", "manifest.webmanifest", "css/app.css",
  "js/app.js", "js/config.js", "js/i18n.js", "js/ui.js", "js/shared.js", "js/files.js", "js/install.js",
  "js/store.js", "js/demo-store.js", "js/views-employee.js", "js/views-ticket.js", "js/views-admin.js",
  "assets/logo-mark.png", "assets/logo-mark-white.png", "assets/icon.svg", "assets/icon-192.png", "assets/icon-512.png",
];
const IMMUTABLE = [/^https:\/\/www\.gstatic\.com\/firebasejs\//, /^https:\/\/fonts\.(googleapis|gstatic)\.com\//];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await Promise.race([
      fetch(req),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 4000)),
    ]);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: req.mode === "navigate" });
    if (hit) return hit;
    if (req.mode === "navigate") return cache.match("index.html");
    throw err;
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone());
  return res;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (url.pathname.endsWith("/sw.js")) return;
    e.respondWith(networkFirst(req));
  } else if (IMMUTABLE.some((r) => r.test(req.url))) {
    e.respondWith(cacheFirst(req));
  }
  // غير كذا (Firestore، تسجيل الدخول، سكربت الإيميلات) يمشي عادي بدون تدخل
});
