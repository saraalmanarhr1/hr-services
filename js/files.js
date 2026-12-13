// تجهيز المرفقات: ضغط الصور وتحويل الملفات إلى Base64 لتخزينها في Firestore على أجزاء
import { APP } from "./config.js";
import { t } from "./i18n.js";

const OK_TYPES = /^(image\/(jpeg|png|webp|gif|heic|heif)|application\/pdf)$/i;
const OK_EXT = /\.(jpe?g|png|webp|gif|heic|heif|pdf)$/i;
export const CHUNK = 900000; // أقل من حد المستند في Firestore (1 ميجا)

function readAsDataURL(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
}

async function compressImage(file) {
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) return file;
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const max = 1800;
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
    URL.revokeObjectURL(url);
    const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.8));
    if (blob && blob.size < file.size) return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch (e) { console.warn("compress failed", e); }
  return file;
}

// يرجع { ok: [...], errors: [...] }
export async function prepareFiles(fileList, already = 0) {
  const out = [], errors = [];
  const max = APP.maxFileMB * 1048576;
  for (const f of [...fileList]) {
    if (already + out.length >= APP.maxFiles) { errors.push(t("file.tooMany", { n: APP.maxFiles })); break; }
    if (!OK_TYPES.test(f.type) && !OK_EXT.test(f.name)) { errors.push(t("file.badType", { name: f.name })); continue; }
    const file = await compressImage(f);
    if (file.size > max) { errors.push(t("file.tooBig", { name: f.name, mb: APP.maxFileMB })); continue; }
    const dataUrl = await readAsDataURL(file);
    out.push({ name: file.name, type: file.type || "application/octet-stream", size: file.size, b64: String(dataUrl).split(",")[1] || "" });
  }
  return { ok: out, errors };
}

export function chunks(str, size = CHUNK) {
  const parts = [];
  for (let i = 0; i < str.length; i += size) parts.push(str.slice(i, i + size));
  return parts.length ? parts : [""];
}

export function b64ToBlob(b64, type) {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type });
}

export function openBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.target = "_blank"; a.rel = "noopener";
  if (!/^(image\/|application\/pdf)/.test(blob.type)) a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
