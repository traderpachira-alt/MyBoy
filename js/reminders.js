// Uygulama açıkken bildirim gösterir ve ana ekran ikonundaki rozet sayısını günceller.
// Not: iOS'ta web uygulamaları kapalıyken kendi başına zamanlanmış bildirim gönderemez;
// bunun için Takvim aboneliği (myboy.ics) kullanılır.
import { state, saveCfg, live, occursOn, isDone, overdueTasks, itemsForDay } from './store.js';
import { todayKey, addDays, parseKey, timeToMin } from './util.js';

export const notifSupported = () => 'Notification' in window && 'serviceWorker' in navigator;
export const notifGranted = () => notifSupported() && Notification.permission === 'granted';

export async function askPermission() {
  if (!notifSupported()) return 'unsupported';
  return Notification.requestPermission();
}

async function show(title, body, tag) {
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(title, { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' });
  } catch (e) {
    try {
      new Notification(title, { body, tag });
    } catch {}
  }
}

export const testNotification = () => show('MyBoy', 'Bildirimler çalışıyor 👍', 'test');

function at(k, time) {
  const d = parseKey(k);
  const m = timeToMin(time);
  d.setHours(Math.floor(m / 60), m % 60, 0, 0);
  return d.getTime();
}

// Hatırlatılacak öğeler: [{key, when, title, body}]
export function dueReminders(now = Date.now()) {
  const out = [];
  const defTime = state.data.settings.reminderTime || '09:00';
  const days = [addDays(todayKey(), -1), todayKey(), addDays(todayKey(), 1), addDays(todayKey(), 2)];
  for (const k of days) {
    for (const t of live('tasks')) {
      if (t.remind === '' || t.remind == null || !occursOn(t, k) || isDone(t, k)) continue;
      const when = at(k, t.time || defTime) - Number(t.remind) * 60000;
      out.push({ key: `t|${t.id}|${k}`, when, title: t.title, body: t.time ? `${k === todayKey() ? 'Bugün' : k} ${t.time}` : 'Bugün yapılacak' });
    }
    for (const v of live('visits')) {
      if (v.date !== k || v.status !== 'planned' || v.remind === '' || v.remind == null) continue;
      const when = at(k, v.time || defTime) - Number(v.remind) * 60000;
      out.push({ key: `v|${v.id}|${k}`, when, title: `Ziyaret: ${v.customer}`, body: [v.time, v.city, v.purpose].filter(Boolean).join(' · ') });
    }
    for (const p of live('partners')) {
      if (p.nextActionDate !== k || !p.nextAction) continue;
      out.push({ key: `p|${p.id}|${k}`, when: at(k, defTime), title: `Partner: ${p.name}`, body: p.nextAction });
    }
  }
  return out.filter((r) => r.when <= now && now - r.when < 12 * 3600e3);
}

export function checkReminders() {
  const n = state.cfg.notified || (state.cfg.notified = {});
  let changed = false;
  for (const r of dueReminders()) {
    if (n[r.key]) continue;
    n[r.key] = Date.now();
    changed = true;
    if (notifGranted()) show(r.title, r.body, r.key);
  }
  // 3 günden eski kayıtları temizle
  for (const [k, ts] of Object.entries(n)) if (Date.now() - ts > 3 * 864e5) (delete n[k], (changed = true));
  if (changed) saveCfg();
  updateBadge();
}

export function updateBadge() {
  if (!('setAppBadge' in navigator)) return;
  const k = todayKey();
  const { tasks, visits } = itemsForDay(k);
  const count =
    tasks.filter((t) => !isDone(t, k)).length +
    visits.filter((v) => v.status === 'planned').length +
    overdueTasks().length;
  (count ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => {});
}
