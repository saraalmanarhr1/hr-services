import { APP } from "./config.js";
import { t, tl, getLang, setLang } from "./i18n.js";
import { $, $$, esc, icon, loading, empty, toast, fileSize, avatar } from "./ui.js";
import { getTypes, typeDef, isOpen, ticketRow } from "./shared.js";
import { prepareFiles } from "./files.js";
import { canInstall, isStandalone, onInstallChange } from "./install.js";

const firstName = (n = "") => String(n).trim().split(/\s+/)[0] || "";
const greet = () => (new Date().getHours() < 12 ? t("greet.morning") : t("greet.evening"));

function typeOptions(types) {
  return types.filter((ty) => ty.enabled).map((ty) => `
    <a class="type-opt" href="#/new/${ty.key}">
      <span class="ti">${icon(ty.icon)}</span>
      <span><strong>${esc(t("type." + ty.key))}</strong><small>${esc(ty.approval ? t("typeDesc.advance") : t("typeDesc." + ty.key))}</small></span>
      ${icon("chevron", "go")}
    </a>`).join("");
}

// ===== الرئيسية =====
export async function home(root, ctx) {
  const { store } = ctx;
  root.innerHTML = loading();
  const [list, types] = await Promise.all([store.listMyTickets(), getTypes(store)]);
  const open = list.filter(isOpen).length;
  const done = list.filter((x) => x.status === "done").length;
  root.innerHTML = `
    <div class="hello">
      <div><h1>${esc(greet())}${getLang() === "ar" ? "،" : ","} ${esc(firstName(store.me.name))}</h1><p>${esc(t("home.lead"))}</p></div>
      <div class="quick">
        <div><strong>${open}</strong><span>${esc(t("home.open"))}</span></div>
        <div><strong>${done}</strong><span>${esc(t("home.done"))}</span></div>
      </div>
    </div>
    <section class="panel clip">
      <div class="panel-head"><h2>${esc(t("new.pick"))}</h2></div>
      <div class="types">${typeOptions(types)}</div>
    </section>
    <section class="panel section clip">
      <div class="panel-head"><h2>${esc(t("home.recent"))}</h2>${list.length > 5 ? `<a href="#/mine">${esc(t("home.viewAll"))}</a>` : ""}</div>
      ${list.length ? `<ul class="tlist" style="margin-top:14px">${list.slice(0, 5).map((x) => ticketRow(x)).join("")}</ul>`
        : empty("inbox", t("home.emptyTitle"), t("home.emptyText"))}
    </section>`;
}

// ===== طلباتي =====
export async function mine(root, ctx) {
  const { store } = ctx;
  root.innerHTML = loading();
  const list = await store.listMyTickets();
  let filter = "all";
  const draw = () => {
    const rows = list.filter((x) => filter === "all" || (filter === "open" ? isOpen(x) : !isOpen(x)));
    $("#rows").innerHTML = rows.length ? `<ul class="tlist">${rows.map((x) => ticketRow(x)).join("")}</ul>` : empty("inbox", t("home.emptyTitle"), list.length ? "" : t("home.emptyText"), list.length ? "" : `<a class="btn btn-primary" href="#/new">${icon("plus")}${esc(t("nav.new"))}</a>`);
    $$("#seg button").forEach((b) => b.classList.toggle("on", b.dataset.f === filter));
  };
  root.innerHTML = `
    <div class="page-head"><div><h1>${esc(t("nav.mine"))}</h1></div>
      <div class="actions"><a class="btn btn-primary" href="#/new">${icon("plus")}${esc(t("nav.new"))}</a></div></div>
    <section class="panel clip">
      <div class="toolbar"><div class="seg" id="seg">
        <button data-f="all">${esc(t("list.all"))}</button><button data-f="open">${esc(t("home.open"))}</button><button data-f="closed">${esc(t("home.done"))}</button>
      </div></div>
      <div id="rows"></div>
    </section>`;
  $$("#seg button").forEach((b) => b.addEventListener("click", () => { filter = b.dataset.f; draw(); }));
  draw();
}

// ===== طلب جديد =====
function fieldHtml(f) {
  const id = "f_" + f.key;
  const lbl = `<label for="${id}" class="${f.req ? "req" : ""}">${esc(t("f." + f.key))}</label>`;
  let ctrl;
  if (f.type === "select") ctrl = `<select class="select" id="${id}" name="${f.key}" ${f.req ? "required" : ""}><option value="" disabled selected></option>${f.options.map((o) => `<option value="${o}">${esc(t("opt." + o))}</option>`).join("")}</select>`;
  else if (f.type === "textarea") ctrl = `<textarea class="textarea" id="${id}" name="${f.key}" ${f.req ? "required" : ""}></textarea>`;
  else ctrl = `<input class="input" id="${id}" name="${f.key}" type="${f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}" ${f.type === "number" ? 'inputmode="numeric" min="0"' : ""} ${f.req ? "required" : ""} autocomplete="off">`;
  return `<div class="field" data-field>${lbl}${ctrl}</div>`;
}

export function attachBox(state, { compact = false } = {}) {
  return `<div class="drop ${compact ? "compact" : ""}" data-drop>
      <label class="btn btn-ghost btn-sm" style="cursor:pointer">${icon("paperclip")}${esc(t("new.attachBtn"))}<input type="file" hidden multiple accept="image/*,application/pdf" data-file></label>
      ${compact ? "" : `<p>${esc(t("new.attachHint", { mb: APP.maxFileMB, n: APP.maxFiles }))}</p>`}
      <div class="chips" data-chips></div>
    </div>`;
}
export function bindAttach(scope, state) {
  const drop = $("[data-drop]", scope), input = $("[data-file]", scope), chipsEl = $("[data-chips]", scope);
  const draw = () => {
    chipsEl.innerHTML = state.files.map((f, i) => `<span class="chip">${icon(f.type.startsWith("image/") ? "image" : "file")}<span class="name">${esc(f.name)}</span><small class="muted">${fileSize(f.size)}</small><button type="button" data-rm="${i}" aria-label="${esc(t("common.remove"))}">${icon("x")}</button></span>`).join("");
    $$("[data-rm]", chipsEl).forEach((b) => b.addEventListener("click", () => { state.files.splice(+b.dataset.rm, 1); draw(); }));
  };
  const add = async (list) => {
    const { ok, errors } = await prepareFiles(list, state.files.length);
    state.files.push(...ok); errors.forEach((e) => toast(e, "err")); draw();
  };
  input.addEventListener("change", () => { add(input.files); input.value = ""; });
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); add(e.dataTransfer.files); });
  state.redraw = draw;
}

export async function newRequest(root, ctx, params) {
  const { store } = ctx;
  root.innerHTML = loading();
  const types = await getTypes(store);
  const ty = types.find((x) => x.key === params[0] && x.enabled);
  if (!ty) {
    root.innerHTML = `
      <div class="page-head"><div><h1>${esc(t("new.title"))}</h1><p>${esc(t("home.lead"))}</p></div></div>
      <section class="panel clip form-wrap"><div class="types" style="border-top:0">${typeOptions(types)}</div></section>`;
    return;
  }
  const state = { files: [], priority: "normal" };
  const needsBody = ty.fields.length === 0;
  root.innerHTML = `
    <a class="back" href="#/new">${icon("chevron")}${esc(t("new.change"))}</a>
    <form class="panel form-wrap" id="form" novalidate>
      <div class="form-head">
        <span class="ti">${icon(ty.icon)}</span>
        <div><h2>${esc(t("type." + ty.key))}</h2><small>${esc(t("typeDesc." + ty.key))}</small></div>
      </div>
      <div class="form-body">
        ${ty.approval ? `<div class="note">${icon("clock")}<span>${esc(t("new.approvalNote"))}</span></div>` : ""}
        <div class="field" data-field><label for="f_subject" class="req">${esc(t("new.subject"))}</label>
          <input class="input" id="f_subject" name="subject" required maxlength="120" placeholder="${esc(t("new.subjectPh"))}" value="${esc(t("type." + ty.key))}"></div>
        ${ty.fields.length ? `<div class="form-row">${ty.fields.filter((f) => f.type !== "textarea").map(fieldHtml).join("")}</div>${ty.fields.filter((f) => f.type === "textarea").map(fieldHtml).join("")}` : ""}
        <div class="field" data-field><label for="f_details" class="${needsBody ? "req" : ""}">${esc(t("new.details"))}${needsBody ? "" : ` <span class="muted small">(${esc(t("common.optional"))})</span>`}</label>
          <textarea class="textarea" id="f_details" name="details" ${needsBody ? "required" : ""} maxlength="4000" placeholder="${esc(t("new.detailsPh"))}"></textarea></div>
        <div class="field"><span class="label">${esc(t("new.priority"))}</span>
          <div class="seg" id="prio">${["normal", "high", "urgent"].map((p) => `<button type="button" data-p="${p}" class="${p === "normal" ? "on" : ""}">${esc(t("prio." + p))}</button>`).join("")}</div></div>
        ${ty.confidential ? `<label class="check"><input type="checkbox" id="f_conf"><div><strong>${icon("lock")} ${esc(t("new.confidential"))}</strong><span>${esc(t("new.confidentialHint"))}</span></div></label>` : ""}
        <div class="field"><span class="label">${esc(t("new.attach"))} <span class="muted small">(${esc(t("common.optional"))})</span></span>${attachBox(state)}</div>
      </div>
      <div class="form-foot">
        <a class="btn btn-ghost" href="#/${store.isStaff() ? "mine" : "home"}">${esc(t("common.cancel"))}</a>
        <button class="btn btn-primary" type="submit" id="submit">${icon("send")}${esc(t("new.submit"))}</button>
      </div>
    </form>`;

  bindAttach(root, state);
  $$("#prio button").forEach((b) => b.addEventListener("click", () => { state.priority = b.dataset.p; $$("#prio button").forEach((x) => x.classList.toggle("on", x === b)); }));

  const form = $("#form");
  form.addEventListener("input", (e) => {
    const el = e.target; if (el.classList.contains("invalid") && String(el.value).trim()) { el.classList.remove("invalid"); el.parentElement.querySelector(".err-text")?.remove(); }
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    let firstBad = null;
    $$(".err-text", form).forEach((x) => x.remove());
    $$("[required]", form).forEach((el) => {
      const bad = !String(el.value || "").trim();
      el.classList.toggle("invalid", bad);
      if (bad) { el.insertAdjacentHTML("afterend", `<span class="err-text">${esc(t("new.required"))}</span>`); firstBad ||= el; }
    });
    if (firstBad) { firstBad.focus(); return; }
    const fields = {};
    for (const f of ty.fields) fields[f.key] = String(form.elements[f.key].value).trim();
    const btn = $("#submit"); btn.disabled = true; btn.innerHTML = `<span class="spinner" style="width:16px;height:16px;border-width:2px;border-color:rgb(255 255 255 / .4);border-top-color:#fff"></span>${esc(t("new.sending"))}`;
    try {
      const res = await store.createTicket({
        type: ty.key, typeName: { ar: tl("ar", "type." + ty.key), en: tl("en", "type." + ty.key) },
        subject: form.elements.subject.value.trim(), fields, details: form.elements.details.value.trim(),
        priority: state.priority, confidential: !!$("#f_conf")?.checked, needsApproval: !!ty.approval,
      }, state.files);
      ctx.invalidate();
      root.innerHTML = `<section class="panel form-wrap"><div class="success">
        <span class="big">${icon("check")}</span><h1>${esc(t("new.doneTitle"))}</h1>
        <p>${esc(t("new.doneText", { n: res.number }))}</p>
        <div class="actions"><a class="btn btn-primary" href="#/t/${esc(res.id)}">${esc(t("new.openTicket"))}</a><a class="btn btn-ghost" href="#/new">${esc(t("new.another"))}</a></div>
      </div></section>`;
    } catch (err) {
      console.error(err);
      toast(err.code === "permission-denied" ? t("common.permission") : t("common.error"), "err");
      btn.disabled = false; btn.innerHTML = `${icon("send")}${esc(t("new.submit"))}`;
    }
  });
}

// ===== ملفي =====
export async function profile(root, ctx) {
  const { store } = ctx;
  const me = store.me, p = me.profile || {};
  const staff = store.isStaff();
  const links = staff ? [
    ...(me.role === "hr" ? [["settings", "settings", "nav.settings"], ["people", "users", "nav.people"]] : []),
    ["mine", "file-text", "nav.mine"], ["new", "plus", "nav.new"],
  ] : [];
  root.innerHTML = `
    <div class="page-head"><div><h1>${esc(t("profile.title"))}</h1><p>${esc(t("profile.lead"))}</p></div></div>
    <div class="grid-2">
      <form class="panel" id="pf">
        <div class="form-head">${avatar(me.name, me.photo, "lg")}<div><h2>${esc(me.name)}</h2><small>${esc(t("role." + me.role))}</small></div></div>
        <div class="form-body">
          <div class="form-row">
            <div class="field"><label>${esc(t("profile.email"))}</label><input class="input" value="${esc(me.email)}" disabled dir="ltr"></div>
            <div class="field"><label>${esc(t("t.notifyEmail"))}</label><input class="input" value="${esc(me.username + "@" + APP.notifyDomain)}" disabled dir="ltr"></div>
            <div class="field"><label for="jobTitle">${esc(t("profile.jobTitle"))}</label><input class="input" id="jobTitle" name="jobTitle" value="${esc(p.jobTitle)}" maxlength="80"></div>
            <div class="field"><label for="department">${esc(t("profile.dept"))}</label><input class="input" id="department" name="department" value="${esc(p.department)}" maxlength="80"></div>
            <div class="field"><label for="phone">${esc(t("profile.phone"))}</label><input class="input" id="phone" name="phone" value="${esc(p.phone)}" inputmode="tel" dir="ltr" maxlength="20"></div>
            <div class="field"><label for="empNo">${esc(t("profile.empNo"))}</label><input class="input" id="empNo" name="empNo" value="${esc(p.empNo)}" dir="ltr" maxlength="20"></div>
          </div>
        </div>
        <div class="form-foot"><button class="btn btn-primary" type="submit">${esc(t("profile.save"))}</button></div>
      </form>
      <div class="stack">
        <section class="panel"><div class="panel-body" style="display:grid;gap:12px">
          <span class="label">${esc(t("profile.lang"))}</span>
          <div class="seg" id="lang"><button data-l="ar" class="${getLang() === "ar" ? "on" : ""}">العربية</button><button data-l="en" class="${getLang() === "en" ? "on" : ""}">English</button></div>
        </div></section>
        ${isStandalone() ? `<section class="panel"><div class="panel-body"><div class="approval-state ok">${icon("check-circle")}${esc(t("pwa.installed"))}</div></div></section>`
          : `<section class="panel" data-act-wrap hidden><div class="panel-body" style="display:grid;gap:12px">
              <span class="label">${esc(t("pwa.title"))}</span><p class="muted small">${esc(t("pwa.lead"))}</p>
              <button class="btn btn-primary" data-act="install">${icon("download")}${esc(t("pwa.install"))}</button>
            </div></section>`}
        ${links.length ? `<section class="panel clip"><ul class="tlist">${links.map(([r, ic, l]) => `<li><a class="trow" href="#/${r}"><div class="t1">${icon(ic)}<strong>${esc(t(l))}</strong></div>${icon("chevron")}</a></li>`).join("")}</ul></section>` : ""}
        <button class="btn btn-ghost btn-block" id="so">${icon("logout")}${esc(t("nav.signout"))}</button>
      </div>
    </div>`;
  const wrap = $("[data-act-wrap]", root);
  if (wrap) { const sync = () => { wrap.hidden = !canInstall(); }; sync(); onInstallChange(sync); }
  $$("#lang button").forEach((b) => b.addEventListener("click", () => { setLang(b.dataset.l); location.reload(); }));
  $("#so").addEventListener("click", () => store.signOut());
  $("#pf").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.currentTarget.elements;
    try {
      await store.saveProfile({ jobTitle: f.jobTitle.value.trim(), department: f.department.value.trim(), phone: f.phone.value.trim(), empNo: f.empNo.value.trim() });
      toast(t("profile.saved"));
    } catch (err) { console.error(err); toast(t("common.error"), "err"); }
  });
}
