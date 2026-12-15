/**
 * سكربت إيميلات نظام خدمات الموظفين — فرع الأندلس المنار
 * يُلصق داخل Google Sheet: Extensions > Apps Script
 * ثم Deploy > New deployment > Web app (Execute as: Me / Who has access: Anyone)
 *
 * الأمان: السكربت ما يرسل إلا بعد ما يتأكد من الطلب في Firestore باستخدام توكن المستخدم،
 * ويقرأ المحتوى من قاعدة البيانات نفسها، والمستلمين ثابتين (الموارد البشرية أو صاحب الطلب).
 */
const CONFIG = {
  PROJECT_ID: 'sarahr-cbad3',
  HR_EMAILS: ['sbalsulami@as.edu.sa'],          // من يستلم إيميل الطلبات الجديدة وردود الموظفين
  NOTIFY_DOMAIN: 'as.edu.sa',                    // نطاق إيميل التنبيهات للموظفين
  SITE_URL: 'https://saraalmanarhr1.github.io/hr-services/', // رابط الموقع
  SENDER_NAME: 'الموارد البشرية - فرع الأندلس المنار',
  LOG_SHEET: 'سجل الإيميلات',
};

const TYPES = {
  salary_cert: 'تعريف بالراتب', advance: 'طلب سلفة', attestation: 'طلب تصديق', data_update: 'تحديث بيانات',
  pay_contract: 'استفسار عن الرواتب والعقود', attendance: 'الحضور والانصراف',
  inquiry: 'استفسار عام', complaint: 'مشكلة أو شكوى', other: 'طلب آخر',
};
const STATUS = {
  new: 'جديد', pending_approval: 'بانتظار الاعتماد', review: 'قيد المراجعة', in_progress: 'قيد التنفيذ',
  waiting_employee: 'بانتظار ردك', done: 'مكتمل', rejected: 'مرفوض',
};
const STATUS_COLOR = {
  new: '#2f5fb3', pending_approval: '#9a6a12', review: '#5b4f9e', in_progress: '#1d6b63',
  waiting_employee: '#b4561e', done: '#2b7a46', rejected: '#b3362f',
};
const PRIORITY = { normal: 'عادي', high: 'مهم', urgent: 'عاجل' };

function doGet() { return json_({ ok: true, service: 'hr-mail' }); }

function doPost(e) {
  try {
    const p = JSON.parse(e.postData.contents);
    return json_(handle_(p));
  } catch (err) {
    log_(['error', '', '', '', String(err)]);
    return json_({ ok: false, error: String(err) });
  }
}

function handle_(p) {
  if (!p || !p.event || !p.ticketId || !p.idToken) throw new Error('bad request');
  if (!/^[A-Za-z0-9]{1,40}$/.test(p.ticketId) || (p.updateId && !/^[A-Za-z0-9]{1,40}$/.test(p.updateId))) throw new Error('bad id');

  const key = [p.event, p.ticketId, p.updateId || ''].join(':');
  const cache = CacheService.getScriptCache();
  if (cache.get(key)) return { ok: true, duplicate: true };

  // التحقق: إذا التوكن غير صالح أو المستخدم ما يملك صلاحية على الطلب، Firestore يرفض
  const t = getDoc_('tickets/' + p.ticketId, p.idToken);
  const u = p.updateId ? getDoc_('tickets/' + p.ticketId + '/updates/' + p.updateId, p.idToken) : null;
  if (u && u.internal) return { ok: true, skipped: 'internal' };

  const site = (CONFIG.SITE_URL || (/^https:\/\//.test(p.site || '') ? p.site : '')).split('#')[0];
  const link = site ? site + '#/t/' + p.ticketId : '';
  const emp = t.employee || {};
  const employeeEmail = (emp.notifyEmail && emp.notifyEmail.endsWith('@' + CONFIG.NOTIFY_DOMAIN))
    ? emp.notifyEmail : (emp.username ? emp.username + '@' + CONFIG.NOTIFY_DOMAIN : '');
  // الأنواع المضافة من الإعدادات: اسمها محفوظ داخل الطلب نفسه
  const typeName = TYPES[t.type] || (t.typeName && t.typeName.ar) || t.type;

  let to = [], subject = '', title = '', intro = '', message = '';
  if (p.event === 'created') {
    to = CONFIG.HR_EMAILS;
    subject = 'طلب جديد ' + t.number + ' — ' + typeName;
    title = 'وصل طلب جديد';
    intro = 'رفع ' + (emp.name || '') + ' طلب "' + typeName + '".';
    message = t.details || '';
  } else if (p.event === 'employee_reply') {
    if (!u || (u.by && u.by.uid !== t.uid)) return { ok: true, skipped: 'not employee' };
    to = CONFIG.HR_EMAILS;
    subject = 'رد من الموظف على ' + t.number;
    title = 'رد جديد من ' + (emp.name || 'الموظف');
    intro = 'على طلب "' + (t.subject || typeName) + '".';
    message = u.text || '';
  } else if (p.event === 'update') {
    if (!u || !u.by || u.by.role === 'employee') return { ok: true, skipped: 'not staff' };
    to = [employeeEmail];
    subject = 'تحديث على طلبك ' + t.number + ' — ' + (STATUS[t.status] || '');
    title = u.to ? 'تم تحديث حالة طلبك' : 'وصلك رد على طلبك';
    intro = 'طلبك "' + (t.subject || typeName) + '".';
    message = u.text || '';
  } else if (p.event === 'approval') {
    if (!u || u.kind !== 'approval') return { ok: true, skipped: 'not approval' };
    to = [employeeEmail].concat(CONFIG.HR_EMAILS);
    subject = (u.approved ? 'تم اعتماد ' : 'تم رفض ') + t.number + ' — ' + typeName;
    title = u.approved ? 'تم اعتماد الطلب من مدير الفرع' : 'رفض مدير الفرع الطلب';
    intro = 'طلب "' + (t.subject || typeName) + '" للموظف ' + (emp.name || '') + '.';
    message = u.text || '';
  } else {
    throw new Error('unknown event');
  }
  to = to.filter(Boolean);
  if (!to.length) return { ok: true, skipped: 'no recipient' };

  const html = template_({ title: title, intro: intro, message: message, ticket: t, typeName: typeName, link: link });
  MailApp.sendEmail({ to: to.join(','), subject: subject, htmlBody: html, name: CONFIG.SENDER_NAME });
  cache.put(key, '1', 21600);
  log_([p.event, t.number, typeName, to.join(', '), subject]);
  return { ok: true };
}

// ===== Firestore REST =====
function getDoc_(path, idToken) {
  const url = 'https://firestore.googleapis.com/v1/projects/' + CONFIG.PROJECT_ID + '/databases/(default)/documents/' + path;
  const res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + idToken }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('firestore ' + res.getResponseCode() + ' for ' + path);
  const doc = JSON.parse(res.getContentText());
  const out = {};
  const f = doc.fields || {};
  Object.keys(f).forEach(function (k) { out[k] = val_(f[k]); });
  return out;
}
function val_(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('mapValue' in v) { const o = {}; const f = v.mapValue.fields || {}; Object.keys(f).forEach(function (k) { o[k] = val_(f[k]); }); return o; }
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(val_);
  return null;
}

// ===== قالب الإيميل =====
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function template_(d) {
  const t = d.ticket;
  const color = STATUS_COLOR[t.status] || '#1d6b63';
  const row = function (k, v) { return v ? '<tr><td style="padding:6px 0;color:#6b7a7d;width:120px">' + esc_(k) + '</td><td style="padding:6px 0;color:#1f2d30;font-weight:600">' + esc_(v) + '</td></tr>' : ''; };
  return '<!doctype html><html dir="rtl" lang="ar"><body style="margin:0;background:#f2f6f5;font-family:Tahoma,Arial,sans-serif">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f6f5;padding:24px 12px"><tr><td align="center">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;border:1px solid #e1e9e7;overflow:hidden;text-align:right">' +
    '<tr><td style="background:#173f3a;padding:18px 24px;color:#ffffff;font-size:15px;font-weight:bold">خدمات الموظفين · فرع الأندلس المنار</td></tr>' +
    '<tr><td style="padding:24px">' +
    '<div style="font-size:19px;font-weight:bold;color:#1f2d30;margin-bottom:6px">' + esc_(d.title) + '</div>' +
    '<div style="font-size:14px;color:#4b5b5e;margin-bottom:16px">' + esc_(d.intro) + '</div>' +
    '<span style="display:inline-block;padding:4px 12px;border-radius:99px;background:' + color + '1a;color:' + color + ';font-size:13px;font-weight:bold">' + esc_(STATUS[t.status] || t.status) + '</span>' +
    (d.message ? '<div style="margin-top:16px;padding:14px 16px;background:#f5f8f7;border-radius:10px;color:#1f2d30;font-size:14px;line-height:1.8;white-space:pre-wrap">' + esc_(d.message) + '</div>' : '') +
    '<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:18px;font-size:14px;width:100%">' +
    row('رقم الطلب', t.number) + row('النوع', d.typeName) + row('العنوان', t.subject) + row('الموظف', t.employee && t.employee.name) + row('الأولوية', PRIORITY[t.priority] || '') +
    '</table>' +
    (d.link ? '<div style="margin-top:22px"><a href="' + esc_(d.link) + '" style="display:inline-block;background:#1d6b63;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:bold;font-size:14px">عرض الطلب</a></div>' : '') +
    '</td></tr>' +
    '<tr><td style="padding:14px 24px;border-top:1px solid #e1e9e7;color:#8a979a;font-size:12px">رسالة تلقائية من نظام خدمات الموظفين، لا ترد عليها. للرد ادخل على الطلب من الرابط.</td></tr>' +
    '</table></td></tr></table></body></html>';
}

// ===== السجل في Google Sheet =====
function log_(cols) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return;
    let sh = ss.getSheetByName(CONFIG.LOG_SHEET);
    if (!sh) { sh = ss.insertSheet(CONFIG.LOG_SHEET); sh.appendRow(['الوقت', 'الحدث', 'رقم الطلب', 'النوع', 'إلى', 'الموضوع']); sh.setRightToLeft(true); }
    sh.appendRow([new Date()].concat(cols));
  } catch (e) { console.warn(e); }
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// للتجربة من محرر السكربت: يرسل إيميل تجريبي لإيميل الموارد البشرية
function testEmail() {
  MailApp.sendEmail({
    to: CONFIG.HR_EMAILS.join(','), subject: 'تجربة — نظام خدمات الموظفين', name: CONFIG.SENDER_NAME,
    htmlBody: template_({ title: 'تجربة ناجحة', intro: 'السكربت يرسل الإيميلات بشكل صحيح.', message: '', typeName: 'تجربة',
      ticket: { number: 'HR-TEST', status: 'new', subject: 'تجربة', employee: { name: 'تجربة' }, priority: 'normal' }, link: '' }),
  });
}
