import { STATUSES } from "./config.js";
import { t } from "./i18n.js";
import { $, $$, esc, icon, loading, empty, toast, statusBadge, prioBadge, fmtDate, relTime, avatar, fileSize } from "./ui.js";
import { typeDef, stepsHtml } from "./shared.js";
import { attachBox, bindAttach } from "./views-employee.js";

function fieldValue(ty, key, v) {
  const f = ty.fields.find((x) => x.key === key);
  if (f && f.type === "select") return t("opt." + v);
  return v;
}
const fileChip = (f) => `<a class="chip" href="#" data-fid="${esc(f.id)}" data-type="${esc(f.type)}" data-name="${esc(f.name)}">${icon(String(f.type).startsWith("image/") ? "image" : "file")}<span class="name">${esc(f.name)}</span>${f.size ? `<small class="muted">${fileSize(f.size)}</small>` : ""}</a>`;

function eventHtml(u, me) {
  const who = u.by?.uid === me.uid ? t("common.you") : u.by?.name || "";
  const time = `<time title="${esc(fmtDate(u.at, true))}">${esc(relTime(u.at))}</time>`;
  const files = u.files && u.files.length ? `<div class="chips">${u.files.map(fileChip).join("")}</div>` : "";
  const statusChange = u.to && u.kind !== "created" ? `<span class="sys">${esc(t("t.statusChanged"))} ${statusBadge(u.to)}</span>` : "";
  if (u.kind === "created") {
    return `<li class="ev"><span class="ev-ic">${icon("send")}</span><div><div class="sys">${esc(t("t.created"))} · <strong>${esc(who)}</strong> · ${time}</div></div></li>`;
  }
  if (u.kind === "status") {
    return `<li class="ev"><span class="ev-ic">${icon("refresh")}</span><div><div class="sys">${esc(t("t.statusChanged"))} ${statusBadge(u.to)} · <strong>${esc(who)}</strong> · ${time}</div></div></li>`;
  }
  if (u.kind === "approval") {
    return `<li class="ev"><span class="ev-ic" style="color:var(${u.approved ? "--c-done" : "--c-rejected"})">${icon(u.approved ? "check-circle" : "x")}</span><div>
      <div class="sys">${esc(t(u.approved ? "t.approved" : "t.rejectedApproval"))} · <strong>${esc(who)}</strong> · ${time}</div>
      ${u.text ? `<div class="msg">${esc(u.text)}</div>` : ""}</div></li>`;
  }
  const internal = u.kind === "note";
  return `<li class="ev ${internal ? "note-int" : ""}">${avatar(u.by?.name, u.by?.photo)}<div>
    <div class="who"><strong>${esc(who)}</strong>${u.by?.role && u.by.role !== "employee" ? `<span class="role-pill ${esc(u.by.role)}">${esc(t("role." + u.by.role))}</span>` : ""}${internal ? `<span class="tag">${icon("lock")}${esc(t("t.internal"))}</span>` : ""}${time}</div>
    ${u.text ? `<div class="msg">${esc(u.text)}</div>` : ""}${files}
    ${statusChange ? `<div style="margin-top:8px">${statusChange}</div>` : ""}
  </div></li>`;
}

function approvalHtml(tk, me, canDecide) {
  const a = tk.approval;
  if (!a) return "";
  let body;
  if (a.state === "pending" && tk.status !== "rejected") {
    body = canDecide
      ? `<div class="approval-state wait">${icon("clock")}${esc(t("dash.myApprovals"))}</div>
         <div class="field"><label for="apNote">${esc(t("t.approvalNote"))}</label><textarea class="textarea" id="apNote" style="min-height:70px" maxlength="1000"></textarea></div>
         <div class="row"><button class="btn btn-primary" data-ap="1">${icon("check")}${esc(t("t.approve"))}</button><button class="btn btn-danger" data-ap="0">${icon("x")}${esc(t("t.reject"))}</button></div>`
      : `<div class="approval-state wait">${icon("clock")}${esc(t("t.approvalPending"))}</div>`;
  } else if (a.state === "approved") {
    body = `<div class="approval-state ok">${icon("check-circle")}${esc(t("t.approvedBy", { name: a.byName || "" }))}</div><p class="small muted">${esc(fmtDate(a.at, true))}</p>${a.note ? `<p>${esc(a.note)}</p>` : ""}`;
  } else if (a.state === "rejected") {
    body = `<div class="approval-state no">${icon("x")}${esc(t("t.rejectedBy", { name: a.byName || "" }))}</div><p class="small muted">${esc(fmtDate(a.at, true))}</p>${a.note ? `<p>${esc(a.note)}</p>` : ""}`;
  } else body = `<div class="approval-state wait">${icon("clock")}${esc(t("t.approvalPending"))}</div>`;
  return `<section class="panel"><div class="panel-head"><h2>${esc(t("t.approval"))}</h2></div><div class="approval">${body}</div></section>`;
}

export async function ticket(root, ctx, params) {
  const { store } = ctx;
  const me = store.me;
  root.innerHTML = loading();
  const tk = await store.getTicket(params[0]);
  if (!tk) { root.innerHTML = empty("alert", t("t.notFound"), "", `<a class="btn btn-ghost" href="#/">${esc(t("t.back"))}</a>`); return; }
  const [updates, files] = await Promise.all([store.listUpdates(tk.id, tk), store.listFiles(tk.id, tk)]);
  const ty = typeDef(tk.type);
  const own = tk.uid === me.uid;
  const staff = store.isStaff() && !(own && me.role !== "hr");
  const closed = ["done", "rejected"].includes(tk.status);
  const approvalPending = tk.approval && tk.approval.state === "pending";
  const canDecide = me.role === "manager" && !own && approvalPending && tk.status !== "rejected";
  const canCompose = staff || !closed;
  const canSetStatus = staff && me.role === "hr";
  let statusOpts = STATUSES;
  if (approvalPending) statusOpts = STATUSES.filter((s) => !["in_progress", "done"].includes(s));
  const e = tk.employee || {};

  const fieldsRows = Object.entries(tk.fields || {}).filter(([, v]) => v !== "" && v != null)
    .map(([k, v]) => `<div><dt>${esc(t("f." + k))}</dt><dd>${esc(fieldValue(ty, k, v))}</dd></div>`).join("");

  root.innerHTML = `
    <a class="back" href="#/${staff ? "tickets" : "mine"}">${icon("chevron")}${esc(t("t.back"))}</a>
    <div class="t-head">
      <div>
        <h1>${esc(tk.subject)}</h1>
        <div class="meta"><span class="tnum-code">${esc(tk.number)}</span><span>·</span><span>${esc(t("type." + tk.type))}</span><span>·</span><span>${esc(fmtDate(tk.createdAt))}</span>
        ${tk.confidential ? `<span class="tag">${icon("lock")}${esc(t("t.confidential"))}</span>` : ""}</div>
      </div>
      <div style="display:flex;gap:10px;align-items:center">${prioBadge(tk.priority)}${statusBadge(tk.status)}</div>
    </div>
    <div class="grid-2">
      <div class="stack">
        <section class="panel">${stepsHtml(tk)}<div class="status-line">${icon("clock")}<span>${esc(t("stDesc." + tk.status))}</span></div></section>
        ${approvalHtml(tk, me, canDecide)}
        <section class="panel clip">
          <div class="panel-head"><h2>${esc(t("t.activity"))}</h2><button class="btn-icon" id="reload" aria-label="${esc(t("common.refresh"))}">${icon("refresh")}</button></div>
          <ul class="feed" style="margin-top:6px">${updates.map((u) => eventHtml(u, me)).join("")}</ul>
          ${!staff && tk.status === "waiting_employee" ? `<div class="banner warn">${icon("alert")}<span>${esc(t("t.waitingYou"))}</span></div>` : ""}
          ${!canCompose ? `<div class="banner closed">${icon("lock")}<span>${esc(t("t.closed"))}</span></div>` : `
          <form class="composer" id="composer">
            <label class="sr-only" for="msg">${esc(t("t.reply"))}</label>
            <textarea class="textarea" id="msg" placeholder="${esc(t("t.reply"))}" maxlength="4000"></textarea>
            ${attachBox({}, { compact: true })}
            <div class="composer-bar">
              ${staff ? `
                <label class="switch"><input type="checkbox" id="internal"><span>${esc(t("t.internal"))} <span class="muted small">· ${esc(t("t.internalHint"))}</span></span></label>
                <span class="grow"></span>
                ${canSetStatus ? `<label class="sr-only" for="newStatus">${esc(t("t.changeStatus"))}</label>
                <select class="select" id="newStatus"><option value="">${esc(t("t.keepStatus"))}</option>${statusOpts.filter((s) => s !== tk.status).map((s) => `<option value="${s}">${esc(t("st." + s))}</option>`).join("")}</select>` : ""}
              ` : `<span class="grow"></span>`}
              <button class="btn btn-primary" type="submit" id="sendBtn">${icon("send")}${esc(t("t.send"))}</button>
            </div>
            ${canSetStatus && approvalPending ? `<p class="small muted">${icon("lock")} ${esc(t("t.lockedApproval"))}</p>` : ""}
          </form>`}
        </section>
      </div>
      <div class="stack">
        ${staff ? `<section class="panel"><div class="panel-head"><h2>${esc(t("t.employee"))}</h2></div><div class="panel-body">
          <div class="person">${avatar(e.name, e.photo, "lg")}<div><strong>${esc(e.name)}</strong><small>${esc([e.jobTitle, e.department].filter(Boolean).join(" · "))}</small></div></div>
          <dl class="kv" style="margin-top:16px">
            <div><dt>${esc(t("profile.email"))}</dt><dd dir="ltr" style="text-align:start">${esc(e.email)}</dd></div>
            <div><dt>${esc(t("t.notifyEmail"))}</dt><dd dir="ltr" style="text-align:start">${esc(e.notifyEmail)}</dd></div>
            ${e.phone ? `<div><dt>${esc(t("profile.phone"))}</dt><dd dir="ltr" style="text-align:start">${esc(e.phone)}</dd></div>` : ""}
            ${e.empNo ? `<div><dt>${esc(t("profile.empNo"))}</dt><dd>${esc(e.empNo)}</dd></div>` : ""}
          </dl></div></section>` : ""}
        <section class="panel"><div class="panel-head"><h2>${esc(t("t.details"))}</h2></div><div class="panel-body">
          <dl class="kv">
            <div><dt>${esc(t("t.number"))}</dt><dd class="tnum-code" style="font-size:inherit;color:inherit">${esc(tk.number)}</dd></div>
            <div><dt>${esc(t("t.type"))}</dt><dd>${esc(t("type." + tk.type))}</dd></div>
            ${fieldsRows}
            <div><dt>${esc(t("t.priority"))}</dt><dd>${prioBadge(tk.priority)}</dd></div>
            <div><dt>${esc(t("t.updated"))}</dt><dd>${esc(fmtDate(tk.updatedAt, true))}</dd></div>
          </dl>
          ${tk.details ? `<div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--line)"><span class="label">${esc(t("new.details"))}</span><p style="white-space:pre-wrap;margin-top:6px;overflow-wrap:anywhere">${esc(tk.details)}</p></div>` : ""}
        </div></section>
        <section class="panel"><div class="panel-head"><h2>${esc(t("t.files"))}</h2></div><div class="panel-body">
          ${files.length ? `<div class="chips">${files.map(fileChip).join("")}</div>` : `<p class="muted small">${esc(t("t.noFiles"))}</p>`}
        </div></section>
      </div>
    </div>`;

  const rerender = () => { ctx.invalidate(); return ticket(root, ctx, params); };
  $("#reload").addEventListener("click", rerender);

  // فتح المرفقات
  $$("[data-fid]", root).forEach((a) => a.addEventListener("click", async (ev) => {
    ev.preventDefault();
    const w = window.open("", "_blank");
    try {
      const blob = await store.fileBlob(tk.id, a.dataset.fid, a.dataset.type);
      const url = URL.createObjectURL(blob);
      if (w && /^(image\/|application\/pdf)/.test(a.dataset.type)) w.location.href = url;
      else { w && w.close(); const d = document.createElement("a"); d.href = url; d.download = a.dataset.name; d.click(); }
    } catch (err) { w && w.close(); console.error(err); toast(t("common.error"), "err"); }
  }));

  // الاعتماد
  $$("[data-ap]", root).forEach((b) => b.addEventListener("click", async () => {
    $$("[data-ap]", root).forEach((x) => (x.disabled = true));
    try { await store.decide(tk, b.dataset.ap === "1", $("#apNote").value.trim()); toast(t("set.saved")); rerender(); }
    catch (err) { console.error(err); toast(err.code === "permission-denied" ? t("common.permission") : t("common.error"), "err"); $$("[data-ap]", root).forEach((x) => (x.disabled = false)); }
  }));

  // الرد
  const form = $("#composer");
  if (form) {
    const state = { files: [] };
    bindAttach(form, state);
    const internal = $("#internal");
    internal && internal.addEventListener("change", () => form.classList.toggle("internal", internal.checked));
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const text = $("#msg").value.trim();
      const status = $("#newStatus") ? $("#newStatus").value : "";
      if (!text && !state.files.length && !status) { $("#msg").focus(); return; }
      const btn = $("#sendBtn"); btn.disabled = true;
      try {
        await store.reply(tk, { text, internal: !!(internal && internal.checked), status: status || null, files: state.files });
        rerender();
      } catch (err) {
        console.error(err); btn.disabled = false;
        toast(err.code === "permission-denied" ? t("common.permission") : t("common.error"), "err");
      }
    });
  }
}
