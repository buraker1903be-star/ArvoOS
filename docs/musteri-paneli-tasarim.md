# Müşteri paneli tasarımı (ArvoLab uyarlaması)

Kapsam: kiracı paneli, yani `app/panel/` altında `.panel-root.os-root.os-yanli`
kabuğuyla çizilen her ekran. **Kurucu konsolu (`.os-konsol`, `app/panel/platform/*`,
`konsol-*`) bu belgenin kapsamı dışında**; konsolun kararları
`docs/yonetim-merkezi-*.md` belgelerinde.

Kaynak: ArvoLab deposu, `origin/main` `b3fab7a4` (25.11.2026). Değerler dosyadan
okunur, ekran görüntüsünden tahmin edilmez. ArvoLab'da bir değer değişirse bu
belge ve `app/panel/panel-tokens.css`'teki eşleme birlikte güncellenir.

## Kararlar (01.12.2026, kurum sahibi)

1. **Tek sütun, modül odaklı gezinme.** Masaüstünde (≥1200 px) tek bir sol menü
   var. Bölümü olan bir modüle girince aynı menüde ana liste yerini şunlara
   bırakır: "Ana menüye dön", modülün başlığı ve kullanıcının erişebildiği
   bölümler. Ana ekran, Operasyon, Finans, İK ve Ayarlar bu görünümde gizlidir.
   Marka menünün tepesinde, hesap bloğu dibinde kalır. Uygulamalar her iki
   görünümde de durur.
   - Görünüm adresten çözülür: doğrudan bağlantıyla ya da yenilemeyle gelinince
     de modül görünümü açılır.
   - "Ana menüye dön" bir düğmedir, bağlantı değil: adres, süzgeçler ve geçmiş
     korunur. Ana listeyi geri getirir ve odağı modülün satırına verir.
   - Etkin bölüm zemin, kalın yazı ve solda 3 px çizgiyle işaretlenir.
   - Bileşen konsolla ortak: `OsNavigasyon` → `altMenu="kat"`
     (`app/panel/os/os-navigasyon.tsx`), geometri `os-yanmenu.css`, müşteri
     paneli renkleri `os-musteri-kabugu.css`.
   - Denenip bırakılanlar: ayrı bağlam çekmecesi (ikinci sütun, `dcbc4525`) ve
     etkin modülün altında girintili liste (`da424971`).
   - Tablet (761–1199 px) ikon rayı, telefon (≤760 px) alt çubuk: değişmedi.
     Orada bölümler içeriğin üstündeki sekmelerde/seçicide.
2. **ArvoLab tema ve bileşen değerleri kaynak.** Renk, ölçü ve durumlar ArvoLab
   dosyalarından alınır (aşağıdaki tablolar). Kurum rengi (`--tenant-accent*`)
   tanımlıysa birincil vurguda o kullanılır.
3. **Yazı tipi Inter.** Değişmez.
4. **Açık temada sol menü lacivert** (onaylı mockup; ArvoLab'ın 19.11.2026
   öncesi lacivert kenar çubuğu değerleri: zemin `#001733`, yazı beyaz %72,
   etkin %11, çizgi brand-300). **Koyu temada menü ArvoLab'ın bugünkü kenar
   çubuğu** (yüzey rengi).
5. **Yeni talep formu sağ kenardan açılan işlem çekmecesi.** Form açıkken liste
   okunur kalır ve yatay taşmaz (1200 ve 1440 px'te ölçülür).

## Koyu tema: siyah ağırlıklı palet (08.12.2026)

Kaynak: Operasyon Genel Bakış mockup'ı ve talimattaki palet. Uygulandığı yer:
`app/panel/panel-tokens.css` → `html[data-theme="dark"] .panel-root.os-yanli`
(tek blok; bileşenler token'dan okuduğu için İşler, İş Detayı, CRM ve menü
kendiliğinden geçer). Açık tema ve kurucu konsolu değişmedi.

Eskiden (01.12.2026) koyu tema ArvoLab "Soft Midnight" lacivertiydi (`#0f1626`
zemin, `#162033` kart, `#2a3650` kenarlık, `#6f8fc6` vurgu): zemin, kart, kenarlık
ve vurgu aynı mavi aileden geldiği için katmanlar birbirine karışıyor, seçili
öğe zeminden ayrışmıyordu. Kural artık: **yüzeyler nötr, mavi yalnızca
etkileşimde** (birincil düğme, bağlantı, seçili öğe, klavye odağı).

| Değişken | Değer | Rol |
|---|---|---|
| `--bg` | `#0c0c0e` | ana zemin |
| `--surface`, `--paper`, `--os-lacivert` | `#151517` | kart, sol menü |
| `--surface-raised` | `#1c1c20` | açılır liste, çekmece |
| `--surface-2` / `--surface-sunken` | `#111113` / `#09090b` | form alanı / pasif |
| `--line` / `--line-soft` | `#2a2a30` / `#212126` | ince nötr kenarlık |
| `--ink` / `--ink-soft` / `--muted` / `--dim` | `#ededef` / `#c9c9ce` / `#9d9da6` / `#7e7e88` | yazı |
| `--primary` / `--primary-strong` | `#6b9bf5` / `#8db2f8` | vurgu, seçili (kurum rengi önce) |
| `--primary-ink` | `#9dbcf9` | bağlantı, seçili yazı |
| `--focus` | `#6b9bf5` %75 | klavye odağı |
| birincil düğme | `#2f6ae0` + beyaz (5:1), üzerinde `#3f7bf0` | `--os5-dugme-birincil*` |
| durum | gecikme `#f2837a`/`#2c1514`, uyarı `#e3b55a`/`#2b2210`, başarı `#5cc08b`/`#10251a`, bilgi `#82abef`/`#121d33` | yazı / yumuşak zemin |

Tema tercihi açık / koyu / sistem: `lib/konsol-giris/tema.ts` (ArvoLab
`lib/tema.ts` modeli), seçim profil menüsünde (`os-tema-secimi.tsx`), kayıt
`localStorage["arvoos.theme"]`. Not: tarayıcı çubuğu rengi (`TEMA_RENGI`) genel
koyu `--bg`'ye bağlı ve konsolla ortak; müşteri panelinin koyu zemini ondan bir
ton farklı.

## Birincil düğme

ArvoLab `.os5-dugme--birincil` (`os5-bilesenler.css` + `os5-tokens.css`): açıkta
`#1f3d6e` / üzerinde `#183257` / beyaz yazı, koyuda `#6f8fc6` / `#87a3d3` /
`#0c1424`; odak 2 px yüzey + 2 px vurgu; devre dışı opacity .55; 4 px köşe,
14/600. Şu an Talepler pilotunda ("Yeni talep", "Talebi kaydet";
`app/panel/crm/talep-kontrolleri.css`).

## Ortak bileşenler: düğme ve form alanı

`app/panel/components/ui/` (index: `Dugme`, `DugmeBaglanti`, `DugmePasif`, `Alan`,
`Girdi`, `Secim`, `MetinAlani`). Kaynak ArvoLab `app/_components/ui/` ve
`app/styles/os5-bilesenler.css`; sınıf adları aynı (`os5-dugme`, `os5-girdi` …),
saf kararlar `lib/arayuz/os5-bilesen.ts` (ArvoLab `lib/os5/bilesen.ts`; testi
`tests/unit/os5-bilesen.test.ts`). Değerler `panel-tokens.css`'te `--os5-*`
(müşteri paneli, açık/koyu). Stil `os5-bilesenler.css`, bileşenler kendisi import
eder; sınıf metnini yalnızca `dugmeSinifi()` ile kullanan sayfa CSS'i ayrıca
import etmeli (AGENTS.md: sayfa kullandığı sınıfın CSS'ini import eder).

- Türler: birincil, ikincil, sessiz, tehlike; boylar normal (40 px) ve sık
  (32 px); telefonda/dokunmatikte 44 px. `yukleniyor` ikinci tıklamayı yutar.
- `DugmeBaglanti` `TembelBaglanti` üzerinden: liste sayfalarında önyükleme
  fare/odak/dokunuşla başlar.
- ArvoOS ekleri: `etiketGizli` (görünür etiketi olmayan süzgeç alanı; etiket
  ekran okuyucuda), `otomatikGonder` (seçim değişince GET formunu gönderir —
  eski `OtomatikSecim`).
- Talepler pilotunun "Yeni talep" / "Talebi kaydet" düğmeleri hâlâ
  `.panel-primary` sınıfında ama renkleri aynı `--os5-dugme-*` değerlerinden.

### Panel geneli düğme standardı (02.12.2026)

Eski sınıflar ekran ekran `Dugme`'ye çevrilmedi; değerleri tek dosyada
ortak bileşene bağlandı: **`app/panel/components/ui/dugme-standardi.css`**
(kapsam `.panel-root.os-yanli`, kurucu konsolu dışında). Yeni kodda yine
`Dugme` / `DugmeBaglanti` yazılır; bu dosya eskilerin aynı görünmesi için.

| Tür | Sınıflar | Değer |
|---|---|---|
| birincil | `.panel-primary`, `os5-dugme--birincil` | Inter 14/600, 40 px (sık 32, dokunmatik 44), 4 px köşe, 0 16 px, gölgesiz |
| ikincil | `.panel-secondary`, `.ntf-btn`, `.tk-bugun`, `.ops-archive-btn`, `.ops-unarchive-btn`, `.aninda-kaydet` | aynı geometri; 1 px kontrol kenarlığı |
| metin | `.panel-ghost`, `.panel-text-link`, `.posta-toplu-birak` | zeminsiz, sessiz yazı rengi |
| tehlike | `.panel-danger`, `.ntf-btn.is-danger` | hata rengi kenarlık ve yazı |
| kare ikon | `.os5-kalem`, `.kayit-disli`, `.os5-ikon-dugme`, çekmece/pencere/onay/sorgu/geçmiş/toast/kabuk kapatmaları, `.ntd-icon-btn`, `.msg-icon-btn`, `.tk-ok`, `.msg-send` (birincil renkte) | 32 × 32, 4 px köşe, 16 px simge, dokunma alanı 44 px (`::after`) |

Durumlar: odak `--os5-odak-halka`, pasif `opacity .55` ve `not-allowed`,
yükleniyor `aria-busy="true"` → `progress` imleci ve `.72`. Sayfa başlığının
sağındaki düğmeler (os-shell.css'teki hap kuralı) de standarda bağlı; "⋯"
menüsü 40 px kare. Denetim: `dugme-standardi-olc.mjs` (rota başına tür ve
sapma), açık/koyu × Chromium/WebKit.

### Panel bileşen standardı: alanlar, seçiciler, etiketler, yazma çubuğu (07.12.2026)

Kurum sahibinin kararı (07.12.2026): müşteri panelinde düğme, ikon düğmesi,
metin girişi, çok satırlı alan, seçici, açılır liste ve durum etiketinin
yüksekliği, köşesi, kenarlığı, iç boşluğu, yazı boyu ve odak görünümü ortak
değişkenlerden gelir. Sayfaya özel benzer stil yazılmaz; yeni ekran
`components/ui` bileşenlerini kullanır.

| Öğe | Bileşen / sınıf | Değer (değişken) |
|---|---|---|
| Girdi, seçici, çok satırlı alan | `Girdi`, `Secim`, `MetinAlani` (`os5-girdi/-secim/-metin`) | 40 px (`--os5-kontrol-h`), sık 32 (`-h-sik`), dokunmatik 44 (`-h-dokunma`); köşe `--os5-kontrol-r` (4 px); kenarlık `--os5-kontrol-kenarlik`; zemin `--os5-kontrol-zemin`; yazı `--os5-fs-govde`; odak `--os5-odak-halka` |
| Onay kutusu | `OnayKutusu` (`os5-onay`, `components/ui/onay-kutusu.css`) | 18 px kare; kenarlık `--os5-kontrol-kenarlik-hover`, köşe `--os5-kontrol-r`, zemin `--os5-kontrol-zemin`; işaretliyken `--os5-dugme-birincil` zemin + `--os5-dugme-birincil-yazi` işaret; odak `--os5-odak-halka`. Yerel `<input type="checkbox">` (form, klavye, ekran okuyucu tarayıcıdan); satırın tamamı tıklanacaksa `<label>` içine konur (08.12.2026, ilk kullanıcı: İşler → Sorumlu ata) |
| Henüz bileşene geçmemiş alanlar | `panel-ui.css` ortak kuralı | aynı değişkenler (yedek değerler yalnızca konsolda geçerli) |
| Etkileşimli seçici (Durum, Top kimde?) | `DurumSecici bicim="kontrol"` | hafif köşeli düğme: solda renk noktası + değer, sağda ok; boy `--ff-boy` → kontrol değişkenleri. Liste panelin kökünde, düğmeye hizalı açılır (`lib/arayuz/menu-konumu`; kart gövdesi kesmez, ekran kenarında yer değiştirir); satırda nokta + metin solda, seçili işareti sağda, metin kesilmez (08.12.2026). İş detayında seçicinin yanında süre metni yok. |
| Salt okunur durum | `DurumEtiketi` (`.status-pill`, `components/ui/durum-etiketi.css`) | 22 px (`--os5-etiket-h`), köşe `--os5-r-etiket` (4 px), 12/600, renk noktası; ok YOK, tıklama YOK; ton `statusTone()` / `STEP_STATUS_TONES` — aynı durum listede, detayda, Pano'da ve çekmecede aynı renk |
| Salt okunur bilgi çipi | `.opd-cip5`, `.opd-bas-tarih`, `.crm-alert-chip`, `.kd-kutu-cip` | etiket boyu ve köşesi |
| Sayaç rozeti | `.panel-modal-trigger-rozet`, okunmamış sayıları | hap kalır (sayı, durum değil) |

**Mesaj yazma çubuğu** (iş detayı › Müşteri mesajları): Hazır yanıtlar,
mesaj alanı ve Gönder tek satırda aynı dış yükseklik ve köşede — masaüstü
40 px, telefon 44 px (`--yaz-h`); alan kalan genişliği doldurur, çok satıra
büyüyünce düğmeler boyunu korur ve alt kenara hizalanır. Çubuk çekmecenin
altında sabit; panel iç boşluğu ve `env(safe-area-inset-bottom)`. Enter
gönderir, Shift + Enter alt satır; ikisi aynı form gönderimini kullanır
(`requestSubmit`). Boş mesaj ve gönderim sürerken ikinci gönderim engellenir
(ref kilidi — `useFormStatus` içinde durum güncellemek `pending`'i erken
düşürüyor), karakter oluşturma (IME, `isComposing` / 229) sırasında Enter
göndermez. Beş dakikalık düzenleme/silme kuralı aynen.

Bilinçli istisnalar: kabuk öğeleri (arama, bölümler düğmesi, tema anahtarı),
kart biçimli düğmeler (`.istat-kart`), onay kutusu, Pano'nun
"Tarih gir" düğmesi (etiket boyunda, kesik kenarlık), parçalı seçimin iç
sekmesi (dış köşe − 1 px). Denetim: `kanit/arvoos-346/panel-standart/pw/`
`kontrol-olc.mjs` (köşe ve boy) ve `etiket-olc.mjs` (biçim, "aynı metin →
aynı renk"), açık/koyu, 1440/390.

### Tarih girişi standardı (09.12.2026)

Kurum sahibinin kararı (09.12.2026): müşteri panelindeki **her tarih
girişi** CRM → Talepler → Talep Girişi → "Planlanan teslim tarihi"nde
onaylanan kutuyu kullanır. Kaynak tek: `components/tarih-secici.tsx` +
`tarih-secici.css`; değerler kontrol değişkenlerinden.

| Tür | Bileşen | Not |
|---|---|---|
| Tek tarih (etiketli) | `TarihAlani` (`components/ui/tarih-alani.tsx`) | `Alan` çerçevesi + `TarihSecici` |
| Tek tarih (etiket formda) | `TarihSecici` | `<label>` içinde ya da `aria-label` ile |
| Tarih aralığı | iki `TarihSecici` / `TarihAlani` (Başlangıç, Bitiş) | Cari Ekstre, Raporlar → Özel dönem, Prim penceresi; `max`/`min` ile sıra korunur |
| Tarih ve saat | `TarihSaatAlani` (`components/ui/tarih-saat-alani.tsx`) | tarih kutusu + saat kutusu (`os5-girdi`, `type="time"`); form alanı `YYYY-MM-DDTHH:MM` (`datetime-local` ile aynı biçim) |
| Ayrı saat alanı olan formlar | `TarihSecici` + `Girdi type="time"` | Takip hatırlatıcısı, Talep Girişi takip saati |

Kutu: yükseklik `--os5-kontrol-h` (40 px; telefon/dokunmatik 44 px;
`.tsc-kucuk` yalnızca genişliği daraltır, boyu değiştirmez), köşe
`--os5-kontrol-r` (4 px), kenarlık `--os5-kontrol-kenarlik` (üzerine
gelince `-hover`), iç boşluk `--os5-kontrol-dolgu` (12 px; sağda ikon için
40 px), yazı `--os5-fs-govde` (14 px, 500, tabular rakam), zemin
`--os5-kontrol-zemin`, odak kenarlık `--os5-kontrol-odak` + `--os5-odak-halka`
(takvim açıkken de). Takvim ikonu 17 px, sağda 4 px içeride 32 px düğmede,
dikeyde ortalı. Boş kutuda **gg.aa.yyyy**. Kutunun içinde yalnızca tarih
yazar: eskiden değerin yanında "Bugün", "Yarın", "Perşembe" gibi bir ek
vardı ve dar kutuda tarihin üstüne biniyordu (Cari Ekstre); gün adı
takvimin alt satırında okunuyor.

Davranış değişmez: form alanı görünmez yerel `<input type="date">`
(ad, `YYYY-MM-DD` değer, `required`/`min`/`max`, `change` olayı — anında
kaydeden formlar ve süzgeçler aynı olayla çalışır), varsayılan değerler
(`todayInIstanbul()`), klavye, kısayollar (Bugün, Yarın, 1 hafta, 1 ay).
Sayfa CSS'i kutunun yalnızca **genişliğini** (ve satırın ortak boyunu,
ör. iş detayındaki `--ff-boy`) yazar; köşe, iç boşluk, yazı ve ikon
yazılmaz. Salt okunur tarihler (listeler, detay satırları, çipler) bu
kuralın dışında, mevcut biçimlerinde. Yerel `type="date"` /
`"datetime-local"` müşteri panelinde yeni kodda yazılmaz (kurucu konsolu
kapsam dışı).

### İş detayı: tek ekran; Evrak teslimi kaldırıldı (07.12.2026)

**Tek ekran.** Kural ana ekranla aynı: sayfa kaymaz, kart kayar. İş detayında
dört kart var: Görevler, İş bilgileri, Müşteri mesajları, Kurum içi yorumlar.
`main.opd-tek-ekran`'ın yüksekliği `main.liste-sayfa` formülüyle hesaplanır
(üst çubuk, dock ve güvenli alan düşülür, en az 480 px). Izgara
`.opd-duzen-v5` iki satır `minmax(0,1fr)`. Her kartta başlık sabit kalır,
gövde `.opd-kart5-govde` kendi içinde kayar
(`overflow-y:auto; overscroll-behavior:contain`). Eskiden kartlar uzadıkça
sayfa kayıyordu; 1100 px altında ise tek sütuna düşülüyordu.

**2×2 eşit ızgara (08.12.2026).** Masaüstünde (≥761 px) iki sütun da
`minmax(0,1fr)` ile eşit genişlikte, iki satır da `minmax(0,1fr)` ile eşit
yükseklikte. Üst satırda Görevler ve İş bilgileri, alt satırda Müşteri
mesajları ve Kurum içi yorumlar yer alır. Kart boyutlarını içerik
belirlemez: uzun içerik kartı büyütmez, kartın gövdesinde kayar.
Ölçümler:
- 1440×900: dört kart 568×350
- 1440×760: dört kart 568×280

Görevler tablosu kapsayıcı sorgusuyla (`@container opd-gt`, ≤460 px;
08.12.2026'ya kadar 560) iki sıralı dar biçime iner. 560 sınırında
1440 genişlikteki kart (içi ~526 px) bu biçime düşüyor, sütun başlıkları
masaüstünde hiç görünmüyordu. Eskiden sütunlar 1.75fr / 1fr oranındaydı
(723 / 413 px).

**Görev sütunlarının genişliği (08.12.2026).** Görevler kartında Görev,
Sorumlu, Termin ve Durum başlıklarının sağ kenarı sürüklenir (klavyede
tutamaçta ← / →). Kenar iki komşu sütunun sınırını kaydırır; kartın boyu
ve öteki kartlar değişmez. Başlık ve satırlar aynı `--opd-gt-sutunlar`
tanımını kullanır. Her sütunun alt sınırı var (140 / 96 / 84 / 92 px).
Genişlikler kullanıcı başına `panel_tablo_tercihleri`'nde
(`operasyon_gorev_ozeti`) saklanır ve `fr` oranı olarak geri yazılır:
başka genişlikte bir kartta oran korunur. Hesap `lib/gorev-sutunlari.ts`
dosyasında, birim testli.
Denetim betiği: `kanit/arvoos-346/esit-izgara/pw/esit-izgara-olc.mjs`.

**İş bilgileri çekmecesi (08.12.2026).** İş bilgileri kartının kalemi
ortak `PanelDrawer`'ı açar (`yerlesim="sag"`, `kompakt`,
`basaridaAcikKal`): masaüstünde sağdan, telefonda tam ekran açılır.
Başlık sabittir ("İş bilgileri", altında iş adı ve numarası); sağ üstte
kare kapat düğmesi vardır ve yalnızca gövde kayar. İçerik
`is-bilgileri-cekmecesi.tsx` dosyasında, tek sütunda beş bölüm:

- **Müşteri:** ad soyad, telefon, e-posta. Eksik bilgi "Belirtilmemiş"
  yazar.
- **İş:** başlangıç, öncelik (`DurumEtiketi`) ve çalışma türü.
  Oluşturulma ve son güncellenme tarihi altta ikincil metin olarak durur.
- **Müşteri künyesi:** üniversite, fakülte ve bölüm (`kunye-bolumu.tsx`).
  Düzenle, alanları aynı çekmecede açar. Kaydet ve Vazgeç yalnızca bu
  bölüme uygulanır, çekmece açık kalır.
- **Takip ekranı:** takip kodu, "Kodu kopyala" ve "Takip ekranını aç".
- **Operasyona devir (08.12.2026):** devreden, devir zamanı, devirdeki
  öncelik, kurumun devir sorularının yanıtları (devir anındaki soru
  metniyle) ve devir notu. İşi görebilen herkes görür; satış kaydına
  erişimi olmayan operasyon sorumlusu da.
- **Bağlantılı kayıtlar:** talep, teklif ve sözleşme ayrı satırlarda;
  her satırda ad veya numara ve durum etiketi. Bölüm yalnızca talebin
  satış temsilcisine ve yetkili yöneticiye (`crm.sozlesme.yonet`)
  çizilir (`satisKayitlariGorunur`). Aynı kural "Sözleşmeye git",
  başlıktaki sözleşme numarası ve teklif okuması için sunucuda
  uygulanır; yetkisizin sayfa yanıtına bu bilgiler hiç girmez. Eskiden
  ölçüt atama yetkisiydi ve operasyon personeli numaraları ve durumları
  bağlantısız görüyordu.

Künye kaydı `updateKunyeAkademik` ile yapılır. Yazma işlevi künyenin
tamamını ve iletişimi tek çağrıda yazar, gelmeyen alanı siler. Bu yüzden
öteki alanlar, kaydetme anında okunan güncel kayıttan korunur
(`akademikKunyeyiBirlestir`, birim testli).

Kapanınca odak kaleme döner; kart kaydırması ve telefonda seçili kart
korunur. Bölüm başlıklarında `text-transform: uppercase` kullanılmaz:
Chromium Türkçe dilde "İş" sözcüğünü "iş" olarak çiziyordu. Eskiden
pencere ortada açılıyor ("Müşteri ayrıntıları", `PanelModal`), künye de
ikinci bir pencerede iletişim bilgileriyle birlikte düzenleniyordu.
Kabul betiği: `kanit/arvoos-346/is-bilgileri/pw/is-bilgileri-kabul.mjs`.

**Telefon (≤760 px, 08.12.2026).** Dört kart tek sütunda alt alta, her
kart kendi içeriği kadar uzun; sayfanın yüksekliği serbest ve kaydırmayı
sayfa yapar (iç içe kaydırma yok). 07–08.12.2026 arasında üstte bir kart
seçici vardı (`kart-duzeni.tsx`, kaldırıldı) ve ekranda tek kart
görünüyordu. Telefon çubuğunda Fotoğraf ve Ara düğmeleri duruyor;
`?pencere=dosya` Fotoğraf penceresini açar.

**Termin ve kayıt geçmişi çekmeceleri (08.12.2026).** "Yeni termin tarihi
belirle" sağdan kayan ortak çekmeceyi açar (480 px): mevcut tarih seçili
ortak tarih seçici, altta Vazgeç / Kaydet; başarıda kapanır ve başlıktaki
termin ile kalan gün yenilenir. Yalnızca işin terminini yazar; değişiklik
kayıt geçmişine eski → yeni düşer. ⋯ → Kayıt geçmişi de sağ çekmecedir
(560 px, `kayit-gecmisi.tsx`): en yeniden eskiye, Türkiye gününe göre
gruplu tek akış (gün başlığı gövde kayarken yapışık), satırda işlem, kişi
ve saat, alan değişikliğinde eski → yeni. Tutar alanları satış kaydını
göremeyene yazılmaz. ⋯ menüsündeki "Fotoğraflar ve dosyalar" kaldırıldı.
Eskiden ikisi de ortada açılan birer pencereydi; geçmişte iki ayrı liste
vardı ve aynı görev tamamlama iki kez görünüyordu.

**Evrak teslimi kaldırıldı.** Aşağıdakilerin hepsi uygulamadan çıkarıldı:
- İş detayındaki Evrak teslimi kartı ve teslim çekmeceleri
- Müşteri takip ekranındaki (`/takip`, `/durum/<slug>`) "Dosyalarınız" bölümü
- Müşteri dosyası yükleme ve indirme uçları (`/api/portal-files/*` ve iş
  altındaki `portal-files` rotaları)
- Bu özelliğin bildirimleri, sayaçları ve ayarları
- Saha dosyalarındaki "Müşteriye gönder" seçeneği

Saha dosyaları artık yalnızca ekibe açık (`TEAM_BUCKET`). Ortak dosya
bileşenleri korundu.

İş silinirken eski müşteri dosyalarının depolama nesneleri yine
temizleniyor; böylece sahipsiz nesne kalmıyor. Veritabanı nesneleri
yerinde bırakıldı ve uygulama artık bunları kullanmıyor; kalıcı temizlik
ayrı onaya bağlı:
- Tablolar: `operation_customer_files`, `operation_customer_file_downloads`
- Fonksiyonlar: `list_customer_portal_files`,
  `authorize_customer_portal_file_download`, `portal_payment_settled`,
  `portal_workflow_payment_status`
- Tetik: `guard_operation_customer_file`
- `customer-portal-files` deposu

Denetim betiği `kanit/arvoos-346/tek-ekran/pw/duzen-olc.mjs` şu ölçülerde
çalışır: 1440×900, 1280×720, 1024×768 ve 390×844.

## Bileşen eşlemesi (ArvoLab → ArvoOS)

ArvoLab'ın ortak bileşenleri `app/_components/ui/index.ts` (Dugme, Alan, Girdi,
Secim, MetinAlani, OnayKutusu, Sekmeler, Durum, Bildirim; CSS `os5-bilesenler.css`).
ArvoOS kiracı panelinde karşılığı olan bir React bileşen kütüphanesi yok; konsolun
`kb-*` ailesi (`konsol-bilesen.css`) yalnızca `.os-konsol`'da.

| Alan | ArvoLab | ArvoOS | Durum / yapılacak |
|---|---|---|---|
| Giriş ekranı | `app/page.tsx`, `os5-kimlik.css` | `app/login/` (`login.css` kiracı, `login-konsol.css` = os5-kimlik kopyası, yalnızca yönetim girişi) | **Kurumun alan adında yapıldı** (18.12.2026): `.kg-*` yerleşimi, kurum rengi `--login-accent` yalnız açık temada düğmede (`kurum-girisi.css`). **18.12.2026 (2. tur):** Şifremi unuttum, bağlantıyı onayla, Yeni parola ve İki adımlı doğrulama da aynı kabukta (`kimlik-kabugu.tsx`); solda ters logo (yoksa normal), formun üstünde açık temada normal / koyu temada ters logo (yoksa normal), logolar görünür alanına göre kırpılıyor (`app/_components/kurum-logosu`). Paylaşılan adresin /login'i hâlâ eski kartta |
| Uyarlanır gezinme | `os-gezinme.tsx`, `os-shell.css` | `os-navigasyon.tsx`, `os-yanmenu.css`, `os-musteri-kabugu.css` | **Yapıldı** (karar 1) |
| Hesap menüsü | `kullanici-menusu.tsx` | `os-user-menu.tsx` | Ortak bileşen yeterli; tema seçimi var |
| Ctrl+K | `os-komut-paleti.tsx` | `os-command-palette.tsx` | Görsel olarak aynı; yeterli |
| Düğmeler | `.os5-dugme*`, `ui/dugme.tsx` | **`app/panel/components/ui/dugme.tsx`** (`Dugme`, `DugmeBaglanti`, `DugmePasif`) | **Yazıldı** (aşağıda); eski `.panel-primary/-secondary` geçirilmemiş ekranlarda |
| Form kontrolleri | `.os5-alan/-girdi/-secim/-metin`, `ui/alan.tsx` … | **`app/panel/components/ui/`** (`Alan`, `Girdi`, `Secim`, `MetinAlani`) | **Yazıldı**; eski `kayit-formu.css` geçirilmemiş formlarda |
| Liste / tablo | `.calismalarim-liste`, `components.css` | `crm-data-table`, `mobil-satir.css` | Önce CSS ortak; pilot Talepler |
| Çekmeceler | `panel-drawer.tsx`, `overlays.css` | `panel-drawer.tsx`, `panel-bottom-sheet.tsx`, `panel-modal.tsx` | İşlev denk; yeterli |
| Bildirimler | `toaster.tsx`, `ui/bildirim.tsx` | `flash-toast.tsx`, `global-action-feedback.tsx` | Toast yeterli; satır içi `Bildirim` yazılacak |
| Yükleniyor / boş / hata | `loading.tsx`, `bos-durum.tsx`, `ui/durum.tsx` | `panel/loading.tsx`, `panel/error.tsx`, dağınık boş durumlar | Ortak `Durum` yazılacak |

## Yayılma sırası

Önce CRM (pilot: Talepler) doğrulanır, sonra modül modül. Tema değişkenleri ve
gezinme bütün müşteri paneline zaten uygulanıyor; bileşen düzeyindeki iş sayfa
sayfa:

| Sıra | Modül | Gezinme | Koyu tema | Bileşenler |
|---|---|---|---|---|
| 1 | CRM → Talepler (pilot) | ✓ | ✓ | birincil düğme ✓, form ✓, liste ✓ |
| 2 | CRM: Genel Bakış, Teklifler, Sözleşmeler | ✓ | ✓ | ortak düğme + alan ✓ |
| 2b | CRM: Takvim | ✓ | ✓ | ortak düğme + alan ✓, Yeni randevu sağ çekmece ✓ |
| 3 | Operasyon | ✓ | değişkenlerle | sırada |
| 4 | Finans | ✓ | değişkenlerle | sırada |
| 5 | İnsan Kaynakları | ✓ | değişkenlerle | sırada |
| 6 | Ana ekran, Ayarlar | ✓ (ana liste) | değişkenlerle | sırada |
| 7 | Kiracı girişi | ✓ (kurumun alan adı; şifre sıfırlama ve ikinci adım dahil) | `.kg-*` | paylaşılan adresin /login'i sırada |

Ürün özellikleri (yazım stüdyosu, DOI, literatür, AI) bu arayüz işinden ayrıdır:
`docs/musteri-paneli-arvolab-ozellikleri.md`.

## CRM Takvim (01.12.2026)

- "Yeni randevu" birincil düğme; ay gezinmesi ikincil sık (‹ ›) ve sessiz sık
  ("Bugün") — `AyGezinme ortak` (iş takvimi henüz eski görünümde); ekip seçimi
  `Secim` (`otomatikGonder`, `etiketGizli`).
- Yeni randevu formu Talep Girişi düzeninde: masaüstünde sağ çekmece (üst
  çubuğun altından), telefonda alttan sayfa; başlık sade; Görüşme / Zaman
  bölümleri ince ayırıcılı; altta Vazgeç · Randevuyu kaydet. Alan adları,
  zorunluluk, sınırlar ve varsayılanlar aynı; kaydedince `return_to` ile seçili
  ay, gün ve ekip süzgecine dönülür. Vazgeç/X/Esc/arka plan: adres değişmez,
  odak "Yeni randevu"ya döner, taslak korunur.
- Takvim formu açıkken ARKA KARARIR (Talep Girişi'nde liste daralıyor): ızgara
  ve gün paneli 520 px'lik formla birlikte okunur kalmıyor.

## Liste sekmeleri

Aktif / Kapanan / Tümü (Talepler, Teklifler, Sözleşmeler) `app/panel/crm/crm-liste.css`;
üç sayfa da kendisi import ediyor. Eskiden kurallar yalnızca Talepler'in
yüklediği `talep-kontrolleri.css`'teydi: Teklifler/Sözleşmeler doğrudan açılınca
hap, Talepler'den geçilince altı çizili görünüyordu.

**Giriş yolundan bağımsız (01.12.2026):** ortak liste stilleri (sekmeler, aşama
şeridi, süzgeç, sıkı satırlar, sütun kırılımları) `crm-liste.css`'te ve üç sayfa
da onu kendisi yüklüyor; Talep Girişi ve form açıkken listenin daralması
`talep-kontrolleri.css`'te, yalnızca Talepler'in `main.talepler-sayfa` sınıfına
bağlı. Eskiden Teklifler/Sözleşmeler doğrudan açılınca ve yenilenince farklı,
Talepler'den geçilince farklı görünüyordu (aşama şeridi).
## Talepler çekmecesi: Müşteri sorgula ↔ Talep Girişi (02.12.2026)

Tek sağ çekmece (telefonda alttan sayfa), iki görünüm (`app/panel/crm/talep-cekmecesi.tsx`):

- **Müşteri sorgula** (başlıktaki düğme): tek arama alanında ad, telefon ya da
  e-posta. Eşleşen müşterinin özeti ve kullanıcının erişebildiği Talep, Teklif,
  Sözleşme sayıları; kartlar ilgili listeyi aynı aramayla açar. Birden fazla
  eşleşmede seçim kullanıcıda; tek eşleşme seçili gelir. Durumlar: boş, kısa,
  yükleniyor (iskelet), hata (Tekrar dene), sonuç yok.
- **Talep Girişi** ("Müşteriyi seç" ya da "Yeni talep"): seçilen müşteri üstte
  kompakt özet; form ad, telefon, e-posta ve künyeyle (yalnızca boş alanlara)
  dolu. **Değiştir** sorgulamaya döner, yazılmış talep bilgileri korunur (form
  hep bağlı; ön doldurma yalnızca müşteri alanlarını yazar, önceki müşteriden
  otomatik gelen künye geri alınır). Bölümler ve alanlar mevcut formun; altta
  Vazgeç · Talebi kaydet.
- **Hatırlatıcı** çekmecede değil, kaydın detayında (aşağıda "Takip").

**Yetki iki katmanlı (02.12.2026, düzeltildi).** KİM sorgulayabilir:
`crm.musteri.sorgula` — Talepler'deki düğme, çekmecedeki "Müşteri sorgula"
bağlantısı ve sunucu işlemi aynı yeteneği istiyor. NE görür: arama
`musteri-sorgu-sunucu.ts`'te kullanıcının oturumuyla üç liste görünümünü
(security_invoker) okur; sonuçlar ve sayılar aynı satırlardan çıkar. Ctrl+K'daki
eski pencere de aynı aramayı kullanıyor ve geçmişi kullanıcının okuyabildiği
fırsatlarla süzülüyor (`loadCustomerHistoryByKey`, `findCustomerHistory`;
eskiden yeteneği olan herkese kurumun tamamı açılıyordu). Yetenek `rlsBagli`:
varsayılanı admin/manager ve kişi düzeyinde member'a açılamıyor; bugünkü RLS'te
bu roller bütün kayıtları okuduğu için "yetkili ama kısıtlı" birleşimi üretimde
oluşmuyor — kayıt sınırı önizlemede manager'ı RLS'te daraltan tek seferlik bir
deneyle ölçüldü (H. Öztürk: yönetici 3 talep + 1 teklif, kısıtlı 1 talep).
WhatsApp'ın müşteri eşleştirmesi (`whatsapp/musteri-bagi.ts`) hâlâ
`crm_customer_search` kullanıyor.

Aynı müşterinin sayısı aramanın türüne göre değişmesin diye iki adım var:
arama, sonra eşleşen müşterilerin telefonu/e-postası üzerinden bütün kayıtları
(`musteri-sorgu.ts`: `genisletmeKosullari`, `eslesenGruplar`).

## Takip: hatırlatıcılar (02.12.2026, CRM 2. etap)

Takvim CRM navigasyonundan ve Ctrl+K'dan çıktı (`os-bolumler.ts`);
`/panel/crm/takvim` Genel Bakış'a yönleniyor, randevular silinmedi. Takip işi kaydın üstünde
(`app/panel/crm/takip/`):

- **Detay:** talep, teklif ve sözleşmenin başlığında "Hatırlatıcı ekle"
  (açık hatırlatıcı varsa sayısıyla). Sağ çekmece: açık hatırlatıcılar
  (Ertele · Tamamla) ve yeni hatırlatıcı formu (başlık, tarih, saat, not;
  varsayılan yarın 09:00).
- **Listeler:** "Son temas" sütunu "Takip" oldu: üstte sonraki takip
  (gecikmiş kırmızı, bugün sarı), altta son temas. 1600 px altında yalnızca
  sonraki takip; sütun kapanmıyor. Telefonda satırın işareti.
- **Genel Bakış:** en üstte "Bugün ve geciken takipler" — bugünün sonuna
  kadar açık her takip, en eskisi üstte; Takvim'den kalan randevular
  "Randevu" olarak. Kapsam Takvim'le aynı (`crm.takvim.tum`).
- **Erteleme:** yarın / 3 gün / 1 hafta, bugünden sayılır, saat korunur
  (`lib/crm-takip.ts`, Türkiye günü).

Veri: hatırlatıcı `crm_appointments` satırı; migration `20261202113602`
isteğe bağlı kayıt bağı ekliyor (opportunity_id, kayit_turu, kayit_id), bağı
tetikleyiciyle denetliyor ve kayda bağlı satırı yalnızca o talebi okuyabilene
yazdırıyor (restrictive RLS). **Canlıya uygulanmadı** — ayrı onay.


## CRM tabloları: dişli menüsü ve sütun tercihleri (02.12.2026)

Onaylı CRM mockup'ı. `/panel/crm/takvim` artık Genel Bakış'a yönleniyor
(next.config, 307); randevu verisi duruyor.

- **Satır ve dişli:** satıra tıklamak kaydı açar (`satir-tiklama.tsx`);
  satır sonundaki dişli YALNIZCA o kaydın işlem menüsünü açar
  (`kayit-menusu/`). Menü üst katmanda (popover) ve panelin köküne çiziliyor;
  klavyede oklar, Home/End, Esc. İşlemler detay sayfasındakilerle aynı ve
  aynı koşulla — kural tek yerde: `lib/crm-kayit-eylemleri.ts` (testli).
  Kapatan/silen işlemler en altta, kırmızı, ayırıcıyla; silme onayında
  müşterinin adı ve kayıt no. Talep kalıcı silinmiyor: en alttaki işlem
  "Talebi arşivle" (mevcut kural).
- **Temsilci ata / değiştir:** aranabilir aktif temsilci listesi (talep
  alabilen, aktif personel — `validateSalesEmployee` ile aynı küme), üstte
  müşteri, konu ve mevcut temsilci. Mevcut `assignOpportunity`
  (`crm.kayit.ata`); bildirim tetikleyicisi yalnızca yeni temsilciye yazar,
  açık hatırlatıcının sorumlusu değişmez. Not: eski temsilci, artık
  göremediği talebe bağlı hatırlatıcısını kapatamaz (restrictive RLS);
  yönetici kapatır.
- **Liste çekmeceleri:** liste başına her işlem için tek çekmece
  (`PanelDrawer tetikleyicisiz` + `acmaOlayi`). Teklif oluştur / Direkt
  sözleşme oluştur Yeni talep düzeninde: üstte müşteri ve kaynak talep,
  altta sabit Vazgeç + oluştur. Listeden yapılan arşiv/silme listede kalır
  (`kaynak=liste`), adres değişmediği için arama ve süzgeç korunur.
- **Sütunlar:** ayrı düğme yok. Başlığa sağ tık, başlık odaktayken
  Enter/menü tuşu/Shift+F10, dokunmatikte uzun basma: göster/gizle,
  Varsayılana dön. Genişlik başlık kenarından (Alt+←/→ klavyede; çift tık
  sıfırlar). Kayıt sessiz: `panel_tablo_tercihleri` (çalışan + kurum +
  tablo, RLS kendi satırı; migration `20261202144931`, **canlıya
  uygulanmadı**). Kullanıcı yalnızca kataloğundaki (görmeye yetkili
  olduğu) sütunları seçer; No ve Müşteri gizlenemez.
- **Müşteri adı tam:** liste ve telefon kartında kesilmiyor, kelime
  aralarından satır kırıyor.

## CRM detay sayfaları ve bölüm düzenleme (02.12.2026)

Onaylı Talep / Teklif / Sözleşme Detayı. Üç sayfa aynı iskeleti kullanır
(`app/panel/crm/kayit-detay/detay/`):

- **Başlık:** kayıt adı; altında numara · durum rozeti; sağda ana işlem ve
  dişli. Dişlinin işlemleri ve yetki kuralları listedekiyle AYNI kaynaktan
  (`lib/crm-kayit-eylemleri.ts`, `KayitMenusu detayda`): detayda yalnızca
  "…ı aç" düşer, "Düzenle" sayfadaki çekmeceyi açar.
- **Aşama çizgisi**, altında **Özet · Etkinlik · Bağlı kayıtlar** sekmeleri
  (ArvoLab `Sekmeler`, `components/ui/sekmeler.tsx`). Seçili sekme adreste
  (`?sekme=`, `replaceState`) — kayıt ve yenilemeden sonra açık kalır.
- **Sağ panel:** müşterinin tam adı, sorumlu, iletişim, sonraki takip
  (Ertele · Tamamla; kaydın görülebilen en yakın açık hatırlatıcısı), sayfaya
  göre yazışmalar ya da imza bağlantısı. Telefonda tek sütun.
- Konum izi: `CRM › Talepler › Talep Detayı` (`detayEtiketi`, os-bolumler.ts).

**Tek standart düzenleme düğmesi** (`.os5-kalem`, os5-bilesenler.css):
bölüm başlığının sağında 32 × 32 px kare, 6 px köşe, 1 px kontrol
kenarlığı, 16 px çizgisel kalem (1.75 çizgi); dokunma alanı 44 px. Metinli
"Düzenle" düğmesi, ⋯ menüsünde bölüm düzenleme ya da satır içi düzenleme
yazılmaz.

**Bölüm çekmecesi** (`BolumCekmecesi`): Talep Girişi ile aynı sağ çekmece
(telefonda alttan sayfa). Başlık bölümün adı; yalnızca o bölümün mevcut ve
düzenlenebilir alanları, değerler dolu; altta sabit **Vazgeç ·
Değişiklikleri kaydet**.
- Vazgeç YAZMAZ: formu ilk değerine döndürür ve kapatır.
- Gönderim `onSubmit` + geçişle (form `action`'ı değil): React form
  eylemi bitince formu sıfırlıyor, hata durumunda yazılan silinirdi.
- Başarılı kayıtta çekmece kapanır, adres değişmez (sekme ve kaydırma
  korunur), odak kaleme döner, yalnız kaydedilen bölüm kısa vurgulanır.
- Düzenlenemeyen bölümde kalem çizilmez.

**Sunucu** (bölüm başına): izinli alanlar `lib/crm-bolumler/<tür>.ts`'te;
listede olmayan bir alan gelirse istek REDDEDİLİR (`bolumGirdisi`,
sessiz atlama yok). Kullanıcı yetkisi ve kaydın GÜNCEL durumu (kilitli
teklif/sözleşme, tutar görünürlüğü) sunucuda yeniden okunur; bölüm dışı
alanlar formdan değil veritabanından gelir, sonra mevcut güncelleme yolu
çağrılır (tetikleyiciler, para kuralları, kayıt geçmişi aynı kalır).
Sayfa kalemi gösterirken ve sunucu isteği kabul ederken aynı
`…BolumuDuzenlenebilir` işlevine bakar.

| Sayfa | Bölümler |
|---|---|
| Talep | Kapsam ve beklenen teslimler · Talep bilgileri · Akademik künye |
| Teklif | Teklif kapsamı · Hizmet ve ücret · Ödeme planı · Geçerlilik |
| Sözleşme | İmza son tarihi (yalnızca tarih) · Sözleşme kapsamı · Ödeme planı · İş planı ve termin |

**Ödeme planı (03.12.2026):** teklif ve sözleşmede aynı düzenleyici
(`app/panel/crm/odeme-plani-duzenleyici.tsx`, kurallar `lib/odeme-plani.ts`).
Sütunlar Taksit → Açıklama → Tarih → Tutar.

| Plan | Varsayılan açıklamalar | Tutar |
|---|---|---|
| Peşin Ödeme | Peşin Ödeme | Ödenecek toplam tek satır |
| 2 Taksit Ödeme | Ön Ödeme · Teslim Öncesi | İkiye eşit |
| 3 Taksit Ödeme | Ön Ödeme · Ara Ödeme · Teslim Öncesi | Üçe eşit |
| Özel Taksit Planı | Çalışanın belirlediği satırlar | Taksit sayısına eşit |

Kuruş farkı son takside. Satır ekle/sil öteki satırların elle girilmiş
tutarını korur; satır sayısı hazır plandan ayrılınca plan Özel olur.
Kayıt için taksitler toplamı ödenecek toplama (KDV dahil) birebir eşit ve
her taksidin tarihi dolu olmalı; sunucu aynı kuralları uygular. Eski
kayıtlarda koşul ("Sözleşme Onayıyla") tarih yerine geçer, açıklaması boş
taksit "—" görünür.

**Tablo sütunları:** başlığı sürükleyip bırakarak taşıma (bırakma yeri
ince dikey çizgi; dişli hep en sağda), tıklama sıralar, sağ tık menü,
kenar genişlik. Menüde Sola/Sağa taşı (klavye, dokunmatik). Sıra
gizlilerle birlikte tam sıra olarak kaydedilir; Varsayılana dön sırayı da
sıfırlar.

Talepte iletişim, iç not ve temsilci bölümlerde yok: iletişim ve not
dişli → Düzenle, temsilci dişli → Temsilci ata (`crm.kayit.ata`).
Talep silinmez, arşivlenir; temsilci değişince hatırlatıcının sorumlusu
kendiliğinden değişmez.

**Kurucu konsolu kapsam dışı:** yeni Talep Girişi yalnızca müşteri
panelinde; konsol önceki görünümü dondurulmuş kopyayla koruyor
(`talep-cekmecesi-konsol.tsx`, `talep-girisi-konsol.css`).

## CRM listeleri: satır, menü, sütunlar ve yorumlar (02.12.2026, ek)

- **Satır:** satıra ya da müşterinin adına sol tık kaydın detayını açar;
  müşteri sayfasına detaydaki müşteri bağlantısından gidilir. Satır içi
  düğmeler kendi işini yapar.
- **Menü:** satıra sağ tık ve satır sonundaki dişli AYNI kaydın AYNI
  menüsünü açar (sağ tıkta imlecin yanında; Ctrl/Shift ile tarayıcının
  menüsü). Dişli klavyeyle (Tab, Enter, oklar, Esc) ve dokunmatikte
  erişilebilir. Başlıkta sağ tık sütun tercihleridir. Üç menüde
  **Yorum yap**: kaydın Yorumlar sekmesi açılır, odak yazma alanında.
  Liste ve detay menüsü aynı kurallardan (`lib/crm-kayit-eylemleri.ts`).
- **Sütunlar:** varsayılan sütunlar ve sıraları değişmedi. Başlık
  menüsünde yetkili olunan bütün sütunlar (eklenebilirler dahil), Sola /
  Sağa taşı, Varsayılana dön; genişlik başlık kenarından. Tercih çalışan +
  kurum + tablo (`panel_tablo_tercihleri`: gizli, acik, sira, genislik).
  Eklenebilir sütunlar: yorum sayısı, son yorumu yazan, kayıt (Talepler'de
  sisteme geliş) tarihi, takip sorumlusu; Talepler'de kaynak ve son temas;
  Teklifler'de gönderim tarihi ve müşteri yanıtı; Sözleşmeler'de imza
  durumu, imza son tarihi, imza tarihi. Aynı bilgiyi taşıyan sütun
  eklenmez (Teklif/Sözleşme'de hizmet ve geçerlilik zaten varsayılan;
  Talepler'de hizmet konunun altında). Okunmamış yorum bilgisi sunucuda
  tutulmadığı için o sütun yok.
- **Sıralama:** veritabanında sütunu olan başlık bir bağlantı; sol tık
  artan ↔ azalan, yön başlıkta (ok + aria-sort). Sıra sayfalamadan önce,
  süzgece uyan bütün kayıtlara uygulanır; arama, temsilci ve durum
  korunur, sayfa başa döner. Kolon adı katalogdan, adresten değil.
  Sayfa başına hesaplanan sütunlar (yorum sayısı, son yazan, sonraki
  takip, takip sorumlusu, son temas) sıralanmaz.
- **Detayda Yorumlar:** sekmeler Özet · Yorumlar · Etkinlik · Bağlı
  kayıtlar; kurum içi yorumlar ana alanın genişliğinde. Üstte "Yorum yaz",
  "Yalnızca ekibiniz görür", "Yorumu gönder"; yorumlarda yazarın tam adı,
  tarih ve saat. Başarısız gönderimde taslak korunur. Postalar ve WhatsApp
  üç detaydan çıktı; iletişim bilgisi sağ panelde, yazışmalar müşteri
  sayfası ve Posta / WhatsApp uygulamalarında.

## Operasyona devir (08.12.2026)

İmza artık iş açmıyor. Sözleşme imzalanınca CRM'de "İmzalandı" olur,
listede ve detayda **"Operasyona devir bekliyor"** yazar; iş, yetkili kişi
devri onaylayana kadar Operasyon'un İşler listesine düşmez.

- **Kim devreder:** talebin satış temsilcisi ya da `crm.sozlesme.yonet`
  yetkisi olan yönetici. Sözleşme detayında "Operasyona aktar" sağ
  çekmeceyi açar (`contracts/[id]/operasyona-aktar.tsx`): operasyon
  sorumlusu, öncelik, kurumun devir soruları, devir notu; altta Vazgeç /
  "Onayla ve operasyona aktar".
- **Devir formu kurumun kaydı:** Ayarlar → Operasyon → Devir formu
  (`settings/devir-formu.tsx`, `operations.sablon.yonet`; RLS owner/admin).
  Alan türleri onay kutusu, tarih-saat, kısa metin; zorunlu ya da isteğe
  bağlı; sıralı; en çok 30. Türü eklendikten sonra değişmez.
- **Tek işlem, tek iş:** `public.operasyona_devret` (20261208123741) yetkiyi
  ve zorunlu alanları sunucuda yeniden doğrular, sözleşme satırını kilitler;
  işi, varsayılan adımları, sözleşme bağını ve devir kaydını
  (`operasyon_devirleri`) birlikte yazar. Aynı sözleşme için ikinci çağrı
  aynı işi döndürür (çift tık, yeniden deneme). Düğme de işlem sürerken
  kilitli.
- **Geçmiş yanıtların anlamı korunur:** devir kaydı yanıtları soru metni,
  türü ve zorunluluğuyla saklar; form sonradan değişse ya da alan silinse de
  İş bilgileri'nde o gün sorulan soru yazar.
- **Eski yollar:** imza işlevi (`sign_crm_contract`) ve "kazanıldı"
  tetikleyicisi artık iş açmıyor; `workflow_id` istemciden yalnızca
  boşaltılabilir (`arvo_guard_contract_signature`). Önceden işi açılmış
  sözleşmeler olduğu gibi çalışır.

Kabul betiği: `kanit/arvoos-346/is-detay-devir/pw/is-detay-devir-kabul.mjs`.

### Hizmet, özel alanlar ve tek akış kuralı (13.12.2026, 20261213102346)

- **Talepte sorulur, devirle işe geçer:** Talep Girişi'nde hizmet seçilince
  hizmetin özel alanları (Ayarlar → Hizmet Kataloğu) sorulur ve
  `crm_opportunities.hizmet_alanlari`na yazılır. Devirle açılan iş hizmeti
  ve yanıtları talepten devralır (`private.arvo_workflow_turu_devral`).
  Talebin hizmeti sonradan değişirse eski hizmetin yanıtları boşalır.
- **Tek akış seçme kuralı** (Yeni iş, Talep Girişi ve devir aynı;
  veritabanında `public.is_akisi_secimi`, ekranda ikizi `lib/is-akisi` →
  `akisSec`, ortak örnek tablosu `tests/fixtures/akis-secimi.json`):
  hizmete bağlı akış varsa iş o akışla açılır ve tür seçimi kilitlenir;
  akışın **yayımlanmış** sürümü yoksa iş açılmaz — formda uyarı ve kapalı
  düğme, veritabanında ret; taslaktan görev üretilmez. Akış bağlanmamış
  hizmette eski davranış (seçilen ya da öntanımlı tür).
- Operasyona aktar çekmecesi hizmeti, akışı ("Web Sitesi · 2. sürüm (son
  yayımlanan)") ve yanıtları önceden gösterir.

Kabul betiği: `kanit/arvoos-346/hizmet-akis/hizmet-devri-kabul.mjs`.

## Satış temsilcisinin iş takibi (08.12.2026)

Satış temsilcisi, satış temsilcisi olarak bağlı olduğu sözleşmeden açılan
operasyon işini **salt okunur** takip eder. Ölçüt işi devreden kişi değil,
sözleşmenin fırsatındaki temsilci: işi bir yönetici devretse de temsilci
görür; fırsatın temsilcisi değişince takip yeni temsilciye geçer.

- **Girişler:** sözleşme detayında "Operasyon işini takip et" (işi
  yürütene "İşe git"; işe erişimi olmayana bağlantı yok) ve Operasyon →
  İşler listesi (satırda "Takip" etiketi, telefonda işaret). İkisi de
  mevcut İş Detayı sayfasını açar; başlıkta "Takip · salt okunur".
- **Görünenler:** durum, aşama ve ilerleme, termin, öncelik, operasyon
  sorumluları, görevlerin durumu ve tarihleri, devir özeti, bağlı talep,
  teklif ve sözleşme.
- **Olmayanlar:** termin, tür, durum, Top kimde, görev tamamlama/termin/
  atama, sorumlu atama, arşiv, silme. Sunucu da reddeder: takip politikaları
  yalnızca SELECT (20261208151500), görev eylemleri ve müşteriye yanıt
  `isErisimKipi` ister.
- **Ayrı kurallar korunur:** müşteri mesajlarını kurum üyesi okur (yanıt ve
  okundu işareti işi yürütenin), kurum içi yorumlar fırsat erişimine bağlı,
  işin kayıt geçmişi ve ekip dosyaları işi yürütenlerin; takip bunları
  açmaz (`activity_logs_select_operations` artık `arvo_can_access_workflow`
  soruyor).

Kabul betiği: `kanit/arvoos-346/is-takibi/pw/is-takibi-kabul.mjs`.

## Operasyon Genel Bakış (08.12.2026)

Onaylı mockup'a göre: başlık + "İşleri aç"; dört eşit özet kartı (Geciken işler
kırmızı tonlu, Bu hafta teslim, Sorumlu bekleyen, Okunmamış mesajı olan işler); iki satır
kart: Termin takibi (Geciken/Yaklaşan sekmesi; İş · Sorumlu · Termin; satır İş
Detayı'nı açar) + Yeni devredilen işler (İş/Organizasyon · Sorumlu; yetkiliye
"Sorumlu ata"), Müşteri mesajları (önizleme o işin mesaj çekmecesini genel
bakışta açar; "Mesajları aç") + Tamamlanan aşamalar (14 günlük çubuk grafik,
toplam ve önceki döneme göre not). Masaüstünde iki sütun, 900 px altında tek.

Kararlar:
- Kart = açtığı liste: Geciken `?termin=geciken`, Bu hafta `?termin=bu-hafta`,
  Sorumlu bekleyen `?sorumlu=atanmamis` (asıl ve ek sorumlusu olmayan aktif iş),
  Okunmamış mesajı olan işler `?mesaj=yeni`. Sayı listenin ölçütüyle
  **okunmamış müşteri mesajı olan aktif iş** sayısıdır (mesaj adedi değil).
  Eskiden (3ba65185) başlık "Okunmamış mesaj"tı ve mesaj adedi gibi
  okunuyordu; başlık artık sayının ne olduğunu söylüyor, ipucu kaldırıldı.
- Yaklaşan sekmesi bugünden 7 gün sonrasına, gecikmişler hariç; "Tümünü gör"
  aynı aralığı açar: `?termin=7-gun` (bugün ≤ termin ≤ bugün+7, termine göre
  artan). Eskiden `?termin=yaklasan` açıyordu ve liste gecikmişleri de
  içeriyordu (sekmeyle tutmuyordu). `?termin=yaklasan` İşler ekranının ve
  kayıtlı bağlantıların davranışı olarak değişmedi (≤ bugün+7, gecikmişler dahil).
- Yeni devredilen işler = **Operasyona devir kaydı olan** (operasyon_devirleri)
  planlanan işler, sorumlu bekleyenler önde; "Tümünü gör"
  `?durum=planned&kaynak=devir`. Eskiden bütün planlanan işler geliyordu: elle
  açılan iş de "devredilen" görünüyordu. Devir okuması düşerse yalnızca bu
  kart hata gösterir; İşler `?kaynak=devir` hata ekranına gider (süzgeçsiz
  liste göstermez). Önizleme tohumunda atanmış bir devir var (SZL-1053 →
  İŞ-1006); "Sorumlu ata" yalnızca `operations.gorev.ata` yetkisi ve işte "tam" kip varken, ortak
  atama çekmecesini açar (İşler listesindekiyle aynı form ve sunucu işlemi).
- Mesaj önizlemesi: aktif işlerin okunmamış müşteri mesajları, iş başına tek
  satır (en fazla 4). Çekmece İşler listesinin çekmecesi (`?is=&pencere=mesajlar`).
- Satış temsilcisi kendi görebildiği işlerin sayılarını ve listelerini görür
  (RLS), "Sorumlu ata" ve atama çekmecesi ona çizilmez; sunucu da reddeder.


## Panel içi kayıt açılışı (09.12.2026)

Mevcut bir kaydın detayını, önizlemesini ya da ilişkili kaydını açan her
eylem (satır, satır menüsü, sağ tık, çekmece içi bağlantı, komut paleti)
kullanıcının bulunduğu sayfada sağ geniş çekmecede açılır. Kapsam: talep,
teklif, sözleşme, iş, CRM müşteri kartı, Finans müşterisi (cari ekstre
dahil), alacak, fatura. Kural tek yerde ve saf:
`lib/arayuz/kayit-acilisi.ts` (testi `tests/unit/kayit-acilisi.test.ts`).

- **Adres:** `?kayit_ac=<kaydın kendi yolu+sorgusu>` alttaki sayfanın
  adresine eklenir. Next sayfa anahtarına sorgu değişkenlerini katmadığı
  için alttaki liste yeniden kurulmaz: sekme, süzgeç, arama, sıralama,
  kaydırma ve formda yazılmış değerler yerinde kalır. Ad `kayit_ac`,
  çünkü `kayit` müşteri kartında başka anlamda kullanılıyor.
- **Çizim:** paralel yuva `app/panel/@kayit`. CRM ve Operasyon için
  detay SAYFASININ kendisi, Finans için Müşteriler/Tahsilatlar/Faturalar
  sayfasının çekmecesi ve bağlam işlevi çizilir; okuma, işlem ve tutar
  kuralları ikinci kez yazılmaz. Intercepting route kullanılmadı:
  `(.)operations/[id]` `/panel/operations/isler`'i de yakalıyordu.
- **Yetki:** segment düzenleri yuvada çalışmadığından modül kapısı
  (`assertModuleAccess`) ve finansta `finance.gor` yuvada yeniden
  sorulur; geçemeyen çekmecede açıklamayı görür, kayıt okunmaz. Bulunamayan
  ya da yetkisiz kayıt (notFound) çekmecede açıklamaya döner: Eskiden
  yuvadaki notFound panelin 404'üne çıkıp alttaki listeyi de götürüyordu.
- **Yakalama:** `KayitYakalayici` (kayit-gezinme.tsx) `.panel-root`
  içindeki kayıt bağlantılarını yakalar. Ana menü, "Tümünü gör" ve
  zaten o kaydın sayfasındaysa bağlantı normal gezinir; `data-tam-sayfa`
  (çekmecedeki "Tam sayfada aç") ve yeni sekme/değiştirici tuşlar da
  dokunulmadan geçer. Doğrudan kayıt adresi tam sayfa açılmaya devam eder.
- **Geri dönüş:** kapanış önceki adrese döner (geri), odak açan
  denetime iner. Çekmece üstüne çekmece açılabilir: Esc yalnızca
  üsttekini kapatır, alttaki `inert` olur ve değerlerini korur
  (`islemiKoru`). Çekmece içindeki sekme ve `?yorum=1` gibi değişkenler
  alttaki sayfanın değil `kayit_ac`'ın içine yazılır (`icAdresYaz`).
- **Satış faturaları:** detay ve "Satış faturası ekle" geniş sağ
  çekmecede (`finance/fn/fatura-cekmecesi.tsx`): başlıkta fatura no ve
  müşteri, belge tarihi · vade · bağlı kaynak · PDF tek bilgi şeridinde,
  Ara toplam · KDV · Toplam tek satırda, tutarlar faturanın para
  biriminde. Formda tarih ve tutar alanları ikili, eylemler alt çubukta.
  Yeni faturanın para birimi ve cariye etkisi değişmedi (veritabanı
  varsayılanı TRY).

### Sözleşme çekmecesi (09.12.2026)

Sözleşme detayı çekmecede Alacak detayının geniş çekmece standardındadır.
Slot (`app/panel/@kayit`) sayfaya `_kayit_cekmece=1` (`CEKMECE_ISARETI`)
geçirir; sayfa `DetayKabugu cekmecede` ile çizilir:

- Başlık çekmecenin başlığıdır: kicker "SÖZLEŞME", ad, altında kod ·
  durum; sağda duruma uygun birincil eylem, Önizle ve dişli. Çekmecenin
  kendi şeridi gizlidir (`PanelDrawer basliksiz`, yalnızca kapat düğmesi).
  Başlık kaydırmada yapışık kalır.
- "Tam sayfada aç" dişli menüsündedir (`tamSayfa` eylemi). Dişlinin geri
  kalanı tam sayfadakiyle aynı kurallardan gelir.
- Sağ sütun yoktur. Müşteri, sorumlu, telefon ve e-posta Özet'in başındaki
  bilgi şeridindedir. İmza durumu ile kapsam yan yana, ödeme planı ile iş
  planı tam genişliktedir. Hatırlatıcı, imza bağlantısı ve müşteri takip
  kodu Özet'in altında, kendi başlıklarıyla durur.
- Ödeme planı tablosunun sütunları sabittir: Taksit, Açıklama, Vade, Tutar
  (sağa hizalı), Durum.
- Doğrudan sözleşme adresi tam sayfayı açmaya devam eder.

Çekmece içindeki bir dişlinin menüsü `.panel-root`'a portalla çizilir.
PanelDrawer'ın odak tuzağı bu menüyü inert yapmaz (`kendiniYonetenler`).
Eskiden yapıyordu: menü açılıyor ama öğeleri tıklanmıyordu, Esc de menü
yerine çekmeceyi kapatıyordu.

### Yönetici Kokpiti (RPR-00, 10.12.2026)

Kokpit ilk bakışta dört soruya cevap verir: ne kadar sattık, ne kadar
kazandık, ne kadar tahsil ettik, nakit ne durumda. Düzen:
tek başlık (sağda Rapor seç + Yazdır / PDF) → tek satır dönem seçici
(Özel aralık ortak `TarihSecici` ile aynı satırda açılır; dönem
ekranda BİR KEZ, hapta tarih aralığıyla) → dört eşit gösterge
(İmzalanan sözleşme tutarı · Brüt iş kârı + brüt marj · Tahsilat ·
Net nakit hareketi) → iki panel (Satış hunisi: bu dönemde gelen
adayların aşamaları, adet ve geçiş oranı; Nakit hareketi: tahsilat →
ödenen iş maliyeti → ödenen genel gider → net nakit şelalesi) →
Dikkat gerektiren kayıtlar (gecikmiş alacak, vadesi geçmiş gider,
imza bekleyen sözleşme; bugünün durumu, kayıt rapor üzerinde ortak
çekmecede açılır) → döviz kırılımı (para birimi başına tek satır).
1440×900'de başlıktan iki panelin altına kadar kaydırma yok.
"Satış" iki kapsamda sayılır ve etiket bunu söyler: huni yalnızca bu
dönemin adaylarından satışa dönenleri, alt not dönemde kazanılan tüm
satışları gösterir. Hesap `lib/rapor-kokpit.ts`'te, değişmedi. Künye
(kurum, kod, dönem, alındığı an) yalnızca baskıda; baskıda panel kabuğu
ve önizleme rozeti yok, kâğıt koyu temada da beyaz.
