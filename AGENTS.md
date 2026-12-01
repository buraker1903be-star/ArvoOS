<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
# ArvoOS

Çok kiracılı kurumsal panel + Arvo pazarlama sitesi. Next.js 16 · React 19 ·
Supabase. Genel tanıtım ve komutlar için `README.md`.

Her oturumda okunur; yalnızca her işte gereken kurallar burada. Gerekçe ve
ayrıntılar `docs/` altında: bir alana dokunmadan önce ilgili dosyayı okuyun.

## Yapı

- `app/` pazarlama sitesi + `app/panel/` kiracı paneli, `app/api/` (köprüler, cron)
- `lib/` mantık · `supabase/` migration'lar ve canlı şema · `scripts/` denetimler
- `tests/unit/` saf mantık · `tests/db/` PGlite akışları · `tests/pg/` gerçek PostgreSQL
- Komutlar: `npm run dev`, yeni migration `npm run db:new -- <ad>`, kontroller aşağıda

## Dil

Arayüz metinleri, hata mesajları ve kod yorumları **Türkçe**. Yorumlar "ne
yaptığını" değil **neden öyle olduğunu** anlatır; bir hata düzeltiliyorsa
eski davranış da yazılır ("Eskiden … oluyordu"). Yeni kod bu üsluba uyar.

## Değişmezler

Bunlar geçmişte gerçek hatalara yol açtı; birim testleri bunları sabitliyor
(`npm run test:unit`).

Yetki ve güvenlik için `docs/yetki-ve-guvenlik.md`'ye bakın:

- **Yetki üç yerdedir, üçü de gerekir.** RLS + sunucu (`assertModuleAccess` /
  `assertModuleKeyAccess` / `assertYetki`) + menüde gizleme.
- **Yetki kararı rol listesiyle verilmez.** `lib/yetkiler.ts`: `izin("…")`, `assertYetki(yetkiler, "…")`.
- **RLS de uyguluyorsa yetki gevşetilemez.**
- **Kurum Sahibi (`owner`) hiçbir zaman kısıtlanamaz.**
- **RLS "kim yazabilir"i söyler, "neyi"yi söylemez.**
- **`service_role` istemcisi RLS'i atlar.**
- **Sırlar `NEXT_PUBLIC_` ile başlamaz.** Eksik ortam değişkeni uygulamayı düşürmez.
- **Sunucunun indireceği adres kullanıcıdan geliyorsa genel olmalı.**

Diğer değişmezler:

- **Para kuruş cinsinden tamsayıdır** (`kurusOku`). **Para kutusu `type="number"`
  DEĞİL.** **Tarih Türkiye saatiyle** (`todayInIstanbul`): `docs/para-ve-tarih.md`.
- **WhatsApp'a doğrudan çağrı yapılmaz.** **Ürünlerin panel bildirimi de kapıdan
  geçer.** Ürün köprüleri ve **metinde ArvoCal, kodda `randevu`**: `docs/kopruler.md`.
- **Silme engeli, kaskat yüzeyi kadar geniş olmalı.** **Engelin sorgusu hata
  yutmaz.** **Müşteri yazışması olan sözleşme silinmez.** **Giden postanın HTML'i
  varsa düz metni de olmalı.** Ayrıntı: `docs/silme-ve-posta.md`.
- **Sayfa, kullandığı sınıfın CSS'ini kendi import etmeli.** **Yeni panel sayfası,
  kardeş sayfanın iskeletiyle yazılır.** **Hiçbir CSS'te karşılığı olmayan sınıf
  yazılmaz.** **CSS'i toplu düzenledikten sonra `npm run build` alın.**
  **Müşteriye giden sayfalarda `ad-` öneki yasak.** `backdrop-filter` tuzağı:
  `docs/css-ve-arayuz.md`.
- **Zamanlanmış iş koştuğunu kaydeder; beklenen aralığı `vercel.json`
  söyler** (`cronRotasi`): `docs/cron.md`.
- **Pazarlama sayfaları yalnızca `arvo-os.com`'da.** Host kararları
  `lib/site/host-rules.ts` içinde saf fonksiyonlardadır; proxy ve `robots.ts`
  oradan okur, kopya mantık yazılmaz.
- **Panel işlemleri `runPanelAction` ile sarılır**; mesajlar URL'ye yazılmaz
  (`docs/yetki-ve-guvenlik.md`).

Liste ve genel bakış sayfaları (**Süzme, sayma ve sayfalama SUNUCUDA**, sayılar
ÖZET İŞLEVİNDEN) için `docs/liste-sayfalari.md`'ye bakın. Kamusal rotada
`notFound()` ve yumuşak 404 için `docs/notfound.md`'ye bakın.

## Veritabanı

Migration'lar `supabase/migrations/` altında. Yeni dosyayı **`npm run db:new -- <ad>`**
ile açın; sürümü son migration'ın ardına kendisi yerleştirir (elle yazılan
damgalarda "…250000" gibi geçersiz saatler oluştu). `npm run check:migrations`
CI'da çalışır. Mevcut bir migration düzenlenmez; yenisi eklenir. Yeni tablo eklerken RLS'i açıp
politikalarını aynı migration'da yazın.

**security definer fonksiyonun yetkisini açıkça yazın** (`revoke all … from
public, anon`, sonra `grant`). Canlı şema anlık görüntüsü, uygulanmamış migration
denetimi, ArvoARC ayrımı ve plpgsql tuzakları için `docs/veritabani.md`'ye bakın.

## Testler

`tests/unit/` yalnızca saf mantık içindir. Bir hata düzeltince onu sabitleyen
testi de ekleyin. **Erişim sınayan her senaryo `islem()` içinde yazılır.**
`olarak()`/`rol()` tuzakları ve PGlite sınırları için `docs/testler.md`'ye bakın.

## Gizli bilgi ve veri

- Anahtar, token ve `.env*` içeriği ekrana basılmaz, log'a yazılmaz, commit'lenmez.
  Yeni değişken `.env.example`'a yalnızca adıyla eklenir.
- Testte, örnekte ve ekran görüntüsünde gerçek müşteri verisi kullanılmaz; sahte veri üretilir.

## Kontroller

`npx tsc --noEmit`, `npm run lint`, `npm run test:unit`, `npm run test:db`,
`npm run test:pg`, `npm run check:rakamlar` — hepsi CI'da
(`.github/workflows/ci.yml`) çalışır. Derleme CI'da yapılmaz.

Rakam, okunamayan sorgu, saat dilimi, şema sözleşmesi denetimleri ve canlı duman
testi (`npm run duman`) için `docs/kontroller.md`'ye bakın.
