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

// Supabase public şemasındaki tablolara bu üç role varsayılan olarak her hakkı
// verir; asıl kapıyı RLS tutar. Döküm tablo yetkilerini içermeyebilir.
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

  Döküm yenilenince bu liste BOŞALTILIR: dolu kalırsa migration iki kez
  uygulanır ve (bir işlevi yeniden yaratan migration'da) anlık
  görüntüdeki yeni gövdeyi eskisine döndürebilir — npm run
  check:db-testleri tam bunu arıyor.
*/
export const BEKLEYEN_MIGRATIONLAR = [
  // Döküm 28.10.2026'da yenilendi; sonrası burada. Migration canlıya
  // uygulanıp döküm yenilenince listeden çıkar (iki kez uygulanmasın).
  "20261028083410_site_formu_arvobook_ve_diller.sql",
  "20261028145027_ek_kullanici_kdv_dahil.sql",
  "20261028145415_site_formu_arvocal.sql",
  "20261028155350_proforma_alici.sql",
  "20261028165823_paytr_kart_saklama.sql",
  "20261029112549_departman_yonetim_adi_korumasi.sql",
  "20261029152535_platform_tahsilat_aylik.sql",
  "20261029160309_otomatik_proforma.sql",
  "20261029162437_sozlesme_onaylari.sql",
  "20261029181748_personel_satis_hedefleri.sql",
  "20261030062700_proforma_arc_urunu.sql",
  "20261030065444_maas_ve_hakedis.sql",
  "20261030080627_teklif_revizyonu_kapat.sql",
  "20261102083212_platform_duyurulari.sql",
  "20261102101259_lisans_kapanis_tarihi.sql",
  "20261102131114_platform_musteri_notlari.sql",
  "20261102134522_hazir_yanit_ve_secili_duyuru.sql",
  "20261102181453_konsol_paket_limitleri_ve_kurucu_alanlari.sql",
  "20261102190813_proforma_silme_korumasi.sql",
  "20261102192458_platform_sema_eksikleri.sql",
  "20261102205003_lisans_kayip_nedeni.sql",
  "20261103062213_kurucu_bildirim_sayim_dizini.sql",
  "20261103065144_konsol_ana_ozeti.sql",
  "20261103142231_sozlesme_imza_son_tarihi.sql",
  "20261103144006_sozlesmeye_ozel_maddeler.sql",
  "20261127182525_fiyat_yayim_kapsam_kilidi.sql",
  "20261127191104_fiyat_yayim_onaylanan_satirlar.sql",
  "20261128114027_fiyat_listesi_para_birimi.sql",
  "20261128120350_lisans_para_birimi_ve_usd_anahtari.sql",
  "20261128122145_fiyat_para_birimi_anahtari.sql",
  "20261128122230_odeme_para_birimi_dogrulamasi.sql",
  "20261128133418_para_birimi_iso_kisitlari.sql",
  "20261128140008_tahsilat_ozeti_birim_kirilimi.sql",
  "20261128150343_odeme_istegi_beklenen_tutar.sql",
  "20261128151822_ilk_satin_almada_birim_serbest.sql",
  "20261128153345_odeme_istegi_kiraci_guncelleme.sql",
  "20261128164703_tahsilat_aylik_birim_kirilimi.sql",
  "20261128170819_bireysel_plan_para_birimi.sql",
  "20261130130628_planli_bakim_duyurulari.sql",
  "20261130135545_bakim_yeniden_deneme_talebi.sql",
  "20261130223346_bakim_tablolarinda_authenticated_yetkisi.sql",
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
 * Dosyayı test listesinden tamamen çıkarmak da yanlış: döküm TABLO ve
 * SÜTUN yetkilerini taşımıyor, düzenek de Supabase varsayılanını taklit
 * edip her tabloyu anon'a açıyor. O migration'ın
 * `revoke all on table … from anon` satırı gitseydi "anon erişemiyor"
 * senaryosu hiçbir şey ölçmeyen, ama yeşil kalan bir teste dönerdi.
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
