// Türkçe hızlı ekleme ayrıştırıcısı.
// Örnekler: "yarın 10:00 ABC bayi toplantısı #partner", "her pazartesi 09:00 pipeline review",
//           "cuma rapor gönder !", "15.01 İzmir bölge ziyareti", "her ay son iş günü kapanış raporu"
import { todayKey, addDays, parseKey, dkey, pad } from './util.js';
import { fold, cityFromWord, CITY_REGION } from './geo.js';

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

// ---- Asistan girişi: metnin görev mi ziyaret mi olduğunu anlar ----
// Örnekler: "yarın 10:00 Ege Lojistik ziyareti Manisa", "Delta ile ABC Market ziyareti 15.01 İzmir",
//           "Delta Bilişim'e teklif gönder cuma"

const VISIT_RE = /(^|\s)(müşteri\s+)?ziyaret(i|e|ine|ini|inde)?(\s|$)/i;

// Metinde geçen partneri bul: önce tam ad, sonra adın ilk anlamlı kelimesi (en az 4 harf)
export function findPartner(text, partners) {
  const t = ' ' + fold(text).replace(/['’]/g, ' ') + ' ';
  let best = null;
  for (const p of partners) {
    const full = fold(p.name);
    if (full && t.includes(' ' + full)) {
      if (!best || full.length > best.len) best = { p, len: full.length, match: full };
    }
  }
  if (best) return best;
  for (const p of partners) {
    const first = fold(p.name).split(/\s+/)[0];
    if (first && first.length >= 4 && new RegExp(`\\s${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|[a-z]{0,4}\\s)`).test(t)) {
      return { p, len: first.length, match: first };
    }
  }
  return null;
}

// Partner adını (veya baş kısmını) orijinal metinden kelime kelime çıkar
function removePartner(text, partnerName) {
  const pw = fold(partnerName).split(/\s+/);
  const words = text.split(/\s+/);
  const w = (x) => fold(x.split(/['’]/)[0]);
  for (let i = 0; i < words.length; i++) {
    if (!w(words[i]).startsWith(pw[0])) continue;
    let n = 1;
    while (i + n < words.length && n < pw.length && w(words[i + n]) === pw[n]) n++;
    words.splice(i, n);
    return words.join(' ');
  }
  return text;
}

export function parseCapture(input, partners = [], regionForCity = null) {
  const r = parseQuick(input);
  // "Celal Bey ile toplantı: sunum hazırla, bütçeyi getir" → alt görevler
  r.subtasks = [];
  const ci = r.title.search(/:\s/);
  if (ci > 0) {
    r.subtasks = r.title.slice(ci + 1).split(/[,;]/).map((x) => x.trim()).filter(Boolean);
    r.title = r.title.slice(0, ci).trim();
  }
  r.kind = VISIT_RE.test(' ' + r.title + ' ') ? 'visit' : 'task';
  r.city = '';
  r.region = '';
  r.partnerId = '';
  r.customer = '';

  // Şehir
  let rest = r.title;
  const words = rest.split(/\s+/);
  for (let i = words.length - 1; i >= 0; i--) {
    const c = cityFromWord(words[i]);
    if (c) {
      r.city = c;
      if (r.kind === 'visit') words.splice(i, 1);
      break;
    }
  }
  if (r.city) r.region = (regionForCity && regionForCity(r.city)) || CITY_REGION.get(r.city) || '';
  rest = words.join(' ');

  // Partner
  const pm = findPartner(rest, partners);
  if (pm) {
    r.partnerId = pm.p.id;
    if (!r.category || r.category === 'saha' && r.kind === 'task') r.category = 'partner';
  }

  // Müşteri adı her zaman hesaplanır; kullanıcı türü elle 'Ziyaret' yaparsa kullanılır
  {
    let c = rest.replace(VISIT_RE, ' ').replace(/(^|\s)(görüşme(si)?|toplantı(sı)?|randevu(su)?)(\s|$)/gi, ' ').replace(/\s+/g, ' ').trim();
    if (pm) {
      // "Delta ile ABC Market ziyareti" → partner Delta, müşteri ABC Market
      const without = removePartner(c, pm.p.name).replace(/^(ile|ve|-)\s+/i, '').replace(/\s+(ile|ve)$/i, '').trim();
      c = without || pm.p.name;
    }
    r.customer = c.replace(/^[-–:]\s*|\s*[-–:]$/g, '').trim();
    if (r.kind === 'visit') r.category = 'saha';
  }
  return r;
}
