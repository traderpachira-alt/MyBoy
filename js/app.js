import {
  state, saveCfg, onChange, live, get, upsert, remove, setSettings, replaceData, merge, CATS,
  occursOn, isDone, toggleDone, isRecurring, repeatLabel, itemsForDay, overdueTasks,
  partnerContactDue, sortTasks, subsOf, isSubDone, subProgress, toggleSub,
} from './store.js';
import { sync, connect, disconnect, isConfigured, onSync, syncState, icsUrl, parseImport } from './sync.js';
import { checkReminders, updateBadge, askPermission, notifSupported, notifGranted, testNotification } from './reminders.js';
import { parseCapture } from './quickadd.js';
import { CITIES, CITY_REGION } from './geo.js';
import {
  todayKey, addDays, addMonths, parseKey, dkey, weekStart, monthStart, esc, fmtLong, fmtShort,
  fmtMonth, relDay, agoText, WD_SHORT, debounce, timeToMin, uid,
} from './util.js';

const APP_VERSION = '1.2.0';
const $ = (s, r = document) => r.querySelector(s);
const view = $('#view');
const sheetRoot = $('#sheet');

const ui = Object.assign(
  { tab: 'today', planMode: 'week', planDate: todayKey(), visitMode: 'upcoming', region: '', pq: '', pFilter: 'all' },
  JSON.parse(sessionStorage.getItem('myboy.ui') || '{}'),
);
const saveUi = () => sessionStorage.setItem('myboy.ui', JSON.stringify(ui));

const REMIND_OPTS = [
  ['', 'Yok'], ['0', 'Zamanında'], ['15', '15 dk önce'], ['30', '30 dk önce'], ['60', '1 saat önce'],
  ['120', '2 saat önce'], ['1440', '1 gün önce'], ['2880', '2 gün önce'],
];
const VISIT_PURPOSES = [
  'Tanışma / ilk ziyaret', 'Ürün / çözüm sunumu', 'Teklif görüşmesi', 'Sipariş & tahsilat takibi',
  'Partner ile ortak müşteri ziyareti', 'İlişki / memnuniyet ziyareti', 'Şikayet / destek', 'Eğitim',
];
const OUTCOMES = { positive: ['🟢', 'Olumlu'], neutral: ['🟡', 'Nötr'], negative: ['🔴', 'Olumsuz'] };
const TIERS = ['Distribütör', 'Platinum', 'Gold', 'Silver', 'Registered', 'Aday partner'];

// ---------- Küçük bileşenler ----------
const icon = {
  repeat: '<svg viewBox="0 0 24 24" class="ic"><path d="M17 2l4 4-4 4M3 11V9a3 3 0 013-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 01-3 3H3"/></svg>',
  pin: '<svg viewBox="0 0 24 24" class="ic"><path d="M12 22s7-6.2 7-12a7 7 0 10-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  bell: '<svg viewBox="0 0 24 24" class="ic"><path d="M6 8a6 6 0 1112 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 004 0"/></svg>',
  phone: '<svg viewBox="0 0 24 24" class="ic"><path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1 1 .4 1.9.7 2.8a2 2 0 01-.5 2.1L8 9.9a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.8.7a2 2 0 011.7 2z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" class="ic"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 6l-10 7L2 6"/></svg>',
  check: '<svg viewBox="0 0 24 24" class="ic"><path d="M20 6L9 17l-5-5"/></svg>',
  chevL: '<svg viewBox="0 0 24 24" class="ic"><path d="M15 18l-6-6 6-6"/></svg>',
  chevR: '<svg viewBox="0 0 24 24" class="ic"><path d="M9 18l6-6-6-6"/></svg>',
  map: '<svg viewBox="0 0 24 24" class="ic"><path d="M1 6v16l7-4 8 4 7-4V2l-7 4-8-4-7 4zM8 2v16M16 6v16"/></svg>',
};

const catDot = (c) => `<span class="dot" style="--c:${(CATS[c] || CATS.kisisel).color}"></span>`;
const partnerName = (id) => (id && get('partners', id)?.name) || '';

// ---------- Alt görevler ----------
// Satır altındaki listenin açık/kapalı durumu (oturum boyunca). Varsayılan: Bugün ekranında açık.
const subView = new Map();
const subKey = (coll, id, k) => `${coll}|${id}|${k}`;
function subChip(coll, rec, k) {
  const { total, done } = subProgress(rec, k);
  if (!total) return '';
  return `<button class="subchip ${done === total ? 'all' : ''}" data-act="sub-expand" data-key="${subKey(coll, rec.id, k)}">☑ ${done}/${total}</button>`;
}
function subItems(coll, rec, k, editable) {
  return subsOf(rec).map((x) => `<div class="sub ${isSubDone(rec, x, k) ? 'done' : ''}">
    <button type="button" class="check sm" data-act="sub-toggle" data-coll="${coll}" data-id="${rec.id || ''}" data-sub="${x.id}" data-date="${k}" aria-label="İşaretle">${icon.check}</button>
    <span class="sub-title">${esc(x.title)}</span>
    ${editable ? `<button type="button" class="sub-del" data-act="sub-del" data-coll="${coll}" data-id="${rec.id || ''}" data-sub="${x.id}" aria-label="Sil">×</button>` : ''}
  </div>`).join('');
}
function subInline(coll, rec, k, finished) {
  if (!subsOf(rec).length) return '';
  const key = subKey(coll, rec.id, k);
  const open = subView.has(key) ? subView.get(key) : ui.tab === 'today' && !finished;
  return open ? `<div class="subinline">${subItems(coll, rec, k, false)}</div>` : '';
}

function taskRow(t, k, { overdue = false, showDate = false, extra = '' } = {}) {
  const done = isDone(t, k);
  const sub = [
    `${catDot(t.category)}${esc(CATS[t.category]?.label || 'Genel')}`,
    showDate || overdue ? `<span class="${overdue ? 'red' : ''}">${esc(relDay(k))}</span>` : '',
    isRecurring(t) ? `${icon.repeat}${esc(repeatLabel(t))}` : '',
    t.partnerId ? `🤝 ${esc(partnerName(t.partnerId))}` : '',
    t.remind !== '' && t.remind != null && !done ? icon.bell : '',
    subChip('tasks', t, k),
  ].filter(Boolean).join('<i class="sep"></i>');
  return `<div class="row ${done ? 'done' : ''}" data-act="edit-task" data-id="${t.id}" data-date="${k}">
    <button class="check" data-act="toggle" data-id="${t.id}" data-date="${k}" aria-label="Tamamla">${icon.check}</button>
    <div class="row-main">
      <div class="row-title">${t.priority === 'high' ? '<b class="prio">!</b>' : ''}${esc(t.title)}</div>
      <div class="row-sub">${sub}</div>
    </div>
    ${extra}${t.time ? `<div class="row-time">${esc(t.time)}</div>` : ''}
  </div>${subInline('tasks', t, k, done)}`;
}

// Ziyaret saati geçti ama raporu girilmedi mi?
function visitNeedsReport(v, now = new Date()) {
  if (v.deleted || (v.status || 'planned') !== 'planned') return false;
  const k = todayKey();
  if (v.date < k) return true;
  if (v.date > k) return false;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return v.time ? timeToMin(v.time) + 45 <= nowMin : now.getHours() >= 17;
}

// Şehir için bölge: önce daha önce kullandığın bölge adı, yoksa coğrafi bölge
function regionForCity(city) {
  if (!city) return '';
  const hit = [...live('visits'), ...live('partners')]
    .filter((x) => x.city === city && x.region)
    .sort((a, b) => ((a.updatedAt || '') > (b.updatedAt || '') ? -1 : 1))[0];
  return hit?.region || CITY_REGION.get(city) || '';
}

function visitRow(v, { showDate = false } = {}) {
  const oc = OUTCOMES[v.outcome];
  const st = { planned: '', done: `<span class="badge green">${oc ? oc[0] + ' ' + oc[1] : 'Tamamlandı'}</span>`, cancelled: '<span class="badge">İptal</span>' }[v.status || 'planned'];
  const needs = visitNeedsReport(v);
  const sub = [
    `${catDot('saha')}${esc([v.city, v.region].filter(Boolean).join(' / ') || 'Ziyaret')}`,
    showDate ? esc(relDay(v.date)) : '',
    v.purpose ? esc(v.purpose) : '',
    v.partnerId ? `🤝 ${esc(partnerName(v.partnerId))}` : '',
    subChip('visits', v, v.date),
  ].filter(Boolean).join('<i class="sep"></i>');
  return `<div class="row visit ${v.status === 'done' ? 'done-soft' : ''} ${v.status === 'cancelled' ? 'cancelled' : ''}" data-act="edit-visit" data-id="${v.id}">
    <div class="row-icon" style="--c:${CATS.saha.color}">${icon.pin}</div>
    <div class="row-main">
      <div class="row-title">${esc(v.customer)} ${st}</div>
      <div class="row-sub">${sub}</div>
    </div>
    ${needs ? `<button class="mini warn" data-act="report" data-id="${v.id}">Rapor gir</button>` : ''}
    ${v.time && !needs ? `<div class="row-time">${esc(v.time)}</div>` : ''}
  </div>${subInline('visits', v, v.date, (v.status || 'planned') !== 'planned')}`;
}

function partnerActionRow(p, k) {
  const overdue = p.nextActionDate < todayKey();
  return `<div class="row" data-act="edit-partner" data-id="${p.id}">
    <button class="check" data-act="partner-action-done" data-id="${p.id}" aria-label="Tamamla">${icon.check}</button>
    <div class="row-main">
      <div class="row-title">${esc(p.nextAction)}</div>
      <div class="row-sub">${catDot('partner')}🤝 ${esc(p.name)}${overdue ? `<i class="sep"></i><span class="red">${esc(relDay(p.nextActionDate))}</span>` : ''}</div>
    </div>
  </div>`;
}

const section = (title, body, extra = '') =>
  body ? `<section class="sec"><h3>${title}${extra}</h3><div class="card list">${body}</div></section>` : '';
const empty = (txt) => `<div class="empty">${txt}</div>`;

// ---------- Görünümler ----------
function greeting() {
  const h = new Date().getHours();
  return h < 6 ? 'İyi geceler' : h < 12 ? 'Günaydın' : h < 18 ? 'İyi günler' : 'İyi akşamlar';
}

function renderToday() {
  const k = todayKey();
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const { tasks, visits } = itemsForDay(k);
  const od = overdueTasks();
  const openTasks = tasks.filter((t) => !isDone(t, k));
  const plannedVisits = visits.filter((v) => v.status === 'planned');
  const reportDue = live('visits').filter((v) => visitNeedsReport(v)).sort((a, b) => (a.date + (a.time || '') < b.date + (b.time || '') ? -1 : 1));
  const pActions = live('partners').filter((p) => p.nextAction && p.nextActionDate && p.nextActionDate <= k)
    .sort((a, b) => (a.nextActionDate < b.nextActionDate ? -1 : 1));
  const contactDue = live('partners').filter((p) => partnerContactDue(p))
    .sort((a, b) => ((a.lastContact || '') < (b.lastContact || '') ? -1 : 1)).slice(0, 5);
  const tom = addDays(k, 1);
  const tomItems = itemsForDay(tom);
  const tomCount = tomItems.tasks.length + tomItems.visits.length + tomItems.partnerActions.length;

  // Ajanda: saatli ziyaret ve görevler tek zaman çizelgesinde
  const timed = [
    ...visits.filter((v) => v.time && v.status !== 'cancelled').map((v) => ({ time: v.time, kind: 'v', item: v })),
    ...tasks.filter((t) => t.time).map((t) => ({ time: t.time, kind: 't', item: t })),
  ].sort((a, b) => (a.time < b.time ? -1 : 1));
  const isOpen = (x) => (x.kind === 'v' ? x.item.status === 'planned' : !isDone(x.item, k));
  const next = timed.find((x) => isOpen(x) && timeToMin(x.time) >= nowMin - 15);
  const untimedVisits = visits.filter((v) => !v.time && v.status !== 'cancelled');
  const untimed = sortTasks(tasks.filter((t) => !t.time));
  const todoBody = [...untimed.filter((t) => !isDone(t, k)), ...untimed.filter((t) => isDone(t, k))].map((t) => taskRow(t, k)).join('');
  const agendaBody = [...untimedVisits.map((v) => visitRow(v)), ...timed.map((x) => (x.kind === 'v' ? visitRow(x.item) : taskRow(x.item, k)))].join('');

  let html = `<div class="hero">
    <div class="hello">${greeting()} 👋</div>
    <div class="date">${esc(fmtLong(k))}</div>
    <div class="stats">
      <div class="stat"><b>${openTasks.length}</b><span>açık görev</span></div>
      <div class="stat"><b>${plannedVisits.length}</b><span>ziyaret</span></div>
      <div class="stat ${od.length ? 'warn' : ''}"><b>${od.length}</b><span>gecikmiş</span></div>
      <div class="stat ${reportDue.length ? 'warn' : ''}"><b>${reportDue.length}</b><span>rapor bekleyen</span></div>
    </div>
  </div>`;

  if (next) {
    const mins = timeToMin(next.time) - nowMin;
    const when = mins <= 0 ? 'şimdi' : mins < 60 ? `${mins} dk sonra` : `${Math.floor(mins / 60)} sa ${mins % 60 ? (mins % 60) + ' dk ' : ''}sonra`;
    const it = next.item;
    const title = next.kind === 'v' ? `📍 ${it.customer}` : it.title;
    const sub = next.kind === 'v' ? [it.city, it.purpose].filter(Boolean).join(' · ') : CATS[it.category]?.label || '';
    html += `<div class="card nextup" data-act="${next.kind === 'v' ? 'edit-visit' : 'edit-task'}" data-id="${it.id}" data-date="${k}">
      <div class="nu-label">Sıradaki · ${esc(next.time)} <span>(${when})</span></div>
      <div class="nu-title">${esc(title)}</div>${sub ? `<div class="nu-sub">${esc(sub)}</div>` : ''}
    </div>`;
  }

  html += `<form class="quick" data-form="capture" autocomplete="off">
    <input id="cap-input" name="q" placeholder="Ne yapalım? “yarın 10:00 Ege Lojistik ziyareti Manisa”" enterkeyhint="done">
    <button class="btn-round" aria-label="Ekle">+</button>
  </form><div id="cap-preview"></div>`;

  if (!isConfigured()) {
    html += `<div class="card tip" data-act="goto" data-tab="settings"><b>☁️ Senkronizasyonu kur</b><span>Verilerin şu an sadece bu cihazda. GitHub Gist bağlantısını kurarak tüm cihazlarında eşitle.</span></div>`;
  }
  if (notifSupported() && Notification.permission === 'default') {
    html += `<div class="card tip" data-act="ask-notif"><b>🔔 Bildirimleri aç</b><span>Uygulama açıkken hatırlatma göstereyim ve ikon üzerinde rozet göstereyim.</span></div>`;
  }
  const leftover = tasks.filter((t) => !isRecurring(t) && !isDone(t, k));
  if (now.getHours() >= 17 && leftover.length) {
    html += `<div class="card tip evening"><b>🌙 Gün sonu</b><span>Bugünden ${leftover.length} tek seferlik görev açık kaldı.</span>
      <div class="btns"><button class="btn ghost" data-act="postpone-all">Hepsini yarına ertele</button></div></div>`;
  }

  html += section('Ziyaret raporu bekleyenler', reportDue.map((v) => visitRow(v, { showDate: v.date !== k })).join(''));
  html += section('Gecikmiş', od.map(({ task, date }) => taskRow(task, date, {
    overdue: true,
    extra: isRecurring(task) ? '' : `<button class="mini" data-act="postpone" data-id="${task.id}" data-to="0">Bugüne al</button>`,
  })).join(''));
  html += section('Ajanda', agendaBody);
  html += section('Yapılacaklar', todoBody || (agendaBody ? '' : empty('Bugün için plan yok. Yukarıya yazman yeterli: görev mi ziyaret mi ben anlarım.')));
  html += section('Partner aksiyonları', pActions.map((p) => partnerActionRow(p, k)).join(''));
  if (contactDue.length) {
    html += section('Temas zamanı gelen partnerler', contactDue.map((p) => `<div class="row" data-act="edit-partner" data-id="${p.id}">
      <div class="row-icon" style="--c:${CATS.partner.color}">🤝</div>
      <div class="row-main"><div class="row-title">${esc(p.name)}</div>
      <div class="row-sub">Son temas: <span class="red">${esc(agoText(p.lastContact))}</span>${p.contactName ? `<i class="sep"></i>${esc(p.contactName)}` : ''}</div></div>
      <button class="mini" data-act="contacted" data-id="${p.id}">Temas edildi</button></div>`).join(''));
  }
  html += `<section class="sec"><h3>Yarın</h3><div class="card list" data-act="goto-day" data-date="${tom}">
    <div class="row"><div class="row-main"><div class="row-title">${tomCount ? `${tomCount} öğe planlı` : 'Yarın için plan yok'}</div>
    <div class="row-sub">${esc(fmtLong(tom))}</div></div><div class="row-time">${icon.chevR}</div></div></div></section>`;
  return html;
}

function dayList(k) {
  const { tasks, visits, partnerActions } = itemsForDay(k);
  const body = [
    ...sortTasks(visits).map((v) => visitRow(v)),
    ...sortTasks(tasks).map((t) => taskRow(t, k)),
    ...partnerActions.map((p) => partnerActionRow(p, k)),
  ].join('');
  return body;
}

function renderPlan() {
  const k = ui.planDate;
  const modes = [['day', 'Gün'], ['week', 'Hafta'], ['month', 'Ay'], ['routines', 'Rutinler']];
  let html = `<div class="seg">${modes.map(([m, l]) => `<button class="${ui.planMode === m ? 'on' : ''}" data-act="plan-mode" data-mode="${m}">${l}</button>`).join('')}</div>`;

  if (ui.planMode !== 'routines') {
    let label = '';
    if (ui.planMode === 'day') label = fmtLong(k);
    else if (ui.planMode === 'week') {
      const ws = weekStart(k);
      label = `${fmtShort(ws)} – ${fmtShort(addDays(ws, 6))}`;
    } else label = fmtMonth(k);
    html += `<div class="navbar">
      <button class="icon-btn" data-act="plan-nav" data-dir="-1">${icon.chevL}</button>
      <div class="nav-label">${esc(label)}</div>
      <button class="icon-btn" data-act="plan-nav" data-dir="1">${icon.chevR}</button>
      <button class="mini" data-act="plan-today">Bugün</button>
    </div>`;
  }

  if (ui.planMode === 'day') {
    html += `<div class="card list">${dayList(k) || empty('Bu gün için plan yok.')}</div>`;
  } else if (ui.planMode === 'week') {
    const ws = weekStart(k);
    for (let i = 0; i < 7; i++) {
      const d = addDays(ws, i);
      const body = dayList(d);
      html += `<section class="sec"><h3 class="${d === todayKey() ? 'today-h' : ''}" data-act="goto-day" data-date="${d}">${esc(fmtLong(d))}${d === todayKey() ? ' · Bugün' : ''}</h3>
        <div class="card list">${body || '<div class="empty small">—</div>'}</div></section>`;
    }
  } else if (ui.planMode === 'month') {
    html += renderMonth(k);
  } else {
    html += renderRoutines();
  }
  return html;
}

function renderMonth(k) {
  const ms = monthStart(k);
  const gs = weekStart(ms);
  const m = parseKey(ms).getMonth();
  let cells = '';
  const WD = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
  for (let i = 0; i < 42; i++) {
    const d = addDays(gs, i);
    const pd = parseKey(d);
    if (i >= 35 && pd.getMonth() !== m) break;
    const { tasks, visits, partnerActions } = itemsForDay(d);
    const dots = [
      ...visits.map(() => CATS.saha.color),
      ...tasks.map((t) => (CATS[t.category] || CATS.kisisel).color),
      ...partnerActions.map(() => CATS.partner.color),
    ];
    const allDone = tasks.length && tasks.every((t) => isDone(t, d));
    cells += `<button class="mcell ${pd.getMonth() !== m ? 'other' : ''} ${d === todayKey() ? 'today' : ''} ${d === k ? 'sel' : ''}" data-act="goto-day" data-date="${d}">
      <span class="mnum">${pd.getDate()}</span>
      <span class="mdots">${dots.slice(0, 4).map((c) => `<i style="--c:${c}"></i>`).join('')}${dots.length > 4 ? '<em>+</em>' : ''}</span>
      ${allDone ? '<span class="mdone">✓</span>' : ''}
    </button>`;
  }
  // Ay özeti
  const me = addDays(addMonths(ms, 1), -1);
  const visitsInMonth = live('visits').filter((v) => v.date >= ms && v.date <= me && v.status !== 'cancelled');
  const monthly = live('tasks').filter((t) => t.repeat?.type === 'monthly');
  const monthlyRows = [];
  for (const t of monthly) {
    for (let d = ms; d <= me; d = addDays(d, 1)) if (occursOn(t, d)) monthlyRows.push(taskRow(t, d, { showDate: true }));
  }
  return `<div class="card month"><div class="mhead">${WD.map((w) => `<span>${w}</span>`).join('')}</div><div class="mgrid">${cells}</div></div>
    <div class="legend">${Object.entries(CATS).map(([key, c]) => `<span>${catDot(key)}${c.label}</span>`).join('')}</div>
    <section class="sec"><h3>Ay özeti</h3><div class="card pad">
      <div class="kv"><span>Planlı / yapılan ziyaret</span><b>${visitsInMonth.length} / ${visitsInMonth.filter((v) => v.status === 'done').length}</b></div>
      <div class="kv"><span>Ziyaret edilen bölge</span><b>${new Set(visitsInMonth.map((v) => v.region).filter(Boolean)).size}</b></div>
    </div></section>
    ${section('Bu ayın aylık rutinleri', monthlyRows.join(''))}`;
}

function renderRoutines() {
  const tasks = live('tasks');
  const k = todayKey();
  const groups = [
    ['Günlük', tasks.filter((t) => ['daily', 'weekdays'].includes(t.repeat?.type))],
    ['Haftalık', tasks.filter((t) => t.repeat?.type === 'weekly')],
    ['Aylık / Çeyreklik', tasks.filter((t) => t.repeat?.type === 'monthly')],
  ];
  let html = '';
  for (const [name, arr] of groups) {
    html += section(name, sortTasks(arr).map((t) => {
      const next = nextOccurrence(t, k);
      return `<div class="row" data-act="edit-task" data-id="${t.id}" data-date="${next || k}">
        <div class="row-icon" style="--c:${(CATS[t.category] || CATS.kisisel).color}">${icon.repeat}</div>
        <div class="row-main"><div class="row-title">${esc(t.title)}</div>
        <div class="row-sub">${esc(repeatLabel(t))}${t.time ? ` · ${esc(t.time)}` : ''}${next ? `<i class="sep"></i>Sıradaki: ${esc(relDay(next))}` : ''}</div></div></div>`;
    }).join(''));
  }
  const oneOff = tasks.filter((t) => !isRecurring(t) && !t.done).sort((a, b) => ((a.due || '9') < (b.due || '9') ? -1 : 1));
  html += section('Tek seferlik açık görevler', oneOff.map((t) => taskRow(t, t.due || k, { showDate: true, overdue: t.due && t.due < k })).join(''));
  const doneList = tasks.filter((t) => !isRecurring(t) && t.done).sort((a, b) => ((a.doneAt || '') > (b.doneAt || '') ? -1 : 1)).slice(0, 15);
  html += section('Son tamamlananlar', doneList.map((t) => taskRow(t, t.due || k, { showDate: true })).join(''));
  if (!tasks.length) {
    html += `<div class="card tip" data-act="templates"><b>📋 Rutin şablonlarını ekle</b><span>Kanal satış müdürü için hazırlanmış günlük, haftalık ve aylık rutinlerden seç.</span></div>`;
  }
  return html;
}

function nextOccurrence(t, from) {
  for (let i = 0; i < 400; i++) {
    const d = addDays(from, i);
    if (occursOn(t, d) && !isDone(t, d)) return d;
  }
  return null;
}

function renderVisits() {
  const k = todayKey();
  const all = live('visits');
  const regions = [...new Set(all.map((v) => v.region).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  let list = all.filter((v) => !ui.region || v.region === ui.region);
  list = ui.visitMode === 'upcoming'
    ? list.filter((v) => v.date >= k && v.status === 'planned').sort((a, b) => (a.date + (a.time || '') < b.date + (b.time || '') ? -1 : 1))
    : list.filter((v) => v.date < k || v.status !== 'planned').sort((a, b) => (a.date + (a.time || '') > b.date + (b.time || '') ? -1 : 1));
  const ms = monthStart(k);
  const thisMonth = all.filter((v) => v.date >= ms && v.date.slice(0, 7) === k.slice(0, 7) && v.status !== 'cancelled');
  const missed = all.filter((v) => visitNeedsReport(v));

  let html = `<div class="seg">
    <button class="${ui.visitMode === 'upcoming' ? 'on' : ''}" data-act="visit-mode" data-mode="upcoming">Yaklaşan</button>
    <button class="${ui.visitMode === 'past' ? 'on' : ''}" data-act="visit-mode" data-mode="past">Geçmiş</button>
  </div>
  <div class="card pad statrow">
    <div><b>${thisMonth.length}</b><span>Bu ay ziyaret</span></div>
    <div><b>${thisMonth.filter((v) => v.status === 'done').length}</b><span>Tamamlanan</span></div>
    <div><b>${new Set(thisMonth.map((v) => v.region).filter(Boolean)).size}</b><span>Bölge</span></div>
  </div>`;
  if (regions.length) {
    html += `<div class="chipbar"><button class="fchip ${!ui.region ? 'on' : ''}" data-act="region" data-r="">Tümü</button>${regions.map((r) => `<button class="fchip ${ui.region === r ? 'on' : ''}" data-act="region" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>`;
  }
  if (missed.length && ui.visitMode === 'upcoming') {
    html += section('Rapor bekleyen ziyaretler', missed.map((v) => visitRow(v, { showDate: true })).join(''));
  }
  // Tarihe göre grupla
  const byDate = new Map();
  for (const v of list) {
    if (!byDate.has(v.date)) byDate.set(v.date, []);
    byDate.get(v.date).push(v);
  }
  if (!list.length) html += `<div class="card list">${empty(ui.visitMode === 'upcoming' ? 'Planlı ziyaret yok. + ile yeni ziyaret planla.' : 'Henüz geçmiş ziyaret yok.')}</div>`;
  for (const [d, arr] of byDate) html += section(`${esc(relDay(d))} · ${esc(fmtShort(d))}`, arr.map((v) => visitRow(v)).join(''));
  return html;
}

function renderPartners() {
  const q = ui.pq.toLocaleLowerCase('tr');
  let list = live('partners');
  const counts = {
    all: list.length,
    due: list.filter((p) => partnerContactDue(p)).length,
    action: list.filter((p) => p.nextAction).length,
  };
  if (ui.pFilter === 'due') list = list.filter((p) => partnerContactDue(p));
  if (ui.pFilter === 'action') list = list.filter((p) => p.nextAction);
  if (q) list = list.filter((p) => [p.name, p.contactName, p.region, p.city, p.tier].join(' ').toLocaleLowerCase('tr').includes(q));
  list.sort((a, b) => a.name.localeCompare(b.name, 'tr'));

  let html = `<input class="search" id="partner-search" placeholder="Partner ara…" value="${esc(ui.pq)}" data-input="pq">
  <div class="chipbar">
    <button class="fchip ${ui.pFilter === 'all' ? 'on' : ''}" data-act="pfilter" data-f="all">Tümü (${counts.all})</button>
    <button class="fchip ${ui.pFilter === 'due' ? 'on' : ''}" data-act="pfilter" data-f="due">Temas gecikmiş (${counts.due})</button>
    <button class="fchip ${ui.pFilter === 'action' ? 'on' : ''}" data-act="pfilter" data-f="action">Aksiyon var (${counts.action})</button>
  </div>`;
  if (!list.length) {
    html += `<div class="card list">${empty(counts.all ? 'Eşleşen partner yok.' : 'Henüz partner eklenmedi. + ile ilk partnerini ekle.')}</div>`;
    return html;
  }
  html += '<div class="cards">';
  for (const p of list) {
    const due = partnerContactDue(p);
    html += `<div class="card pcard" data-act="edit-partner" data-id="${p.id}">
      <div class="pc-top"><div class="pc-name">${esc(p.name)}</div>${p.tier ? `<span class="badge">${esc(p.tier)}</span>` : ''}</div>
      <div class="pc-sub">${esc([p.contactName, p.city, p.region].filter(Boolean).join(' · ') || '—')}</div>
      <div class="pc-sub">Son temas: <span class="${due ? 'red' : 'green'}">${esc(agoText(p.lastContact))}</span></div>
      ${p.nextAction ? `<div class="pc-action">➜ ${esc(p.nextAction)}${p.nextActionDate ? ` <span class="${p.nextActionDate < todayKey() ? 'red' : 'muted'}">(${esc(relDay(p.nextActionDate))})</span>` : ''}</div>` : ''}
      <div class="pc-btns">
        ${p.phone ? `<a class="mini" href="tel:${esc(p.phone.replace(/\s/g, ''))}" data-stop>${icon.phone} Ara</a>` : ''}
        ${p.email ? `<a class="mini" href="mailto:${esc(p.email)}" data-stop>${icon.mail} E-posta</a>` : ''}
        <button class="mini" data-act="contacted" data-id="${p.id}">${icon.check} Temas edildi</button>
      </div>
    </div>`;
  }
  return html + '</div>';
}

function renderSettings() {
  const s = state.data.settings;
  const c = state.cfg;
  const url = icsUrl();
  const notif = !notifSupported() ? 'Bu tarayıcıda desteklenmiyor (iPhone’da önce ana ekrana ekle)' : { granted: 'Açık ✅', denied: 'Reddedildi (iPhone Ayarlar › Bildirimler › MyBoy)', default: 'Henüz izin verilmedi' }[Notification.permission];
  return `
  <section class="sec"><h3>☁️ Senkronizasyon (GitHub Gist)</h3><div class="card pad">
    <div class="kv"><span>Durum</span><b class="st-${syncState.status}">${esc(syncState.message)}</b></div>
    ${c.lastSync ? `<div class="kv"><span>Son senkron</span><b>${esc(new Date(c.lastSync).toLocaleString('tr-TR'))}</b></div>` : ''}
    ${isConfigured() ? `
      <div class="kv"><span>Gist</span><a href="https://gist.github.com/${esc(c.gistId)}" target="_blank" rel="noopener">${esc(c.gistId.slice(0, 10))}…</a></div>
      <div class="btns"><button class="btn" data-act="sync-now">Şimdi senkronize et</button><button class="btn ghost danger" data-act="disconnect">Bağlantıyı kes</button></div>
    ` : `
      <form data-form="connect" class="stack">
        <label class="field"><span>GitHub token (gist yetkili)</span><input name="token" type="password" required autocomplete="off" placeholder="ghp_… veya github_pat_…"></label>
        <label class="field"><span>Gist ID (opsiyonel)</span><input name="gistId" autocomplete="off" placeholder="Boş bırak: otomatik bul / oluştur"></label>
        <button class="btn">Bağlan</button>
      </form>
      <p class="help">Token oluştur: <a href="https://github.com/settings/tokens/new?scopes=gist&description=MyBoy" target="_blank" rel="noopener">github.com › Settings › Tokens</a> — sadece <b>gist</b> yetkisini seç. Token yalnızca bu cihazda saklanır. Gist ID boş bırakılırsa hesabındaki MyBoy gist’i bulunur; yoksa yeni <b>gizli</b> gist oluşturulur. Diğer cihazlarda aynı token ile bağlanman yeterli.</p>
    `}
  </div></section>

  <section class="sec"><h3>🔔 Hatırlatmalar</h3><div class="card pad">
    <div class="kv"><span>Bildirim izni</span><b>${esc(notif)}</b></div>
    <div class="btns">
      ${notifSupported() && Notification.permission === 'default' ? '<button class="btn" data-act="ask-notif">Bildirimlere izin ver</button>' : ''}
      ${notifGranted() ? '<button class="btn ghost" data-act="test-notif">Test bildirimi</button>' : ''}
    </div>
    <label class="field row-field"><span>Saatsiz işler için hatırlatma saati</span><input type="time" data-setting="reminderTime" value="${esc(s.reminderTime)}"></label>
    <label class="field row-field"><span>Partner temas sıklığı (gün)</span><input type="number" min="1" max="365" data-setting="contactDays" value="${esc(s.contactDays)}"></label>
    <p class="help">Uygulama açıkken bildirim gösterilir. iPhone’da uygulama kapalıyken de hatırlatma almak için aşağıdaki <b>Takvim aboneliği</b>ni aç.</p>
  </div></section>

  <section class="sec"><h3>📅 iPhone Takvim aboneliği</h3><div class="card pad">
    <label class="switch"><span>Görevleri ve ziyaretleri takvim olarak yayınla</span><input type="checkbox" data-setting="icsEnabled" ${s.icsEnabled ? 'checked' : ''} ${isConfigured() ? '' : 'disabled'}><i></i></label>
    ${!isConfigured() ? '<p class="help">Önce senkronizasyonu kur.</p>' : ''}
    ${s.icsEnabled && url ? `
      <div class="urlbox">${esc(url)}</div>
      <div class="btns"><a class="btn" href="${esc(url.replace(/^https:/, 'webcal:'))}">Takvime abone ol</a><button class="btn ghost" data-act="copy" data-text="${esc(url)}">Kopyala</button></div>
      <p class="help">Abone olurken <b>“Uyarıları Kaldır”</b> seçeneğini <b>kapalı</b> bırak; böylece iPhone Takvim, uygulama kapalıyken bile hatırlatma gösterir. Yenileme sıklığını Ayarlar › Takvim › Hesaplar › Abone olunan takvimler’den ayarlayabilirsin.<br>⚠️ Bu adresi bilen herkes takvimi görebilir; kimseyle paylaşma.</p>
    ` : s.icsEnabled ? '<p class="help">Bağlantı adresi ilk senkronizasyondan sonra görünecek.</p>' : ''}
  </div></section>

  <section class="sec"><h3>📋 Rutinler</h3><div class="card pad">
    <p class="help">Kanal satış müdürü için hazırlanmış günlük / haftalık / aylık rutin şablonlarından istediklerini ekle.</p>
    <button class="btn" data-act="templates">Rutin şablonlarını göster</button>
  </div></section>

  <section class="sec"><h3>💾 Veri</h3><div class="card pad">
    <div class="btns">
      <button class="btn ghost" data-act="export">JSON olarak dışa aktar</button>
      <label class="btn ghost">İçe aktar (birleştir)<input type="file" accept="application/json,.json" data-file="import" hidden></label>
    </div>
    <p class="help">${live('tasks').length} görev · ${live('visits').length} ziyaret · ${live('partners').length} partner</p>
  </div></section>

  <section class="sec"><h3>📱 Ana ekrana ekleme</h3><div class="card pad">
    <p class="help">iPhone’da Safari ile bu sayfayı aç › Paylaş <b>⬆︎</b> › <b>Ana Ekrana Ekle</b>. Bildirimler ve rozet yalnızca ana ekrandan açılan uygulamada çalışır (iOS 16.4+).</p>
    <p class="help muted">MyBoy v${APP_VERSION}</p>
  </div></section>`;
}

// ---------- Ana render ----------
const TITLES = { today: 'Bugün', plan: 'Plan', visits: 'Ziyaretler', partners: 'Partnerler', settings: 'Ayarlar' };

function render() {
  // Odaktaki giriş alanını koru (arka planda senkron gelirse yazılanlar kaybolmasın)
  const ae = document.activeElement;
  const keep = ae && ae.id && view.contains(ae) ? { id: ae.id, value: ae.value, s: ae.selectionStart, e: ae.selectionEnd } : null;
  $('#title').textContent = TITLES[ui.tab];
  document.querySelectorAll('.tabbar [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === ui.tab));
  const fn = { today: renderToday, plan: renderPlan, visits: renderVisits, partners: renderPartners, settings: renderSettings }[ui.tab];
  view.innerHTML = fn();
  $('#fab').hidden = ui.tab === 'settings';
  if (keep) {
    const el = document.getElementById(keep.id);
    if (el) {
      el.value = keep.value;
      el.focus();
      try { el.setSelectionRange(keep.s, keep.e); } catch {}
      if (keep.id === 'cap-input') updateCapture();
    }
  }
  renderSyncDot();
}

function renderSyncDot() {
  const d = $('#syncdot');
  d.className = 'syncdot ' + syncState.status;
  d.title = syncState.message;
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2200);
}

// ---------- Alt sayfa (sheet) & formlar ----------
function openSheet(html) {
  sheetRoot.innerHTML = `<div class="backdrop" data-act="close-sheet"></div><div class="sheet" role="dialog">${html}</div>`;
  sheetRoot.classList.add('open');
  document.body.classList.add('noscroll');
  const form = sheetRoot.querySelector('form');
  if (form) updateVisibility(form);
}
function closeSheet() {
  sheetRoot.classList.remove('open');
  document.body.classList.remove('noscroll');
  setTimeout(() => { if (!sheetRoot.classList.contains('open')) sheetRoot.innerHTML = ''; }, 250);
}
const sheetHead = (title, form) => `<div class="sheet-head">
  <button type="button" class="link" data-act="close-sheet">Vazgeç</button>
  <b>${title}</b>
  ${form ? '<button class="link strong">Kaydet</button>' : '<span></span>'}
</div>`;

const opts = (list, val) => list.map(([v, l]) => `<option value="${esc(v)}" ${String(val ?? '') === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('');
const partnerOpts = (val) => opts([['', '— Yok —'], ...live('partners').sort((a, b) => a.name.localeCompare(b.name, 'tr')).map((p) => [p.id, p.name])], val);
const datalist = (id, values) => `<datalist id="${id}">${[...new Set(values.filter(Boolean))].map((v) => `<option value="${esc(v)}">`).join('')}</datalist>`;

function updateVisibility(form) {
  const fd = new FormData(form);
  form.querySelectorAll('[data-show]').forEach((el) => {
    const [name, vals] = el.dataset.show.split('=');
    el.hidden = !vals.split('|').includes(String(fd.get(name) ?? ''));
  });
}

let draftSubs = []; // henüz kaydedilmemiş (yeni) kayıt için alt görevler
function checklistBlock(coll, rec, k, title) {
  if (!rec.id) draftSubs = subsOf(rec).map((x) => ({ ...x }));
  const body = rec.id ? rec : { subtasks: draftSubs };
  return `<div class="subhead">${title}</div>
    <div class="card list inset sublist" id="sheet-subs" data-coll="${coll}" data-id="${rec.id || ''}" data-date="${k}">${subItems(coll, body, k, true) || '<div class="empty small">Henüz madde yok</div>'}</div>
    <div class="sub-add"><input id="sub-input" placeholder="+ Madde ekle (Enter)" enterkeyhint="done" autocomplete="off"><button type="button" class="mini" data-act="sub-add">Ekle</button></div>`;
}
function refreshSheetSubs() {
  const box = $('#sheet-subs');
  if (!box) return;
  const { coll, id, date } = box.dataset;
  const rec = id ? get(coll, id) : { subtasks: draftSubs };
  if (!rec) return;
  box.innerHTML = subItems(coll, rec, date, true) || '<div class="empty small">Henüz madde yok</div>';
}
function addSubFromInput() {
  const inp = $('#sub-input');
  const box = $('#sheet-subs');
  if (!inp || !box) return;
  // Virgülle birden fazla madde eklenebilir
  const titles = inp.value.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
  if (!titles.length) return;
  const items = titles.map((title) => ({ id: uid(), title, done: false }));
  const { coll, id } = box.dataset;
  if (id) {
    const r = get(coll, id);
    if (r) upsert(coll, { ...r, subtasks: [...subsOf(r), ...items] });
  } else draftSubs.push(...items);
  inp.value = '';
  refreshSheetSubs();
  inp.focus();
}

function taskForm(t = {}, k = todayKey()) {
  const r = t.repeat || { type: 'none' };
  const due = t.due || k;
  const wd = parseKey(due).getDay();
  const days = r.days && r.days.length ? r.days : [wd];
  const isNew = !t.id;
  return `<form data-form="task" data-id="${t.id || ''}" data-date="${k}">
    ${sheetHead(isNew ? 'Yeni görev' : 'Görevi düzenle', true)}
    <div class="sheet-body">
      <input class="big" name="title" placeholder="Ne yapılacak?" value="${esc(t.title)}" required ${isNew ? 'autofocus' : ''}>
      <div class="chips">${Object.entries(CATS).map(([key, c]) => `<label class="chip"><input type="radio" name="category" value="${key}" ${(t.category || 'kisisel') === key ? 'checked' : ''}><span style="--c:${c.color}">${c.label}</span></label>`).join('')}</div>
      <div class="grid2">
        <label class="field"><span>Tarih ${isRecurring(t) ? '(başlangıç)' : ''}</span><input type="date" name="due" value="${esc(due)}" required></label>
        <label class="field"><span>Saat</span><input type="time" name="time" value="${esc(t.time || '')}"></label>
      </div>
      <label class="field"><span>Tekrar</span><select name="rtype">${opts([['none', 'Tekrarlama yok'], ['daily', 'Günlük'], ['weekdays', 'Hafta içi her gün'], ['weekly', 'Haftalık'], ['monthly', 'Aylık']], r.type)}</select></label>
      <div data-show="rtype=daily|weekly|monthly" class="grid2">
        <label class="field"><span>Her kaç <span data-show="rtype=daily">günde</span><span data-show="rtype=weekly">haftada</span><span data-show="rtype=monthly">ayda</span> bir</span><input type="number" name="interval" min="1" max="12" value="${esc(r.interval || 1)}"></label>
        <label class="field"><span>Bitiş (ops.)</span><input type="date" name="until" value="${esc(r.until || '')}"></label>
      </div>
      <div data-show="rtype=weekly" class="chips days">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="chip"><input type="checkbox" name="days" value="${d}" ${days.includes(d) ? 'checked' : ''}><span>${WD_SHORT[d]}</span></label>`).join('')}</div>
      <div data-show="rtype=monthly" class="grid2">
        <label class="field"><span>Ayın</span><select name="monthMode">${opts([['day', 'Belirli günü'], ['lastWorkday', 'Son iş günü']], r.monthMode || 'day')}</select></label>
        <label class="field" data-show="monthMode=day"><span>Gün</span><input type="number" name="monthDay" min="1" max="31" value="${esc(r.monthDay || parseKey(due).getDate())}"></label>
      </div>
      <div class="grid2">
        <label class="field"><span>Hatırlatma</span><select name="remind">${opts(REMIND_OPTS, t.remind ?? (isNew ? '0' : ''))}</select></label>
        <label class="field"><span>Öncelik</span><select name="priority">${opts([['low', 'Düşük'], ['normal', 'Normal'], ['high', 'Yüksek']], t.priority || 'normal')}</select></label>
      </div>
      <label class="field"><span>İlgili partner</span><select name="partnerId">${partnerOpts(t.partnerId)}</select></label>
      ${checklistBlock('tasks', t, k, 'Alt görevler')}
      <label class="field"><span>Notlar</span><textarea name="notes" rows="3">${esc(t.notes)}</textarea></label>
      ${!isNew && !isRecurring(t) && !t.done ? `<div class="subhead">Ertele</div><div class="chips">${[['0', 'Bugün'], ['1', 'Yarın'], ['3', '3 gün'], ['mon', 'Pazartesi'], ['7', '1 hafta']].map(([to, l]) => `<button type="button" class="fchip" data-act="postpone" data-id="${t.id}" data-to="${to}" data-close>${l}</button>`).join('')}</div>` : ''}
      ${!isNew ? `<div class="btns">${isRecurring(t) ? `<button type="button" class="btn ghost" data-act="toggle" data-id="${t.id}" data-date="${k}" data-close>${isDone(t, k) ? 'Bu tekrarı geri al' : `${esc(fmtShort(k))} tekrarını tamamla`}</button>` : ''}<button type="button" class="btn ghost danger" data-act="delete" data-coll="tasks" data-id="${t.id}">Sil</button></div>` : ''}
    </div>
  </form>`;
}

function readTaskForm(form) {
  const f = new FormData(form);
  const rtype = f.get('rtype');
  const repeat = { type: rtype };
  if (rtype !== 'none') {
    repeat.interval = Math.max(1, Number(f.get('interval')) || 1);
    if (f.get('until')) repeat.until = f.get('until');
    if (rtype === 'weekly') repeat.days = f.getAll('days').map(Number);
    if (rtype === 'monthly') {
      repeat.monthMode = f.get('monthMode');
      if (repeat.monthMode === 'day') repeat.monthDay = Math.min(31, Math.max(1, Number(f.get('monthDay')) || 1));
    }
    if (rtype === 'weekdays') delete repeat.interval;
  }
  return {
    title: f.get('title').trim(), category: f.get('category') || 'kisisel', due: f.get('due'), time: f.get('time') || '',
    repeat, remind: f.get('remind'), priority: f.get('priority'), partnerId: f.get('partnerId') || '', notes: f.get('notes').trim(),
  };
}

function visitForm(v = {}) {
  const isNew = !v.id;
  const all = live('visits');
  return `<form data-form="visit" data-id="${v.id || ''}">
    ${sheetHead(isNew ? 'Yeni ziyaret' : 'Ziyaret', true)}
    <div class="sheet-body">
      <input class="big" name="customer" placeholder="Müşteri / firma" value="${esc(v.customer)}" required list="dl-customers">
      ${datalist('dl-customers', all.map((x) => x.customer))}
      <div class="seg small">${[['planned', 'Planlandı'], ['done', 'Tamamlandı'], ['cancelled', 'İptal']].map(([val, l]) => `<label><input type="radio" name="status" value="${val}" ${(v.status || 'planned') === val ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
      <div class="grid2">
        <label class="field"><span>Tarih</span><input type="date" name="date" value="${esc(v.date || todayKey())}" required></label>
        <label class="field"><span>Saat</span><input type="time" name="time" value="${esc(v.time || '')}"></label>
      </div>
      <div class="grid2">
        <label class="field"><span>Bölge</span><input name="region" value="${esc(v.region)}" list="dl-regions" placeholder="örn. Ege"></label>
        <label class="field"><span>Şehir</span><input name="city" value="${esc(v.city)}" list="dl-cities"></label>
      </div>
      ${datalist('dl-regions', [...all.map((x) => x.region), ...live('partners').map((p) => p.region)])}
      ${datalist('dl-cities', [...all.map((x) => x.city), ...live('partners').map((p) => p.city), ...CITIES])}
      <label class="field"><span>Adres</span><input name="address" value="${esc(v.address)}"></label>
      <label class="field"><span>Görüşülecek kişi</span><input name="contact" value="${esc(v.contact)}"></label>
      <label class="field"><span>Amaç</span><input name="purpose" value="${esc(v.purpose)}" list="dl-purposes"></label>
      ${datalist('dl-purposes', VISIT_PURPOSES)}
      <div class="grid2">
        <label class="field"><span>İlgili partner</span><select name="partnerId">${partnerOpts(v.partnerId)}</select></label>
        <label class="field"><span>Hatırlatma</span><select name="remind">${opts(REMIND_OPTS, v.remind ?? (isNew ? '60' : ''))}</select></label>
      </div>
      ${checklistBlock('visits', v, v.date || todayKey(), 'Hazırlık / yapılacaklar')}
      <div data-show="status=done" class="grid2">
        <label class="field"><span>Sonuç</span><select name="outcome">${opts([['', '—'], ...Object.entries(OUTCOMES).map(([key, [e, l]]) => [key, `${e} ${l}`])], v.outcome || '')}</select></label>
        <label class="field"><span>Fırsat / potansiyel</span><input name="opportunity" value="${esc(v.opportunity)}"></label>
      </div>
      <label class="field"><span>Notlar / görüşme sonucu</span><textarea name="notes" rows="4">${esc(v.notes)}</textarea></label>
      ${!isNew && visitNeedsReport(v) ? `<button type="button" class="btn" data-act="report" data-id="${v.id}">📝 Ziyaret raporu gir</button>` : ''}
      <div class="subhead">Takip görevi (opsiyonel)</div>
      <div class="grid2">
        <label class="field"><span>Takip aksiyonu</span><input name="followUp" placeholder="örn. Teklif gönder"></label>
        <label class="field"><span>Takip tarihi</span><input type="date" name="followUpDate" value="${esc(addDays(v.date || todayKey(), 3))}"></label>
      </div>
      ${!isNew ? `<div class="btns">
        ${v.address || v.city ? `<a class="btn ghost" href="https://maps.apple.com/?q=${encodeURIComponent([v.customer, v.address, v.city].filter(Boolean).join(', '))}" target="_blank" rel="noopener">${icon.map} Harita</a>` : ''}
        <button type="button" class="btn ghost danger" data-act="delete" data-coll="visits" data-id="${v.id}">Sil</button></div>` : ''}
    </div>
  </form>`;
}

function partnerForm(p = {}) {
  const isNew = !p.id;
  let linked = '';
  if (!isNew) {
    const tasks = live('tasks').filter((t) => t.partnerId === p.id && (isRecurring(t) || !t.done));
    const visits = live('visits').filter((v) => v.partnerId === p.id).sort((a, b) => (a.date > b.date ? -1 : 1)).slice(0, 8);
    linked = `
      <div class="btns"><button type="button" class="btn ghost" data-act="new-task-for" data-id="${p.id}">+ Görev</button><button type="button" class="btn ghost" data-act="new-visit-for" data-id="${p.id}">+ Ziyaret</button></div>
      ${tasks.length ? `<div class="subhead">Açık görevler</div><div class="card list inset">${tasks.map((t) => taskRow(t, t.due || todayKey(), { showDate: true })).join('')}</div>` : ''}
      ${visits.length ? `<div class="subhead">Ziyaretler</div><div class="card list inset">${visits.map((v) => visitRow(v, { showDate: true })).join('')}</div>` : ''}`;
  }
  return `<form data-form="partner" data-id="${p.id || ''}">
    ${sheetHead(isNew ? 'Yeni partner' : 'Partner', true)}
    <div class="sheet-body">
      <input class="big" name="name" placeholder="Partner / firma adı" value="${esc(p.name)}" required>
      <div class="grid2">
        <label class="field"><span>Seviye</span><input name="tier" value="${esc(p.tier)}" list="dl-tiers"></label>
        <label class="field"><span>Bölge</span><input name="region" value="${esc(p.region)}" list="dl-pregions"></label>
      </div>
      ${datalist('dl-tiers', [...TIERS, ...live('partners').map((x) => x.tier)])}
      ${datalist('dl-pregions', [...live('partners').map((x) => x.region), ...live('visits').map((x) => x.region)])}
      <div class="grid2">
        <label class="field"><span>Şehir</span><input name="city" value="${esc(p.city)}" list="dl-allcities"></label>
        ${datalist('dl-allcities', CITIES)}
        <label class="field"><span>Yetkili kişi</span><input name="contactName" value="${esc(p.contactName)}"></label>
      </div>
      <div class="grid2">
        <label class="field"><span>Telefon</span><input type="tel" name="phone" value="${esc(p.phone)}"></label>
        <label class="field"><span>E-posta</span><input type="email" name="email" value="${esc(p.email)}"></label>
      </div>
      <div class="grid2">
        <label class="field"><span>Son temas</span><input type="date" name="lastContact" value="${esc(p.lastContact || '')}"></label>
        <label class="field"><span>Temas sıklığı (gün)</span><input type="number" name="contactDays" min="1" max="365" placeholder="${esc(state.data.settings.contactDays)}" value="${esc(p.contactDays || '')}"></label>
      </div>
      <div class="grid2">
        <label class="field"><span>Sonraki aksiyon</span><input name="nextAction" value="${esc(p.nextAction)}" placeholder="örn. Q1 hedeflerini paylaş"></label>
        <label class="field"><span>Aksiyon tarihi</span><input type="date" name="nextActionDate" value="${esc(p.nextActionDate || '')}"></label>
      </div>
      <label class="field"><span>Hedefler / notlar</span><textarea name="notes" rows="4">${esc(p.notes)}</textarea></label>
      ${linked}
      ${!isNew ? `<div class="btns"><button type="button" class="btn ghost danger" data-act="delete" data-coll="partners" data-id="${p.id}">Sil</button></div>` : ''}
    </div>
  </form>`;
}

// ---------- Şablonlar ----------
function nextQuarterStart() {
  const t = parseKey(todayKey());
  const m = Math.ceil((t.getMonth() + (t.getDate() > 1 ? 1 : 0)) / 3) * 3;
  return dkey(new Date(t.getFullYear(), m, 1));
}
const TEMPLATES = [
  { title: 'CRM ve pipeline güncellemesi', category: 'rapor', time: '17:30', repeat: { type: 'weekdays' }, remind: '0' },
  { title: 'Partner e-postaları ve teklif takibi', category: 'partner', time: '09:30', repeat: { type: 'weekdays' }, remind: '0' },
  { title: 'Haftalık forecast & pipeline review hazırlığı', category: 'yonetim', time: '09:00', repeat: { type: 'weekly', interval: 1, days: [1] }, remind: '15' },
  { title: 'Partnerlerle haftalık forecast görüşmeleri', category: 'partner', time: '14:00', repeat: { type: 'weekly', interval: 1, days: [3] }, remind: '15' },
  { title: 'Ekip birebir (1:1) görüşmeleri', category: 'yonetim', time: '11:00', repeat: { type: 'weekly', interval: 1, days: [4] }, remind: '15' },
  { title: 'Haftalık rapor + gelecek haftanın ziyaret planı', category: 'rapor', time: '15:00', repeat: { type: 'weekly', interval: 1, days: [5] }, remind: '30' },
  { title: 'Aylık bölge ziyaret takvimini oluştur', category: 'saha', repeat: { type: 'monthly', interval: 1, monthMode: 'day', monthDay: 1 }, remind: '0' },
  { title: 'Aylık partner performans değerlendirmesi (hedef / gerçekleşen)', category: 'partner', repeat: { type: 'monthly', interval: 1, monthMode: 'day', monthDay: 3 }, remind: '0' },
  { title: 'Rebate / teşvik / MDF taleplerini kontrol et', category: 'partner', repeat: { type: 'monthly', interval: 1, monthMode: 'day', monthDay: 15 }, remind: '0' },
  { title: 'Masraf ve seyahat raporunu gönder', category: 'yonetim', repeat: { type: 'monthly', interval: 1, monthMode: 'day', monthDay: 25 }, remind: '0' },
  { title: 'Ay sonu kapanış: satış & forecast raporu', category: 'rapor', repeat: { type: 'monthly', interval: 1, monthMode: 'lastWorkday' }, remind: '1440' },
  { title: 'Partner QBR (çeyrek iş değerlendirmesi) hazırlığı', category: 'partner', repeat: { type: 'monthly', interval: 3, monthMode: 'day', monthDay: 10 }, remind: '1440', start: nextQuarterStart },
];

function templatesSheet() {
  const existing = new Set(live('tasks').map((t) => t.title));
  return `<form data-form="templates">
    ${sheetHead('Rutin şablonları', true)}
    <div class="sheet-body">
      <p class="help">Eklemek istediklerini seç. Ekledikten sonra saat, gün ve hatırlatmaları dilediğin gibi düzenleyebilirsin.</p>
      <div class="card list inset">
      ${TEMPLATES.map((t, i) => `<label class="row checkrow ${existing.has(t.title) ? 'done' : ''}">
        <input type="checkbox" name="tpl" value="${i}" ${existing.has(t.title) ? 'disabled' : 'checked'}>
        <div class="row-main"><div class="row-title">${esc(t.title)}</div>
        <div class="row-sub">${catDot(t.category)}${esc(CATS[t.category].label)}<i class="sep"></i>${esc(repeatLabel({ ...t, due: todayKey() }))}${t.time ? ` · ${t.time}` : ''}${existing.has(t.title) ? '<i class="sep"></i>Zaten var' : ''}</div></div>
      </label>`).join('')}
      </div>
    </div>
  </form>`;
}

// ---------- Hızlı ekleme ----------
let capKind = null; // kullanıcı türü elle değiştirdiyse
function currentCapture() {
  const inp = $('#cap-input');
  if (!inp || !inp.value.trim()) return null;
  const r = parseCapture(inp.value, live('partners'), regionForCity);
  if (capKind) r.kind = capKind;
  return r;
}

function updateCapture() {
  const box = $('#cap-preview');
  if (!box) return;
  const r = currentCapture();
  if (!r) {
    capKind = null;
    box.innerHTML = '';
    return;
  }
  const when = `📅 ${esc(relDay(r.due))}${r.time ? ' ' + esc(r.time) : ''}`;
  const pn = r.partnerId ? `🤝 ${esc(partnerName(r.partnerId))}` : '';
  const line = r.kind === 'visit'
    ? [`<b>📍 ${esc(r.customer || 'Müşteri adı?')}</b>`, when, r.city ? esc([r.city, r.region].filter(Boolean).join(' / ')) : '', pn]
    : [`<b>${esc(r.title || '…')}</b>`, when, r.repeat.type !== 'none' ? `${icon.repeat} ${esc(repeatLabel({ ...r }))}` : '',
      r.category ? `${catDot(r.category)}${esc(CATS[r.category].label)}` : '', pn, r.priority === 'high' ? '<b class="prio">! Yüksek</b>' : ''];
  if (r.subtasks && r.subtasks.length) line.push(`☑ ${r.subtasks.length} alt görev: ${esc(r.subtasks.join(', '))}`);
  box.innerHTML = `<div class="card cap">
    <div class="seg small">
      <button type="button" class="${r.kind === 'task' ? 'on' : ''}" data-act="cap-kind" data-kind="task">✓ Görev</button>
      <button type="button" class="${r.kind === 'visit' ? 'on' : ''}" data-act="cap-kind" data-kind="visit">📍 Ziyaret</button>
    </div>
    <div class="cap-line">${line.filter(Boolean).join('<i class="sep"></i>')}</div>
    <div class="btns"><button type="button" class="btn" data-act="cap-save">Kaydet</button><button type="button" class="btn ghost" data-act="cap-detail">Detay ekle</button></div>
  </div>`;
}

function clearCapture() {
  const inp = $('#cap-input');
  if (inp) inp.value = '';
  capKind = null;
  updateCapture();
}

function captureToRecord(r) {
  const subs = (r.subtasks || []).map((title) => ({ id: uid(), title, done: false }));
  if (r.kind === 'visit') {
    return {
      customer: r.customer || (r.partnerId ? partnerName(r.partnerId) : r.title), date: r.due, time: r.time, city: r.city, region: r.region,
      partnerId: r.partnerId, status: 'planned', remind: '60', purpose: '', notes: '', address: '', contact: '', subtasks: subs,
    };
  }
  return {
    title: r.title, category: r.category || 'kisisel', due: r.due, time: r.time, repeat: r.repeat,
    priority: r.priority, remind: '0', notes: '', partnerId: r.partnerId, subtasks: subs,
  };
}

function saveCapture() {
  const r = currentCapture();
  if (!r) return;
  const rec = captureToRecord(r);
  if (r.kind === 'visit') {
    if (!rec.customer) return toast('Müşteri adını yaz');
    upsert('visits', rec);
    toast(`Ziyaret planlandı: ${relDay(rec.date)}${rec.time ? ' ' + rec.time : ''}`);
  } else {
    if (!rec.title) return toast('Ne yapılacağını yaz');
    upsert('tasks', rec);
    toast(`Görev eklendi: ${relDay(rec.due)}${rec.time ? ' ' + rec.time : ''}`);
  }
  clearCapture();
}

// ---------- Ziyaret raporu ----------
function reportForm(v) {
  return `<form data-form="report" data-id="${v.id}">
    ${sheetHead('Ziyaret raporu', true)}
    <div class="sheet-body">
      <div class="card pad"><b>📍 ${esc(v.customer)}</b>
        <div class="help" style="margin-top:2px">${esc([fmtLong(v.date), v.time, v.city, v.purpose].filter(Boolean).join(' · '))}${v.partnerId ? ` · 🤝 ${esc(partnerName(v.partnerId))}` : ''}</div></div>
      <div class="subhead">Görüşme nasıl geçti?</div>
      <div class="seg small">${Object.entries(OUTCOMES).map(([key, [e, l]]) => `<label><input type="radio" name="outcome" value="${key}" ${(v.outcome || 'positive') === key ? 'checked' : ''}><span>${e} ${l}</span></label>`).join('')}</div>
      <label class="field"><span>Görüşme notları</span><textarea name="notes" rows="5" placeholder="Konuşulanlar, talepler, rakip bilgisi, fırsatlar…">${esc(v.notes)}</textarea></label>
      <label class="field"><span>Fırsat / potansiyel (ops.)</span><input name="opportunity" value="${esc(v.opportunity)}" placeholder="ör. 250 lisans, Q1 bütçesi"></label>
      <div class="subhead">Takip</div>
      <label class="field"><span>Sonraki adım (görev olarak eklenir)</span><input name="followUp" placeholder="ör. Teklif gönder"></label>
      <div class="chips">${[['1', 'Yarın'], ['3', '3 gün'], ['7', '1 hafta'], ['14', '2 hafta']].map(([d, l]) => `<label class="chip"><input type="radio" name="fuDays" value="${d}" ${d === '3' ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
      <label class="field"><span>Sonraki ziyaret (ops.)</span><input type="date" name="nextVisit"></label>
      <div class="btns"><button type="button" class="btn ghost danger" data-act="visit-cancel" data-id="${v.id}">Ziyaret yapılmadı</button></div>
    </div>
  </form>`;
}

function reportPicker() {
  const list = live('visits').filter((v) => (v.status || 'planned') === 'planned' && v.date <= todayKey())
    .sort((a, b) => (a.date + (a.time || '') > b.date + (b.time || '') ? -1 : 1));
  return `${sheetHead('Hangi ziyaret?', false)}<div class="sheet-body">
    <div class="card list">${list.map((v) => `<div class="row" data-act="report" data-id="${v.id}">
      <div class="row-icon" style="--c:${CATS.saha.color}">${icon.pin}</div>
      <div class="row-main"><div class="row-title">${esc(v.customer)}</div><div class="row-sub">${esc([relDay(v.date), v.time, v.city].filter(Boolean).join(' · '))}</div></div>
      <div class="row-time">${icon.chevR}</div></div>`).join('') || empty('Raporu girilecek ziyaret yok. Bugün veya geçmişte planlanmış ziyaretler burada görünür.')}</div>
  </div>`;
}

function postponeTarget(to) {
  if (to === 'mon') {
    let d = addDays(todayKey(), 1);
    while (parseKey(d).getDay() !== 1) d = addDays(d, 1);
    return d;
  }
  return addDays(todayKey(), Number(to) || 0);
}

// ---------- Olaylar ----------
const actions = {
  goto: (el) => setTab(el.dataset.tab),
  'goto-day': (el) => {
    ui.planDate = el.dataset.date;
    ui.planMode = 'day';
    setTab('plan');
  },
  'plan-mode': (el) => { ui.planMode = el.dataset.mode; saveUi(); render(); },
  'plan-today': () => { ui.planDate = todayKey(); saveUi(); render(); },
  'plan-nav': (el) => {
    const dir = Number(el.dataset.dir);
    ui.planDate = ui.planMode === 'day' ? addDays(ui.planDate, dir) : ui.planMode === 'week' ? addDays(ui.planDate, 7 * dir) : addMonths(monthStart(ui.planDate), dir);
    saveUi();
    render();
  },
  'visit-mode': (el) => { ui.visitMode = el.dataset.mode; saveUi(); render(); },
  region: (el) => { ui.region = el.dataset.r; saveUi(); render(); },
  pfilter: (el) => { ui.pFilter = el.dataset.f; saveUi(); render(); },
  toggle: (el) => {
    const t = get('tasks', el.dataset.id);
    if (!t) return;
    const wasDone = isDone(t, el.dataset.date);
    toggleDone(t, el.dataset.date);
    if (!wasDone) toast('Tamamlandı ✓');
    if (el.hasAttribute('data-close')) closeSheet();
  },
  'edit-task': (el) => {
    const t = get('tasks', el.dataset.id);
    if (t) openSheet(taskForm(t, el.dataset.date || t.due || todayKey()));
  },
  'edit-visit': (el) => {
    const v = get('visits', el.dataset.id);
    if (v) openSheet(visitForm(v));
  },
  'edit-partner': (el) => {
    const p = get('partners', el.dataset.id);
    if (p) openSheet(partnerForm(p));
  },
  'partner-action-done': (el) => {
    const p = get('partners', el.dataset.id);
    if (!p) return;
    const note = `${fmtShort(todayKey())}: ${p.nextAction} ✓`;
    upsert('partners', { ...p, notes: [note, p.notes].filter(Boolean).join('\n'), nextAction: '', nextActionDate: '', lastContact: todayKey() });
    toast('Aksiyon tamamlandı, notlara eklendi');
  },
  contacted: (el) => {
    const p = get('partners', el.dataset.id);
    if (p) upsert('partners', { ...p, lastContact: todayKey() });
    toast('Son temas bugün olarak işaretlendi');
  },
  'new-task-for': (el) => openSheet(taskForm({ partnerId: el.dataset.id, category: 'partner' })),
  'new-visit-for': (el) => {
    const p = get('partners', el.dataset.id);
    openSheet(visitForm({ partnerId: p.id, customer: p.name, region: p.region, city: p.city, contact: p.contactName }));
  },
  delete: (el) => {
    if (!confirm('Silinsin mi?')) return;
    remove(el.dataset.coll, el.dataset.id);
    closeSheet();
    toast('Silindi');
  },
  'close-sheet': () => closeSheet(),
  'cap-kind': (el) => { capKind = el.dataset.kind; updateCapture(); },
  'cap-save': () => saveCapture(),
  'sub-add': () => addSubFromInput(),
  'sub-expand': (el) => {
    const key = el.dataset.key;
    const row = el.closest('.row');
    const isOpen = !!(row && row.nextElementSibling && row.nextElementSibling.classList.contains('subinline'));
    subView.set(key, !isOpen);
    render();
  },
  'sub-toggle': (el) => {
    const { coll, id, sub, date } = el.dataset;
    if (!id) {
      const x = draftSubs.find((d) => d.id === sub);
      if (x) x.done = !x.done;
      return refreshSheetSubs();
    }
    const r = get(coll, id);
    if (!r) return;
    const nr = toggleSub(coll, r, sub, date);
    refreshSheetSubs();
    const { total, done } = subProgress(nr, date);
    const parentDone = coll === 'tasks' ? isDone(nr, date) : nr.status !== 'planned';
    if (total && done === total && !parentDone) toast(coll === 'tasks' ? 'Tüm alt görevler tamam ✓ Ana görevi de işaretleyebilirsin' : 'Hazırlık tamam ✓');
  },
  'sub-del': (el) => {
    const { coll, id, sub } = el.dataset;
    if (!id) draftSubs = draftSubs.filter((d) => d.id !== sub);
    else {
      const r = get(coll, id);
      if (r) upsert(coll, { ...r, subtasks: subsOf(r).filter((x) => x.id !== sub) });
    }
    refreshSheetSubs();
  },
  'cap-detail': () => {
    const r = currentCapture();
    if (!r) return;
    const rec = captureToRecord(r);
    clearCapture();
    openSheet(r.kind === 'visit' ? visitForm(rec) : taskForm(rec, rec.due));
  },
  report: (el) => {
    const v = get('visits', el.dataset.id);
    if (v) openSheet(reportForm(v));
  },
  'report-picker': () => openSheet(reportPicker()),
  'visit-cancel': (el) => {
    const v = get('visits', el.dataset.id);
    if (!v || !confirm('Ziyaret yapılmadı olarak işaretlensin mi?')) return;
    upsert('visits', { ...v, status: 'cancelled' });
    closeSheet();
    toast('Ziyaret iptal edildi');
  },
  postpone: (el) => {
    const t = get('tasks', el.dataset.id);
    if (!t) return;
    const due = postponeTarget(el.dataset.to);
    upsert('tasks', { ...t, due });
    if (el.hasAttribute('data-close')) closeSheet();
    toast(`Taşındı: ${relDay(due)}`);
  },
  'postpone-all': () => {
    const k = todayKey();
    const list = live('tasks').filter((t) => !isRecurring(t) && !t.done && t.due === k);
    for (const t of list) upsert('tasks', { ...t, due: addDays(k, 1) });
    toast(`${list.length} görev yarına ertelendi`);
  },
  fab: () => {
    if (ui.tab === 'visits') return openSheet(visitForm());
    if (ui.tab === 'partners') return openSheet(partnerForm());
    const k = ui.tab === 'plan' && ui.planMode === 'day' ? ui.planDate : todayKey();
    openSheet(`${sheetHead('Ekle', false)}<div class="sheet-body">
      <div class="menu">
        <button data-act="new" data-kind="task" data-date="${k}"><span style="--c:${CATS.yonetim.color}">✓</span>Görev<em>Tek seferlik veya tekrarlı (günlük / haftalık / aylık)</em></button>
        <button data-act="new" data-kind="visit" data-date="${k}"><span style="--c:${CATS.saha.color}">📍</span>Ziyaret planla<em>Müşteri, şehir/bölge, amaç, partner</em></button>
        <button data-act="report-picker"><span style="--c:${CATS.saha.color}">📝</span>Ziyaret raporu gir<em>Yapılan ziyaretin sonucu, notlar ve takip</em></button>
        <button data-act="new" data-kind="partner"><span style="--c:${CATS.partner.color}">🤝</span>Partner<em>Satış partneri / bayi kaydı</em></button>
        <button data-act="templates"><span style="--c:${CATS.rapor.color}">📋</span>Rutin şablonları<em>Hazır kanal satış rutinlerinden seç</em></button>
      </div></div>`);
  },
  new: (el) => {
    const k = el.dataset.date || todayKey();
    if (el.dataset.kind === 'task') openSheet(taskForm({}, k));
    if (el.dataset.kind === 'visit') openSheet(visitForm({ date: k }));
    if (el.dataset.kind === 'partner') openSheet(partnerForm());
  },
  templates: () => openSheet(templatesSheet()),
  'sync-now': () => sync().then(() => toast(syncState.status === 'ok' ? 'Senkronize edildi' : syncState.message)),
  disconnect: () => {
    if (!confirm('Bu cihazdaki GitHub bağlantısı kaldırılsın mı? (Veriler cihazda ve gist’te kalır)')) return;
    disconnect();
    render();
  },
  'ask-notif': async () => {
    const r = await askPermission();
    if (r === 'unsupported') toast('Önce Safari › Paylaş › Ana Ekrana Ekle ile yükle');
    else if (r === 'granted') {
      toast('Bildirimler açıldı');
      checkReminders();
    }
    render();
  },
  'test-notif': () => testNotification(),
  copy: async (el) => {
    try {
      await navigator.clipboard.writeText(el.dataset.text);
      toast('Kopyalandı');
    } catch {
      prompt('Kopyala:', el.dataset.text);
    }
  },
  export: () => {
    const blob = new Blob([JSON.stringify(state.data, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `myboy-${todayKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
};

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-stop]')) return;
  const tabBtn = e.target.closest('.tabbar [data-tab]');
  if (tabBtn) return setTab(tabBtn.dataset.tab);
  if (e.target.closest('#syncdot')) return isConfigured() ? actions['sync-now']() : setTab('settings');
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (fn) {
    e.preventDefault();
    fn(el);
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'cap-input') updateCapture();
  if (e.target.dataset.input === 'pq') {
    ui.pq = e.target.value;
    saveUi();
    render();
  }
});

document.addEventListener('change', (e) => {
  const form = e.target.closest('form');
  if (form && sheetRoot.contains(form)) {
    updateVisibility(form);
    if (e.target.name === 'city' && form.region && !form.region.value) form.region.value = regionForCity(e.target.value.trim());
  }
  const s = e.target.dataset.setting;
  if (s) {
    let v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (s === 'contactDays') v = Math.max(1, Number(v) || 30);
    setSettings({ [s]: v });
    toast('Kaydedildi');
  }
  if (e.target.dataset.file === 'import') importFile(e.target.files[0]);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'sub-input') {
    e.preventDefault();
    addSubFromInput();
  }
});

document.addEventListener('submit', async (e) => {
  const form = e.target;
  e.preventDefault();
  const kind = form.dataset.form;
  if (kind === 'capture') {
    saveCapture();
  } else if (kind === 'task') {
    const data = readTaskForm(form);
    const old = form.dataset.id ? get('tasks', form.dataset.id) : {};
    upsert('tasks', { ...old, ...data, ...(old.id ? {} : { subtasks: draftSubs }) });
    closeSheet();
    toast('Kaydedildi');
  } else if (kind === 'visit') {
    const f = new FormData(form);
    const data = Object.fromEntries(['customer', 'status', 'date', 'time', 'region', 'city', 'address', 'contact', 'purpose', 'partnerId', 'remind', 'notes', 'outcome', 'opportunity'].map((n) => [n, (f.get(n) || '').trim()]));
    const old = form.dataset.id ? get('visits', form.dataset.id) : {};
    const v = upsert('visits', { ...old, ...data, ...(old.id ? {} : { subtasks: draftSubs }) });
    // Tamamlanan ziyaret partnerin son temas tarihini günceller
    if (v.partnerId && v.status === 'done') {
      const p = get('partners', v.partnerId);
      if (p && (!p.lastContact || p.lastContact < v.date)) upsert('partners', { ...p, lastContact: v.date });
    }
    const fu = (f.get('followUp') || '').trim();
    if (fu) {
      upsert('tasks', {
        title: `${fu} – ${v.customer}`, category: v.partnerId ? 'partner' : 'saha', due: f.get('followUpDate') || addDays(v.date, 3),
        time: '', repeat: { type: 'none' }, remind: '0', priority: 'normal', partnerId: v.partnerId, notes: `Ziyaret: ${v.customer} (${fmtShort(v.date)})`,
      });
    }
    closeSheet();
    toast(fu ? 'Ziyaret ve takip görevi kaydedildi' : 'Kaydedildi');
  } else if (kind === 'report') {
    const f = new FormData(form);
    const v0 = get('visits', form.dataset.id);
    if (!v0) return closeSheet();
    const v = upsert('visits', {
      ...v0, status: 'done', outcome: f.get('outcome') || 'neutral', notes: (f.get('notes') || '').trim(),
      opportunity: (f.get('opportunity') || '').trim(), reportedAt: new Date().toISOString(),
    });
    if (v.partnerId) {
      const p = get('partners', v.partnerId);
      if (p && (!p.lastContact || p.lastContact < v.date)) upsert('partners', { ...p, lastContact: v.date });
    }
    const fu = (f.get('followUp') || '').trim();
    if (fu) {
      upsert('tasks', {
        title: `${fu} – ${v.customer}`, category: v.partnerId ? 'partner' : 'saha', due: addDays(todayKey(), Number(f.get('fuDays')) || 3),
        time: '', repeat: { type: 'none' }, remind: '0', priority: 'normal', partnerId: v.partnerId || '', notes: `Ziyaret: ${v.customer} (${fmtShort(v.date)})`,
      });
    }
    const nv = f.get('nextVisit');
    if (nv) {
      const { id, createdAt, updatedAt, outcome, notes, opportunity, reportedAt, ...base } = v;
      upsert('visits', { ...base, date: nv, status: 'planned', notes: '', remind: v.remind || '60' });
    }
    closeSheet();
    toast(['Rapor kaydedildi', fu && 'takip görevi eklendi', nv && 'sonraki ziyaret planlandı'].filter(Boolean).join(', '));
  } else if (kind === 'partner') {
    const f = new FormData(form);
    const data = Object.fromEntries(['name', 'tier', 'region', 'city', 'contactName', 'phone', 'email', 'lastContact', 'contactDays', 'nextAction', 'nextActionDate', 'notes'].map((n) => [n, (f.get(n) || '').trim()]));
    const old = form.dataset.id ? get('partners', form.dataset.id) : {};
    upsert('partners', { ...old, ...data });
    closeSheet();
    toast('Kaydedildi');
  } else if (kind === 'templates') {
    const f = new FormData(form);
    const picks = f.getAll('tpl').map(Number);
    for (const i of picks) {
      const { start, ...t } = TEMPLATES[i];
      upsert('tasks', { ...t, due: start ? start() : todayKey(), priority: 'normal', notes: '', partnerId: '' });
    }
    closeSheet();
    toast(`${picks.length} rutin eklendi`);
  } else if (kind === 'connect') {
    const f = new FormData(form);
    const btn = form.querySelector('button');
    btn.disabled = true;
    btn.textContent = 'Bağlanıyor…';
    try {
      await connect(f.get('token'), f.get('gistId') || '');
      toast(syncState.status === 'ok' ? 'Bağlandı ve senkronize edildi' : syncState.message);
    } catch (err) {
      state.cfg.token = '';
      saveCfg();
      toast(err.message || 'Bağlantı hatası');
    }
    render();
  }
});

async function importFile(file) {
  if (!file) return;
  try {
    const incoming = parseImport(await file.text());
    replaceData(merge(state.data, incoming), true);
    toast('İçe aktarıldı');
  } catch (e) {
    toast('Dosya okunamadı');
  }
}

function setTab(tab) {
  ui.tab = tab;
  saveUi();
  render();
  window.scrollTo(0, 0);
}

// ---------- Başlatma ----------
const scheduleSync = debounce(() => sync(), 1500);
onChange((local) => {
  render();
  updateBadge();
  if (local) scheduleSync();
});
onSync(() => {
  renderSyncDot();
  if (ui.tab === 'settings' && !view.contains(document.activeElement)) render();
});

let lastDay = todayKey();
function tick() {
  if (todayKey() !== lastDay) {
    lastDay = todayKey();
    render();
  }
  checkReminders();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    tick();
    sync();
  }
});
window.addEventListener('online', () => sync());
setInterval(tick, 30000);
setInterval(() => document.visibilityState === 'visible' && sync(), 180000);

if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !window.__reloading) {
      window.__reloading = true;
      location.reload();
    }
  });
}

if (isConfigured()) syncState.status = 'busy';
render();
tick();
sync();
