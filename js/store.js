// Veri katmanı: yerel depolama, kayıt birleştirme (merge) ve tekrar kuralları.
import {
  uid, nowIso, todayKey, parseKey, diffDays, weekStart, daysInMonth, lastWorkday, addDays,
} from './util.js';

const LS_DATA = 'myboy.data.v1';
const LS_CFG = 'myboy.cfg.v1';
export const COLLS = ['tasks', 'visits', 'partners'];

export const CATS = {
  saha: { label: 'Saha', color: '#0a84ff' },
  partner: { label: 'Partner', color: '#30b158' },
  yonetim: { label: 'Yönetim', color: '#a259d9' },
  rapor: { label: 'Rapor', color: '#f08c00' },
  kisisel: { label: 'Kişisel', color: '#8e8e93' },
};

const DEFAULT_SETTINGS = {
  reminderTime: '09:00', // saatsiz işler için hatırlatma saati
  contactDays: 30, // partnerle varsayılan temas sıklığı (gün)
  icsEnabled: false,
  updatedAt: '1970-01-01T00:00:00.000Z',
};

function emptyData() {
  return { schema: 1, tasks: [], visits: [], partners: [], settings: { ...DEFAULT_SETTINGS } };
}

function load(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

export const state = {
  data: normalize(load(LS_DATA, emptyData())),
  cfg: load(LS_CFG, { token: '', gistId: '', owner: '', lastSync: null, notified: {} }),
};

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const emit = (local) => listeners.forEach((fn) => fn(local));

export function normalize(d) {
  const out = emptyData();
  if (!d || typeof d !== 'object') return out;
  for (const c of COLLS) out[c] = Array.isArray(d[c]) ? d[c].filter((x) => x && x.id) : [];
  out.settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}) };
  return out;
}

export function saveData() {
  localStorage.setItem(LS_DATA, JSON.stringify(state.data));
}
export function saveCfg() {
  localStorage.setItem(LS_CFG, JSON.stringify(state.cfg));
}

// --- CRUD ---
export const live = (c) => state.data[c].filter((x) => !x.deleted);
export const get = (c, id) => state.data[c].find((x) => x.id === id && !x.deleted);

export function upsert(c, obj) {
  const rec = { ...obj, id: obj.id || uid(), updatedAt: nowIso() };
  if (!rec.createdAt) rec.createdAt = rec.updatedAt;
  const arr = state.data[c];
  const i = arr.findIndex((x) => x.id === rec.id);
  if (i >= 0) arr[i] = rec;
  else arr.push(rec);
  saveData();
  emit(true);
  return rec;
}

export function remove(c, id) {
  const arr = state.data[c];
  const i = arr.findIndex((x) => x.id === id);
  if (i >= 0) arr[i] = { id, deleted: true, updatedAt: nowIso() };
  saveData();
  emit(true);
}

export function setSettings(patch) {
  state.data.settings = { ...state.data.settings, ...patch, updatedAt: nowIso() };
  saveData();
  emit(true);
}

export function replaceData(d, local = false) {
  state.data = normalize(d);
  saveData();
  emit(local);
}

// --- Birleştirme: kayıt bazında son yazan kazanır, silinenler "tombstone" olarak kalır ---
function mergeColl(a = [], b = []) {
  const m = new Map();
  for (const x of a) m.set(x.id, x);
  for (const y of b) {
    const x = m.get(y.id);
    if (!x || (y.updatedAt || '') > (x.updatedAt || '')) m.set(y.id, y);
  }
  const cutoff = new Date(Date.now() - 90 * 864e5).toISOString();
  return [...m.values()]
    .filter((x) => !(x.deleted && x.updatedAt < cutoff))
    .sort((p, q) => (p.id < q.id ? -1 : 1));
}

export function merge(a, b) {
  a = normalize(a);
  b = normalize(b);
  const out = { schema: 1 };
  for (const c of COLLS) out[c] = mergeColl(a[c], b[c]);
  out.settings = (b.settings.updatedAt || '') > (a.settings.updatedAt || '') ? b.settings : a.settings;
  return out;
}

export const serialize = (d) => JSON.stringify(normalize(d), null, 1);

// --- Tekrar kuralları ---
// repeat: { type: 'none'|'daily'|'weekdays'|'weekly'|'monthly', interval, days:[0..6], monthMode:'day'|'lastWorkday', monthDay, until }
export const isRecurring = (t) => t.repeat && t.repeat.type && t.repeat.type !== 'none';

export function occursOn(t, k) {
  if (t.deleted) return false;
  if (!isRecurring(t)) return t.due === k;
  const r = t.repeat;
  const start = t.due || (t.createdAt || nowIso()).slice(0, 10);
  if (k < start) return false;
  if (r.until && k > r.until) return false;
  const iv = Math.max(1, Number(r.interval) || 1);
  const d = parseKey(k);
  const wd = d.getDay();
  switch (r.type) {
    case 'daily':
      return diffDays(start, k) % iv === 0;
    case 'weekdays':
      return wd >= 1 && wd <= 5;
    case 'weekly': {
      const days = r.days && r.days.length ? r.days : [parseKey(start).getDay()];
      if (!days.includes(wd)) return false;
      return (diffDays(weekStart(start), weekStart(k)) / 7) % iv === 0;
    }
    case 'monthly': {
      const s = parseKey(start);
      const md = (d.getFullYear() - s.getFullYear()) * 12 + d.getMonth() - s.getMonth();
      if (md % iv) return false;
      if (r.monthMode === 'lastWorkday') return k === lastWorkday(d.getFullYear(), d.getMonth());
      const dom = Number(r.monthDay) || s.getDate();
      return d.getDate() === Math.min(dom, daysInMonth(d.getFullYear(), d.getMonth()));
    }
    default:
      return false;
  }
}

export const isDone = (t, k) => (isRecurring(t) ? !!(t.doneDates && t.doneDates[k]) : !!t.done);

export function toggleDone(t, k) {
  if (isRecurring(t)) {
    const doneDates = { ...(t.doneDates || {}) };
    if (doneDates[k]) delete doneDates[k];
    else doneDates[k] = true;
    // eski kayıtları temizle (120 gün)
    const cut = addDays(todayKey(), -120);
    for (const key of Object.keys(doneDates)) if (key < cut) delete doneDates[key];
    return upsert('tasks', { ...t, doneDates });
  }
  return upsert('tasks', { ...t, done: !t.done, doneAt: t.done ? null : nowIso() });
}

export function repeatLabel(t) {
  if (!isRecurring(t)) return '';
  const r = t.repeat;
  const iv = Math.max(1, Number(r.interval) || 1);
  const WD = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  switch (r.type) {
    case 'daily':
      return iv === 1 ? 'Her gün' : `${iv} günde bir`;
    case 'weekdays':
      return 'Hafta içi her gün';
    case 'weekly': {
      const days = (r.days && r.days.length ? r.days : [parseKey(t.due || todayKey()).getDay()])
        .slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((x) => WD[x]).join(', ');
      return (iv === 1 ? 'Her hafta' : `${iv} haftada bir`) + ' · ' + days;
    }
    case 'monthly': {
      const p = iv === 1 ? 'Her ay' : iv === 3 ? 'Çeyrekte bir' : `${iv} ayda bir`;
      if (r.monthMode === 'lastWorkday') return `${p} · son iş günü`;
      const dom = Number(r.monthDay) || parseKey(t.due || todayKey()).getDate();
      return `${p} · ${dom}. gün`;
    }
  }
  return '';
}

// Belirli bir gün için tüm öğeler
export function itemsForDay(k) {
  const tasks = live('tasks').filter((t) => occursOn(t, k));
  const visits = live('visits').filter((v) => v.date === k);
  const partnerActions = live('partners').filter((p) => p.nextActionDate === k && p.nextAction);
  return { tasks, visits, partnerActions };
}

export function overdueTasks(today = todayKey()) {
  const out = [];
  for (const t of live('tasks')) {
    if (isRecurring(t)) {
      // Son 7 gün içinde kaçırılmış en son tekrar
      for (let i = 1; i <= 7; i++) {
        const k = addDays(today, -i);
        if (occursOn(t, k)) {
          if (!isDone(t, k)) out.push({ task: t, date: k });
          break;
        }
      }
    } else if (t.due && t.due < today && !t.done) {
      out.push({ task: t, date: t.due });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

export function partnerContactDue(p, today = todayKey()) {
  const every = Number(p.contactDays) || Number(state.data.settings.contactDays) || 30;
  if (!p.lastContact) return true;
  return diffDays(p.lastContact, today) >= every;
}

export const sortTasks = (arr) =>
  arr.slice().sort((a, b) => {
    const ta = a.time || '99:99';
    const tb = b.time || '99:99';
    if (ta !== tb) return ta < tb ? -1 : 1;
    const pr = { high: 0, normal: 1, low: 2 };
    return (pr[a.priority] ?? 1) - (pr[b.priority] ?? 1);
  });

// --- Alt görevler (kontrol listesi) ---
// Tek seferlik kayıtlarda her maddenin "done" alanı; tekrarlı görevlerde liste her tekrarda
// sıfırdan başlar ve tamamlananlar subDone[tarih][maddeId] içinde tutulur.
export const subsOf = (r) => (r && Array.isArray(r.subtasks) ? r.subtasks : []);
export const isSubDone = (r, s, k) => (isRecurring(r) ? !!(r.subDone && r.subDone[k] && r.subDone[k][s.id]) : !!s.done);
export function subProgress(r, k) {
  const l = subsOf(r);
  return { total: l.length, done: l.filter((s) => isSubDone(r, s, k)).length };
}
export function toggleSub(c, r, subId, k) {
  if (isRecurring(r)) {
    const subDone = { ...(r.subDone || {}) };
    const day = { ...(subDone[k] || {}) };
    if (day[subId]) delete day[subId];
    else day[subId] = true;
    subDone[k] = day;
    const cut = addDays(todayKey(), -120);
    for (const key of Object.keys(subDone)) if (key < cut || !Object.keys(subDone[key]).length) delete subDone[key];
    return upsert(c, { ...r, subDone });
  }
  return upsert(c, { ...r, subtasks: subsOf(r).map((s) => (s.id === subId ? { ...s, done: !s.done } : s)) });
}
