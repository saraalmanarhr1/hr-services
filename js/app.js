import { applyLang, t, setLang, getLang } from "./i18n.js";
import { $, $$, esc, icon, avatar, errorBox, loading } from "./ui.js";
import * as EV from "./views-employee.js";
import * as TV from "./views-ticket.js";
import * as AV from "./views-admin.js";
import { getTypes } from "./shared.js";
import { install, canInstall, onInstallChange, registerSW } from "./install.js";

applyLang();
registerSW();

// أزرار "تثبيت التطبيق" تظهر فقط إذا الجهاز يدعم التثبيت والتطبيق مو مثبت
const refreshInstall = () => $$("[data-act=install]").forEach((b) => { b.hidden = !canInstall(); });
onInstallChange(refreshInstall);
document.addEventListener("click", (e) => { if (e.target.closest("[data-act=install]")) install(); });

const qs = new URLSearchParams(location.search);
const demoRole = qs.has("demo") ? qs.get("demo") || "hr" : null;
// نبدأ تحميل Firebase فوراً، وما ننتظره عشان نعرض صفحة الدخول
const storeP = demoRole
  ? import("./demo-store.js").then((m) => m.create(demoRole))
  : import("./store.js").then((m) => m.create());
let store = null;
let hadSession = false;
try { hadSession = !demoRole && !!localStorage.getItem("hr.session"); } catch (e) {}

// كاش بسيط لقائمة الطلبات لتقليل القراءات (ومنع تكرار نفس الطلب)
let cache = null, inflight = null;
const ctx = {
  store: null,
  tickets(force = false) {
    if (!force && cache && Date.now() - cache.at < 20000) return Promise.resolve(cache.data);
    if (inflight) return inflight;
    inflight = store.listTickets().then((data) => {
      cache = { at: Date.now(), data };
      updateBadges(data);
      return data;
    }).finally(() => { inflight = null; });
    return inflight;
  },
  invalidate() { cache = null; },
  go(path) { location.hash = path; },
};

const ROUTES = {
  home: { view: EV.home, roles: ["employee"] },
  mine: { view: EV.mine },
  new: { view: EV.newRequest },
  profile: { view: EV.profile },
  t: { view: TV.ticket },
  dashboard: { view: AV.dashboard, roles: ["hr", "manager"] },
  tickets: { view: AV.tickets, roles: ["hr", "manager"] },
  approvals: { view: AV.approvals, roles: ["manager"] },
  people: { view: AV.people, roles: ["hr"] },
  settings: { view: AV.settings, roles: ["hr"] },
};

function navFor(role) {
  if (role === "employee") return {
    main: [["home", "home", "nav.home"], ["mine", "inbox", "nav.mine"], ["new", "plus", "nav.new"], ["profile", "user", "nav.profile"]],
    groups: [],
    bottom: [["home", "home", "nav.home"], ["mine", "inbox", "nav.mine"], ["new", "plus", "nav.new", "fab"], ["profile", "user", "nav.profile"]],
  };
  const manage = [["dashboard", "grid", "nav.dashboard"], ["tickets", "inbox", "nav.tickets", "", "c-tickets"]];
  if (role === "manager") manage.push(["approvals", "check-circle", "nav.approvals", "", "c-approvals"]);
  if (role === "hr") manage.push(["people", "users", "nav.people"], ["settings", "settings", "nav.settings"]);
  return {
    main: manage,
    groups: [["nav.services", [["mine", "file-text", "nav.mine"], ["new", "plus", "nav.new"], ["profile", "user", "nav.profile"]]]],
    bottom: role === "manager"
      ? [["dashboard", "grid", "nav.dashboard"], ["tickets", "inbox", "nav.tickets", "", "c-tickets"], ["approvals", "check-circle", "nav.approvals", "", "c-approvals"], ["profile", "user", "nav.profile"]]
      : [["dashboard", "grid", "nav.dashboard"], ["tickets", "inbox", "nav.tickets", "", "c-tickets"], ["people", "users", "nav.peopleShort"], ["profile", "user", "nav.more"]],
  };
}

const link = ([r, ic, label, cls = "", countId = ""]) =>
  `<a class="nav-link ${cls}" href="#/${r}" data-r="${r}">${icon(ic)}<span>${esc(t(label))}</span>${countId ? `<span class="nav-count" data-count="${countId}" hidden></span>` : ""}</a>`;
const blink = ([r, ic, label, cls = "", countId = ""]) =>
  `<a class="${cls}" href="#/${r}" data-r="${r}">${cls === "fab" ? `<span class="fi">${icon(ic)}</span>` : icon(ic)}<span>${esc(t(label))}</span>${countId ? `<span class="nav-count" data-count="${countId}" hidden></span>` : ""}</a>`;

function demoBar() {
  if (!store.demo) return "";
  const roles = ["employee", "manager", "hr"];
  return `<div class="demo-bar">${icon("alert")}<span>${esc(t("demo.banner"))}</span><span>${esc(t("demo.as"))}:</span>
    ${roles.map((r) => `<a class="${r === store.demoRole ? "on" : ""}" href="?demo=${r}">${esc(t("role." + r))}</a>`).join(" ")}</div>`;
}

function renderShell() {
  const me = store.me;
  const nav = navFor(me.role);
  $("#app").innerHTML = `${demoBar()}
  <div class="shell">
    <aside class="sidebar" aria-label="${esc(t("app.name"))}">
      <div class="sb-brand"><img src="assets/logo-mark-white.png" alt="${esc(t("app.company"))}"><span>${esc(t("app.name"))} · ${esc(t("app.branch"))}</span></div>
      <nav>${nav.main.map(link).join("")}
        ${nav.groups.map(([g, items]) => `<div class="sb-group">${esc(t(g))}</div>${items.map(link).join("")}`).join("")}
      </nav>
      <div class="sb-foot">
        <div class="sb-user">${avatar(me.name, me.photo)}<div class="who"><strong>${esc(me.name)}</strong><small>${esc(t("role." + me.role))}</small></div></div>
        <button class="sb-btn" data-act="install" hidden>${icon("phone")}<span>${esc(t("pwa.install"))}</span></button>
        <button class="sb-btn" data-act="lang">${icon("globe")}<span>${esc(t("common.lang"))}</span></button>
        <button class="sb-btn" data-act="signout">${icon("logout")}<span>${esc(t("nav.signout"))}</span></button>
      </div>
    </aside>
    <div class="main">
      <header class="topbar">
        <img src="assets/logo-mark.png" alt="${esc(t("app.company"))}">
        <div class="r">
          <button class="btn btn-soft btn-sm" data-act="install" hidden>${icon("download")}${esc(t("pwa.install"))}</button>
          <button class="btn-icon" data-act="lang" aria-label="${esc(t("common.lang"))}">${icon("globe")}</button>
          <a href="#/profile" aria-label="${esc(t("nav.profile"))}">${avatar(me.name, me.photo, "sm")}</a>
        </div>
      </header>
      <main id="view" class="page" tabindex="-1"></main>
    </div>
  </div>
  <nav class="bottom-nav" aria-label="nav">${nav.bottom.map(blink).join("")}</nav>`;

  $$("[data-act=lang]").forEach((b) => b.addEventListener("click", () => { setLang(getLang() === "ar" ? "en" : "ar"); renderShell(); route(); }));
  $$("[data-act=signout]").forEach((b) => b.addEventListener("click", () => store.signOut()));
  refreshInstall();
  if (store.isStaff()) ctx.tickets().catch(() => {});
  // تحميل أنواع الطلبات المضافة (بالتوازي مع الطلبات)
  ctx.typesReady = getTypes(store).catch(() => {});
}

function updateBadges(list) {
  const set = (id, n) => $$(`[data-count=${id}]`).forEach((el) => { el.textContent = n; el.hidden = !n; });
  set("c-tickets", list.filter((x) => x.status === "new" || (x.lastActor === "employee" && !["done", "rejected"].includes(x.status))).length);
  set("c-approvals", list.filter((x) => x.approval && x.approval.state === "pending" && x.status !== "rejected").length);
}

export async function route() {
  const me = store.me;
  if (!me) return;
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  let name = parts[0];
  const staff = store.isStaff();
  const def = staff ? "dashboard" : "home";
  if (!name || !ROUTES[name]) name = def;
  const r = ROUTES[name];
  if (r.roles && !r.roles.includes(me.role)) name = def;
  $$("[data-r]").forEach((a) => a.classList.toggle("on", a.dataset.r === name || (name === "t" && a.dataset.r === (staff ? "tickets" : "mine"))));
  const root = $("#view");
  if (!root) return;
  root.innerHTML = loading();
  root.classList.remove("fade-in"); void root.offsetWidth; root.classList.add("fade-in");
  window.scrollTo(0, 0);
  try { await ctx.typesReady; await ROUTES[name].view(root, ctx, parts.slice(1)); }
  catch (e) { root.innerHTML = errorBox(e); }
}

const GOOGLE = `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;

function renderLogin(err) {
  let msg = "";
  if (err) {
    if (err.code === "bad-domain") msg = t("login.badDomain");
    else if (err.code === "auth/unauthorized-domain") msg = t("login.unauthorizedDomain");
    else if (err.code !== "auth/popup-closed-by-user") msg = t("login.failed");
    console.error(err);
  }
  $("#app").innerHTML = `
  <div class="login">
    <section class="login-art">
      <img class="logo-w" src="assets/logo-mark-white.png" alt="${esc(t("app.company"))}">
      <div>
        <h2>${esc(t("login.title"))}</h2>
        <ul>
          <li>${icon("check")}${esc(t("type.salary_cert"))} · ${esc(t("type.advance"))}</li>
          <li>${icon("check")}${esc(t("type.attestation"))} · ${esc(t("type.data_update"))}</li>
          <li>${icon("check")}${esc(t("type.inquiry"))} · ${esc(t("type.complaint"))}</li>
        </ul>
      </div>
      <p class="foot">${esc(t("app.company"))} · ${esc(t("app.branch"))}</p>
    </section>
    <section class="login-main">
      <div class="login-card">
        <div><h1>${esc(t("app.name"))}</h1><p style="margin-top:8px">${esc(t("login.lead"))}</p></div>
        ${msg ? `<div class="login-err" role="alert">${esc(msg)}</div>` : ""}
        <button class="btn btn-google btn-block" id="signin">${GOOGLE}<span>${esc(t("login.btn"))}</span></button>
        <p class="small muted">${esc(t("login.hint"))} <bdi dir="ltr">@as.sch.sa</bdi></p>
        <div class="login-links">
          <button class="lang-link" data-act="install" hidden>${icon("phone")}${esc(t("pwa.installPhone"))}</button>
          <button class="lang-link" id="lang">${icon("globe")}${esc(t("common.lang"))}</button>
        </div>
      </div>
    </section>
  </div>`;
  $("#signin").addEventListener("click", async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try { await (await storeP).signIn(); } catch (er) { renderLogin(er); return; }
    b.disabled = false;
  });
  $("#lang").addEventListener("click", () => { setLang(getLang() === "ar" ? "en" : "ar"); renderLogin(); });
  refreshInstall();
}

window.addEventListener("hashchange", route);

// إذا ما فيه جلسة محفوظة نعرض صفحة الدخول مباشرة بدون انتظار Firebase
let screen = null;
if (!demoRole && !hadSession) { renderLogin(); screen = "login"; }

store = await storeP;
ctx.store = store;
store.onAuth((s, err) => {
  if (!s) {
    if (screen !== "login" || err) renderLogin(err);
    screen = "login";
    return;
  }
  screen = "shell";
  renderShell();
  route();
});
