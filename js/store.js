// طبقة البيانات: Firebase Auth + Firestore
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  onAuthStateChanged, signOut as fbSignOut,
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";
import {
  getFirestore, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, where,
  runTransaction, writeBatch, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";
import { firebaseConfig, APP } from "./config.js";
import { chunks, b64ToBlob } from "./files.js";

const toMs = (v) => (v && typeof v.toMillis === "function" ? v.toMillis() : typeof v === "number" ? v : null);
function conv(s) {
  const d = s.data();
  const o = { id: s.id, ...d };
  for (const k of ["createdAt", "updatedAt", "at", "lastLogin"]) if (k in d) o[k] = toMs(d[k]);
  if (d.approval && d.approval.at) o.approval = { ...d.approval, at: toMs(d.approval.at) };
  return o;
}

export function create() {
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = getFirestore(app);
  let session = null;
  let settingsCache = null;

  const isStaff = () => session && (session.role === "hr" || session.role === "manager");
  const byMe = () => ({ uid: session.uid, name: session.name, role: session.role, photo: session.photo || "" });

  async function buildSession(u) {
    const email = String(u.email || "").toLowerCase();
    const [username, domain] = email.split("@");
    if (!APP.allowedDomains.includes(domain)) {
      await fbSignOut(auth);
      const e = new Error("bad-domain"); e.code = "bad-domain"; throw e;
    }
    const isOwner = username === APP.ownerUsername;
    const uref = doc(db, "users", u.uid);
    // قراءة الصلاحية والملف الشخصي بالتوازي بدل واحدة بعد الثانية
    const [r, snap] = await Promise.all([
      isOwner ? Promise.resolve(null) : getDoc(doc(db, "roles", username)),
      getDoc(uref),
    ]);
    const role = isOwner ? "hr" : (r && r.exists() ? r.data().role || "employee" : "employee");
    const base = {
      uid: u.uid, email: u.email, username, name: u.displayName || username, photo: u.photoURL || "",
      notifyEmail: `${username}@${APP.notifyDomain}`, lastLogin: serverTimestamp(),
    };
    if (!snap.exists()) base.createdAt = serverTimestamp();
    // الكتابة بالخلفية: ما ننتظرها عشان الصفحة تفتح أسرع
    setDoc(uref, base, { merge: true }).catch((e) => console.warn("profile save", e));
    const d = snap.exists() ? snap.data() : {};
    const profile = { jobTitle: d.jobTitle || "", department: d.department || "", phone: d.phone || "", empNo: d.empNo || "" };

    if (isOwner) seedRoles(username);
    return { uid: u.uid, email: u.email, username, name: base.name, photo: base.photo, role, profile };
  }

  // إنشاء صلاحية المدير مرة وحدة فقط (بالخلفية)
  async function seedRoles(owner) {
    try { if (localStorage.getItem("hr.seeded")) return; } catch (e) {}
    try {
      await Promise.all(Object.entries(APP.seedRoles || {}).map(async ([uname, r]) => {
        const ref = doc(db, "roles", uname);
        if (!(await getDoc(ref)).exists()) await setDoc(ref, { username: uname, role: r, by: owner, at: serverTimestamp() });
      }));
      localStorage.setItem("hr.seeded", "1");
    } catch (e) { console.warn("seed role", e); }
  }

  // حفظ الجلسة في المتصفح: الزيارة الجاية تفتح مباشرة بدون انتظار قاعدة البيانات
  const SKEY = "hr.session";
  const readCache = () => { try { return JSON.parse(localStorage.getItem(SKEY) || "null"); } catch (e) { return null; } };
  const writeCache = (s) => { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) {} };
  const clearCache = () => { try { localStorage.removeItem(SKEY); } catch (e) {} };

  async function notify(event, ticketId, updateId = "") {
    try {
      const s = await api.settings();
      const url = (s.scriptUrl || APP.scriptUrl || "").trim();
      if (!url) return;
      const idToken = await auth.currentUser.getIdToken();
      await fetch(url, {
        method: "POST", mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ event, ticketId, updateId, idToken, site: location.origin + location.pathname }),
      });
    } catch (e) { console.warn("notify failed", e); }
  }

  async function uploadFiles(tid, files, internal) {
    const metas = [];
    for (const f of files) {
      const fRef = doc(collection(db, "tickets", tid, "files"));
      const parts = chunks(f.b64);
      const b = writeBatch(db);
      b.set(fRef, { name: f.name, type: f.type, size: f.size, chunks: parts.length, internal: !!internal, uid: session.uid, byName: session.name, at: serverTimestamp() });
      parts.forEach((p, i) => b.set(doc(fRef, "chunks", String(i).padStart(3, "0")), { i, d: p }));
      await b.commit();
      metas.push({ id: fRef.id, name: f.name, type: f.type, size: f.size });
    }
    return metas;
  }

  const api = {
    demo: false,
    get me() { return session; },
    isStaff,

    onAuth(cb) {
      getRedirectResult(auth).catch((e) => cb(null, e));
      let cached = readCache();
      onAuthStateChanged(auth, async (u) => {
        if (!u) { session = null; clearCache(); return cb(null); }
        // جلسة محفوظة لنفس المستخدم: نفتح فوراً ونتحقق بالخلفية
        if (cached && cached.uid === u.uid) {
          const prev = cached; cached = null;
          session = prev; cb(session);
          buildSession(u).then((s) => {
            session = { ...s, profile: { ...s.profile } };
            writeCache(session);
            if (s.role !== prev.role) cb(session);
          }).catch(async (e) => { session = null; clearCache(); try { await fbSignOut(auth); } catch (_) {} cb(null, e); });
          return;
        }
        cached = null;
        try { session = await buildSession(u); writeCache(session); cb(session); }
        catch (e) { session = null; clearCache(); try { await fbSignOut(auth); } catch (_) {} cb(null, e); }
      });
    },
    async signIn() {
      const p = new GoogleAuthProvider();
      p.setCustomParameters({ prompt: "select_account" });
      try { await signInWithPopup(auth, p); }
      catch (e) {
        if (["auth/popup-blocked", "auth/operation-not-supported-in-this-environment", "auth/cancelled-popup-request"].includes(e.code)) {
          return signInWithRedirect(auth, p);
        }
        if (e.code === "auth/popup-closed-by-user") return;
        throw e;
      }
    },
    signOut() { clearCache(); return fbSignOut(auth); },

    async settings(force = false) {
      if (settingsCache && !force) return settingsCache;
      const s = await getDoc(doc(db, "settings", "app"));
      settingsCache = { scriptUrl: "", types: {}, ...(s.exists() ? s.data() : {}) };
      return settingsCache;
    },
    async saveSettings(data) {
      await setDoc(doc(db, "settings", "app"), { ...data, updatedAt: serverTimestamp() }, { merge: true });
      settingsCache = null;
    },

    async listMyTickets() {
      const s = await getDocs(query(collection(db, "tickets"), where("uid", "==", session.uid)));
      return s.docs.map(conv).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    },
    async listTickets() {
      const q = session.role === "hr" ? collection(db, "tickets") : query(collection(db, "tickets"), where("confidential", "==", false));
      const s = await getDocs(q);
      return s.docs.map(conv).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    },
    async getTicket(id) {
      const s = await getDoc(doc(db, "tickets", id));
      return s.exists() ? conv(s) : null;
    },
    async listUpdates(id, ticket) {
      const mineOnly = !isStaff() || (ticket && ticket.uid === session.uid && session.role !== "hr" && ticket.confidential);
      const c = collection(db, "tickets", id, "updates");
      const s = await getDocs(mineOnly ? query(c, where("internal", "==", false)) : c);
      return s.docs.map(conv).sort((a, b) => (a.at || 0) - (b.at || 0));
    },
    async listFiles(id, ticket) {
      const mineOnly = !isStaff() || (ticket && ticket.uid === session.uid && session.role !== "hr" && ticket.confidential);
      const c = collection(db, "tickets", id, "files");
      const s = await getDocs(mineOnly ? query(c, where("internal", "==", false)) : c);
      return s.docs.map(conv).sort((a, b) => (a.at || 0) - (b.at || 0));
    },
    async fileBlob(tid, fid, type) {
      const s = await getDocs(collection(db, "tickets", tid, "files", fid, "chunks"));
      const b64 = s.docs.sort((a, b) => a.id.localeCompare(b.id)).map((d) => d.data().d).join("");
      return b64ToBlob(b64, type);
    },

    async createTicket(input, files = []) {
      const tRef = doc(collection(db, "tickets"));
      const year = new Date().getFullYear();
      const status = input.needsApproval ? "pending_approval" : "new";
      const p = session.profile || {};
      let number;
      await runTransaction(db, async (tx) => {
        const cRef = doc(db, "counters", "tickets");
        const c = await tx.get(cRef);
        const seq = c.exists() ? (c.data().seq || 0) + 1 : 1;
        if (c.exists()) tx.update(cRef, { seq }); else tx.set(cRef, { seq });
        number = `${APP.numberPrefix}-${year}-${String(seq).padStart(4, "0")}`;
        tx.set(tRef, {
          number, seq, type: input.type, typeName: input.typeName || null, subject: input.subject, fields: input.fields || {}, details: input.details || "",
          priority: input.priority || "normal", status, confidential: !!input.confidential,
          approval: input.needsApproval ? { required: true, state: "pending" } : null,
          uid: session.uid,
          employee: {
            name: session.name, email: session.email, username: session.username,
            notifyEmail: `${session.username}@${APP.notifyDomain}`, photo: session.photo || "",
            jobTitle: p.jobTitle || "", department: p.department || "", phone: p.phone || "", empNo: p.empNo || "",
          },
          fileCount: files.length, lastActor: "employee",
          createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        });
        tx.set(doc(collection(tRef, "updates")), {
          kind: "created", text: "", internal: false, from: null, to: status, files: [], by: byMe(), at: serverTimestamp(),
        });
      });
      if (files.length) await uploadFiles(tRef.id, files, false);
      notify("created", tRef.id);
      return { id: tRef.id, number };
    },

    async reply(ticket, { text = "", internal = false, status = null, files = [] }) {
      const staff = isStaff() && !(ticket.uid === session.uid && session.role !== "hr");
      const metas = files.length ? await uploadFiles(ticket.id, files, staff && internal) : [];
      let newStatus = null;
      if (staff && status && status !== ticket.status) newStatus = status;
      if (!staff && ticket.status === "waiting_employee") newStatus = "review";
      const b = writeBatch(db);
      const ids = [];
      const base = { by: byMe(), at: serverTimestamp() };
      if (staff && internal) {
        if (newStatus) {
          const sRef = doc(collection(db, "tickets", ticket.id, "updates"));
          b.set(sRef, { ...base, kind: "status", text: "", internal: false, from: ticket.status, to: newStatus, files: [] });
          ids.push(sRef.id);
        }
        if (text || metas.length) {
          const nRef = doc(collection(db, "tickets", ticket.id, "updates"));
          b.set(nRef, { ...base, kind: "note", text, internal: true, from: null, to: null, files: metas });
        }
      } else {
        const uRef = doc(collection(db, "tickets", ticket.id, "updates"));
        b.set(uRef, { ...base, kind: text || metas.length ? "comment" : "status", text, internal: false,
          from: newStatus ? ticket.status : null, to: newStatus, files: metas });
        ids.push(uRef.id);
      }
      const patch = { updatedAt: serverTimestamp(), lastActor: staff ? "staff" : "employee" };
      if (newStatus) patch.status = newStatus;
      b.update(doc(db, "tickets", ticket.id), patch);
      await b.commit();
      for (const id of ids) notify(staff ? "update" : "employee_reply", ticket.id, id);
    },

    async decide(ticket, approve, note = "") {
      const newStatus = approve ? "in_progress" : "rejected";
      const b = writeBatch(db);
      const uRef = doc(collection(db, "tickets", ticket.id, "updates"));
      b.update(doc(db, "tickets", ticket.id), {
        approval: { required: true, state: approve ? "approved" : "rejected", by: session.uid, byName: session.name, at: serverTimestamp(), note },
        status: newStatus, updatedAt: serverTimestamp(), lastActor: "staff",
      });
      b.set(uRef, { kind: "approval", approved: approve, text: note, internal: false, from: ticket.status, to: newStatus, files: [], by: byMe(), at: serverTimestamp() });
      await b.commit();
      notify("approval", ticket.id, uRef.id);
    },

    async listPeople() {
      const [u, r] = await Promise.all([getDocs(collection(db, "users")), getDocs(collection(db, "roles"))]);
      return { users: u.docs.map(conv), roles: r.docs.map(conv) };
    },
    async setRole(username, role) {
      const u = String(username).trim().toLowerCase().split("@")[0];
      if (!u || u === APP.ownerUsername) throw Object.assign(new Error("owner"), { code: "permission-denied" });
      if (role === "employee") await deleteDoc(doc(db, "roles", u));
      else await setDoc(doc(db, "roles", u), { username: u, role, by: session.username, at: serverTimestamp() });
    },
    async saveProfile(data) {
      const clean = { jobTitle: data.jobTitle || "", department: data.department || "", phone: data.phone || "", empNo: data.empNo || "" };
      await updateDoc(doc(db, "users", session.uid), clean);
      session.profile = { ...session.profile, ...clean };
      writeCache(session);
    },
  };
  return api;
}
