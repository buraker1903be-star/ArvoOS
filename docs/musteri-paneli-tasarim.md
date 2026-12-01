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

## Koyu tema eşlemesi (ArvoLab "Soft Midnight")

Kaynak: ArvoLab `app/styles/tokens.css` → `html[data-theme="dark"]` bloğu ve palet
(`--gece-*`, `--vurgu-koyu-*`, `--brand-*`); kontroller `app/styles/os5-tokens.css`.
Uygulandığı yer: `app/panel/panel-tokens.css` →
`html[data-theme="dark"] .panel-root.os-yanli` (palet tek kaynakta kuralı,
`npm run check:css`).

| ArvoOS değişkeni | Değer | ArvoLab kaynağı |
|---|---|---|
| `--bg` | `#0f1626` | `--bg` = `--gece-900` |
| `--surface`, `--paper` | `#162033` | `--surface` = `--gece-800` |
| `--surface-2` | `#131c2e` | `--surface-2` = `--gece-850` |
| `--surface-raised` | `#1c273d` | `--surface-raised` = `--gece-750` |
| `--surface-sunken` | `#0c1321` | `--surface-sunken` = `--gece-950` |
| `--ink` / `--ink-soft` | `#ece9e2` / `#c6c7cb` | `--gece-yazi-100` / `-300` |
| `--muted` / `--dim` | `#9ca3b2` / `#7d8595` | `--gece-yazi-400` / `-500` |
| `--line` / `--line-soft` | `#2a3650` / `#212c42` | `--gece-600` / `--gece-700` |
| `--primary` | `#6f8fc6` | `--primary` = `--vurgu-koyu-300` |
| `--primary-strong` | `#87a3d3` | `--primary-hover` = `--vurgu-koyu-200` (ArvoOS'ta "güçlü/üzerinde" rolü) |
| `--primary-soft` | brand-300 `#8199bf` %16 | `--primary-soft` |
| `--primary-on` | `#0c1424` | `--on-primary` = `--vurgu-koyu-yazi` |
| `--primary-ink` | `#b1c2dc` | `--primary-ink` = brand-200 |
| `--focus` | brand-300 %65 | `--focus` |
| durum renkleri | değişmedi | ArvoLab ile zaten aynıydı |
| gölgeler | sm yok, md `0 16px 40px #00000040`, lg `0 28px 70px #00000066` | `--shadow-*` |
| form alanı zemini | `--surface-2` | `--os5-kontrol-zemin` (koyu) |
| sol menü | zemin `--surface`, yazı `--ink-soft`, etkin `--primary-soft` + `--primary-ink` + 3 px `--primary` | `--os5-kenar-*` |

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

## Bileşen eşlemesi (ArvoLab → ArvoOS)

ArvoLab'ın ortak bileşenleri `app/_components/ui/index.ts` (Dugme, Alan, Girdi,
Secim, MetinAlani, OnayKutusu, Sekmeler, Durum, Bildirim; CSS `os5-bilesenler.css`).
ArvoOS kiracı panelinde karşılığı olan bir React bileşen kütüphanesi yok; konsolun
`kb-*` ailesi (`konsol-bilesen.css`) yalnızca `.os-konsol`'da.

| Alan | ArvoLab | ArvoOS | Durum / yapılacak |
|---|---|---|---|
| Giriş ekranı | `app/page.tsx`, `os5-kimlik.css` | `app/login/` (`login.css` kiracı, `login-konsol.css` = os5-kimlik kopyası, yalnızca yönetim girişi) | Kiracı girişi eski paletli kartta; `.kg-*` yerleşimi kiracıya açılacak, kurum rengi `--login-accent` |
| Uyarlanır gezinme | `os-gezinme.tsx`, `os-shell.css` | `os-navigasyon.tsx`, `os-yanmenu.css`, `os-musteri-kabugu.css` | **Yapıldı** (karar 1) |
| Hesap menüsü | `kullanici-menusu.tsx` | `os-user-menu.tsx` | Ortak bileşen yeterli; tema seçimi var |
| Ctrl+K | `os-komut-paleti.tsx` | `os-command-palette.tsx` | Görsel olarak aynı; yeterli |
| Düğmeler | `.os5-dugme*` | `.panel-primary/-secondary` (beş dosyaya dağınık) | Pilotta birincil yapıldı; ortak `Dugme` (tehlike, sessiz, sık, yükleniyor) yazılacak |
| Form kontrolleri | `.os5-alan/-girdi/-secim/-metin` | `kayit-formu.css`, `.panel-form` | Ortak `Alan/Girdi/Secim/MetinAlani` (hata + `aria-describedby`) yazılacak |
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
| 2 | CRM: Genel Bakış, Teklifler, Sözleşmeler, Takvim | ✓ | değişkenlerle | sırada |
| 3 | Operasyon | ✓ | değişkenlerle | sırada |
| 4 | Finans | ✓ | değişkenlerle | sırada |
| 5 | İnsan Kaynakları | ✓ | değişkenlerle | sırada |
| 6 | Ana ekran, Ayarlar | ✓ (ana liste) | değişkenlerle | sırada |
| 7 | Kiracı girişi | — | — | sırada |

Ürün özellikleri (yazım stüdyosu, DOI, literatür, AI) bu arayüz işinden ayrıdır:
`docs/musteri-paneli-arvolab-ozellikleri.md`.
