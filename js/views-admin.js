import { APP, REQUEST_TYPES, STATUSES, PRIORITIES, ROLES } from "./config.js";
import { t, getLang } from "./i18n.js";
import { $, $$, esc, icon, loading, empty, toast, statusBadge, prioBadge, relTime, fmtDate, avatar, daysSince } from "./ui.js";
import { isOpen, ticketRow, exportCsv, getTypes, allTypes } from "./shared.js";

const PRIO_W = { urgent: 0, high: 1, normal: 2 };
const isOverdue = (x) => isOpen(x) && x.status !== "waiting_employee" && daysSince(x.createdAt) >= APP.overdueDays;
const needsHR = (x) => isOpen(x) && (x.status === "new" || x.lastActor === "employee" || isOverdue(x)) && !(x.approval && x.approval.state === "pending");
const pendingApproval = (x) => x.approval && x.approval.state === "pending" && x.status !== "rejected";

// ===== لوحة المتابعة =====
export async function dashboard(root, ctx) {
  const { store } = ctx;
  const me = store.me;
  root.innerHTML = loading();
  const list = await ctx.tickets(true);
  const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0);
  const c = {
    new: list.filter((x) => x.status === "new").length,
    pending_approval: list.filter(pendingApproval).length,
    in_progress: list.filter((x) => x.status === "in_progress" || x.status === "review").length,
    waiting_employee: list.filter((x) => x.status === "waiting_employee").length,
    overdue: list.filter(isOverdue).length,
    done: list.filter((x) => x.status === "done" && (x.updatedAt || 0) >= month.getTime()).length,
  };
  const seg = (key, label, color, hot) => `<a href="#/tickets/${key}" class="${hot && c[key] ? "hot" : ""}"><strong>${c[key]}</strong><span><i style="background:var(${color})"></i>${esc(label)}</span></a>`;

  const action = (me.role === "manager" ? list.filter(pendingApproval) : list.filter(needsHR))
    .sort((a, b) => (PRIO_W[a.priority] ?? 2) - (PRIO_W[b.priority] ?? 2) || a.createdAt - b.createdAt);

  // حسب النوع
  const byType = allTypes().map((ty) => ({ key: ty.key, n: list.filter((x) => x.type === ty.key).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  const maxT = Math.max(1, ...byType.map((x) => x.n));
  // آخر 14 يوم
  const days = [];
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  for (let i = 13; i >= 0; i--) {
    const s = d0.getTime() - i * 86400000;
    days.push({ s, n: list.filter((x) => x.createdAt >= s && x.createdAt < s + 86400000).length });
  }
  const maxD = Math.max(1, ...days.map((x) => x.n));
  const dayLbl = (ms) => new Intl.DateTimeFormat(getLang() === "ar" ? "ar-u-nu-latn" : "en-GB", { day: "numeric" }).format(new Date(ms));
  const monthLbl = (ms) => new Intl.DateTimeFormat(getLang() === "ar" ? "ar-u-ca-gregory-nu-latn" : "en-GB", { day: "numeric", month: "short" }).format(new Date(ms));
  const first = (me.name || "").split(/\s+/)[0];

  root.innerHTML = `
    <div class="page-head">
      <div><h1>${esc(new Date().getHours() < 12 ? t("greet.morning") : t("greet.evening"))}${getLang() === "ar" ? "،" : ","} ${esc(first)}</h1><p>${esc(t("dash.lead"))}</p></div>
      <div class="actions"><a class="btn btn-ghost" href="#/tickets">${icon("inbox")}${esc(t("nav.tickets"))}</a></div>
    </div>
    <div class="strip">
      ${seg("new", t("st.new"), "--c-new")}
      ${seg("pending_approval", t("st.pending_approval"), "--c-approval")}
      ${seg("in_progress", t("st.in_progress"), "--c-progress")}
      ${seg("waiting_employee", t("st.waiting_employee"), "--c-waiting")}
      ${seg("overdue", t("dash.overdue"), "--c-rejected", true)}
      ${seg("done", t("dash.doneMonth"), "--c-done")}
    </div>
    <div class="grid-2 section">
      <section class="panel clip">
        <div class="panel-head"><h2>${esc(me.role === "manager" ? t("dash.myApprovals") : t("dash.needAction"))}</h2>${action.length ? `<span class="muted small">${esc(t("list.count", { n: action.length }))}</span>` : ""}</div>
        ${action.length ? `<ul class="tlist" style="margin-top:14px">${action.slice(0, 8).map((x) => ticketRow(x, { showEmployee: true })).join("")}</ul>`
          : empty("check-circle", t("dash.needActionEmpty"), "")}
      </section>
      <div class="stack">
        <section class="panel"><div class="panel-head"><h2>${esc(t("dash.byType"))}</h2></div><div class="panel-body">
          ${byType.length ? `<div class="bars">${byType.map((x) => `<a class="bar-row" href="#/tickets" style="color:inherit"><span>${esc(t("type." + x.key))}</span><span class="track"><span class="fill" style="display:block;width:${(x.n / maxT) * 100}%"></span></span><b>${x.n}</b></a>`).join("")}</div>`
            : `<p class="muted small">${esc(t("list.empty"))}</p>`}
        </div></section>
        <section class="panel"><div class="panel-head"><h2>${esc(t("dash.last14"))}</h2></div><div class="panel-body">
          <div class="cols" role="img" aria-label="${esc(t("dash.last14"))}">
            ${days.map((d, i) => `<div class="c ${i === 13 ? "today" : ""}" title="${esc(monthLbl(d.s))}: ${d.n}"><b>${d.n || ""}</b><i style="height:${(d.n / maxD) * 100}%"></i><em>${esc(dayLbl(d.s))}</em></div>`).join("")}
          </div>
        </div></section>
      </div>
    </div>`;
}

// ===== كل الطلبات =====
export async function tickets(root, ctx, params) {
  root.innerHTML = loading();
  const list = await ctx.tickets(true);
  const st = { status: params[0] || "open", type: "", prio: "", q: "" };
  const chips = ["open", "all", "new", "pending_approval", "review", "in_progress", "waiting_employee", "overdue", "done", "rejected"];
  const match = (x, s) => s === "all" ? true : s === "open" ? isOpen(x) : s === "overdue" ? isOverdue(x) : s === "pending_approval" ? pendingApproval(x) : s === "in_progress" && params[0] === "in_progress" ? ["in_progress", "review"].includes(x.status) : x.status === s;
  const chipLabel = (s) => s === "open" ? t("list.open") : s === "all" ? t("list.all") : s === "overdue" ? t("dash.overdue") : t("st." + s);

  root.innerHTML = `
    <div class="page-head"><div><h1>${esc(t("nav.tickets"))}</h1></div>
      <div class="actions"><button class="btn btn-ghost" id="exp">${icon("download")}${esc(t("list.export"))}</button></div></div>
    <section class="panel clip">
      <div class="toolbar">
        <div class="input-icon">${icon("search")}<input class="input" id="q" type="search" placeholder="${esc(t("list.search"))}" aria-label="${esc(t("list.search"))}"></div>
        <select class="select" id="ty" aria-label="${esc(t("col.type"))}"><option value="">${esc(t("list.allTypes"))}</option>${allTypes().map((x) => `<option value="${x.key}">${esc(t("type." + x.key))}</option>`).join("")}</select>
        <select class="select" id="pr" aria-label="${esc(t("col.priority"))}"><option value="">${esc(t("list.allPrio"))}</option>${PRIORITIES.map((p) => `<option value="${p}">${esc(t("prio." + p))}</option>`).join("")}</select>
      </div>
      <div class="filters" id="chips"></div>
      <div class="table-wrap respond"><table class="tbl"><thead><tr>
        <th>${esc(t("col.number"))}</th><th>${esc(t("col.employee"))}</th><th>${esc(t("col.type"))}</th><th>${esc(t("col.subject"))}</th>
        <th>${esc(t("col.priority"))}</th><th>${esc(t("col.status"))}</th><th>${esc(t("col.updated"))}</th></tr></thead><tbody id="tb"></tbody></table></div>
      <div class="mobile-list" id="ml"></div>
      <div id="emp"></div>
      <div class="list-foot" id="cnt"></div>
    </section>`;

  let rows = [];
  const draw = () => {
    const q = st.q.toLowerCase();
    rows = list.filter((x) => match(x, st.status) && (!st.type || x.type === st.type) && (!st.prio || x.priority === st.prio) &&
      (!q || [x.number, x.subject, x.employee?.name, x.employee?.email].some((v) => String(v || "").toLowerCase().includes(q))));
    $("#chips").innerHTML = chips.map((s) => `<button class="fchip ${s === st.status ? "on" : ""}" data-s="${s}">${esc(chipLabel(s))}<em>${list.filter((x) => match(x, s)).length}</em></button>`).join("");
    $$("#chips button").forEach((b) => b.addEventListener("click", () => { st.status = b.dataset.s; draw(); }));
    $("#tb").innerHTML = rows.map((x) => `<tr data-id="${esc(x.id)}" tabindex="0">
      <td><span class="tnum-code">${esc(x.number)}</span></td>
      <td><div class="cell-person">${avatar(x.employee?.name, x.employee?.photo, "sm")}<div><strong>${esc(x.employee?.name)}</strong><small>${esc(x.employee?.department || "")}</small></div></div></td>
      <td>${esc(t("type." + x.type))}</td>
      <td><div class="subj">${x.confidential ? icon("lock") + " " : ""}${esc(x.subject)}</div></td>
      <td>${prioBadge(x.priority)}</td><td>${statusBadge(x.status)}</td>
      <td class="muted small" title="${esc(fmtDate(x.updatedAt, true))}">${esc(relTime(x.updatedAt))}</td></tr>`).join("");
    $("#ml").innerHTML = rows.length ? `<ul class="tlist">${rows.map((x) => ticketRow(x, { showEmployee: true })).join("")}</ul>` : "";
    $("#emp").innerHTML = rows.length ? "" : empty("search", t("list.empty"), "");
    $(".table-wrap").style.display = rows.length ? "" : "none";
    $("#cnt").textContent = t("list.count", { n: rows.length });
  };
  $("#tb").addEventListener("click", (e) => { const tr = e.target.closest("tr[data-id]"); if (tr) ctx.go("/t/" + tr.dataset.id); });
  $("#tb").addEventListener("keydown", (e) => { const tr = e.target.closest("tr[data-id]"); if (tr && e.key === "Enter") ctx.go("/t/" + tr.dataset.id); });
  $("#q").addEventListener("input", (e) => { st.q = e.target.value.trim(); draw(); });
  $("#ty").addEventListener("change", (e) => { st.type = e.target.value; draw(); });
  $("#pr").addEventListener("change", (e) => { st.prio = e.target.value; draw(); });
  $("#exp").addEventListener("click", () => exportCsv(rows, `hr-requests-${new Date().toISOString().slice(0, 10)}.csv`));
  draw();
}

// ===== بانتظار اعتمادي =====
export async function approvals(root, ctx) {
  root.innerHTML = loading();
  const list = (await ctx.tickets(true)).filter(pendingApproval).sort((a, b) => a.createdAt - b.createdAt);
  root.innerHTML = `
    <div class="page-head"><div><h1>${esc(t("nav.approvals"))}</h1><p>${esc(t("typeDesc.advance"))}</p></div></div>
    <section class="panel clip">${list.length ? `<ul class="tlist">${list.map((x) => ticketRow(x, { showEmployee: true })).join("")}</ul>` : empty("check-circle", t("dash.needActionEmpty"), "")}</section>`;
}

// ===== الموظفين والصلاحيات =====
export async function people(root, ctx) {
  const { store } = ctx;
  root.innerHTML = loading();
  const [{ users, roles }, list] = await Promise.all([store.listPeople(), ctx.tickets()]);
  const roleOf = (u) => u === APP.ownerUsername ? "owner" : (roles.find((r) => r.username === u || r.id === u)?.role || "employee");
  const known = new Set(users.map((u) => u.username));
  const pending = roles.filter((r) => !known.has(r.username || r.id));
  const roleSelect = (u) => {
    const r = roleOf(u);
    if (r === "owner") return `<span class="role-pill hr">${esc(t("people.owner"))}</span>`;
    return `<select class="select" data-role="${esc(u)}" aria-label="${esc(t("col.role"))}">${ROLES.map((x) => `<option value="${x}" ${x === r ? "selected" : ""}>${esc(t("role." + x))}</option>`).join("")}</select>`;
  };
  const sorted = [...users].sort((a, b) => {
    const w = (u) => ({ owner: 0, hr: 1, manager: 2 }[roleOf(u.username)] ?? 3);
    return w(a) - w(b) || String(a.name).localeCompare(String(b.name), "ar");
  });

  root.innerHTML = `
    <div class="page-head"><div><h1>${esc(t("people.title"))}</h1><p>${esc(t("people.lead"))}</p></div></div>
    <section class="panel">
      <div class="panel-head"><h2>${esc(t("people.grant"))}</h2></div>
      <form class="panel-body grant" id="grant">
        <div class="field"><label for="gEmail">${esc(t("people.grantHint"))}</label><input class="input" id="gEmail" dir="ltr" placeholder="${esc(t("people.emailPh"))}" required autocomplete="off"></div>
        <div class="field"><label for="gRole">${esc(t("col.role"))}</label><select class="select" id="gRole">${ROLES.filter((r) => r !== "employee").map((x) => `<option value="${x}">${esc(t("role." + x))}</option>`).join("")}</select></div>
        <button class="btn btn-primary" type="submit">${icon("shield")}${esc(t("people.add"))}</button>
      </form>
      <p class="small muted" style="padding:0 20px 18px">${esc(t("people.roleHelp"))}</p>
    </section>
    <section class="panel section clip">
      ${users.length || pending.length ? `<div class="table-wrap"><table class="tbl static"><thead><tr>
        <th>${esc(t("col.employee"))}</th><th>${esc(t("col.dept"))}</th><th>${esc(t("col.role"))}</th><th>${esc(t("col.tickets"))}</th><th>${esc(t("col.lastLogin"))}</th></tr></thead><tbody>
        ${sorted.map((u) => `<tr>
          <td><div class="cell-person">${avatar(u.name, u.photo, "sm")}<div><strong>${esc(u.name)}</strong><small dir="ltr">${esc(u.email)}</small></div></div></td>
          <td>${esc([u.jobTitle, u.department].filter(Boolean).join(" · ") || "—")}</td>
          <td>${roleSelect(u.username)}</td>
          <td class="tnum">${list.filter((x) => x.uid === u.uid).length}</td>
          <td class="muted small">${esc(relTime(u.lastLogin))}</td></tr>`).join("")}
        ${pending.map((r) => `<tr>
          <td><div class="cell-person">${avatar(r.username)}<div><strong dir="ltr">${esc(r.username || r.id)}</strong><small>${esc(t("people.pending"))}</small></div></div></td>
          <td>—</td><td>${roleSelect(r.username || r.id)}</td><td>—</td><td>—</td></tr>`).join("")}
      </tbody></table></div>` : empty("users", t("people.empty"), "")}
    </section>`;

  $$("[data-role]", root).forEach((s) => s.addEventListener("change", async () => {
    s.disabled = true;
    try { await store.setRole(s.dataset.role, s.value); toast(s.value === "employee" ? t("people.removed") : t("people.saved")); }
    catch (e) { console.error(e); toast(t("common.permission"), "err"); }
    people(root, ctx);
  }));
  $("#grant").addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = $("#gEmail").value.trim().toLowerCase();
    if (!v) return;
    const dom = v.includes("@") ? v.split("@")[1] : null;
    if (dom && !APP.allowedDomains.includes(dom)) { toast(t("login.badDomain"), "err"); return; }
    try { await store.setRole(v, $("#gRole").value); toast(t("people.saved")); people(root, ctx); }
    catch (err) { console.error(err); toast(t("common.permission"), "err"); }
  });
}

// ===== الإعدادات =====
const ICONS = ["file-text", "wallet", "stamp", "user-pen", "help", "alert", "mail", "clock", "shield", "users", "note", "image", "check-circle", "grid", "globe", "dots"];
const FTYPES = ["text", "number", "date", "select", "textarea"];
const rid = (p) => p + Math.random().toString(36).slice(2, 9);
const splitOptions = (s) => String(s || "").split(/[,،\n]/).map((x) => x.trim()).filter(Boolean);

export async function settings(root, ctx) {
  const { store } = ctx;
  root.innerHTML = loading();
  let s = await store.settings(true);
  await getTypes(store);
  let builtin = structuredClone(s.types || {});
  let custom = structuredClone(s.customTypes || []);
  let urlVal = s.scriptUrl || "";
  let editing = null; // نسخة النوع اللي ينضاف أو ينعدل

  const persist = async (patch, msg) => {
    try {
      await store.saveSettings(patch);
      s = await store.settings(true);
      await getTypes(store); // تحديث أسماء الأنواع في كل الصفحات
      if (msg) toast(msg);
      return true;
    } catch (err) { console.error(err); toast(t("common.permission"), "err"); return false; }
  };

  const rows = () => [
    ...REQUEST_TYPES.map((ty) => ({ key: ty.key, icon: ty.icon, custom: false, enabled: builtin[ty.key]?.enabled ?? true, approval: builtin[ty.key]?.approval ?? !!ty.approval })),
    ...custom.filter((c) => !c.deleted).map((c) => ({ key: c.key, icon: c.icon || "file-text", custom: true, enabled: c.enabled !== false, approval: !!c.approval })),
  ];

  const fieldRow = (f, i) => `
    <div class="fe" data-i="${i}">
      <div class="fe-main">
        <input class="input" data-k="labelAr" placeholder="${esc(t("set.fieldLabel"))}" aria-label="${esc(t("set.fieldLabel"))}" value="${esc(f.labelAr || "")}" maxlength="60">
        <input class="input" data-k="labelEn" dir="ltr" placeholder="${esc(t("set.fieldLabelEn"))}" aria-label="${esc(t("set.fieldLabelEn"))}" value="${esc(f.labelEn || "")}" maxlength="60">
        <select class="select" data-k="type" aria-label="${esc(t("set.fieldType"))}">${FTYPES.map((x) => `<option value="${x}" ${x === f.type ? "selected" : ""}>${esc(t("ft." + x))}</option>`).join("")}</select>
        <label class="switch"><input type="checkbox" data-k="req" ${f.req ? "checked" : ""}><span>${esc(t("set.required"))}</span></label>
        <button type="button" class="btn-icon" data-rmf="${i}" aria-label="${esc(t("common.remove"))}" title="${esc(t("common.remove"))}">${icon("trash")}</button>
      </div>
      ${f.type === "select" ? `<input class="input" data-k="optionsText" placeholder="${esc(t("set.optionsPh"))}" aria-label="${esc(t("set.options"))}" value="${esc(f.optionsText ?? (f.options || []).map((o) => o.ar).join("، "))}">
        <span class="hint">${esc(t("set.options"))}</span>` : ""}
    </div>`;

  const editorHtml = () => {
    const e = editing;
    return `<section class="panel" id="editor">
      <div class="panel-head"><h2>${esc(t(e._new ? "set.newType" : "set.editType"))}</h2></div>
      <div class="form-body">
        <div class="form-row">
          <div class="field"><label class="req" for="e_nameAr">${esc(t("set.nameAr"))}</label><input class="input" id="e_nameAr" maxlength="60" value="${esc(e.nameAr || "")}"></div>
          <div class="field"><label for="e_nameEn">${esc(t("set.nameEn"))} <span class="muted small">(${esc(t("set.optional"))})</span></label><input class="input" id="e_nameEn" dir="ltr" maxlength="60" value="${esc(e.nameEn || "")}"></div>
        </div>
        <div class="field"><label for="e_desc">${esc(t("set.desc"))} <span class="muted small">(${esc(t("set.optional"))})</span></label><input class="input" id="e_desc" maxlength="90" placeholder="${esc(t("set.descPh"))}" value="${esc(e.descAr || "")}"></div>
        <div class="field"><span class="label">${esc(t("set.icon"))}</span>
          <div class="icon-pick" role="radiogroup" aria-label="${esc(t("set.icon"))}">${ICONS.map((i) => `<button type="button" role="radio" aria-checked="${i === e.icon}" class="${i === e.icon ? "on" : ""}" data-icon="${i}" aria-label="${i}">${icon(i)}</button>`).join("")}</div></div>
        <div class="switch-row">
          <label class="switch"><input type="checkbox" id="e_ap" ${e.approval ? "checked" : ""}><span>${esc(t("set.needsApproval"))}</span></label>
          <label class="switch"><input type="checkbox" id="e_conf" ${e.confidential ? "checked" : ""}><span>${esc(t("set.allowConf"))}</span></label>
        </div>
        <div class="field"><span class="label">${esc(t("set.fields"))}</span><p class="hint">${esc(t("set.fieldsHint"))}</p>
          <div class="fields-ed">${e.fields.length ? e.fields.map(fieldRow).join("") : `<p class="muted small">${esc(t("set.noFields"))}</p>`}</div>
          <div><button type="button" class="btn btn-soft btn-sm" id="e_addField" ${e.fields.length >= 10 ? "disabled" : ""}>${icon("plus")}${esc(t("set.addField"))}</button></div>
        </div>
      </div>
      <div class="form-foot"><button type="button" class="btn btn-ghost" id="e_cancel">${esc(t("common.cancel"))}</button><button type="button" class="btn btn-primary" id="e_save">${esc(t("set.saveType"))}</button></div>
    </section>`;
  };

  // قراءة قيم المحرر قبل أي إعادة رسم
  const sync = () => {
    if (!editing || !$("#editor", root)) return;
    editing.nameAr = $("#e_nameAr", root).value.trim();
    editing.nameEn = $("#e_nameEn", root).value.trim();
    editing.descAr = $("#e_desc", root).value.trim();
    editing.approval = $("#e_ap", root).checked;
    editing.confidential = $("#e_conf", root).checked;
    $$(".fe", root).forEach((row) => {
      const f = editing.fields[+row.dataset.i];
      f.labelAr = $("[data-k=labelAr]", row).value.trim();
      f.labelEn = $("[data-k=labelEn]", row).value.trim();
      f.type = $("[data-k=type]", row).value;
      f.req = $("[data-k=req]", row).checked;
      const o = $("[data-k=optionsText]", row);
      if (o) f.optionsText = o.value;
    });
  };

  const draw = () => {
    const on = !!(urlVal || APP.scriptUrl);
    root.innerHTML = `
      <div class="page-head"><div><h1>${esc(t("set.title"))}</h1></div></div>
      <div class="stack form-wrap">
        <section class="panel">
          <div class="panel-head"><h2>${esc(t("set.types"))}</h2>${editing ? "" : `<button type="button" class="btn btn-primary btn-sm" id="addType">${icon("plus")}${esc(t("set.addType"))}</button>`}</div>
          <div class="panel-body"><p class="muted small" style="margin-bottom:8px">${esc(t("set.typesLead"))}</p>
            <div class="types-set">${rows().map((r) => `<div class="r">
              <span class="nm"><span class="ti">${icon(r.icon)}</span><span>${esc(t("type." + r.key))}</span>${r.custom ? `<span class="tag">${esc(t("set.custom"))}</span>` : ""}</span>
              <label class="switch"><input type="checkbox" data-en="${r.key}" ${r.enabled ? "checked" : ""}><span>${esc(t("set.enabled"))}</span></label>
              <label class="switch"><input type="checkbox" data-ap="${r.key}" ${r.approval ? "checked" : ""}><span>${esc(t("set.needsApproval"))}</span></label>
              ${r.custom ? `<span class="row-acts">
                <button type="button" class="btn-icon" data-edit="${r.key}" aria-label="${esc(t("set.edit"))}" title="${esc(t("set.edit"))}">${icon("note")}</button>
                <button type="button" class="btn-icon" data-del="${r.key}" aria-label="${esc(t("set.delete"))}" title="${esc(t("set.delete"))}">${icon("trash")}</button></span>` : ""}
            </div>`).join("")}</div>
          </div>
        </section>
        ${editing ? editorHtml() : ""}
        <form class="panel" id="mailForm">
          <div class="panel-head"><h2>${esc(t("set.mail"))}</h2><span class="mail-state ${on ? "on" : "off"}">${icon(on ? "check-circle" : "alert")}${esc(t(on ? "set.mailOk" : "set.mailOff"))}</span></div>
          <div class="panel-body" style="display:grid;gap:12px">
            <p class="muted small">${esc(t("set.mailLead"))}</p>
            <div class="field"><label for="url">${esc(t("set.scriptUrl"))}</label><input class="input" id="url" dir="ltr" placeholder="https://script.google.com/macros/s/.../exec" value="${esc(urlVal)}"></div>
            <div><button class="btn btn-ghost" type="submit">${esc(t("set.saveUrl"))}</button></div>
          </div>
        </form>
      </div>`;
    bind();
  };

  const bind = () => {
    $("#url", root).addEventListener("input", (e) => { urlVal = e.target.value; });
    $("#mailForm", root).addEventListener("submit", async (e) => {
      e.preventDefault();
      const url = urlVal.trim();
      if (url && !/^https:\/\/script\.google\.com\//.test(url)) { $("#url", root).classList.add("invalid"); $("#url", root).focus(); return; }
      if (await persist({ scriptUrl: url }, t("set.saved"))) { sync(); draw(); }
    });

    // تشغيل/إيقاف الأنواع والاعتماد: يتحفظ مباشرة
    $$("[data-en],[data-ap]", root).forEach((cb) => cb.addEventListener("change", async () => {
      const key = cb.dataset.en || cb.dataset.ap;
      const en = $(`[data-en="${key}"]`, root).checked, ap = $(`[data-ap="${key}"]`, root).checked;
      const c = custom.find((x) => x.key === key);
      if (c) { c.enabled = en; c.approval = ap; await persist({ customTypes: custom }, t("set.saved")); }
      else { builtin[key] = { enabled: en, approval: ap }; await persist({ types: builtin }, t("set.saved")); }
    }));

    const addBtn = $("#addType", root);
    addBtn && addBtn.addEventListener("click", () => {
      editing = { _new: true, key: rid("c_"), nameAr: "", nameEn: "", descAr: "", icon: "file-text", approval: false, confidential: false, enabled: true, fields: [] };
      draw(); $("#editor", root).scrollIntoView({ behavior: "smooth", block: "start" }); $("#e_nameAr", root).focus();
    });
    $$("[data-edit]", root).forEach((b) => b.addEventListener("click", () => {
      editing = structuredClone(custom.find((x) => x.key === b.dataset.edit));
      editing.fields = editing.fields || [];
      draw(); $("#editor", root).scrollIntoView({ behavior: "smooth", block: "start" });
    }));
    $$("[data-del]", root).forEach((b) => b.addEventListener("click", async () => {
      const c = custom.find((x) => x.key === b.dataset.del);
      if (!c || !confirm(t("set.confirmDelete", { name: c.nameAr }))) return;
      c.deleted = true; c.enabled = false; // نخليه محفوظ عشان الطلبات القديمة تعرض اسمه
      if (await persist({ customTypes: custom }, t("set.typeDeleted"))) { if (editing && editing.key === c.key) editing = null; draw(); }
    }));

    if (!editing) return;
    $$("[data-icon]", root).forEach((b) => b.addEventListener("click", () => {
      editing.icon = b.dataset.icon;
      $$("[data-icon]", root).forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", x === b); });
    }));
    $("#e_addField", root).addEventListener("click", () => {
      sync(); editing.fields.push({ key: rid("x"), labelAr: "", labelEn: "", type: "text", req: false, options: [] });
      draw(); const last = $$(".fe", root).pop(); last && $("[data-k=labelAr]", last).focus();
    });
    $$("[data-rmf]", root).forEach((b) => b.addEventListener("click", () => { sync(); editing.fields.splice(+b.dataset.rmf, 1); draw(); }));
    $$(".fe [data-k=type]", root).forEach((sel) => sel.addEventListener("change", () => { sync(); draw(); }));
    $("#e_cancel", root).addEventListener("click", () => { editing = null; draw(); });
    $("#e_save", root).addEventListener("click", async () => {
      sync();
      $$(".invalid", root).forEach((x) => x.classList.remove("invalid"));
      let bad = null;
      const mark = (el) => { el.classList.add("invalid"); bad ||= el; };
      if (!editing.nameAr) mark($("#e_nameAr", root));
      $$(".fe", root).forEach((row) => {
        const f = editing.fields[+row.dataset.i];
        if (!f.labelAr) mark($("[data-k=labelAr]", row));
        if (f.type === "select" && !splitOptions(f.optionsText ?? (f.options || []).map((o) => o.ar).join(",")).length) { mark($("[data-k=optionsText]", row)); toast(t("set.optionsRequired"), "err"); }
      });
      if (bad) { bad.focus(); return; }
      const clean = {
        key: editing.key, nameAr: editing.nameAr, nameEn: editing.nameEn, descAr: editing.descAr, icon: editing.icon,
        approval: editing.approval, confidential: editing.confidential, enabled: editing.enabled !== false,
        fields: editing.fields.map((f) => {
          const old = f.options || [];
          const opts = f.type === "select"
            ? splitOptions(f.optionsText ?? old.map((o) => o.ar).join(",")).map((txt) => old.find((o) => o.ar === txt) || { key: f.key + "_" + rid(""), ar: txt })
            : [];
          return { key: f.key, labelAr: f.labelAr, labelEn: f.labelEn, type: f.type, req: f.req, options: opts };
        }),
      };
      const i = custom.findIndex((x) => x.key === clean.key);
      if (i >= 0) custom[i] = clean; else custom.push(clean);
      const btn = $("#e_save", root); btn.disabled = true;
      if (await persist({ customTypes: custom }, t("set.typeSaved"))) { editing = null; draw(); }
      else btn.disabled = false;
    });
  };

  draw();
}
