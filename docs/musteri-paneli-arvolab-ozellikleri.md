# ArvoLab ürün özellikleri: ArvoOS müşteri panelinde kullanım (kapsam taslağı)

Bu belge **arayüz uyarlamasından ayrıdır** (`docs/musteri-paneli-tasarim.md`).
Burada yazılanların hiçbiri uygulanmadı; her biri ayrı onay, ayrı PR ve gerekirse
ayrı migration ister. Kaynak: ArvoLab `origin/main` `b3fab7a4`; ArvoOS
`claude/crm-devir-346`. "Doğrulanmadı" işaretli maddeler okunarak çıkarıldı,
çalıştırılarak sınanmadı.

## Bugünkü köprü

- `lib/arvolab.ts` (ArvoOS): ArvoLab Supabase'ine servis anahtarıyla
  (`ARVOLAB_SUPABASE_URL`, `ARVOLAB_SUPABASE_SECRET_KEY`) lisans ve üye eşitleme,
  AI kredi durumu ve yükleme (`arvoos_ai_kredi_durumu`, `ai_kredi_yukle`), tek
  kullanımlık giriş bağlantısı.
- `lib/urun-kullanimi.ts`: ArvoLab'dan aylık kullanım sayıları (projeler, atıf
  kontrolleri, yüklemeler, AI kullanımı).
- `app/panel/uygulama/arvolab/route.ts`: oturum + açık lisans + e-posta
  denetiminden sonra ArvoLab'a tek kullanımlık geçiş.
- **Yok:** CRM/operasyon kaydı ile ArvoLab projesi arasında kimlik eşlemesi;
  kiracı panelinde bu özellikler için yetenek anahtarları (`lib/yetkiler.ts`);
  kurum kapsamına süzülmüş salt okunur proje/sürüm uçları.

## 1. DOI ve künye

- **ArvoLab'da:** `lib/doi.ts` (Crossref), `lib/doi-toplu.ts`, `lib/atif/kunye.ts`,
  `lib/arama-kunye-kontrolu.ts` (Crossref + OpenAlex); uç `app/api/kunye-kontrol/route.ts`
  (oturum zorunlu, kullanıcı başına saatlik sınır `rate_limit_hit`). Dış servis
  anahtarı yok.
- **ArvoOS senaryosu:** müşteri talepte ya da teklifte makalesinin DOI'sini
  verdiğinde künyenin (başlık, yazarlar, dergi, yıl) talep formuna/operasyon
  kaydına kendiliğinden dolması; yanlış DOI'nin kayıt anında yakalanması.
- **Veri:** veritabanı gerekmez (künye talep ayrıntısına yazılabilir:
  `request_details`).
- **Yetki:** yeni yetenek (öneri `crm.kunye.sorgula`); sunucu işleminde
  `assertYetki` + kurum başına hız sınırı (Crossref'e kibar kullanım).
- **Kapsam:** küçük. Saf ayrıştırıcıların (`normalizeDoi`, `parseCrossrefWork`)
  paylaşılması ya da kopyalanması + bir sunucu işlemi. **İlk aday.**

## 2. Literatür arama

- **ArvoLab'da:** `lib/literatur-arama.ts` (OpenAlex + Crossref), eylemler
  `app/actions/literatur-arama.ts`, `literature.ts`; arayüz `app/dashboard/literature/*`;
  tablolar `literature_sources`, `literatur_tarama_gunlugu`, `kaynak_pdfleri`.
- **ArvoOS senaryosu:** teklif hazırlarken konunun kaynak yoğunluğuna hızlı
  bakış (kapsam ve fiyat tahmini); operasyon işine okuma listesi eklemek.
- **Veri:** salt okunur arama veritabanı istemez; kaynak KAYDETMEK ArvoLab
  projesine bağlı (proje eşlemesi gerekir).
- **Yetki:** yeni yetenek (öneri `crm.literatur.ara`), hız sınırı.
- **Kapsam:** orta. Arama salt okunur başlayabilir; kaydetme proje eşlemesinden sonra.

## 3. Yazım stüdyosu

- **ArvoLab'da:** rotalar `app/dashboard/editor/*`; bileşenler
  `app/dashboard/editor/[id]/write/` (`manuscript-editor.tsx`, sürümler,
  paylaşım, yorumlar, teslim listesi); tablolar `academic_projects`,
  `project_manuscripts`, `project_manuscript_versions`, `manuscript_comments`,
  `manuscript_share_links`; dışa aktarma `app/api/manuscripts/[projectId]/export`.
- **ArvoOS senaryosu:** bir operasyon işine (tez/makale) bağlı taslakta danışman
  veya editörün ArvoLab'da çalışması; ArvoOS yalnızca durumu, son sürümü ve
  bağlantıyı gösterir. Yazım arayüzü ArvoOS'a taşınmaz.
- **Veri:** iş ↔ `academic_projects` eşlemesi (ArvoOS'ta yeni sütun ya da tablo,
  migration); ArvoLab'da kurum kapsamlı salt okunur proje/sürüm ucu (yok,
  doğrulanmadı); ArvoOS'tan proje açan uç (yok, doğrulanmadı).
- **Yetki:** ArvoOS'ta `operasyon.yazim.goruntule` / `.ac` gibi yetenekler; ArvoLab
  tarafında üyelik eşlemesi (`arvoos_members`) zaten var.
- **Kapsam:** büyük; iki depoda değişiklik ve migration.

## 4. Arvo AI ve krediler

- **ArvoLab'da:** sağlayıcı `lib/ai/saglayici.ts` (`AI_ANAHTAR`, `AI_MODEL`,
  `AI_TABAN_URL` …), kapı `lib/ai/erisim.ts` (`asistanKapisi`: oturum,
  abonelik, saatlik hak, deneme, kredi). Tüketim `ai_assistant_runs` →
  `ai_kredi_dus` tetikleyicisi; bakiye `ai_kredi_hesabi`, hareketler
  `ai_kredi_hareketleri`. Kredi okuması düşerse kapı açık geçiyor (fail-open).
- **ArvoOS senaryosu:** talep metninden hizmet türü ve kapsam özeti çıkarmak,
  teklif taslağı önermek.
- **Veri:** kredi defteri ArvoLab'da; ArvoOS'tan düşüm yapacak RPC yok
  (doğrulanmadı). Ya ArvoLab'a kurum kapsamlı bir "düş ve kaydet" RPC'si, ya da
  ArvoOS'a ayrı sağlayıcı anahtarı + kendi defteri.
- **Yetki:** `crm.ai.kullan` gibi bir yetenek; kurum limiti
  (`organizations.ai_credit_limit`, ArvoOS'tan yansıtılıyor).
- **Kapsam:** orta-büyük; tek kredi defteri kararı önce verilmeli. Fail-open
  davranışı ArvoOS'a taşınmamalı (para/kredi değişmezi).

## Önerilen sıra

1. DOI ve künye (veritabanı yok, tek depo).
2. Literatür arama, salt okunur.
3. AI: önce kredi defteri kararı, sonra talep özeti.
4. Yazım stüdyosu bağlantısı (iki depo + migration).
