// وضع العرض التجريبي: نفس واجهة store.js لكن ببيانات وهمية في الذاكرة (لا تُحفظ)
import { APP } from "./config.js";
import { b64ToBlob } from "./files.js";

const H = 3600000, D = 86400000;
const now = Date.now();
const PEOPLE = {
  employee: { uid: "u-emp", name: "نورة الحربي", username: "nalharbi", role: "employee", jobTitle: "معلمة رياضيات", department: "المرحلة المتوسطة", phone: "0551234567", empNo: "1043" },
  manager: { uid: "u-mgr", name: "يحيى", username: "yahya", role: "manager", jobTitle: "مدير الفرع", department: "الإدارة" },
  hr: { uid: "u-hr", name: "سارة السلمي", username: "sbalsulami", role: "hr", jobTitle: "مسؤولة الموارد البشرية", department: "الموارد البشرية" },
};
const others = [
  { uid: "u-2", name: "ريم القحطاني", username: "ralqahtani", jobTitle: "معلمة لغة عربية", department: "المرحلة الابتدائية" },
  { uid: "u-3", name: "هيفاء الشمري", username: "halshammari", jobTitle: "مشرفة إدارية", department: "شؤون الطلاب" },
  { uid: "u-4", name: "منى العتيبي", username: "malotaibi", jobTitle: "معلمة علوم", department: "المرحلة المتوسطة" },
  { uid: "u-5", name: "أمل الزهراني", username: "aalzahrani", jobTitle: "أخصائية نشاط", department: "النشاط" },
];

function emp(p) {
  return { name: p.name, email: `${p.username}@as.sch.sa`, username: p.username, notifyEmail: `${p.username}@${APP.notifyDomain}`, photo: "", jobTitle: p.jobTitle || "", department: p.department || "", phone: p.phone || "", empNo: p.empNo || "" };
}
const by = (p, role) => ({ uid: p.uid, name: p.name, role: role || p.role || "employee", photo: "" });

let seq = 0;
function mk(p, type, subject, status, ageH, extra = {}) {
  seq++;
  const created = now - ageH * H;
  return {
    id: "t" + seq, number: `HR-2026-${String(seq).padStart(4, "0")}`, seq, type, subject, details: extra.details || "",
    fields: extra.fields || {}, priority: extra.priority || "normal", status, confidential: !!extra.confidential,
    approval: extra.approval || null, uid: p.uid, employee: emp(p), fileCount: 0, lastActor: extra.lastActor || "staff",
    createdAt: created, updatedAt: extra.updated ? now - extra.updated * H : created,
  };
}

export function create(roleParam) {
  const role = ["employee", "manager", "hr"].includes(roleParam) ? roleParam : "hr";
  const me = PEOPLE[role];
  const E = PEOPLE.employee, [r2, r3, r4, r5] = others;

  const tickets = [
    mk(E, "salary_cert", "تعريف بالراتب للبنك الأهلي", "in_progress", 30, { fields: { addressee: "البنك الأهلي السعودي", language: "ar", showSalary: "yes" }, updated: 4 }),
    mk(E, "advance", "سلفة لظرف عائلي", "pending_approval", 20, { fields: { amount: "5000", installments: "5", reason: "مصاريف علاج" }, approval: { required: true, state: "pending" }, priority: "high", lastActor: "employee" }),
    mk(E, "data_update", "تحديث رقم الآيبان", "done", 24 * 12, { fields: { field: "iban", newValue: "SA03 8000 0000 6080 1016 7519" }, updated: 24 * 10 }),
    mk(r2, "attestation", "تصديق شهادة الخبرة", "new", 5, { fields: { docType: "شهادة خبرة", authority: "وزارة التعليم" }, lastActor: "employee" }),
    mk(r3, "inquiry", "استفسار عن رصيد الإجازات", "waiting_employee", 50, { details: "كم باقي من رصيد إجازتي السنوية؟", updated: 26 }),
    mk(r4, "advance", "سلفة قبل بداية الفصل", "pending_approval", 70, { fields: { amount: "3000", installments: "3", reason: "رسوم دراسية" }, approval: { required: true, state: "pending" }, lastActor: "employee" }),
    mk(r5, "complaint", "ملاحظة على جدول الحصص", "review", 96, { fields: { category: "work" }, confidential: true, priority: "high", lastActor: "employee" }),
    mk(r2, "salary_cert", "Salary letter for embassy", "done", 24 * 6, { fields: { addressee: "Embassy", language: "en", showSalary: "yes" }, updated: 24 * 5 }),
    mk(r3, "other", "طلب نسخة من العقد", "new", 100, { priority: "urgent", lastActor: "employee" }),
    mk(r4, "data_update", "تحديث رقم الجوال", "done", 24 * 3, { fields: { field: "phone", newValue: "0509876543" }, updated: 24 * 2 }),
    mk(r5, "inquiry", "موعد صرف بدل النقل", "in_progress", 24 * 2, { updated: 20, lastActor: "employee" }),
  ];
  const updates = {};
  for (const t of tickets) {
    const p = [E, ...others].find((x) => x.uid === t.uid);
    updates[t.id] = [{ id: t.id + "-c", kind: "created", text: "", internal: false, from: null, to: t.approval ? "pending_approval" : "new", files: [], by: by(p, "employee"), at: t.createdAt }];
  }
  updates.t1.push(
    { id: "a1", kind: "status", text: "", internal: false, from: "new", to: "review", files: [], by: by(PEOPLE.hr), at: now - 26 * H },
    { id: "a2", kind: "note", text: "التأكد من آخر مسير رواتب قبل إصدار الخطاب.", internal: true, from: null, to: null, files: [], by: by(PEOPLE.hr), at: now - 25 * H },
    { id: "a3", kind: "comment", text: "تم اعتماد الصيغة، والخطاب بيكون جاهز بكرة إن شاء الله.", internal: false, from: "review", to: "in_progress", files: [], by: by(PEOPLE.hr), at: now - 4 * H },
  );
  updates.t5.push({ id: "b1", kind: "comment", text: "نحتاج منك تحدد الفترة المطلوبة عشان نرسل لك كشف دقيق.", internal: false, from: "in_progress", to: "waiting_employee", files: [], by: by(PEOPLE.hr), at: now - 26 * H });
  const files = {};
  const roles = [{ id: "yahya", username: "yahya", role: "manager" }];
  const users = [PEOPLE.employee, PEOPLE.manager, PEOPLE.hr, ...others].map((p) => ({ ...emp(p), uid: p.uid, lastLogin: now - Math.random() * 5 * D, createdAt: now - 20 * D }));
  let settings = { scriptUrl: "", types: {} };

  const session = { uid: me.uid, email: `${me.username}@as.sch.sa`, username: me.username, name: me.name, photo: "", role, profile: { ...emp(me), uid: me.uid } };
  const isStaff = () => role === "hr" || role === "manager";
  const visible = (t) => role === "hr" || (role === "manager" && !t.confidential) || t.uid === me.uid;
  const wait = (v) => new Promise((r) => setTimeout(() => r(structuredClone(v)), 180));
  const store = (fs, tid, internal) => fs.map((f) => {
    const id = "f" + Math.random().toString(36).slice(2, 8);
    (files[tid] ||= []).push({ id, name: f.name, type: f.type, size: f.size, internal, b64: f.b64, at: Date.now(), byName: me.name });
    return { id, name: f.name, type: f.type, size: f.size };
  });

  return {
    demo: true, demoRole: role,
    get me() { return session; },
    isStaff,
    onAuth(cb) { setTimeout(() => cb(session), 250); },
    async signIn() {}, async signOut() { location.search = ""; },
    async settings() { return structuredClone(settings); },
    async saveSettings(d) { settings = { ...settings, ...d }; },
    listMyTickets() { return wait(tickets.filter((t) => t.uid === me.uid).sort((a, b) => b.updatedAt - a.updatedAt)); },
    listTickets() { return wait(tickets.filter(visible).sort((a, b) => b.updatedAt - a.updatedAt)); },
    getTicket(id) { const t = tickets.find((x) => x.id === id); return wait(t && visible(t) ? t : null); },
    listUpdates(id) { return wait((updates[id] || []).filter((u) => isStaff() || !u.internal)); },
    listFiles(id) { return wait((files[id] || []).filter((f) => isStaff() || !f.internal).map(({ b64, ...f }) => f)); },
    async fileBlob(tid, fid, type) { const f = (files[tid] || []).find((x) => x.id === fid); return b64ToBlob(f ? f.b64 : "", type); },
    async createTicket(input, fs = []) {
      seq++;
      const status = input.needsApproval ? "pending_approval" : "new";
      const t = { id: "t" + seq, number: `HR-2026-${String(seq).padStart(4, "0")}`, seq, type: input.type, typeName: input.typeName || null, subject: input.subject, details: input.details, fields: input.fields, priority: input.priority, status, confidential: !!input.confidential, approval: input.needsApproval ? { required: true, state: "pending" } : null, uid: me.uid, employee: emp(me), fileCount: fs.length, lastActor: "employee", createdAt: Date.now(), updatedAt: Date.now() };
      tickets.push(t);
      updates[t.id] = [{ id: t.id + "-c", kind: "created", text: "", internal: false, from: null, to: status, files: [], by: by(me), at: Date.now() }];
      store(fs, t.id, false);
      return wait({ id: t.id, number: t.number });
    },
    async reply(ticket, { text = "", internal = false, status = null, files: fs = [] }) {
      const t = tickets.find((x) => x.id === ticket.id);
      const staff = isStaff() && !(t.uid === me.uid && role !== "hr");
      const metas = store(fs, t.id, staff && internal);
      let ns = null;
      if (staff && status && status !== t.status) ns = status;
      if (!staff && t.status === "waiting_employee") ns = "review";
      const list = updates[t.id];
      if (staff && internal) {
        if (ns) list.push({ id: "u" + Math.random(), kind: "status", text: "", internal: false, from: t.status, to: ns, files: [], by: by(me), at: Date.now() });
        if (text || metas.length) list.push({ id: "u" + Math.random(), kind: "note", text, internal: true, from: null, to: null, files: metas, by: by(me), at: Date.now() });
      } else list.push({ id: "u" + Math.random(), kind: text || metas.length ? "comment" : "status", text, internal: false, from: ns ? t.status : null, to: ns, files: metas, by: by(me), at: Date.now() });
      if (ns) t.status = ns;
      t.updatedAt = Date.now(); t.lastActor = staff ? "staff" : "employee";
      return wait(true);
    },
    async decide(ticket, approve, note = "") {
      const t = tickets.find((x) => x.id === ticket.id);
      const ns = approve ? "in_progress" : "rejected";
      updates[t.id].push({ id: "u" + Math.random(), kind: "approval", approved: approve, text: note, internal: false, from: t.status, to: ns, files: [], by: by(me), at: Date.now() });
      t.approval = { required: true, state: approve ? "approved" : "rejected", byName: me.name, at: Date.now(), note };
      t.status = ns; t.updatedAt = Date.now();
      return wait(true);
    },
    listPeople() { return wait({ users, roles }); },
    async setRole(username, r) {
      const u = String(username).trim().toLowerCase().split("@")[0];
      const i = roles.findIndex((x) => x.username === u);
      if (i >= 0) roles.splice(i, 1);
      if (r !== "employee") roles.push({ id: u, username: u, role: r });
      return wait(true);
    },
    async saveProfile(d) { Object.assign(session.profile, d); return wait(true); },
  };
}
