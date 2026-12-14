// Tarih ve genel yardımcılar. Tarihler yerel saatle 'YYYY-MM-DD' anahtarı olarak tutulur.

export const pad = (n) => String(n).padStart(2, '0');
export const dkey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseKey = (k) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const todayKey = () => dkey(new Date());
export const addDays = (k, n) => {
  const d = parseKey(k);
  d.setDate(d.getDate() + n);
  return dkey(d);
};
export const addMonths = (k, n) => {
  const d = parseKey(k);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, daysInMonth(d.getFullYear(), d.getMonth())));
  return dkey(d);
};
const utc = (k) => {
  const [y, m, d] = k.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
export const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
// Pazartesi başlangıçlı hafta
export const weekStart = (k) => addDays(k, -((parseKey(k).getDay() + 6) % 7));
export const monthStart = (k) => k.slice(0, 8) + '01';
export const lastWorkday = (y, m) => {
  let d = new Date(y, m + 1, 0);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1);
  return dkey(d);
};

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const nowIso = () => new Date().toISOString();

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const fmt = (opts) => new Intl.DateTimeFormat('tr-TR', opts);
const fLong = fmt({ day: 'numeric', month: 'long', weekday: 'long' });
const fShort = fmt({ day: 'numeric', month: 'short' });
const fShortWd = fmt({ day: 'numeric', month: 'short', weekday: 'short' });
const fMonth = fmt({ month: 'long', year: 'numeric' });
const fWd = fmt({ weekday: 'short' });

export const fmtLong = (k) => fLong.format(parseKey(k));
export const fmtShort = (k) => fShort.format(parseKey(k));
export const fmtMonth = (k) => fMonth.format(parseKey(k));
export const fmtWd = (k) => fWd.format(parseKey(k));

export function relDay(k, base = todayKey()) {
  const n = diffDays(base, k);
  if (n === 0) return 'Bugün';
  if (n === 1) return 'Yarın';
  if (n === -1) return 'Dün';
  if (n > 1 && n < 7) return fShortWd.format(parseKey(k));
  return fShortWd.format(parseKey(k));
}

export function agoText(k) {
  if (!k) return 'hiç';
  const n = diffDays(k, todayKey());
  if (n <= 0) return 'bugün';
  if (n === 1) return 'dün';
  if (n < 30) return `${n} gün önce`;
  const m = Math.round(n / 30);
  return `${m} ay önce`;
}

export const WD_NAMES = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
export const WD_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

export const timeToMin = (t) => {
  if (!t) return null;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

export function debounce(fn, ms) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}
