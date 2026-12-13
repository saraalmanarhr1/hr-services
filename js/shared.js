import { REQUEST_TYPES, OPEN_STATUSES } from "./config.js";
import { t } from "./i18n.js";
import { esc, icon, statusBadge, prioBadge, relTime, avatar } from "./ui.js";

export async function getTypes(store) {
  let s = {};
  try { s = (await store.settings()).types || {}; } catch (e) { console.warn(e); }
  return REQUEST_TYPES.map((ty) => ({
    ...ty,
    enabled: s[ty.key]?.enabled ?? true,
    approval: s[ty.key]?.approval ?? !!ty.approval,
  }));
}
export const typeDef = (key) => REQUEST_TYPES.find((x) => x.key === key) || REQUEST_TYPES[REQUEST_TYPES.length - 1];
export const typeIcon = (key) => typeDef(key).icon;
export const isOpen = (tk) => OPEN_STATUSES.includes(tk.status);

// مراحل الطلب
export function steps(tk) {
  const withApproval = !!tk.approval;
  const labels = withApproval ? ["sent", "approval", "progress", "done"] : ["sent", "review", "progress", "done"];
  const idx = { new: 0, review: 1, pending_approval: 1, waiting_employee: 1, in_progress: 2, done: 4 }[tk.status];
  if (tk.status === "rejected") {
    const k = tk.approval && tk.approval.state === "rejected" ? 1 : 2;
    return labels.slice(0, k + 1).map((l, i) => ({ label: i === k ? t("st.rejected") : t("steps." + l), state: i < k ? "done" : "bad" }));
  }
  return labels.map((l, i) => ({ label: t("steps." + l), state: i < idx ? "done" : i === idx ? "cur" : "" }));
}
export function stepsHtml(tk) {
  return `<div class="steps">${steps(tk).map((s, i) => `
    <div class="step ${s.state}"><span class="b">${s.state === "done" ? icon("check") : s.state === "bad" ? icon("x") : i + 1}</span><span>${esc(s.label)}</span></div>`).join("")}</div>`;
}
export function miniSteps(tk) {
  const st = steps(tk);
  const on = st.filter((s) => s.state === "done" || s.state === "cur" || s.state === "bad").length;
  return `<span class="ministeps ${tk.status === "rejected" ? "rejected" : ""}" aria-hidden="true">${[0, 1, 2, 3].map((i) => `<i class="${i < on ? "on" : ""}"></i>`).join("")}</span>`;
}

export function ticketRow(tk, { showEmployee = false } = {}) {
  return `<li><a class="trow" href="#/t/${esc(tk.id)}">
    <div class="t1">${showEmployee ? avatar(tk.employee?.name, tk.employee?.photo, "sm") : ""}<strong>${esc(showEmployee ? tk.employee?.name : tk.subject)}</strong>${tk.confidential ? `<span class="tag">${icon("lock")}${esc(t("t.confidential"))}</span>` : ""}</div>
    ${statusBadge(tk.status)}
    <div class="t2">
      ${showEmployee ? `<span>${esc(tk.subject)}</span><span class="sep">${esc(t("type." + tk.type))}</span>` : `<span>${esc(t("type." + tk.type))}</span>`}
      <span class="sep"><span class="tnum-code">${esc(tk.number)}</span></span>
      <span class="sep">${esc(relTime(tk.updatedAt))}</span>
      ${tk.priority && tk.priority !== "normal" ? `<span class="sep">${prioBadge(tk.priority)}</span>` : ""}
      ${!showEmployee ? `<span class="sep">${miniSteps(tk)}</span>` : ""}
    </div>
  </a></li>`;
}

export function exportCsv(rows, filename) {
  const head = [t("col.number"), t("col.employee"), t("col.email"), t("col.dept"), t("col.type"), t("col.subject"), t("col.priority"), t("col.status"), t("col.created"), t("col.updated")];
  const iso = (ms) => (ms ? new Date(ms).toISOString().replace("T", " ").slice(0, 16) : "");
  const lines = [head, ...rows.map((tk) => [tk.number, tk.employee?.name, tk.employee?.email, tk.employee?.department, t("type." + tk.type), tk.subject, t("prio." + (tk.priority || "normal")), t("st." + tk.status), iso(tk.createdAt), iso(tk.updatedAt)])];
  const csv = lines.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
}
