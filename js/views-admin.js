import { APP, REQUEST_TYPES, STATUSES, PRIORITIES, ROLES } from "./config.js";
import { t, getLang } from "./i18n.js";
import { $, $$, esc, icon, loading, empty, toast, statusBadge, prioBadge, relTime, fmtDate, avatar, daysSince } from "./ui.js";
import { isOpen, ticketRow, exportCsv, getTypes } from "./shared.js";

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
  const byType = REQUEST_TYPES.map((ty) => ({ key: ty.key, n: list.filter((x) => x.type === ty.key).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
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
        <select class="select" id="ty" aria-label="${esc(t("col.type"))}"><option value="">${esc(t("list.allTypes"))}</option>${REQUEST_TYPES.map((x) => `<option value="${x.key}">${esc(t("type." + x.key))}</option>`).join("")}</select>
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
export async function settings(root, ctx) {
  const { store } = ctx;
  root.innerHTML = loading();
  const s = await store.settings(true);
  const types = await getTypes(store);
  const on = !!(s.scriptUrl || APP.scriptUrl);
  root.innerHTML = `
    <div class="page-head"><div><h1>${esc(t("set.title"))}</h1></div></div>
    <form id="sf" class="stack form-wrap">
      <section class="panel">
        <div class="panel-head"><h2>${esc(t("set.mail"))}</h2><span class="mail-state ${on ? "on" : "off"}">${icon(on ? "check-circle" : "alert")}${esc(t(on ? "set.mailOk" : "set.mailOff"))}</span></div>
        <div class="panel-body" style="display:grid;gap:12px">
          <p class="muted small">${esc(t("set.mailLead"))}</p>
          <div class="field"><label for="url">${esc(t("set.scriptUrl"))}</label><input class="input" id="url" dir="ltr" placeholder="https://script.google.com/macros/s/.../exec" value="${esc(s.scriptUrl || "")}"></div>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h2>${esc(t("set.types"))}</h2></div>
        <div class="panel-body"><p class="muted small" style="margin-bottom:8px">${esc(t("set.typesLead"))}</p>
          <div class="types-set">${types.map((ty) => `<div class="r">
            <span class="nm"><span class="ti">${icon(ty.icon)}</span>${esc(t("type." + ty.key))}</span>
            <label class="switch"><input type="checkbox" data-en="${ty.key}" ${ty.enabled ? "checked" : ""}><span>${esc(t("set.enabled"))}</span></label>
            <label class="switch"><input type="checkbox" data-ap="${ty.key}" ${ty.approval ? "checked" : ""}><span>${esc(t("set.needsApproval"))}</span></label>
          </div>`).join("")}</div>
        </div>
      </section>
      <div><button class="btn btn-primary" type="submit">${esc(t("set.save"))}</button></div>
    </form>`;
  $("#sf").addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = $("#url").value.trim();
    if (url && !/^https:\/\/script\.google\.com\//.test(url)) { $("#url").classList.add("invalid"); $("#url").focus(); return; }
    const typesCfg = {};
    for (const ty of REQUEST_TYPES) typesCfg[ty.key] = { enabled: $(`[data-en=${ty.key}]`).checked, approval: $(`[data-ap=${ty.key}]`).checked };
    try { await store.saveSettings({ scriptUrl: url, types: typesCfg }); toast(t("set.saved")); settings(root, ctx); }
    catch (err) { console.error(err); toast(t("common.permission"), "err"); }
  });
}
