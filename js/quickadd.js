// Türkçe hızlı ekleme ayrıştırıcısı.
// Örnekler: "yarın 10:00 ABC bayi toplantısı #partner", "her pazartesi 09:00 pipeline review",
//           "cuma rapor gönder !", "15.01 İzmir bölge ziyareti", "her ay son iş günü kapanış raporu"
import { todayKey, addDays, parseKey, dkey, pad } from './util.js';

const DAYS = { pazar: 0, pazartesi: 1, salı: 2, sali: 2, çarşamba: 3, carsamba: 3, perşembe: 4, persembe: 4, cuma: 5, cumartesi: 6 };
const CAT_TAGS = {
  saha: 'saha', ziyaret: 'saha', partner: 'partner', bayi: 'partner', yönetim: 'yonetim', yonetim: 'yonetim',
  rapor: 'rapor', kişisel: 'kisisel', kisisel: 'kisisel',
};

const nextWeekday = (wd, from = todayKey()) => {
  let k = addDays(from, 1);
  while (parseKey(k).getDay() !== wd) k = addDays(k, 1);
  return k;
};

function nextMonthDay(dom) {
  const t = parseKey(todayKey());
  for (let i = 0; i < 2; i++) {
    const y = t.getFullYear();
    const mo = t.getMonth() + i;
    const dim = new Date(y, mo + 1, 0).getDate();
    const k = dkey(new Date(y, mo, Math.min(dom, dim)));
    if (k >= todayKey()) return k;
  }
  return todayKey();
}

export function parseQuick(input) {
  let s = ' ' + input.trim() + ' ';
  const r = { title: '', due: todayKey(), time: '', category: '', priority: 'normal', repeat: { type: 'none' }, hints: [] };
  const cut = (re) => {
    const m = s.match(re);
    if (m) s = s.replace(m[0], ' ');
    return m;
  };
  const dayAlt = Object.keys(DAYS).sort((a, b) => b.length - a.length).join('|');

  // Tekrar
  let m;
  if ((m = cut(/\s(her gün|hergün)\s/i))) r.repeat = { type: 'daily', interval: 1 };
  else if ((m = cut(/\s(hafta ?içi( her gün)?)\s/i))) r.repeat = { type: 'weekdays' };
  else if ((m = cut(new RegExp(`\\sher (${dayAlt})\\s`, 'i')))) {
    const wd = DAYS[m[1].toLowerCase()];
    r.repeat = { type: 'weekly', interval: 1, days: [wd] };
    r.due = parseKey(todayKey()).getDay() === wd ? todayKey() : nextWeekday(wd);
  } else if ((m = cut(/\s(her hafta)\s/i))) r.repeat = { type: 'weekly', interval: 1, days: [parseKey(todayKey()).getDay()] };
  else if ((m = cut(/\s(her ay son iş ?günü|her ay sonu)\s/i))) r.repeat = { type: 'monthly', interval: 1, monthMode: 'lastWorkday' };
  else if ((m = cut(/\sher ay(ın)? (\d{1,2})(\.|'?[ıiuü]n[ıiuü]?)?( gün[üu])?\s/i))) {
    const dom = Math.min(31, Number(m[2]));
    r.repeat = { type: 'monthly', interval: 1, monthMode: 'day', monthDay: dom };
    r.due = nextMonthDay(dom);
  } else if ((m = cut(/\s(her ay)\s/i))) r.repeat = { type: 'monthly', interval: 1, monthMode: 'day' };
  else if ((m = cut(/\s(her çeyrek|çeyreklik)\s/i))) r.repeat = { type: 'monthly', interval: 3, monthMode: 'day' };

  // Tarih
  if ((m = cut(/\s(bugün|bugun)\s/i))) r.due = todayKey();
  else if ((m = cut(/\s(yarın|yarin)\s/i))) r.due = addDays(todayKey(), 1);
  else if ((m = cut(/\s(öbür gün|obur gun|ertesi gün)\s/i))) r.due = addDays(todayKey(), 2);
  else if ((m = cut(/\s(haftaya)\s/i))) r.due = addDays(todayKey(), 7);
  else if ((m = cut(/\s(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\s/))) {
    const t = parseKey(todayKey());
    let y = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : t.getFullYear();
    let k = `${y}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
    if (!m[3] && k < todayKey()) k = `${y + 1}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
    if (!isNaN(parseKey(k))) r.due = k;
  } else if (r.repeat.type === 'none' && (m = cut(new RegExp(`\\s(${dayAlt})(?:[ıiuü]?\\s?(?:günü)?)?\\s`, 'i')))) {
    r.due = nextWeekday(DAYS[m[1].toLowerCase()]);
  }

  // Saat
  if ((m = cut(/\s(?:saat\s)?(\d{1,2}):(\d{2})\s/i))) r.time = `${pad(Math.min(23, Number(m[1])))}:${m[2]}`;
  else if ((m = cut(/\ssaat\s(\d{1,2})\s/i))) r.time = `${pad(Math.min(23, Number(m[1])))}:00`;

  // Kategori etiketi ve öncelik
  if ((m = cut(/\s#(\S+)\s/))) r.category = CAT_TAGS[m[1].toLowerCase()] || '';
  if ((m = cut(/\s!+(?=\s)/))) r.priority = 'high';
  s = s.replace(/\s+/g, ' ').trim();
  if (!r.category) {
    const low = s.toLocaleLowerCase('tr');
    if (/ziyaret|saha|müşteri|musteri/.test(low)) r.category = 'saha';
    else if (/partner|bayi|distribütör|distributor|reseller|qbr|mdf|rebate/.test(low)) r.category = 'partner';
    else if (/rapor|forecast|crm|pipeline|kapanış/.test(low)) r.category = 'rapor';
    else if (/toplantı|ekip|1:1|birebir|bütçe|onay/.test(low)) r.category = 'yonetim';
  }
  r.title = s;
  return r;
}
