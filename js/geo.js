// Türkiye illeri ve coğrafi bölgeleri (ziyaret girişinde şehir → bölge otomatik doldurma).
const REGIONS = {
  Marmara: ['Edirne', 'Kırklareli', 'Tekirdağ', 'İstanbul', 'Kocaeli', 'Yalova', 'Sakarya', 'Bilecik', 'Bursa', 'Balıkesir', 'Çanakkale'],
  Ege: ['İzmir', 'Manisa', 'Aydın', 'Denizli', 'Muğla', 'Afyonkarahisar', 'Kütahya', 'Uşak'],
  Akdeniz: ['Antalya', 'Isparta', 'Burdur', 'Mersin', 'Adana', 'Hatay', 'Osmaniye', 'Kahramanmaraş'],
  'İç Anadolu': ['Ankara', 'Konya', 'Kayseri', 'Eskişehir', 'Sivas', 'Kırıkkale', 'Aksaray', 'Karaman', 'Kırşehir', 'Niğde', 'Nevşehir', 'Yozgat', 'Çankırı'],
  Karadeniz: ['Zonguldak', 'Karabük', 'Bartın', 'Kastamonu', 'Sinop', 'Samsun', 'Amasya', 'Tokat', 'Çorum', 'Ordu', 'Giresun', 'Trabzon', 'Rize', 'Artvin', 'Gümüşhane', 'Bayburt', 'Düzce', 'Bolu'],
  'Doğu Anadolu': ['Erzurum', 'Erzincan', 'Kars', 'Ardahan', 'Iğdır', 'Ağrı', 'Van', 'Muş', 'Bitlis', 'Bingöl', 'Tunceli', 'Elazığ', 'Malatya', 'Hakkari'],
  'Güneydoğu Anadolu': ['Gaziantep', 'Kilis', 'Adıyaman', 'Şanlıurfa', 'Diyarbakır', 'Mardin', 'Batman', 'Siirt', 'Şırnak'],
};

// Türkçe karakterleri sadeleştirerek karşılaştırma anahtarı üretir
export const fold = (s) =>
  String(s || '')
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşüâî]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i' }[c]));

export const CITY_REGION = new Map();
export const CITY_BY_FOLD = new Map();
for (const [region, cities] of Object.entries(REGIONS)) {
  for (const c of cities) {
    CITY_REGION.set(c, region);
    CITY_BY_FOLD.set(fold(c), c);
  }
}
export const CITIES = [...CITY_REGION.keys()].sort((a, b) => a.localeCompare(b, 'tr'));

// "Manisa'da", "izmir" gibi bir kelimeden il adını bulur
export function cityFromWord(word) {
  const base = fold(String(word).split(/['’]/)[0].replace(/[.,;:!?]+$/, ''));
  return CITY_BY_FOLD.get(base) || null;
}
