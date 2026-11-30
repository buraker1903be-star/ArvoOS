# Yönetim Merkezi · 1. dilim: navigasyon ve profil bloğu

Referans paketinin ikinci bölümü ("Bağlamlı navigasyon ve müşteri
dizini") iki parçaya ayrıldı; bu belge birinci parçanın kaydı.
Boşluk listesi: `docs/yonetim-merkezi-referans.md`.

## Önceki eylem → yeni konum

| Önceki eylem | Yeni konum |
| --- | --- |
| Hesap menüsü sağ üstteki çipte; kimin oturumda olduğu ancak menü açılınca görünüyor | Sol menünün altında profil bloğu: avatar + ad + ROL sürekli yazıyor (`os-yan-profil.tsx`) |
| Menüde rol SABİT "Kurucu" | Oturumdan çözülen rol (`roleName`); kısıtlı kurucu kendi rolünü görüyor |
| Tema üst çubukta ayrı bir düğme, iki durumlu (açık/koyu) | Profil menüsünde üç durumlu seçim (Açık / Koyu / Sistem); telefonda aynı seçim hesap menüsünde |
| Telefonda (≤520 px) tema değiştirmenin HİÇBİR yolu yok | Hesap menüsündeki görünüm seçimi (kiracı paneli dahil) |
| Müşteriler → "Müşteriler · Kullanıcılar · Duyuru gönder · Aylık rapor" | Müşteriler → **Müşteri dizini** · **Denemeler** · Kullanıcılar · Duyuru gönder · Aylık rapor |
| Ürünler → ikinci kat yok (27.11.2026'da kaldırılmıştı) | Ürünler → **Ürün kataloğu** · ArvoOS · ArvoLab · ArvoARC · ArvoCal · **ArvoLab Kredileri** |
| Deneme kaydı üç tabloda; tek ekranda görünmüyor | `/panel/platform/denemeler` — çekirdek lisans + ürün lisansı + bireysel abone tek listede |
| Kredi üç yerde (paket hakkı, sipariş, ArvoLab bakiyesi) | `/panel/platform/krediler` — üçü yan yana, canlı bakiye görünen sayfa için |

Adresler **değişmedi**: menüdeki etiketler değişti, `/panel/platform/musteriler`
ve `/panel/platform/urunler/<kod>` aynı ekranı açmaya devam ediyor. Yetki
kapıları yerinde: iki yeni ekran da `konsolAlaniniAc` çağırıyor
(Denemeler → `musteriler`, Krediler → `urunler`).

## Ölçümler (izole PGlite önizlemesi, aynı veri)

| Ölçüm | Sonuç |
| --- | --- |
| Rota taraması: 33 rota × 3 boy (1440×900, 390×844, 390×667) × 2 tema | kusur yok (`docs/kanit/yonetim-merkezi/rota-taramasi.json`) |
| Profil bloğu kabulü: 4 boy × 2 tema | kusur yok (`scripts/profil-blogu-kabulu.mjs`) |
| İlk kayda erişim · Denemeler | 0 px kaydırma (üç boyda) |
| İlk kayda erişim · ArvoLab Kredileri | 0 px kaydırma (üç boyda) |
| Profil paneli ekrana sığıyor mu (yatay + dikey) | üç boyda evet; 1024 rayında yalnızca avatar |
| Tema seçimi yenilemeden sonra duruyor mu | evet (`data-theme` ve `data-theme-tercih`) |
| Klavye: summary odak alıyor, panelin durakları görsel sırada | evet |

## Ölçerken bulunan ve düzeltilenler

1. **İstatistik kartında iki para birimi bitişik yazılıyordu** —
   "₺4.500,00119,00 USD". `serit-birim` yalnızca özet şeridinde
   biçimlendirilmişti; PR #342 sayıları karta taşıyınca kural boşa
   düştü. Bileşenin (`para-satirlari.tsx`) var oluş sebebi tam olarak
   buydu. Kart için de alt alta dizilim yazıldı.
2. **Rayda (1024 px) ad ve rol yazısı gizlenmiyordu** — profil bloğunun
   `display:flex`i, aynı özgüllükteki ray kuralını dosyada sonra geldiği
   için yeniyordu. Görünürlük kararı tek yerde bırakıldı.
3. **Avatarda "K/" yazıyordu** — personel kaydı olmayan kurucunun adı
   role düşüyor ("Kurucu / Owner") ve baş harf alıcı ayıracı harf
   sayıyordu. Harfle başlamayan parça artık atlanıyor.
4. **"Kim" hücresinde avatar adın üstüne düşüyordu** — satır düzeni
   kuralı dört ayrı dosyada ve her biri kendi sayfasına bağlıydı; ortak
   bileşen yeni bir sayfada kullanılınca hiçbiri tutmuyordu. Düzen
   bileşenin kendi CSS'ine alındı.
5. **Kredi kartında fiyat etiketi kırpılıyordu** — "₺499,00 · 1.000
   kredi ₺998,00" 76 px'lik hücrede 190 px metin. Etiket yalnızca
   fiyat.

## Denetime eklenenler

- Rota taraması artık profil bloğunu da açıp ölçüyor ve menü
  panellerinde **dikey** taşmaya da bakıyor (eskiden yalnızca yatay).
- **Bitişik tutar** denetimi: aynı kutudaki iki `serit-birim` dikeyde
  örtüşüyorsa (yani aynı satırda) bildiriliyor.
- Kör deneme üç denetimi birden sınıyor: odak sırası, dikey taşma,
  bitişik tutar. `node scripts/konsol-rota-taramasi.mjs --kor-deneme`
  üçünü de YAKALIYOR; yakalamazsa çıkış kodu 3.

## Bu dilimde yapılmayanlar

- **Profil menüsünde DİL yok.** Konsolun arayüzü Türkçe (AGENTS.md) ve
  depoda iki dilli olan tek yüzey giriş ekranı
  (`lib/konsol-giris/dil.ts`). Menüye hiçbir şeyi değiştirmeyen bir
  seçici koymak, çalıştığını sanan kullanıcı üretirdi. Konsolun iki
  dilli olması ayrı bir program ve kurum sahibinin kararı.
- **"Sınırsız" AI kredisi** (ArvoLab Pro) yazılmadı: katalogda Pro
  paketi yok. Paket adları kararı beklemede (PR gövdesindeki tablo).
- **Toplu kredi bakiyesi okuması yok.** ArvoLab'ın `arvoos_ai_kredi_durumu`
  fonksiyonu tek kurum alıyor; liste bu yüzden sayfalı (25) ve canlı
  bakiye yalnızca görünen satırlar için okunuyor. Eksik entegrasyon
  olarak bildiriliyor.
- Dört eski sayfadaki `kisi` kopyası ortak bileşene (`KKisi`) henüz
  geçmedi; not bileşenin başında duruyor.

---

## ArvoLab Signature OS 5 ile hizalama (30.11.2026)

### Referans

| | |
| --- | --- |
| Depo | `buraker1903be-star/ArvoLab` |
| Dal | `main` |
| Commit | `b3fab7a415e42535ad7400c7cd6c678cd6625a18` |

Okunan dosyalar:

- `app/dashboard/_components/os-gezinme.tsx` — tek gezinme bileşeni, üç biçim
- `lib/os5/gezinme.ts` — grup açıklığı ve dar/açık tercihinin saf kararları
- `app/styles/os5-tokens.css` — ölçülerin kaynağı (`--os5-*`)
- `app/styles/os-shell.css` — kenar çubuğunun kuralları
- `lib/os/uygulamalar.ts` — menü kataloğu (ArvoOS kendi kataloğunu kullanıyor)

Ölçüm yöntemi: ArvoLab'ın kendi önizlemesi (`ARVOLAB_ONIZLEME=1`, port 3123)
ile ArvoOS konsolu (port 3126) **aynı anda** açıldı ve iki kenar çubuğu
tarayıcıda ölçüldü (1440 / 900 / 390 px).

### Ölçülen fark ve yapılan

| Ölçü | ArvoLab (kaynak) | ArvoOS (önce) | ArvoOS (sonra) |
| --- | --- | --- | --- |
| Menü genişliği | 240 | 240 | — |
| Menü yatay dolgusu | 12 | 8 | **12** |
| Satır yüksekliği | 42 | 42 | — |
| Satır iç dolgusu | 12 | 8 | **12** |
| Satır yazısı | 14 | 13 | **14** |
| İkon | 20 | 20 | — |
| İkon–yazı aralığı | 12 | 12 | — |
| Yarıçap | 4 | 4 | — |
| Alt bağlantı girintisi | 24 | 44 | **24** |
| Ray genişliği | 64 | 64 | — |
| Ray satırı | 44 × 44, ortalanmış | 42 × 47 | **44 × 44** |
| Ray dolgusu | `12px 0` | `12px 8px` | **`12px 0`** |
| "Geri" satırı | — | 36 px / 13 px / r10 | **42 px / 14 px / r4** |
| Etkin: zemin + sol çubuk + kalın | ✓ | ✓ | — |
| Alt çubuk (telefon) | 64 | 63 | — (dokunulmadı) |
| Mobil profil | üst çubukta | üst çubukta | — |

### Bilerek AYNI BIRAKILANLAR

- **Etkin satırın zemini.** ArvoLab `--primary-soft` kullanıyor; konsol
  `color-mix(primary 16%)`. Konsolun değeri 26.11.2026'da ÖLÇÜLEREK
  yükseltildi: `--primary-soft` ile üzerine gelme yıkaması neredeyse aynı
  açıklıktaydı ve koyu temada seçili satır üzerine gelinenden SOLUK
  kalıyordu (gerekçe `os-yanmenu.css` içinde). Kaynağın değerine dönmek
  o düzeltmeyi geri almak olurdu. Yapı zaten aynı: zemin + 3 px sol çubuk
  + kalın yazı, ikisinde de.
- **Kenar çubuğunun ÜST dolgusu 12 px.** Kaynakta 0, çünkü boşluğu kenar
  çubuğunun kendi marka satırı veriyor; konsolda marka ÜST ÇUBUKTA, 0
  yazılsa ilk satır çubuğun dibine yapışırdı.
- **Alt çubuk (`.os-dock`) 63 px.** Kaynakta 64. Dock kiracı paneliyle
  ORTAK; 1 px için iki ürünü birden değiştirmek bu turun kapsamı değil.
- **Menü kataloğu, rotalar, roller ve erişim kapıları.** Uyarlanan şey
  ArvoLab'ın yerleşimi; ne göründüğü ArvoOS'un kendi kataloğundan
  (`app/panel/os/konsol-apps.ts`) ve `konsolAlaniniAc` kapısından geliyor.
