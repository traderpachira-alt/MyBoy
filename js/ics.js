// iPhone Takvim aboneliği için .ics üretimi. Takvim uygulaması hatırlatmaları
// uygulama kapalıyken de gösterebilsin diye görevler/ziyaretler VALARM ile yazılır.
import { isRecurring, occursOn, CATS } from './store.js';
import { addDays, todayKey, timeToMin, parseKey } from './util.js';

const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

const escText = (s) =>
  String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

function fold(line) {
  // RFC 5545: satırlar 75 oktette katlanır
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = '';
  let len = 0;
  for (const ch of line) {
    const l = new TextEncoder().encode(ch).length;
    if (len + l > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      len = 0;
    }
    cur += ch;
    len += l;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const dDate = (k) => k.replace(/-/g, '');
const dTime = (k, t) => `${dDate(k)}T${t.replace(':', '')}00`;
function addMinutes(k, t, mins) {
  const d = parseKey(k);
  const m = timeToMin(t) + mins;
  d.setMinutes(m);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`;
}
function dur(mins) {
  const neg = mins < 0;
  mins = Math.abs(mins);
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  let s = (neg ? '-' : '') + 'P' + (d ? `${d}D` : '');
  if (h || m || !d) s += 'T' + (h ? `${h}H` : '') + (m || (!h && !d) ? `${m}M` : '');
  return s;
}

function rrule(t) {
  const r = t.repeat;
  const iv = Math.max(1, Number(r.interval) || 1);
  const parts = [];
  switch (r.type) {
    case 'daily':
      parts.push('FREQ=DAILY');
      break;
    case 'weekdays':
      parts.push('FREQ=WEEKLY', 'BYDAY=MO,TU,WE,TH,FR');
      break;
    case 'weekly': {
      const days = r.days && r.days.length ? r.days : [parseKey(t.due).getDay()];
      parts.push('FREQ=WEEKLY', 'WKST=MO', 'BYDAY=' + days.map((x) => WD[x]).join(','));
      break;
    }
    case 'monthly': {
      parts.push('FREQ=MONTHLY');
      if (r.monthMode === 'lastWorkday') parts.push('BYDAY=MO,TU,WE,TH,FR', 'BYSETPOS=-1');
      else {
        const dom = Number(r.monthDay) || parseKey(t.due).getDate();
        if (dom <= 28) parts.push(`BYMONTHDAY=${dom}`);
        else {
          // Kısa aylarda ayın son gününe kayar
          const list = [];
          for (let i = 28; i <= dom; i++) list.push(i);
          parts.push(`BYMONTHDAY=${list.join(',')}`, 'BYSETPOS=-1');
        }
      }
      break;
    }
  }
  if (iv > 1 && r.type !== 'weekdays') parts.push(`INTERVAL=${iv}`);
  if (r.until) parts.push(`UNTIL=${dDate(r.until)}T235959`);
  return parts.join(';');
}

// Tekrarlı işin ilk gerçek tekrarını bul (DTSTART bir tekrar olmalı)
function firstOccurrence(t, occursOn) {
  let k = t.due;
  for (let i = 0; i < 400; i++) {
    if (occursOn(t, k)) return k;
    k = addDays(k, 1);
  }
  return t.due;
}

export function buildIcs(data) {
  const s = data.settings || {};
  const remindMin = timeToMin(s.reminderTime || '09:00');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const today = todayKey();
  const minDate = addDays(today, -30);
  const L = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MyBoy//TR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:MyBoy',
    'X-WR-CALDESC:MyBoy görev ve ziyaret takvimi',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];

  const pushEvent = ({ uid, title, desc, date, time, minutes = 30, remind, rule, exdates = [], location }) => {
    L.push('BEGIN:VEVENT', `UID:${uid}@myboy`, `DTSTAMP:${stamp}`);
    if (time) {
      L.push(`DTSTART:${dTime(date, time)}`, `DTEND:${addMinutes(date, time, minutes)}`);
    } else {
      L.push(`DTSTART;VALUE=DATE:${dDate(date)}`, `DTEND;VALUE=DATE:${dDate(addDays(date, 1))}`);
    }
    if (rule) L.push(`RRULE:${rule}`);
    for (const x of exdates) L.push(time ? `EXDATE:${dTime(x, time)}` : `EXDATE;VALUE=DATE:${dDate(x)}`);
    L.push(fold(`SUMMARY:${escText(title)}`));
    if (desc) L.push(fold(`DESCRIPTION:${escText(desc)}`));
    if (location) L.push(fold(`LOCATION:${escText(location)}`));
    if (remind !== null && remind !== undefined && remind !== '') {
      const r = Number(remind);
      // Saatsiz işlerde hatırlatma gün başından itibaren ayarlanan saate göre hesaplanır
      const trig = time ? -r : remindMin - r;
      L.push('BEGIN:VALARM', 'ACTION:DISPLAY', fold(`DESCRIPTION:${escText(title)}`), `TRIGGER:${dur(trig)}`, 'END:VALARM');
    }
    L.push('END:VEVENT');
  };

    for (const t of data.tasks) {
      if (t.deleted || !t.due) continue;
      const cat = CATS[t.category]?.label;
      const subs = (t.subtasks || []).map((x) => `☐ ${x.title}`).join('\n');
      const desc = [cat && `Kategori: ${cat}`, subs, t.notes].filter(Boolean).join('\n');
      if (isRecurring(t)) {
        const start = firstOccurrence(t, occursOn);
        const ex = Object.keys(t.doneDates || {}).filter((k) => k >= start);
        pushEvent({ uid: t.id, title: t.title, desc, date: start, time: t.time, remind: t.remind, rule: rrule(t), exdates: ex });
      } else {
        if (t.done || t.due < minDate) continue;
        pushEvent({ uid: t.id, title: t.title, desc, date: t.due, time: t.time, remind: t.remind });
      }
    }
    for (const v of data.visits) {
      if (v.deleted || !v.date || v.status === 'cancelled' || v.date < minDate) continue;
      const title = `📍 ${v.customer || 'Ziyaret'}${v.status === 'done' ? ' ✓' : ''}`;
      const desc = [v.purpose && `Amaç: ${v.purpose}`, v.contact && `Görüşülecek: ${v.contact}`, ...(v.subtasks || []).map((x) => `☐ ${x.title}`), v.notes].filter(Boolean).join('\n');
      const location = [v.address, v.city, v.region].filter(Boolean).join(', ');
      pushEvent({
        uid: 'v-' + v.id, title, desc, date: v.date, time: v.time, minutes: 60,
        remind: v.status === 'done' ? null : v.remind, location,
      });
    }
    for (const p of data.partners) {
      if (p.deleted || !p.nextAction || !p.nextActionDate || p.nextActionDate < minDate) continue;
      pushEvent({
        uid: 'p-' + p.id, title: `🤝 ${p.name}: ${p.nextAction}`, desc: p.notes, date: p.nextActionDate,
        remind: 0,
      });
    }
  L.push('END:VCALENDAR');
  return L.join('\r\n') + '\r\n';
}
