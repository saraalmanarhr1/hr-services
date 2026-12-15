// ===== إعدادات النظام =====
// إعدادات Firebase (من لوحة Firebase > Project settings). هذه القيم عامة وآمنة للنشر،
// والحماية الفعلية في قواعد Firestore (ملف firestore.rules).
export const firebaseConfig = {
  apiKey: "AIzaSyBmMOoJm6GrZT9zSqpuuUa7dloHRl_mL1A",
  authDomain: "sarahr-cbad3.firebaseapp.com",
  projectId: "sarahr-cbad3",
  storageBucket: "sarahr-cbad3.firebasestorage.app",
  messagingSenderId: "724321151206",
  appId: "1:724321151206:web:e978a87b97bb9293683327",
};

export const APP = {
  // النطاقات المسموح لها بتسجيل الدخول
  allowedDomains: ["as.sch.sa", "as.edu.sa"],
  // النطاق الذي تصل عليه إيميلات التنبيه (نفس اسم المستخدم)
  notifyDomain: "as.edu.sa",
  // مالكة النظام (مسؤولة الموارد البشرية) — صلاحية كاملة دائماً
  ownerUsername: "sbalsulami",
  // صلاحيات تُنشأ تلقائياً أول مرة تدخل فيها المالكة
  seedRoles: { yahya: "manager" },
  // رابط سكربت الإيميلات (Google Apps Script). يمكن أيضاً وضعه من صفحة الإعدادات.
  scriptUrl: "",
  numberPrefix: "HR",
  maxFileMB: 3,
  maxFiles: 5,
  overdueDays: 3,
};

// أنواع الطلبات وحقولها الخاصة
export const REQUEST_TYPES = [
  { key: "salary_cert", icon: "file-text", fields: [
    { key: "addressee", type: "text", req: true },
    { key: "language", type: "select", options: ["ar", "en"], req: true },
    { key: "showSalary", type: "select", options: ["yes", "no"], req: true },
  ]},
  { key: "advance", icon: "wallet", approval: true, fields: [
    { key: "amount", type: "number", req: true },
    { key: "installments", type: "number", req: true },
    { key: "reason", type: "textarea", req: true },
  ]},
  { key: "attestation", icon: "stamp", fields: [
    { key: "docType", type: "text", req: true },
    { key: "authority", type: "text" },
  ]},
  { key: "data_update", icon: "user-pen", fields: [
    { key: "field", type: "select", options: ["phone", "address", "iban", "marital", "qualification", "other"], req: true },
    { key: "newValue", type: "text", req: true },
  ]},
  { key: "pay_contract", icon: "note", fields: [
    { key: "payTopic", type: "select", options: ["salary", "allowances", "deductions", "contract", "renewal", "other"], req: true },
  ]},
  { key: "attendance", icon: "clock", fields: [
    { key: "attTopic", type: "select", options: ["late", "absence", "early_leave", "missed_punch", "device", "other"], req: true },
    { key: "attDate", type: "date", req: true },
  ]},
  { key: "inquiry", icon: "help", fields: [] },
  { key: "complaint", icon: "alert", confidential: true, fields: [
    { key: "category", type: "select", options: ["work", "payroll", "facility", "other"], req: true },
  ]},
  { key: "other", icon: "dots", fields: [] },
];

export const STATUSES = ["new", "pending_approval", "review", "in_progress", "waiting_employee", "done", "rejected"];
export const OPEN_STATUSES = ["new", "pending_approval", "review", "in_progress", "waiting_employee"];
export const PRIORITIES = ["normal", "high", "urgent"];
export const ROLES = ["employee", "manager", "hr"];
