// تثبيت التطبيق على الجوال/الكمبيوتر (PWA)
import { t } from "./i18n.js";
import { esc, icon } from "./ui.js";

let deferred = null;
const listeners = new Set();
const notify = () => listeners.forEach((fn) => { try { fn(); } catch (e) {} });

// أندرويد وكروم وإيدج: المتصفح يعطينا حدث نقدر نستخدمه لزر "تثبيت"
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; notify(); });
window.addEventListener("appinstalled", () => { deferred = null; hideHint(); notify(); });

export const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const canInstall = () => !isStandalone() && (!!deferred || isIOS());
export const onInstallChange = (fn) => listeners.add(fn);

export async function install() {
  if (deferred) {
    const ev = deferred;
    ev.prompt();
    try { await ev.userChoice; } catch (e) {}
    deferred = null; notify();
    return;
  }
  if (isIOS()) showHint();
}

// iPhone/iPad: ما فيه زر تثبيت تلقائي، فنشرح الخطوات
export function showHint() {
  hideHint();
  const el = document.createElement("div");
  el.className = "ios-hint";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", t("pwa.title"));
  el.innerHTML = `
    <div class="ios-hint-head"><img src="assets/apple-touch-icon.png" alt=""><strong>${esc(t("pwa.title"))}</strong>
      <button class="btn-icon" data-close aria-label="${esc(t("common.cancel"))}">${icon("x")}</button></div>
    <ol>
      <li>${esc(t("pwa.ios1"))} <span class="kbd">${icon("share")}</span></li>
      <li>${esc(t("pwa.ios2"))} <span class="kbd">${icon("plus")} ${esc(t("pwa.ios2b"))}</span></li>
      <li>${esc(t("pwa.ios3"))}</li>
    </ol>`;
  document.body.appendChild(el);
  el.querySelector("[data-close]").addEventListener("click", hideHint);
}
function hideHint() { document.querySelectorAll(".ios-hint").forEach((x) => x.remove()); }

// تسجيل الـ Service Worker
export function registerSW() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((e) => console.warn("sw", e));
  });
}
