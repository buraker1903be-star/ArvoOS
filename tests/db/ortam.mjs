// Veritabanı akış testlerinin ortamı: canlı şemayı (supabase/schema/canli-sema.sql)
// PGlite'a kurar; üzerine Supabase'in sağladığı parçaları taklit eder.
//
// Neden: 19.09.2026'da bir tetikleyici müşterinin teklif onayını canlıda kırdı;
// değişiklik yalnızca saldırı senaryolarıyla sınanmıştı. Bu testler gerçek
// fonksiyon gövdeleriyle müşteri akışını da sınar (bkz. AGENTS.md "Veritabanı").
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import fs from "node:fs";
import path from "node:path";

// Supabase'in hazır getirdikleri: roller, auth şeması, pgcrypto (extensions).
export const SUPABASE_KABUGU = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema if not exists auth;
create schema if not exists extensions;
create schema if not exists private;
create extension if not exists pgcrypto with schema extensions;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  instance_id uuid, aud text, role text,
  email text, encrypted_password text,
  email_confirmed_at timestamptz, phone text, phone_confirmed_at timestamptz,
  raw_user_meta_data jsonb default '{}'::jsonb, raw_app_meta_data jsonb default '{}'::jsonb,
  last_sign_in_at timestamptz, banned_until timestamptz, deleted_at timestamptz,
  is_anonymous boolean not null default false,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
create function auth.role() returns text language sql stable as
  $$ select coalesce(auth.jwt() ->> 'role', current_user) $$;
grant usage on schema auth, extensions, private, public to anon, authenticated, service_role;
grant execute on all functions in schema auth, extensions to anon, authenticated, service_role;
`;

/*
  Supabase public şemasındaki tablolara bu üç role varsayılan olarak her
  hakkı verir (pg_default_acl); asıl kapıyı RLS tutar.

  Bu toplu grant canlıyı değil Supabase'in VARSAYILANINI taklit ediyor:
  üstüne dökümün kendi `revoke all on table … / grant …` satırları
  geliyor ve son durum canlıyla aynı oluyor. 01.12.2026'dan önce döküm o
  satırları hiç içermiyordu, yani toplu grant son söz oluyordu ve düzenek
  her tabloyu anon'a açıyordu.
*/
export const SUPABASE_VARSAYILAN_YETKI = `
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
`;

/*
  KÖK DİZİN. `import.meta.dirname` normalde bu dosyanın yeri; bir
  PAKETLEYİCİ bu modülü içeri aldığında (önizlemenin veritabanı kipi
  böyle yapıyor) tanımsız kalıyor ve şema okuması "paths[0] must be
  of type string" ile düşüyordu. O durumda depo kökünden kuruluyor.
*/
const KOK = import.meta.dirname ?? path.resolve(process.cwd(), "tests/db");

export const MIGRATION_DIZINI = path.resolve(KOK, "../../supabase/migrations");

export const SEMA = path.resolve(KOK, "../../supabase/schema/canli-sema.sql");

/*
  ANLIK GÖRÜNTÜDEN SONRA GELEN MIGRATION'LAR.

  Döküm canlıdan alınıyor; canlıya uygulanmış ama dökümü henüz
  alınmamış bir migration varsa her test onsuz koşar. Buradakiler
  BÜTÜN akış testlerine uygulanıyor — tek bir dosyanın listesine
  koymak, aynı kuralı sınamayan yirmi testi kuralsız bırakırdı.

  Döküm yenilenince bu liste BUDANIR: dolu kalırsa migration iki kez
  uygulanır ve (bir işlevi yeniden yaratan migration'da) anlık
  görüntüdeki yeni gövdeyi eskisine döndürebilir — npm run
  check:db-testleri tam bunu arıyor.

  LİSTEDE KALMA ÖLÇÜTÜ TEK: nesnesi canlıda YOK. Eskiden ikinci bir
  ölçüt vardı — "tablo ya da görünüm yetkisi taşıyor" — çünkü döküm
  yalnızca fonksiyon yetkilerini üretiyordu ve bir görünümü anon'a
  kapatan tek şey migration'ın kendi revoke satırıydı. O ölçüt
  01.12.2026'da kalktı: dışa aktarma betiği (ArvoARC/scripts/
  sema-disa-aktar.sql) artık tablo, görünüm ve SÜTUN yetkilerini de
  yazıyor, yani yetki durumu dökümden geliyor. Ölçüt kalkmasaydı döküm
  hiç yenilenemezdi: 28.10.2026'dan beri 41 migration birikmişti,
  13'ü tablo/görünüm yetkisi taşıyor, 9'u aynı zamanda idempotent
  olmayan DDL (`create table`/`create index`/`create policy`, `if not
  exists` yok) içeriyordu — o dokuzu ne listede tutmak ne çıkarmak
  mümkündü.
*/
export const BEKLEYEN_MIGRATIONLAR = [
  /*
    Döküm 01.12.2026'da yenilendi. Önceki 41 dosyanın nesneleri canlıda
    bulundu (lib/migration-izleri.ts'in izleri + kısıt/politika/indeks
    adları tek tek sorgulandı) ve dökümden geliyor; biri dışında hepsi
    listeden çıktı.

    Bu dosya CANLIYA UYGULANMADI: canlıdaki
    platform_proformalari_product_check hâlâ üç ürün sayıyor
    (arvoos, arvolab, randevu), yani "arc" reddediliyor. Kısıt adı
    aynı kaldığı için iz denetimi bunu göremiyor — kısıt TANIMI
    karşılaştırılarak bulundu. Canlıya uygulanınca buradan da çıkar.

    20261201125254_fazla_tablo_yetkileri.sql 01.12.2026'da canlıya
    uygulandı ve aynı gün yenilenen dökümle listeden çıktı: dökümde
    anon/authenticated için TRUNCATE, REFERENCES ve TRIGGER taşıyan tek
    tablo/görünüm grant'i kalmadı (önce authenticated 113, anon 78).
    Korumayı artık döküm taşıyor; tests/db/fazla-tablo-yetkileri bunu
    migration'sız ölçüyor.
  */
  "20261030062700_proforma_arc_urunu.sql",
  // 02.12.2026, CRM 2. etap: kayda bağlı hatırlatıcı (crm_appointments bağı, tetikleyici, restrictive RLS). Canlıya UYGULANMADI — ayrı onay bekliyor.
  "20261202113602_crm_kayda_bagli_hatirlatici.sql",
  "20261202144931_panel_tablo_tercihleri.sql",
  // 07.12.2026: müşteri mesajını 5 dakikada düzenleme/silme (tetikleyici + takip işlevi). Canlıya UYGULANMADI — ayrı onay bekliyor.
  "20261207095555_musteri_mesaji_duzenleme_silme.sql",
  // 08.12.2026: İşler listesinin Öncelik/Aşama/İlerleme/Sorumlu sıralama anahtarları (görünüm + operasyon_is_suz). Canlıya UYGULANMADI — ayrı onay bekliyor.
  "20261208102141_is_liste_siralama_anahtarlari.sql",
  // 08.12.2026: satıştan operasyona kontrollü devir (imza iş açmaz; devir formu + operasyona_devret). Canlıya UYGULANMADI — ayrı onay bekliyor.
  "20261208123741_operasyona_devir.sql",
  // 08.12.2026: satış temsilcisi kendi sözleşmesinden açılan işi salt okunur takip eder (SELECT politikaları + arvo_is_erisim_kipleri). Canlıya UYGULANMADI — ayrı onay bekliyor.
  "20261208151500_satis_temsilcisi_is_takibi.sql",
  // 08.12.2026: Finans yenilemesi (müşteri tipi/arşiv, tahsilat yöntemi ve hedef kalemi, ek hizmetin sözleşmesi, tedarikçi ödemeleri, yansıtma, finans_faturalari). Canlıya UYGULANMADI — ayrı onay bekliyor.
  "20261208201407_finans_kayitlari.sql",
  // 09.12.2026: cari hareketleri yalnız finans/rapor yetkilisi okur (RLS); CRM taksit durumu ve İK primi daraltılmış işlevlerden. Canlıya UYGULANMADI — ayrı onay bekliyor.
  "20261209035723_cari_hareket_okuma_yetkisi.sql",
  // 10.12.2026: İK prim kuralları, onay ve hakediş aktarımı (atama geçmişi, imza anındaki temsilci, iade kaynağı). Canlıya UYGULANMADI — ayrı onay bekliyor.
  "20261210203332_prim_kurallari_ve_hakedis_onayi.sql",
  // 12.12.2026: Ayarlar yönetim merkezi (Panelim kullanıcı tercihleri + değiştirilemez ayar denetim kaydı). Canlıya UYGULANMADI — ayrı onay bekliyor.
  "20261212190724_ayarlar_merkezi.sql",
  // Kurum sahibi kendi kurumsal kimlik / resmi bilgiler / alan adı alanlarını kaydeder (12.12.2026).
  "20261212202715_kurum_sahibi_kurum_ayarlari.sql",
  // 12.12.2026: Hizmet kataloğu (hizmete özel alanlar) + iş akışı sürümleri (yayımlanan sürüm yeni işe, zorunlu görev koruması). Canlıya UYGULANMADI — ayrı onay bekliyor.
  "20261212235711_hizmet_katalogu_akis_surumleri.sql",
  // 13.12.2026: CRM talebinin hizmeti ve özel alan yanıtları devirle işe; tek akış seçme kuralı (hizmete bağlı akış yayımlanmış sürüm ister). Canlıya UYGULANMADI — ayrı onay bekliyor.
  "20261213102346_hizmet_devri_akis_secimi.sql",
  // 13.12.2026: Teklif ve sözleşme tasarımcısı (şablon taslağı → önizle → yayımla, hizmetin varsayılan şablonları, belgenin değişmez sürüm bağı). Canlıya UYGULANMADI — ayrı onay bekliyor.
  "20261213131748_belge_sablon_tasarimcisi.sql",
  // 13.12.2026: Satıştan operasyona soru-cevap devri (soru şablonları, sözleşmeye gönderilen sorular, takip kodundan cevap + satış/operasyon bildirimi). Canlıya UYGULANMADI — ayrı onay bekliyor.
  "20261213191828_musteri_soru_cevap.sql",
  // 13.12.2026: Doçentlik ön değerlendirme (kurum ayarı, sürümlü ve doğrulanan kriter setleri, adaya özel süreli form, sunucuda ön puan, ayrı uzman puanı, belge kaydı). Canlıya UYGULANMADI — ayrı onay bekliyor.
  "20261213200910_docentlik_on_degerlendirme.sql",
  "20261213213533_docentlik_demo_ve_resmi_kaynak.sql",
  // 14.12.2026: kriter seti onayı rol yerine açık atamaya bağlı (docentlik_kriter_uzmanlari). Canlıya UYGULANMADI.
  "20261214060010_docentlik_kriter_onay_atamasi.sql",
  // 14.12.2026: takip kodundan işe çözüm + müşterinin ArvoLab ara sürüm yorumu için operasyon bildirimi. Canlıya UYGULANMADI.
  "20261214083638_arvolab_ara_surum_takip.sql",
  // 14.12.2026: kriter kaynağı ÜAK PDF sayfasına + bendine + alıntıya bağlı (sayfa metni denetimi), bekleyen formu onaylı setle sunucuda puanlama, madde bazlı uzman hesabı ve fark açıkken kapanmayan kabul. Canlıya UYGULANMADI.
  "20261214095849_docentlik_pdf_kaynak_ve_uzman_karsilastirma.sql",
  // 14.12.2026: aday formunda KVKK aydınlatma metni (kurum onayı, adayın okuması, ayrı açık rıza) ve rapor numarası. Canlıya UYGULANMADI.
  "20261214175317_docentlik_kvkk_aydinlatma_ve_rapor.sql",
  // 14.12.2026: kriter setinde kural kural uzman incelemesi (uygun / uyuşmuyor); bütün kurallar "uygun" olmadan onay yok, kurallar değişince inceleme sıfırlanır. Canlıya UYGULANMADI.
  "20261214201205_docentlik_kural_incelemesi.sql",
  // 15.12.2026: takip portalı girişinin markası alan adı doğrulamasına bağlı (get_public_portal_branding) + koyu zemin için açık renk logo (logo_acik_url). Canlıya UYGULANMADI.
  "20261215071440_portal_giris_markasi.sql",
  // 15.12.2026: ÜAK PDF'inden personelin taslak yüklemesi (aynı PDF tek taslak), dönem PDF'te yoksa personel doğrulaması, önceki dönem setine bağ, uzmanın formdan kural düzeltmesi (yalnız o kuralın incelemesi sıfırlanır) ve desteklenmeyen kural çözülmeden onay yok. Canlıya UYGULANMADI.
  "20261215090859_docentlik_pdf_donem_ve_surum.sql",
  // 15.12.2026: doçentlik formu teslimde PDF'ten çıkarılmış taslak setle otomatik ön hesaplanır ('on_hesap'); uzman seti onaylayınca 'dogrulandi'ya geçer, atanmış kriter uzmanı da puanlatabilir. Canlıya UYGULANMADI.
  "20261215103927_docentlik_otomatik_on_hesap.sql",
  // 15.12.2026: teslim değişmeden ön hesaplamayı yenile (puanı oluşmamış 'bekleniyor' ve eski 'on_hesap' → 'on_hesap'), koruma geçişi; kural kaynakları genel.*, yayin_sart ve nitel şartları da sayar. Canlıya UYGULANMADI.
  "20261215204959_docentlik_on_hesap_yenile.sql",
  // 16.12.2026: müşteri portalı oturumları sekme başına (crm_portal_oturumlari); üst çubuktaki "Müşteri · N" sayacı. Okuma sözleşmeyi görebilene, yazma yalnız sunucu. Canlıya UYGULANMADI.
  "20261216184731_portal_oturumlari.sql",
  // İşler şeridi + Bu hafta / Onay bekleyen kartları tek taramada (performans turu 2).
  "20261216195258_is_serit_tek_tarama.sql",
  "20261217045048_is_asamalari_tek_denetim.sql",
  /* Hesap güvenliği (17.12.2026): 2FA, oturumlar, kısıtlayıcı RLS, kişisel tercihler. Canlıya uygulanmadı. */
  "20261217120000_hesap_guvenligi.sql",
  // Doçentlik sekme sayıları + puansız tek taramada (performans turu 4, 17.12.2026). Canlıya uygulanmadı.
  "20261217134646_docentlik_form_sayilari.sql",
  "20261217175757_tcmb_kur_gunleri.sql",
  // Oturum kapısı RPC + dosya deposu (17.12.2026): PostgREST ön isteği ve storage.objects kısıtlayıcı politikası. Canlıya uygulanmadı.
  "20261217190014_oturum_kapisi_rpc_depo.sql",
  /* Finans kaydı düzeltme ve silme (18.12.2026): yalnız Kurum Sahibi/Yönetici, invoker RPC'ler, denetim kaydı activity_logs'ta. Canlıya uygulanmadı. */
  "20261218113733_finans_kayit_duzeltme.sql",
  // 18.12.2026: imzada taksitler sözleşmenin kendi takviminden (SOZ-2026-000067, teklif ₺4.800 → sözleşme ₺4.000). Canlıya UYGULANMADI — ayrı onay bekliyor.
  "20261218145525_imza_taksitleri_sozlesme_takviminden.sql",
  // 19.12.2026: alış faturası ↔ gider bağlantısı (faturadan açılan gider faturayla aynı işlemde eşitlenir, eski faturayı gidere bağla, fatura silinince gideri iptal). Canlıya UYGULANMADI — ayrı onay bekliyor.
  "20261219121401_fatura_gider_baglantisi.sql",
];

/*
  Yetki satırları (grant/revoke), dosyadaki özgün sırasıyla.

  YORUMLAR ÖNCE AYIKLANIYOR. Eskiden ham metinde aranıyordu ve bir
  migration yorumunun "revoke satırıdır)." diye başlayan satırı yetki
  satırı sanılıyordu: yakalama bir sonraki noktalı virgüle kadar sürüyor,
  ortaya SQL olmayan bir parça çıkıyor ve bütün dosya "syntax error at or
  near )" ile düşüyordu (14.10.2026, cron kayıtları). Gürültülü düştüğü
  için fark edildi; yakalanan parça geçerli SQL'e benzeseydi sessizce
  başka bir şey çalıştırırdı. Aynı sınıf hata şema denetiminde de vardı
  (scripts/check-schema-usage.mjs yorumları ayıklıyor).
*/
const yorumsuz = (sql) => sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
export const yetkiSatirlari = (sql) => yorumsuz(sql).match(/^\s*(?:grant|revoke)\s[^;]*;/gim) ?? [];

/**
 * Bir migration'ın YALNIZCA yetki satırlarını uygular.
 *
 * Döküm yenilenince migration'ın DDL'i anlık görüntünün içine giriyor ve
 * dosyayı bütün olarak yeniden uygulamak çakışıyor: 13.10.2026'da
 * 20261012131639 böyle düştü (`create function arvo_tracking_guard` —
 * işlev dökümde zaten vardı, `create or replace` değil `create` yazıyor).
 *
 * Dosyayı test listesinden tamamen çıkarmak 01.12.2026'dan önce yanlıştı:
 * döküm tablo ve sütun yetkilerini taşımıyordu, düzenek de Supabase
 * varsayılanını taklit edip her tabloyu anon'a açıyordu. O migration'ın
 * `revoke all on table … from anon` satırı gitseydi "anon erişemiyor"
 * senaryosu hiçbir şey ölçmeyen, ama yeşil kalan bir teste dönerdi. Döküm
 * artık o satırları da içeriyor, ama bu işlev duruyor: canlıya henüz
 * uygulanmamış bir migration'ın yetkisini dökümün üstüne koymak hâlâ
 * gerekebiliyor.
 *
 * Bu yüzden DDL atlanıp yalnızca grant/revoke satırları tekrarlanıyor.
 */
export async function migrationYetkileri(db, dosyaAdlari) {
  for (const ad of dosyaAdlari) {
    const sql = fs.readFileSync(path.resolve(KOK, "../../supabase/migrations/", ad), "utf8");
    for (const satir of yetkiSatirlari(sql)) await db.exec(satir);
  }
}

/**
 * Supabase varsayılanını kurar, sonra verilen dosyaların yetki
 * satırlarını özgün sırasıyla tekrarlar — canlıdaki son durum bu.
 */
async function yetkileriKur(db, dosyalar) {
  await db.exec(SUPABASE_VARSAYILAN_YETKI);
  for (const sql of dosyalar) {
    for (const satir of yetkiSatirlari(sql)) await db.exec(satir);
  }
}

/** Canlı şemayla kurulmuş, boş bir veritabanı. */
/**
 * Akış testlerinin veritabanı: canlı şema dökümü + bekleyen
 * migration'lar.
 *
 * `migrationlar` BİLEREK parametre (28.11.2026). Çok para birimi geçişi
 * iki migration'a bölündü ve uygulamanın yeni sürümü, son migration
 * henüz UYGULANMADAN dağıtılacak. O aralığı ölçebilmek için düzeneğin
 * eksik şemayı da kurabilmesi gerekiyor; yoksa "dağıtım penceresinde
 * ne olur" sorusu ancak canlıda cevaplanırdı
 * (tests/db/fiyat-surum-araligi.test.mjs). Varsayılan değişmedi:
 * parametresiz çağrı bütün migration'ları uygular.
 */
export async function veritabani(semaDosyasi = SEMA, migrationlar = BEKLEYEN_MIGRATIONLAR) {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(SUPABASE_KABUGU);
  const sema = fs.readFileSync(semaDosyasi, "utf8");
  await db.exec(sema);
  /*
    YETKİLER EN SONDA, CANLIDAKİ SIRAYLA KURULUR.

    `yetkileriKur` önce Supabase'in varsayılanını (her tabloya her hak)
    kurar, sonra dökümün ve bekleyen migration'ların grant/revoke
    satırlarını özgün sırasıyla tekrarlar. Üç şey bunu gerektirdi:

    1. Toplu grant tek başına, dökümde bilerek yazılmış "revoke … from
       anon" satırlarını eziyordu: anlık görüntüde kapalı olan bir
       görünüm testte anon'a açık görünüyor, "bu anon'a kapalı mı" diye
       soran test yanlış yere geçiyordu.
    2. Yalnızca revoke'ları tekrarlamak yetmez: bir revoke kendisinden
       önce gelen grant'i de siler (ops_* görünümlerinde yaşandı). O
       yüzden grant ve revoke satırlarının TAMAMI, sırasıyla.
    3. Bekleyen migration'lar eskiden dökümün hemen ardından, toplu
       grant'ten ÖNCE uygulanıyordu: migration kendi görünümünü
       kapatsa bile arkadan gelen toplu grant onu geri açıyordu.
       Canlıda sıra tersi. 11.10.2026'da yorum yan sorgusu
       migration'ında yakalandı: "anon görünüme erişemiyor" testi,
       canlıda var olmayan bir açıklık yüzünden düştü — yanlış yöne de
       düşebilirdi, kapalı olanı açık sanan bir test sessizce geçerdi.

    Toplu grant bekleyen migration'lardan sonra çalışıyor, çünkü
    Supabase yeni yaratılan tabloya varsayılanı kendisi veriyor.
  */
  const bekleyen = migrationlar.map((ad) =>
    fs.readFileSync(path.resolve(KOK, "../../supabase/migrations/", ad), "utf8"),
  );
  for (const dosya of bekleyen) await db.exec(dosya);
  await yetkileriKur(db, [sema, ...bekleyen]);
  return db;
}

/**
 * Bir işlemi Supabase'teki gibi belirli bir rol ve kullanıcıyla çalıştırır:
 * anon (müşteri, oturumsuz), authenticated (panel kullanıcısı) ya da
 * service_role. İşlem sonunda geri alınır; testler birbirini kirletmez.
 */
export async function olarak(db, rol, kullaniciId, isle) {
  await db.exec("begin");
  try {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: kullaniciId ?? "", role: rol }),
    ]);
    await db.exec(`set local role ${rol}`);
    return await isle();
  } finally {
    await db.exec("rollback");
  }
}

/**
 * Tek işlem içinde birden çok rol arasında geçen akışlar için (personel teklifi
 * hazırlar → müşteri imzalar → personel tahsil eder). İşlem sonunda geri alınır.
 */
export async function islem(db, isle) {
  await db.exec("begin");
  try {
    return await isle();
  } finally {
    await db.exec("rollback");
  }
}

/**
 * İşlem içinde rol değiştirir. "postgres" veritabanı sahibidir: istek bağlamı
 * yoktur, korumalar onu sunucu tarafı gibi görür (tohum ve doğrulama için).
 */
/*
  İMZADAN SONRA OPERASYONA DEVİR (08.12.2026, 20261208123741). İmza artık iş
  açmıyor; iş, satış temsilcisi ya da yönetici devir formunu onaylayınca
  public.operasyona_devret ile açılıyor. İşi olan sözleşme bekleyen eski
  senaryolar imzadan sonra bunu çağırır (kurum sahibi, varsayılan form).
*/
export async function sozlesmeyiDevret(db, kullanici, jeton, { oncelik = "normal", sorumlu = null, not = null, yanitlar = {} } = {}) {
  await rol(db, "postgres");
  const { rows: [sozlesme] } = await db.query(
    `select id from public.crm_contracts where access_token_hash = encode(extensions.digest($1, 'sha256'), 'hex')`, [jeton]);
  await rol(db, "authenticated", kullanici);
  const { rows: [sonuc] } = await db.query(
    `select public.operasyona_devret($1, $2, $3, $4, $5::jsonb) as is_id`,
    [sozlesme.id, sorumlu, oncelik, not, JSON.stringify(yanitlar)]);
  return sonuc.is_id;
}

export async function rol(db, ad, kullaniciId = null) {
  await db.exec("reset role");
  const claims = ad === "postgres" ? "" : JSON.stringify({ sub: kullaniciId ?? "", role: ad });
  await db.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
  if (ad !== "postgres") await db.exec(`set local role ${ad}`);
}

/** Sorgunun hata vermesini bekler; işlemi bozmadan (savepoint) döner. */
export async function reddedilir(db, sql, params, desen) {
  await db.exec("savepoint beklenen_hata");
  try {
    await db.query(sql, params);
  } catch (hata) {
    await db.exec("rollback to savepoint beklenen_hata");
    if (!desen.test(hata.message)) {
      throw new Error(`Beklenmeyen hata: ${hata.message} (beklenen ${desen})`);
    }
    return hata;
  }
  await db.exec("release savepoint beklenen_hata");
  throw new Error(`Sorgu reddedilmeliydi: ${sql}`);
}
