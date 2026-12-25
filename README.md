# MyBoy – Kişisel Asistan

Kanal satış müdürü için günlük asistan: **günlük / haftalık / aylık rutinler**, **müşteri ziyaretleri**, **satış partneri takibi** ve **hatırlatmalar**.
GitHub Pages üzerinde çalışan, iPhone ana ekranına eklenebilen bir web uygulamasıdır (PWA). Kişisel verilerin repoda değil, **senin gizli GitHub Gist'inde** tutulur ve cihazlar arasında senkronize edilir.

## Nasıl kullanılır (asistan akışı)

1. **Yaz, o anlasın.** Bugün ekranındaki “Ne yapalım?” kutusuna aklına geleni yaz. Metinde *ziyaret* geçiyorsa **ziyaret**, geçmiyorsa **görev** olarak algılanır; önizlemede türü tek dokunuşla değiştirebilirsin.
   - `yarın 10:00 Ege Lojistik ziyareti Manisa` → ziyaret, şehir Manisa, bölge Ege
   - `Delta ile ABC Market ziyareti 15.01 İzmir` → ABC Market ziyareti, partner Delta bağlanır
   - `Delta Bilişim'e teklif gönder cuma` → görev, partner Delta bağlanır
   - **Kaydet** hemen ekler, **Detay ekle** dolu formu açar.
2. **Günün akışı.** Üstte *Sıradaki* kartı; altında ziyaretler ve saatli görevler tek **Ajanda**'da, saatsiz işler **Yapılacaklar**'da.
3. **Ziyaret → rapor.** Ziyaret saati geçince “Rapor gir” çıkar: sonuç (olumlu/nötr/olumsuz), notlar, fırsat, **sonraki adım** (otomatik görev) ve **sonraki ziyaret** (otomatik plan). Partnerin son temas tarihi güncellenir.
4. **Alt görevler.** Görevin veya ziyaretin içine kontrol listesi ekle (ör. toplantı için *sunum hazırla, rakamları çıkar, gündemi gönder*). Listede ilerleme `☑ 1/3` olarak görünür, maddeler listeden tek dokunuşla işaretlenir. Hızlı girişte iki nokta ile yazabilirsin: `pazartesi 10:00 Celal Bey ile toplantı: sunum hazırla, gündemi gönder`. Tekrarlı görevlerde liste her tekrarda sıfırdan başlar.
5. **Görevleri yönet.** Gecikenleri “Bugüne al”, görev içinden *Yarın / 3 gün / Pazartesi / 1 hafta* ertele; akşam 17:00'den sonra kalan işleri tek dokunuşla yarına taşı.
6. **Rutinler** (günlük/haftalık/aylık) kendiliğinden her gün listene düşer.

## Özellikler

- **Bugün ekranı:** Gecikmiş işler, bugünün ziyaretleri, görevler, partner aksiyonları, temas zamanı gelen partnerler, yarının özeti.
- **Hızlı ekleme (Türkçe):**
  - `yarın 10:00 ABC bayi toplantısı #partner`
  - `her pazartesi 09:00 pipeline review`
  - `cuma teklif gönder !` (`!` = yüksek öncelik)
  - `15.01 İzmir bölge ziyareti`
  - `her ay son iş günü kapanış raporu`, `her ayın 15 MDF kontrolü`, `her çeyrek QBR hazırlığı`
- **Plan:** Gün / Hafta / Ay takvimi ve tüm rutinlerin listesi.
- **Tekrarlar:** Günlük, hafta içi, haftalık (seçili günler, N haftada bir), aylık (ayın N. günü veya son iş günü, N ayda bir, ör. çeyreklik).
- **Ziyaretler:** Bölge/şehir, amaç, görüşülecek kişi, durum (planlandı/tamamlandı/iptal), görüşme notu, otomatik **takip görevi** oluşturma, Apple Haritalar bağlantısı, aylık ziyaret özeti.
- **Partnerler:** Seviye, bölge, yetkili, telefon/e-posta (tek dokunuşla ara/mail), son temas ve temas sıklığı uyarısı, sonraki aksiyon + tarih, bağlı görev ve ziyaretler.
- **Rutin şablonları:** CRM güncellemesi, haftalık forecast, partner forecast görüşmeleri, 1:1'ler, aylık performans değerlendirmesi, MDF/rebate kontrolü, ay sonu kapanış, QBR hazırlığı vb.
- **Hatırlatmalar:** Uygulama açıkken bildirim ve ana ekran ikonunda rozet; uygulama kapalıyken de hatırlatma için **iPhone Takvim aboneliği**.
- **Çevrimdışı çalışır**, bağlantı gelince senkronize olur.

## Kurulum

### 1) GitHub Pages ile yayınla
Repo › **Settings › Pages** › *Build and deployment* › Source: **Deploy from a branch** › Branch: `main` (veya kodun bulunduğu dal) / `/ (root)` › **Save**.
Birkaç dakika sonra uygulama `https://<kullanıcı-adın>.github.io/MyBoy/` adresinde yayında olur.

### 2) iPhone'a yükle
Safari ile adresi aç › **Paylaş ⬆︎** › **Ana Ekrana Ekle**. Ardından uygulamayı ana ekrandaki ikondan aç.

### 3) Gist senkronizasyonu
1. [Yeni token oluştur](https://github.com/settings/tokens/new?scopes=gist&description=MyBoy): sadece **gist** yetkisini seç (fine-grained token kullanıyorsan: *Account permissions › Gists: Read and write*).
2. Uygulamada **Ayarlar › Senkronizasyon** bölümüne token'ı yapıştır, **Bağlan**'a bas.
   - Gist ID boş bırakılırsa hesabındaki `myboy.json` içeren gist bulunur, yoksa yeni **gizli (secret)** gist oluşturulur.
3. Diğer cihazlarda (Mac, iPad) aynı token ile bağlanman yeterli.

Token yalnızca o cihazın tarayıcı deposunda tutulur; repoya veya gist'e yazılmaz.

### 4) Bildirimler ve kapalıyken hatırlatma
- **Ayarlar › Bildirimlere izin ver** (iOS 16.4+, yalnızca ana ekrandan açılan uygulamada).
- iOS, web uygulamalarının kapalıyken kendi başına zamanlı bildirim göndermesine izin vermez. Bunun için **Ayarlar › iPhone Takvim aboneliği**'ni aç ve **Takvime abone ol**'a dokun. Görevlerin, ziyaretlerin ve partner aksiyonların hatırlatmalarıyla birlikte iPhone Takvim'e gelir.
  - Abone olurken **“Uyarıları Kaldır”** seçeneğini **kapalı** bırak.
  - ⚠️ Takvim adresi gizli gist'in ham (raw) bağlantısıdır; adresi bilen herkes görebilir. Kimseyle paylaşma.

## Veri yapısı

Gist içinde:
- `myboy.json`: görevler, ziyaretler, partnerler ve ayarlar
- `myboy.ics`: takvim aboneliği açıksa otomatik üretilen takvim

Senkronizasyon kayıt bazında “son değişiklik kazanır” mantığıyla birleştirir. Silinen kayıtlar 90 gün iz olarak tutulur ki diğer cihazlarda da silinsin. **Ayarlar › Veri** bölümünden JSON yedeği alınabilir ve geri yüklenebilir.

## Geliştirme

Derleme adımı yoktur; saf HTML/CSS/JavaScript (ES modülleri).

```bash
python3 -m http.server 8000
```

Uygulama dosyalarını değiştirdiğinde `sw.js` içindeki `VERSION` değerini artır; böylece yüklü uygulamalar yeni sürümü alır.

| Dosya | Görev |
|---|---|
| `js/app.js` | Arayüz, ekranlar, formlar |
| `js/store.js` | Yerel veri, birleştirme, tekrar kuralları |
| `js/sync.js` | GitHub Gist senkronizasyonu |
| `js/ics.js` | Takvim (.ics) üretimi |
| `js/reminders.js` | Bildirimler ve rozet |
| `js/quickadd.js` | Türkçe hızlı ekleme ayrıştırıcısı |
| `sw.js` | Çevrimdışı önbellek |
