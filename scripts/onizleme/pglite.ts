/*
  ÖNİZLEMENİN GERÇEK VERİTABANI (28.11.2026).

  Sahte istemci okumaları örnek veriden cevaplıyor ve YAZMALARI
  simüle ediyordu: "onaylandı" diye görünen bir ekran hiçbir şey
  kaydetmiyordu. Arayüzden başlatılan bir işlemin gerçekten kayda
  geçtiğini, yenileyince doğru durumun göründüğünü ve YETKİSİZ bir
  hesabın reddedildiğini göstermenin tek yolu, altta gerçek bir
  veritabanı olması.

  Burada PGlite var: canlı şemanın tamamı (supabase/schema/canli-sema.sql)
  — tablolar, görünümler, işlevler, tetikleyiciler ve RLS politikaları.
  tests/db ile AYNI kurulum; o yüzden kurulum kodu da oradan geliyor,
  ikinci bir kopya tutulmuyor.

  OTURUM: her sorgudan önce rol ve JWT iddiası ayarlanıyor
  (`set role authenticated` + `request.jwt.claims`), yani RLS gerçekten
  işliyor. Hangi hesabın oturumu olduğu çerezden geliyor
  (`onizleme_oturum`), böylece tarayıcıda hesap değiştirip yetkisiz
  erişimi aynı turda sınayabiliyoruz.

  ÜRETİMDE YOK: yalnızca ARVOOS_ONIZLEME=1 + ARVOOS_ONIZLEME_DB=1 ile
  kuruluyor ve önizleme bayrağı üretim derlemesini durduruyor.
*/
import { SOZLESME_SURUMU } from "@/lib/sozlesme/kullanim-sozlesmesi";

export const KURUCU = "99999999-9999-4999-8999-999999999999";
export const YETKISIZ = "88888888-8888-4888-8888-888888888888";
export const ARVO = "00000000-0000-4000-8000-000000000001";
export const MUSTERI = "11111111-1111-4111-8111-111111111111";
export const MUSTERI2 = "22222222-2222-4222-8222-222222222222";
/* Akademik müşteri pilotu (ARVOOS_ONIZLEME_AKADEMIK=1): kurum, yönetici ve kısıtlı satışçı. */
export const AKADEMIK = "abab0000-0000-4000-8000-000000000001";
/* Önizleme girişinin sabit parolası (yerel PGlite kopyası; gerçek hesap değil). */
export const ONIZLEME_GIRIS_PAROLASI = "Onizleme-Giris-2026";
export const AKADEMIK_YONETICI = "abab0000-0000-4000-8000-000000000011";
export const AKADEMIK_SATIS = "abab0000-0000-4000-8000-000000000012";
/* İkinci kısıtlı satışçı: talep devri sınaması (#349). */
export const AKADEMIK_SATIS2 = "abab0000-0000-4000-8000-000000000013";
/* Satış şefi (manager): atama yetkili ama kurum sahibi olmayan çalışan (02.12.2026, dişli menüsünden temsilci atama). */
export const AKADEMIK_SEF = "abab0000-0000-4000-8000-000000000014";

type Pg = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
  exec: (sql: string) => Promise<unknown>;
};

/* HMR'de yeniden kurulmasın: şema yüklemesi saniyeler sürüyor ve her
   derlemede sıfırlanırsa tarayıcıdaki akış ortasında veri kaybolur. */
const KUTU = globalThis as unknown as { __onizlemeDb?: Promise<Pg> };

async function kur(): Promise<Pg> {
  /*
    tests/db/ortam.mjs: canlı şema + Supabase kabuğu + yetkiler. İKİNCİ
    BİR KOPYA TUTULMUYOR — kurulum tek yerde kalmalı, yoksa önizleme
    ile testler farklı bir şemada koşar.

    `turbopackIgnore` ve çalışma anında kurulan yol: paketleyici bu
    dosyayı İÇERİ ALMAMALI. Aldığında `import.meta.dirname` tanımsız
    kalıyor ve şema okuması "paths[0] must be of type string" ile
    düşüyordu.
  */
  const { pathToFileURL } = await import("node:url");
  const { join } = await import("node:path");
  const yol = pathToFileURL(join(process.cwd(), "tests/db/ortam.mjs")).href;
  const ortam = (await import(/* turbopackIgnore: true */ yol)) as { veritabani: () => Promise<Pg> };
  const db = await ortam.veritabani();
  await db.exec(TOHUM);
  if (process.env.ARVOOS_ONIZLEME_HATIRLATMA === "1") await db.exec(HATIRLATMA_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_UZUN_TUTAR === "1") await db.exec(UZUN_TUTAR_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_FDA === "1") await db.exec(FDA_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1") await db.exec(AKADEMIK_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_BIREYSEL_BELGE === "1") await db.exec(BIREYSEL_BELGE_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_TEST_OTURUMLARI === "1") await db.exec(TEST_OTURUMLARI_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_KONSOL_CRM === "1") await db.exec(KONSOL_CRM_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_KALABALIK === "1" && process.env.ARVOOS_ONIZLEME_AKADEMIK === "1") await db.exec(KALABALIK_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_KISITLI) await db.exec(kisitliTohum());
  if (process.env.ARVOOS_ONIZLEME_ERISIM_KAPALI === "1") await db.exec(ERISIM_KAPALI_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_MARKA) await db.exec(markaTohumu(process.env.ARVOOS_ONIZLEME_MARKA));
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_KURULUM === "tamam") await db.exec(KURULUM_TAMAM_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_LOGOLAR === "1") await db.exec(LOGOLAR_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_LOGOLAR?.startsWith("tuval")) await db.exec(tuvalLogoTohumu(process.env.ARVOOS_ONIZLEME_LOGOLAR === "tuval"));
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_TESLIM === "1") await db.exec(TESLIM_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_GONDERILMIS_TEKLIF === "1") await db.exec(GONDERILMIS_TEKLIF_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_ETKINLIK === "1") await db.exec(ETKINLIK_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_ISLER === "1") await db.exec(ISLER_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_HIZMET_DEVRI === "1") await db.exec(HIZMET_DEVRI_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_ISLER === "1" && process.env.ARVOOS_ONIZLEME_FINANS === "1") await db.exec(FINANS_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_ISLER === "1" && process.env.ARVOOS_ONIZLEME_FINANS === "1" && process.env.ARVOOS_ONIZLEME_EK_HIZMET_PLAN === "1") await db.exec(EK_HIZMET_PLAN_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_ISLER === "1" && process.env.ARVOOS_ONIZLEME_FINANS === "1" && process.env.ARVOOS_ONIZLEME_IMZA_TAKVIM === "1") await db.exec(IMZA_TAKVIM_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_ISLER === "1" && process.env.ARVOOS_ONIZLEME_FINANS === "1" && process.env.ARVOOS_ONIZLEME_TEDARIKCI === "1") await db.exec(TEDARIKCI_TOHUMU);
  /* Finans kalabalığı ayrıca FINANS_KALABALIK=1 ile de açılır: yayındaki önizlemede kaydırdıkça yükleme görülsün, ama
     KALABALIK'ın CRM'e eklediği 60 talep yayına girmesin (09.12.2026). */
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_ISLER === "1" && process.env.ARVOOS_ONIZLEME_FINANS === "1" && (process.env.ARVOOS_ONIZLEME_KALABALIK === "1" || process.env.ARVOOS_ONIZLEME_FINANS_KALABALIK === "1")) await db.exec(FINANS_KALABALIK_TOHUMU);
  /* Teklif/sözleşme kenar durumları (RPR-07 kabulü, 10.12.2026): YALNIZ yerel kabul sunucusunda açılır, yayındaki
     önizlemede yok — başka raporların sayılarını (RPR-00/01) değiştirir. */
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_FINANS === "1" && process.env.ARVOOS_ONIZLEME_TEKLIF_KALABALIK === "1") await db.exec(TEKLIF_KALABALIK_TOHUMU);
  /* Demo kurumda raporlar (imza tarihi eksik kabulü, 10.12.2026): YALNIZ yerel kabul sunucusunda; yayındaki önizlemede
     demo kurumun paketi değişmesin. */
  if (process.env.ARVOOS_ONIZLEME_DEMO_RAPOR === "1") await db.exec(DEMO_RAPOR_TOHUMU);
  /* Personel kalabalığı (RPR-05 kabulü, 10.12.2026): YALNIZ yerel kabul sunucusunda; satış/operasyon sayılarını değiştirir. */
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_ISLER === "1" && process.env.ARVOOS_ONIZLEME_PERSONEL_KALABALIK === "1") await db.exec(PERSONEL_KALABALIK_TOHUMU);
  /* İK prim kabulü (10.12.2026): kural, atama geçmişi, imzalı sözleşme, tahsilat/iade, hedef. FINANS'ın müşteri kayıtlarını kullanır. */
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_ISLER === "1" && process.env.ARVOOS_ONIZLEME_FINANS === "1" && process.env.ARVOOS_ONIZLEME_PRIM === "1") await db.exec(PRIM_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_ISLER === "1" && process.env.ARVOOS_ONIZLEME_BILDIRIM === "1") await db.exec(BILDIRIM_TOHUMU);
  /* Kurum içi mesajlar (13.12.2026): modül açık, Deniz–Merve bire bir sohbet, grup ve başka kurumda bir sohbet (erişim sınaması). */
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_MESAJ === "1") await db.exec(MESAJ_TOHUMU);
  /* Müşteri portalı ve soru-cevap devri (13.12.2026, 20261213191828): şablonlar + takip kodu sabit iki imzalı sözleşme. */
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_PORTAL === "1") await db.exec(PORTAL_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_PORTAL === "1") await db.exec(PORTAL_MARKA_TOHUMU);
  /* Analitik (17.12.2026): canlıda 20261022092820 modül satırını ve her kuruma KAPALI satırı yazıyor; döküm veri taşımadığı için önizlemede modül HİÇ yoktu ve sayfa her rolde "modül kapalı"ya düşüyordu. */
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_ANALITIK === "1") await db.exec(ANALITIK_TOHUMU);
  /* Doçentlik puan hesaplayıcısı (13.12.2026, 20261213200910 + 20261213213533): kurumda açık, demo + resmî taslak set, iki aday talebi. */
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_DOCENTLIK === "1") {
    const { readFileSync } = await import("node:fs");
    await db.exec(docentlikTohumu(
      readFileSync(join(process.cwd(), "tests/fixtures/docentlik-saglik-kurallari.json"), "utf8"),
      readFileSync(join(process.cwd(), "lib/docentlik/resmi/saglik-bilimleri.json"), "utf8"),
      readFileSync(join(process.cwd(), "tests/fixtures/docentlik-ornek-beyan.json"), "utf8"),
      readFileSync(join(process.cwd(), "tests/fixtures/docentlik-ornek-beyan-egitim.json"), "utf8"),
    ));
    /* Ekim 2026 PDF test setleri (16.12.2026). Gerçek ArvoAI kabulü boş başlamak ister (PDF'i kendisi yükler): ARVOOS_ONIZLEME_DOCENTLIK_SETSIZ=1. */
    if (process.env.ARVOOS_ONIZLEME_DOCENTLIK_SETSIZ !== "1") {
      const oku = (ad: string) => readFileSync(join(process.cwd(), "tests/fixtures", ad), "utf8");
      await db.exec(docentlikPdfSetleriTohumu(oku("docentlik-arvoai-egitim.json"), oku("uak/egitim-sayfa-metinleri.json"), oku("docentlik-arvoai-kaydi.json"), oku("uak/saglik-sayfa-metinleri.json")));
      /* Onaylı + eski set (17.12.2026, performans turu 4): yalnız ölçüm ve kabul için, varsayılan tohumu değiştirmez. */
      if (process.env.ARVOOS_ONIZLEME_KRITER_ONAYLI === "1") await db.exec(KRITER_ONAYLI_TOHUMU);
    }
  }
  /* ArvoLab ara paylaşımı (14.12.2026): ArvoLab kopyası verildiyse kurumun ArvoLab lisansı açık, İŞ-1006'nın sözleşmesinde sabit takip kodu. */
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1" && process.env.ARVOOS_ONIZLEME_ISLER === "1" && process.env.ARVOOS_ONIZLEME_ARVOLAB_DIZIN) await db.exec(ARVOLAB_ARA_TOHUMU);
  if (grupKurulumu()) await db.exec(grupKurulumu() as string);
  /* Önizleme girişi (17.12.2026): e-postası olan her kullanıcının parolası aynı sabit; yalnızca bu yerel kopyada. */
  await db.exec(`update auth.users set encrypted_password = extensions.crypt('${ONIZLEME_GIRIS_PAROLASI}', extensions.gen_salt('bf', 4)) where email is not null and encrypted_password is null`);
  await istatistikTopla(db);
  console.warn("[onizleme] PGlite hazır: canlı şema + örnek veri, RLS açık.");
  return db;
}

export function veritabani(): Promise<Pg> {
  KUTU.__onizlemeDb ??= kur();
  return KUTU.__onizlemeDb;
}

/**
 * Akışı baştan koşturmak için veriyi tohuma döndürür.
 *
 * Kabul betiği ödemeyi onaylıyor, talebi yanıtlıyor ve fiyatı
 * yayımlıyor; ikinci koşuda o kayıtlar artık "bekleyen" değil ve
 * betik hiçbir şey bulamıyordu. Sıfırlama YALNIZCA önizlemede var.
 */
export function sifirla() {
  return kilitli(sifirlaKilitsiz);
}
async function sifirlaKilitsiz() {
  const db = await veritabani();
  await oturumAc(db, null);
  await db.exec(`
    delete from public.support_messages;
    delete from public.support_tickets;
    delete from public.organization_payment_requests;
    delete from public.platform_subscription_requests;
    delete from public.platform_fiyat_listesi where kod in ('arvoos-baslangic', 'arvoos-kurumsal', 'arvolab-arastirmaci');
    /*
      DUYURULAR DA SİLİNİYOR (30.11.2026). Yazma akışı denemesi duyuru
      gönderiyor; sıfırlama onu bırakınca Duyuru ekranının "Gönderilenler"
      tablosu doluyor ve ölçüm başka bir şeyi hedef alıyordu — koşular
      arasında rakam değişiyor, ekran değişmiyordu. Sıfırlama "aynı
      veriyle ölç" sözünü tutmazsa ölçümün karşılaştırılabilirliği yok.
    */
    delete from public.notification_user_reads;
    delete from public.notification_user_dismissals;
    delete from public.notifications;
    /* Duyuru GEÇMİŞİ ayrı tabloda: ekran buradan okuyor,
       notifications ise kurumların panel bildirimi. */
    delete from public.platform_duyurulari;
    /* Planlı bakım da öyle (30.11.2026): sıfırlamadan sonra geçmiş
       dolu kalıyordu ve ürün süzgecinin sayıları koşudan koşuya
       değişiyordu — "aynı veriyle ölç" sözü tutulmuyordu. Gönderimler
       kaskatla gidiyor, yine de açıkça siliniyor (sıra okunabilir
       olsun). */
    delete from public.platform_bakim_gonderimleri;
    delete from public.platform_bakim_duyurulari;
  `);
  await db.exec(TOHUM);
  if (process.env.ARVOOS_ONIZLEME_HATIRLATMA === "1") await db.exec(HATIRLATMA_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_UZUN_TUTAR === "1") await db.exec(UZUN_TUTAR_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_FDA === "1") await db.exec(FDA_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_AKADEMIK === "1") await db.exec(AKADEMIK_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_BIREYSEL_BELGE === "1") await db.exec(BIREYSEL_BELGE_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_TEST_OTURUMLARI === "1") await db.exec(TEST_OTURUMLARI_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_KONSOL_CRM === "1") await db.exec(KONSOL_CRM_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_KALABALIK === "1" && process.env.ARVOOS_ONIZLEME_AKADEMIK === "1") await db.exec(KALABALIK_TOHUMU);
  if (process.env.ARVOOS_ONIZLEME_KISITLI) await db.exec(kisitliTohum());
  if (process.env.ARVOOS_ONIZLEME_ERISIM_KAPALI === "1") await db.exec(ERISIM_KAPALI_TOHUMU);
  if (grupKurulumu()) await db.exec(grupKurulumu() as string);
  /* Önizleme girişi (17.12.2026): e-postası olan her kullanıcının parolası aynı sabit; yalnızca bu yerel kopyada. */
  await db.exec(`update auth.users set encrypted_password = extensions.crypt('${ONIZLEME_GIRIS_PAROLASI}', extensions.gen_salt('bf', 4)) where email is not null and encrypted_password is null`);
  await istatistikTopla(db);
}

/*
  PLANLAYICI İSTATİSTİĞİ (14.12.2026, performans turu). Tohum yazıldıktan
  sonra ANALYZE. Eskiden hiç alınmıyordu: PGlite'ta otomatik analiz
  (autovacuum) yok, her tablo "satır sayısı bilinmiyor" (reltuples -1)
  görünüyordu ve planlayıcı İşler görünümünde sözleşme/fırsat tablolarını
  her iş için baştan tarıyordu (hash join yerine iç içe döngü). İşler
  listesi önizlemede 7,2 s sürüyordu; aynı sorgu ANALYZE'dan sonra
  2,8 s → 0,4 s. Canlıda Supabase'in otomatik analizi bunu zaten yapıyor;
  bu satır önizlemeyi canlının planlayıcısına yaklaştırıyor, ürünü
  hızlandırmıyor — ölçüm raporunda ayrı yazılır.
*/
async function istatistikTopla(db: Pg) {
  await db.exec("reset role");
  await db.exec("analyze");
}

/*
  SOL MENÜ MARKA ALANI (03.12.2026) — `ARVOOS_ONIZLEME_MARKA`.
  Marka alanının üç hâli (app/panel/os/os-yan-marka.tsx) AkademikMerkez
  üzerinde görülebilsin diye:
    alan-logo → doğrulanmış özel alan adı + kurum logosu
    alan      → doğrulanmış özel alan adı, logo yok (kurum adı)
    bekliyor  → alan adı tanımlı ama doğrulanmamış (ArvoOS düzeni)
    (ayarsız) → alan adı yok (ArvoOS düzeni)
  Logo tohumda gömülü örnek SVG (kurgusal kurum); dış adrese gitmez.
*/
const ORNEK_LOGO = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyODAiIGhlaWdodD0iNDgiIHZpZXdCb3g9IjAgMCAyODAgNDgiPjxyZWN0IHg9IjIiIHk9IjYiIHdpZHRoPSIzNiIgaGVpZ2h0PSIzNiIgcng9IjgiIGZpbGw9IiMwQjJBNUIiLz48dGV4dCB4PSIyMCIgeT0iMzEiIGZvbnQtZmFtaWx5PSJBcmlhbCxIZWx2ZXRpY2Esc2Fucy1zZXJpZiIgZm9udC1zaXplPSIxNiIgZm9udC13ZWlnaHQ9IjcwMCIgZmlsbD0iI2ZmZiIgdGV4dC1hbmNob3I9Im1pZGRsZSI+QU08L3RleHQ+PHRleHQgeD0iNTAiIHk9IjMxIiBmb250LWZhbWlseT0iQXJpYWwsSGVsdmV0aWNhLHNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iMTciIGZvbnQtd2VpZ2h0PSI3MDAiIGZpbGw9IiMwQjJBNUIiPkFrYWRlbWlrTWVya2V6PC90ZXh0Pjwvc3ZnPg==";
function markaTohumu(kip: string): string {
  const durum = kip === "bekliyor" ? "pending" : "verified";
  const logo = kip === "alan-logo" ? `'${ORNEK_LOGO}'` : "null";
  return `update public.organizations set custom_domain = 'panel.akademikmerkez.test', custom_domain_status = '${durum}', logo_url = ${logo} where id = '${AKADEMIK}';`;
}

/*
  AYARLAR → KURUMSAL KİMLİK LOGOLARI (15.12.2026) — `ARVOOS_ONIZLEME_LOGOLAR=1`.
  AkademikMerkez'e normal (renkli) logo ve koyu zemin için ters logo:
  Ayarlar'daki iki önizleme kendi zemininde görülebilsin. Önizlemenin
  depolama taklidi yüklenen dosyayı saklamadığı için yükleme yoluyla
  gösterilemiyor. AkademikMerkez'in alan adı yok: takip girişi bu
  logolarla da yalnızca ArvoOS göstermeli (logo yüklemek markayı açmaz).
  Kurulum ve belge ekranlarını değiştirdiği için yayında AÇILMAZ.
*/
const LOGOLAR_TOHUMU = `update public.organizations set logo_url = '${ORNEK_LOGO}', logo_acik_url = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyODAiIGhlaWdodD0iNDgiIHZpZXdCb3g9IjAgMCAyODAgNDgiPjxyZWN0IHg9IjIiIHk9IjYiIHdpZHRoPSIzNiIgaGVpZ2h0PSIzNiIgcng9IjgiIGZpbGw9IiNmZmYiLz48dGV4dCB4PSIyMCIgeT0iMzEiIGZvbnQtZmFtaWx5PSJBcmlhbCxIZWx2ZXRpY2Esc2Fucy1zZXJpZiIgZm9udC1zaXplPSIxNiIgZm9udC13ZWlnaHQ9IjcwMCIgZmlsbD0iIzBCMkE1QiIgdGV4dC1hbmNob3I9Im1pZGRsZSI+QU08L3RleHQ+PHRleHQgeD0iNTAiIHk9IjMxIiBmb250LWZhbWlseT0iQXJpYWwsSGVsdmV0aWNhLHNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iMTciIGZvbnQtd2VpZ2h0PSI3MDAiIGZpbGw9IiNmZmYiPkFrYWRlbWlrTWVya2V6PC90ZXh0Pjwvc3ZnPg==' where id = '${AKADEMIK}';`;

/*
  BOŞLUKLU TUVALDEKİ LOGO (18.12.2026) — `ARVOOS_ONIZLEME_LOGOLAR=tuval`
  ya da `tuval-normal`. AkademikMerkez'in canlıdaki logo dosyalarının
  BİÇİMİ: normal logo 1920×1080'lik saydam tuvalin ortasında ince bir
  şerit, ters logo kenarlarına kırpılmış 2017×430. Çizim ve dosya
  kurgusal (gerçek logo kopyalanmadı); giriş ekranının ve panelin logoyu
  görünür alanına göre çizdiği (app/_components/kurum-logosu) bununla
  sınanıyor. `tuval-normal` ters logoyu boş bırakır: "ters logo yoksa
  normal logo" dönüşü.
*/
const TUVAL_NORMAL = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080"><rect x="160" y="370" width="340" height="340" rx="60" fill="#012244"/><text x="330" y="590" font-family="Arial,Helvetica,sans-serif" font-size="170" font-weight="700" fill="#fff" text-anchor="middle">AM</text><text x="560" y="600" font-family="Arial,Helvetica,sans-serif" font-size="190" font-weight="700" fill="#012244" textLength="1200" lengthAdjust="spacingAndGlyphs">AkademikMerkez</text></svg>`;
const TUVAL_TERS = `<svg xmlns="http://www.w3.org/2000/svg" width="2017" height="430" viewBox="0 0 2017 430"><rect x="0" y="0" width="430" height="430" rx="76" fill="#fff"/><text x="215" y="285" font-family="Arial,Helvetica,sans-serif" font-size="215" font-weight="700" fill="#012244" text-anchor="middle">AM</text><text x="500" y="300" font-family="Arial,Helvetica,sans-serif" font-size="240" font-weight="700" fill="#fff" textLength="1510" lengthAdjust="spacingAndGlyphs">AkademikMerkez</text></svg>`;
const svgAdresi = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
function tuvalLogoTohumu(tersVar: boolean): string {
  return `update public.organizations set logo_url = '${svgAdresi(TUVAL_NORMAL)}', logo_acik_url = ${tersVar ? `'${svgAdresi(TUVAL_TERS)}'` : "null"} where id = '${AKADEMIK}';`;
}

/*
  ANA EKRAN KURULUM DURUMU (03.12.2026) — `ARVOOS_ONIZLEME_KURULUM=tamam`.
  Tohumdaki AkademikMerkez'in kurulumu varsayılan olarak EKSİK (resmi
  bilgi, logo, kaşe-imza ve karşılama sihirbazı yok): ana ekranda
  "Kuruluma devam et" ve ilerleme kartı görünür. Bu kip zorunlu adımların
  hepsini tamamlar (app/panel/page.tsx'teki ölçütler): ikisi de kalkmalı.
  Vergi no ve IBAN kurgusal; yalnızca sağlama denetimini geçecek biçimde.
*/
const KURULUM_TAMAM_TOHUMU = `
update public.organizations
   set legal_name = 'AkademikMerkez Danışmanlık', legal_address = 'Örnek Mah. Deneme Sok. No: 1', legal_city = 'İstanbul',
       legal_district = 'Kadıköy', tax_office = 'Kadıköy', tax_number = '1000000000', iban = 'TR460001000000000000012345',
       logo_url = coalesce(logo_url, '${ORNEK_LOGO}'), signature_stamp_url = '${ORNEK_LOGO}'
 where id = '${AKADEMIK}';
insert into public.organization_onboarding (organization_id, current_step, legal_name, primary_color, completed_at, completed_by, created_at, updated_at)
values ('${AKADEMIK}', 4, 'AkademikMerkez Danışmanlık', '#0B2A5B', now(), '${AKADEMIK_YONETICI}', now(), now())
on conflict do nothing;
`;

/*
  BU HAFTA TESLİM (03.12.2026) — `ARVOOS_ONIZLEME_TESLIM=1`.
  Ana ekranın "Bu hafta teslim" kartı ve işler listesinin ?termin=bu-hafta
  süzgeci için sınır durumları (Türkiye günü; hafta pazar biter):
    bugün (devam ediyor) ve bu pazar (planlandı) → SAYILIR (pazar günü
    ikisi aynı gün, yine 2);
    dün (beklemede, gecikmiş), gelecek pazartesi, bugün tamamlanmış ve
    bugün iptal edilmiş → SAYILMAZ. Beklenen sayı 2.
*/
const TESLIM_TOHUMU = `
with g as (select (now() at time zone 'Europe/Istanbul')::date as bugun)
insert into public.operation_workflows (organization_id, title, customer_name, status, priority, due_date, created_by, waiting_party, delivered_at)
select '${AKADEMIK}', x.baslik, x.musteri, x.durum, 'normal', x.termin, '${AKADEMIK_YONETICI}', 'us', x.teslim
from g, lateral (values
  ('Bugün teslim: veri analizi raporu', 'Ege Üniversitesi', 'in_progress', g.bugun, null::timestamptz),
  ('Pazar teslim: literatür taraması', 'Ankara Üniversitesi', 'planned', g.bugun + (7 - extract(isodow from g.bugun)::int), null),
  ('Dün teslim (gecikmiş): anket analizi', 'Hacettepe Üniversitesi', 'blocked', g.bugun - 1, null),
  ('Gelecek hafta: tez biçim kontrolü', 'Gazi Üniversitesi', 'planned', g.bugun + (8 - extract(isodow from g.bugun)::int), null),
  ('Bugün tamamlandı: makale dil kontrolü', 'ODTÜ', 'completed', g.bugun, now()),
  ('Bugün iptal: ölçek uyarlama', 'Marmara Üniversitesi', 'cancelled', g.bugun, null)
) as x(baslik, musteri, durum, termin, teslim);
`;

/*
  İŞLER LİSTESİ (03.12.2026) — `ARVOOS_ONIZLEME_ISLER=1`. Tohumda birkaç
  iş vardı: İşler'in sayfalaması (50/sayfa), Aşama sütunu, "Onay
  bekleyen" kartı ve sorumlu süzgeci sınanamıyordu. 60 iş, beş aşamalı
  görev planıyla (Araştırma → Analiz → İşleme → Yazım → Kontrol):
    durum: i%10=0 tamamlandı · i%10=9 beklemede · i%3=0 planlandı · kalanı devam;
    sorumlu: i%4 → Deniz, Merve, Emre, atanmamış (Merve RLS'te yalnızca kendi işlerini görür);
    termin: bugün + ((i*7) % 40 − 8) → gecikmiş, bu hafta ve ileri tarihler;
    görev: ilk (i%5) görev tamam, sıradaki devam; i%7=0 ise sıradaki "kontrolde" (onay bekleyen).
  Tetikleyici her işe kurumun standart görevlerini ekliyor; tohum onları
  silip kendi planını yazıyor (ölçümün beklenen aşamaları sabit kalsın).
*/
const ISLER_TOHUMU = `
with g as (select (now() at time zone 'Europe/Istanbul')::date as bugun)
insert into public.operation_workflows (id, organization_id, title, customer_name, status, priority, start_date, due_date,
  assigned_employee_id, created_by, waiting_party, created_at, updated_at, delivered_at)
select ('abab9000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, '${AKADEMIK}',
  (array['Tez istatistik analizi','Literatür taraması','Makale dil kontrolü','Anket veri analizi','Ölçek uyarlama','Tez biçim kontrolü'])[1 + i % 6] || ' · İŞ-' || (1000 + i),
  (array['Ege Üniversitesi','Ankara Üniversitesi','Gazi Üniversitesi','Hacettepe Üniversitesi','ODTÜ','Marmara Üniversitesi','Dokuz Eylül Üniversitesi','İstanbul Üniversitesi'])[1 + i % 8],
  case when i % 10 = 0 then 'completed' when i % 10 = 9 then 'blocked' when i % 3 = 0 then 'planned' else 'in_progress' end,
  (array['normal','high','low','urgent','normal'])[1 + i % 5],
  g.bugun - 20, g.bugun + ((i * 7) % 40 - 8),
  case i % 4 when 0 then 'abab1000-0000-4000-8000-000000000011'::uuid when 1 then 'abab1000-0000-4000-8000-000000000012'::uuid
    when 2 then 'abab1000-0000-4000-8000-000000000013'::uuid else null end,
  '${AKADEMIK_YONETICI}', 'us', now() - make_interval(hours => i * 5), now() - make_interval(hours => i * 2),
  case when i % 10 = 0 then now() - interval '1 day' else null end
from g, generate_series(1, 60) as i;
delete from public.operation_steps where workflow_id::text like 'abab9000-%';
insert into public.operation_steps (organization_id, workflow_id, title, phase_title, sort_order, is_completed, completed_at, status, created_at)
select '${AKADEMIK}', ('abab9000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, a.baslik, a.asama, a.sira * 10,
  (i % 10 = 0 or a.sira <= i % 5),
  case when i % 10 = 0 or a.sira <= i % 5 then now() - interval '2 days' else null end,
  case when i % 10 = 0 or a.sira <= i % 5 then 'done'
       when a.sira = i % 5 + 1 then case when i % 7 = 0 then 'review' else 'in_progress' end
       else 'planned' end,
  now() - make_interval(hours => i * 5)
from generate_series(1, 60) as i,
  lateral (values (1, 'Kaynak taraması', 'Araştırma'), (2, 'Veri analizi', 'Analiz'), (3, 'Bulguların işlenmesi', 'İşleme'),
                  (4, 'Rapor yazımı', 'Yazım'), (5, 'Son kontrol', 'Kontrol')) as a(sira, baslik, asama);

/*
  MESAJ VE YORUM ÇEKMECELERİ (07.12.2026). İŞ-1004 (Deniz'in işi) imzalı
  SZL-1049'a bağlanıyor; böylece iş detayında müşteri sohbeti açık ve
  müşterinin takip ekranı aynı yazışmayı gösteriyor. Örnek yazışma:
  müşterinin mesajları solda, ekibin yanıtları sağda; biri düzenlenmiş
  (Düzenlendi), biri silinmiş (Bu mesaj silindi). Hepsi 5 dakikadan
  ESKİ — düzenleme penceresi kabul betiğinin kendi gönderdiği mesajla
  sınanıyor (tohum sunucu açılışında yazılıyor, süre o anda başlardı).
  Selin'in mesajı "başkasının mesajında menü yok" sınaması için.
*/
update public.operation_workflows set contract_id = 'abab4000-0000-4000-8000-000000001049', customer_name = 'Hakan Öztürk',
  title = 'Makale dil düzenleme · İŞ-1004'
  where id = 'abab9000-0000-4000-8000-000000000004';
update public.crm_contracts set workflow_id = 'abab9000-0000-4000-8000-000000000004'
  where id = 'abab4000-0000-4000-8000-000000001049';
delete from public.customer_file_messages where workflow_id = 'abab9000-0000-4000-8000-000000000004';
insert into public.customer_file_messages
  (organization_id, contract_id, workflow_id, sender_type, sender_user_id, sender_name, body, read_at, created_at, edited_at, deleted_at)
values
  ('${AKADEMIK}', 'abab4000-0000-4000-8000-000000001049', 'abab9000-0000-4000-8000-000000000004', 'customer', null, 'Hakan Öztürk',
   'Merhaba, makalenin son hâlini yükledim. Hakem yorumlarına göre giriş bölümünü de elden geçirebilir misiniz?', now() - interval '2 days', now() - interval '2 days 3 hours', null, null),
  ('${AKADEMIK}', 'abab4000-0000-4000-8000-000000001049', 'abab9000-0000-4000-8000-000000000004', 'staff', '${AKADEMIK_SEF}', 'Selin Aydın',
   'Merhaba Hakan Bey, dosyanız elimize ulaştı. Giriş bölümünü de kapsama aldık; perşembe gününe kadar ilk turu paylaşacağız.', null, now() - interval '2 days 2 hours', null, null),
  ('${AKADEMIK}', 'abab4000-0000-4000-8000-000000001049', 'abab9000-0000-4000-8000-000000000004', 'staff', '${AKADEMIK_YONETICI}', 'Deniz Yılmaz',
   '', null, now() - interval '1 day 5 hours', null, now() - interval '1 day 5 hours' + interval '2 minutes'),
  ('${AKADEMIK}', 'abab4000-0000-4000-8000-000000001049', 'abab9000-0000-4000-8000-000000000004', 'staff', '${AKADEMIK_YONETICI}', 'Deniz Yılmaz',
   'İlk tur düzeltmeler hazır: dil düzenlemesi tamamlandı, giriş bölümünde iki paragrafı yeniden yazdık. Kontrol edip dönüş yapabilir misiniz?', null, now() - interval '1 day 4 hours', now() - interval '1 day 4 hours' + interval '1 minute', null),
  ('${AKADEMIK}', 'abab4000-0000-4000-8000-000000001049', 'abab9000-0000-4000-8000-000000000004', 'customer', null, 'Hakan Öztürk',
   'Teşekkürler, inceledim. Tablo 2''nin başlığında küçük bir düzeltme rica edeceğim; gerisi çok iyi.', null, now() - interval '3 hours', null, null);
delete from public.crm_internal_comments where context_id = 'abab9000-0000-4000-8000-000000000004';
insert into public.crm_internal_comments (organization_id, opportunity_id, context_type, context_id, body, created_by, created_at)
values
  ('${AKADEMIK}', 'abab2000-0000-4000-8000-000000000007', 'operation', 'abab9000-0000-4000-8000-000000000004',
   'Müşteri giriş bölümünü de istedi; kapsam sözleşmede yok ama küçük bir ek, ücret almadan yapıyoruz.', '${AKADEMIK_SEF}', now() - interval '2 days 1 hour'),
  ('${AKADEMIK}', 'abab2000-0000-4000-8000-000000000007', 'operation', 'abab9000-0000-4000-8000-000000000004',
   'İlk tur gönderildi. Tablo başlıkları APA 7''ye göre kontrol edilecek, son kontrolü ben yapacağım.', '${AKADEMIK_YONETICI}', now() - interval '1 day 3 hours'),
  ('${AKADEMIK}', 'abab2000-0000-4000-8000-000000000007', 'operation', 'abab9000-0000-4000-8000-000000000004',
   'Müşteri Tablo 2 başlığını düzeltmemizi istedi; perşembe teslim için yeterli.', '${AKADEMIK_SEF}', now() - interval '2 hours');
/*
  YENİ DEVREDİLEN İŞLER (08.12.2026). Genel bakıştaki kart artık yalnızca
  operasyon_devirleri kaydı olan planlanan işleri gösteriyor. Eskiden
  (3ba65185) bütün planlanan işler geliyordu ve tohumda hiç devir kaydı
  yoktu; kart önizlemede boş kalır, "atanmamış önce" sırası da
  sınanamazdı. Tek bir ATANMIŞ devir: SZL-1053 → İŞ-1006 (Emre,
  planlandı). Kabul betiği SZL-1052'yi sorumlusuz devredip onun bu işin
  ÜSTÜNE geldiğini ölçüyor. Kayıt canlıda yalnızca operasyona_devret ile
  doğar; burada sözleşme doğrudan işe bağlı yazılıyor (imzalı sözleşme
  sonradan güncellenemiyor).
*/
insert into public.crm_proposals
  (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status,
   access_token_hash, created_by, created_at, updated_at, view_count,
   tax_status, tax_rate, net_amount, tax_amount, gross_amount,
   payment_plan_type, payment_schedule, revision_no)
values ('abab3000-0000-4000-8000-000000001053', '${AKADEMIK}', 'abab2000-0000-4000-8000-000000000004',
        'TKL-1053', 'Tez istatistik analizi teklifi', 900000, 'TRY', 'accepted', repeat('1053', 16),
        '${AKADEMIK_SATIS}', now() - interval '9 days', now() - interval '5 days', 1,
        'included', 20.00, 750000, 150000, 900000, 'cash', '[]'::jsonb, 0)
on conflict (id) do nothing;
insert into public.crm_contracts
  (id, organization_id, opportunity_id, proposal_id, contract_no, title, scope, amount, currency,
   status, access_token_hash, created_by, created_at, updated_at, view_count,
   payment_plan_type, payment_plan, payment_schedule, work_plan, due_date, imza_son_tarihi,
   signed_name, signed_at, sent_at, workflow_id)
values ('abab4000-0000-4000-8000-000000001053', '${AKADEMIK}', 'abab2000-0000-4000-8000-000000000004',
        'abab3000-0000-4000-8000-000000001053', 'SZL-1053', 'Tez istatistik analizi sözleşmesi',
        'Tez verisinin istatistik analizi ve bulgular bölümü.', 900000, 'TRY',
        'signed', repeat('2531', 16), '${AKADEMIK_SATIS}', now() - interval '5 days', now() - interval '4 days', 1,
        'cash', 'Peşin', '[]'::jsonb, null, (now() at time zone 'Europe/Istanbul')::date + 20, null,
        'Ayşe Çelik', now() - interval '4 days', now() - interval '5 days', 'abab9000-0000-4000-8000-000000000006')
on conflict (id) do nothing;
update public.operation_workflows set contract_id = 'abab4000-0000-4000-8000-000000001053'
  where id = 'abab9000-0000-4000-8000-000000000006';
insert into public.operasyon_devirleri
  (organization_id, contract_id, workflow_id, devreden_user_id, devreden_ad, sorumlu_employee_id, oncelik, devir_notu, created_at)
values ('${AKADEMIK}', 'abab4000-0000-4000-8000-000000001053', 'abab9000-0000-4000-8000-000000000006',
        '${AKADEMIK_SATIS}', 'Merve Arslan', 'abab1000-0000-4000-8000-000000000013', 'normal',
        'Veri dosyası müşteriden geldi; analiz planı sözleşmedeki gibi.', now() - interval '4 days')
on conflict do nothing;
`;

/*
  ARVOLAB ARA PAYLAŞIMI (14.12.2026) — `ARVOOS_ONIZLEME_ARVOLAB_DIZIN=<ArvoLab kopyası>`
  (AKADEMIK + ISLER ile). Kurumun ArvoLab lisansı açık; İŞ-1006'nın
  (Emre'nin işi, SZL-1053, müşteri Ayşe Çelik) sözleşmesine sabit takip
  kodu AKM7L1 yazılıyor ki kabul betiği müşteri portalını açabilsin. ArvoLab tarafı boş başlar:
  çalışma iş sayfasındaki düğmeyle açılır.
*/
const ARVOLAB_ARA_TOHUMU = `
insert into public.organization_product_licenses
  (organization_id, product, status, plan_code, current_period_start, current_period_end, updated_at)
values ('${AKADEMIK}', 'arvolab', 'active', 'enterprise', now() - interval '10 days', now() + interval '20 days', now())
on conflict (organization_id, product) do update set status = 'active', current_period_end = excluded.current_period_end;
-- Müşteriye verilmiş kod tetikleyicide değişmez (arvo_contract_tracking_code); tohum yalnızca bu satır için onu atlar.
alter table public.crm_contracts disable trigger arvo_contract_tracking_code;
update public.crm_contracts set tracking_code = 'AKM7L1' where id = 'abab4000-0000-4000-8000-000000001053';
alter table public.crm_contracts enable trigger arvo_contract_tracking_code;
-- Portalın onaylı tasarımı (14.12.2026) "Sizden beklenen · 2 soru" ile çizildi: aynı dosyada iki bekleyen
-- operasyon sorusu, ki önizleme şeridi, "Soruları yanıtla" akışını ve sorulu ara sürümü birlikte göstersin.
insert into public.musteri_sorulari (id, organization_id, contract_id, opportunity_id, kaynak, soran_ad, soru, tur, secenekler, created_at) values
  ('abab7200-0000-4000-8000-000000000101', '${AKADEMIK}', 'abab4000-0000-4000-8000-000000001053', 'abab2000-0000-4000-8000-000000000004',
   'operasyon', 'Emre Kaya', 'Etik kurul onay yazınızın tarihi nedir?', 'tarih', '{}', now() - interval '2 days'),
  ('abab7200-0000-4000-8000-000000000102', '${AKADEMIK}', 'abab4000-0000-4000-8000-000000001053', 'abab2000-0000-4000-8000-000000000004',
   'operasyon', 'Emre Kaya', 'Kaynakçada kullanılacak atıf biçimi hangisi?', 'secenek', '{"APA 7","Vancouver","Kurumunuzun yazım kılavuzu"}', now() - interval '1 day')
on conflict (id) do nothing;
`;

/*
  GÖNDERİLMİŞ TEKLİF (03.12.2026) — `ARVOOS_ONIZLEME_GONDERILMIS_TEKLIF=1`.
  Tohumda gönderilmiş (yanıt bekleyen) teklif yoktu: ana ekranın ve CRM
  Genel Bakış'ın "Yanıt bekleyen teklifler" kartı yalnızca 0 ile
  sınanabiliyordu. Bu kip tek bir gönderilmiş, süresi dolmamış teklif
  ekler (teklif_grubu = 'sent'): kart 1 göstermeli ve Teklifler →
  Gönderildi listesinde TKL-2026 görünmeli. Talep kurum sahibinin
  temsilcisine atanmış; satışçı (Merve) RLS'te görmüyorsa kartı da 0.
*/
const GONDERILMIS_TEKLIF_TOHUMU = `
insert into public.crm_opportunities
  (id, organization_id, title, customer_name, contact_phone, stage, estimated_value, probability,
   source, assigned_employee_id, created_by, created_at, updated_at, request_details)
values ('abab2000-0000-4000-8000-000000000020', '${AKADEMIK}', 'Örnek: anket verisi analizi', 'Selin Korkmaz', '0533 222 33 44',
        'proposal', 0, 60, 'Web sitesi', 'abab1000-0000-4000-8000-000000000011', '${AKADEMIK_YONETICI}',
        now() - interval '3 days', now() - interval '2 days', '{"service_type":"İstatistik analiz"}'::jsonb)
on conflict (id) do nothing;
insert into public.crm_proposals
  (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status, sent_at, valid_until,
   access_token_hash, created_by, created_at, updated_at, view_count,
   tax_status, tax_rate, net_amount, tax_amount, gross_amount,
   payment_plan_type, payment_schedule, revision_no)
values ('abab3000-0000-4000-8000-000000000020', '${AKADEMIK}', 'abab2000-0000-4000-8000-000000000020',
        'TKL-2026', 'Örnek gönderilmiş teklif: anket verisi analizi', 2400000, 'TRY', 'sent', now() - interval '2 days',
        (now() at time zone 'Europe/Istanbul')::date + 14, repeat('f', 64),
        '${AKADEMIK_YONETICI}', now() - interval '2 days', now() - interval '2 days', 0,
        'included', 20.00, 2000000, 400000, 2400000, 'cash', '[]'::jsonb, 0)
on conflict (id) do nothing;
`;

/*
  SON ETKİNLİKLER (03.12.2026) — `ARVOOS_ONIZLEME_ETKINLIK=1`. Tohumda kayıt
  geçmişi (activity_logs) yoktu: ana ekranın "Son etkinlikler" bölümü
  yalnızca boş sınanabiliyordu. Zamanlar now()'a göre; beklenen sıra en
  yeni üstte. Yetki sınaması için iki satır yalnızca kurum sahibine açık:
  SZL-1049 (Deniz'in gizli talebi …007) ve operasyon işi (TESLIM tohumu
  varsa; Merve işleri RLS'te görmez). Merve kendi talebinin (…001)
  zincirini görür: aşama değişikliği ve SZL-1048 oluşturma.
*/
const ETKINLIK_TOHUMU = `
insert into public.activity_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata, created_at) values
  ('${AKADEMIK}', '${AKADEMIK_SATIS}', 'stage', 'crm_opportunity', 'abab2000-0000-4000-8000-000000000001',
   '{"opportunity_id":"abab2000-0000-4000-8000-000000000001","changes":[{"field":"stage","label":"Aşama","from":"Ön inceleme","to":"Akademik değerlendirme"}],"note":null}'::jsonb, now() - interval '25 minutes'),
  ('${AKADEMIK}', '${AKADEMIK_YONETICI}', 'create', 'crm_contract', 'abab4000-0000-4000-8000-000000001048',
   '{"opportunity_id":"abab2000-0000-4000-8000-000000000001","changes":[],"note":null}'::jsonb, now() - interval '2 hours'),
  ('${AKADEMIK}', '${AKADEMIK_YONETICI}', 'update', 'crm_contract', 'abab4000-0000-4000-8000-000000001049',
   '{"opportunity_id":"abab2000-0000-4000-8000-000000000007","changes":[{"field":"due_date","label":"Teslim tarihi","from":"","to":"10.12.2026"}],"note":null}'::jsonb, now() - interval '1 day'),
  ('${AKADEMIK}', '${AKADEMIK_YONETICI}', 'create', 'crm_opportunity', 'abab2000-0000-4000-8000-000000000003',
   '{"opportunity_id":"abab2000-0000-4000-8000-000000000003","changes":[],"note":null}'::jsonb, now() - interval '3 days');
insert into public.activity_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata, created_at)
select '${AKADEMIK}', '${AKADEMIK_YONETICI}', 'stage_move', 'operation_workflow', w.id::text,
       '{"opportunity_id":null,"changes":[],"note":null}'::jsonb, now() - interval '50 minutes'
from public.operation_workflows w
where w.organization_id = '${AKADEMIK}' and w.title = 'Bugün teslim: veri analizi raporu';
`;

/*
  HATIRLATMA SENARYOSU (28.11.2026) — yalnızca
  ARVOOS_ONIZLEME_HATIRLATMA=1 ile kuruluyor.

  Zamanlanmış iki hatırlatmanın müşteriye giden metnini ölçmek için
  dönem sonu TAM 7 GÜN sonra olan lisanslar gerekiyor (kademe 7);
  varsayılan tohumdaki lisanslar 20+ gün uzakta, yani hiçbir kademeye
  düşmüyor. Ayrı bir kurum kullanılıyor ki varsayılan tohumun
  ekranlardaki ölçülmüş rakamları DEĞİŞMESİN.

  Üç lisans, üç cevap: TRY (₺ ile gider), USD (USD ile gider) ve
  birimi bozulmuş olan (hiç gitmez, nedeni koşma kaydına yazılır).
  Üçüncüsü için check kısıtı GEÇİCİ olarak kaldırılıyor: canlıda
  oluşamayan bir satırı taklit etmenin tek yolu bu ve düzenek
  izole.
*/
/*
  GRUP İÇİ KURULUMLARI (29.11.2026) — `ARVOOS_ONIZLEME_GRUP_KURULUMU`.

  "Grup içi değer" iki kayıt türünü birden kapsıyor: grup markaları
  (grup_markasi) ve Arvo'nun kendi kaydı (kind='internal'). Üç kurulum
  da gerçek ve üçü de ayrı davranıyor; varsayılan tohumda YALNIZCA
  Arvo kaydı var, öteki ikisi ancak elle kurulabiliyordu.

    grup  → yalnızca grup markası (Arvo kaydı normal müşteriye çevrilir)
    ikisi → grup markası + Arvo kaydı
    yok   → ikisi de yok; sekme gizlenmeli
    (ayarsız) → yalnızca Arvo kaydı

  Görünürlük kuralının üç kurulumda da doğru çalıştığı böyle
  görülebiliyor; saf kural ve dört hâli tests/unit/grup-ici.test.ts'te.
*/
/*
  Kayıtlara İKİ BİRİMDE ücret yazılıyor: "Grup içi değer" toplamı TRY
  ve USD'yi AYRI göstermeli ve bu ancak iki birimli veriyle
  görülebiliyor. Ücretsiz tohumda toplam "₺0,00" çıkıyor ve ayrımın
  çalıştığı kanıtlanamıyordu.
*/
const ucretler = (kurum: string) => `
update public.organization_licenses
   set monthly_fee = 32500, para_birimi = 'TRY', license_status = 'active'
 where organization_id = '${kurum}';
insert into public.organization_product_licenses
  (organization_id, product, status, plan_code, monthly_fee, para_birimi,
   current_period_start, current_period_end, updated_at)
values ('${kurum}', 'arvolab', 'active', 'enterprise', 4900, 'USD',
        now() - interval '10 days', now() + interval '20 days', now())
on conflict (organization_id, product) do update
  set monthly_fee = excluded.monthly_fee, para_birimi = excluded.para_birimi,
      status = excluded.status, current_period_end = excluded.current_period_end;
`;
const GRUP_MARKASI_TOHUMU = `
update public.organizations set grup_markasi = true, name = 'AkademikMerkez'
 where id = '${MUSTERI2}';
` + ucretler(MUSTERI2);
const ARVO_MUSTERIYE = `
update public.organizations set kind = 'customer' where id = '${ARVO}';
`;
function grupKurulumu(): string | null {
  switch (process.env.ARVOOS_ONIZLEME_GRUP_KURULUMU) {
    /* Yalnızca Arvo: Arvo kaydına ücret yazılıyor (varsayılan tohumda yok). */
    case "arvo": return ucretler(ARVO);
    case "grup": return GRUP_MARKASI_TOHUMU + ARVO_MUSTERIYE;
    case "ikisi": return GRUP_MARKASI_TOHUMU + ucretler(ARVO);
    /* Hiçbiri: sekme GİZLENMELİ. Arvo kaydı normal müşteriye çevriliyor
       ve grup markası hiç kurulmuyor. */
    case "yok": return ARVO_MUSTERIYE;
    default: return null;
  }
}

/*
  UZUN TUTAR TOHUMU (29.11.2026) — `ARVOOS_ONIZLEME_UZUN_TUTAR=1`.

  Özet şeritleri ("Beklenen aylık", "Grup içi değer") tutarı kendi
  birimiyle yazıyor ve iki birim yan yana durabiliyor:
  "₺1.234.567,89 · 98.765,43 USD". 390 px'te bu tek maddeyi şeridin
  tamamından geniş yapıyor; yerleşim ancak gerçekten uzun bir değerle
  sınanabilir. Varsayılan tohum bilerek kısa kalıyor — ekranların
  olağan hâli de görülebilmeli — bu yüzden uzun değer AYRI bir
  anahtarla açılıyor (hatırlatma tohumuyla aynı kalıp).
*/
const UZUN_TUTAR_TOHUMU = `
update public.organization_licenses set monthly_fee = 123456789, para_birimi = 'TRY'
 where organization_id = '${MUSTERI}';
update public.organization_product_licenses set monthly_fee = 9876543, para_birimi = 'USD'
 where organization_id = '${MUSTERI}' and product = 'arvolab';
`;

/*
  FİNANS · DESTEK · AYARLAR TOHUMU (29.11.2026) —
  `ARVOOS_ONIZLEME_FDA=1`.

  Üç ekranın sadeleştirmesi ancak DOLU ekranda ölçülebiliyor ve
  varsayılan tohum iki yerde boş kalıyordu:

    1. Tahsilat listesi hiç kayıt içermiyor — "ilk kayda ulaşmak için
       gereken kaydırma" ölçülemiyor, üstelik iki para birimli toplam
       da oluşmuyor. İki ONAYLANMIŞ bildirim ekleniyor: biri TRY biri
       USD, ikisi de bu ay.
    2. Ayarlar'ın "Yetkiyi değiştir" formu HİÇ ÇİZİLMİYOR: tek kurucu
       var ve kural gereği kimse kendi yetkisini değiştiremiyor
       (actions.ts). İkinci bir kurucu olmadan o yazma akışı
       sınanamaz.

  Varsayılan tohum bilerek sade kalıyor — ekranların boş hâli de
  görülebilmeli — bu yüzden ayrı anahtar (uzun tutar tohumuyla aynı
  kalıp).
*/
/*
  KISITLI KURUCU TOHUMU (30.11.2026) — `ARVOOS_ONIZLEME_KISITLI=1`.

  Konsolu yalnızca bazı alanlara açık bir kurucu da açıyor
  (lib/konsol-alanlari · platform_kurucu_alanlari). "Teknik rol finans
  göremez" kuralı ancak böyle bir oturumla ÖLÇÜLEBİLİR: ekranı taklit
  etmek yerine gerçek yetki yolunun (panel-context → kapsamOku) ne
  döndürdüğüne bakılıyor.

  Alanlar finans HARİÇ hepsi: müşteri kartı ve çekmece açılabilmeli,
  yalnızca para ve belge kapanmalı. Kapatmak yerine açık alanları
  saymak bilerek — kural "yalnızca bunlar" diye yazılı.

  AÇIK ALANLAR SEÇİLEBİLİR (30.11.2026): `=1` finansı kapatıyor,
  virgüllü bir liste (`=musteriler,destek,urunler`) ise tam o alanları
  açıyor. Planlı bakım kabulü SİSTEM alanı kapalı bir kurucu istiyor;
  ikinci bir tohum anahtarı eklemek iki listenin sapmasına davetiye
  olurdu.
*/
const kisitliAlanlar = () => {
  const deger = process.env.ARVOOS_ONIZLEME_KISITLI ?? "";
  if (deger === "1") return ["musteriler", "destek", "urunler", "sistem"];
  return deger.split(",").map((x) => x.trim()).filter(Boolean);
};
const kisitliTohum = () => `
insert into public.platform_kurucu_alanlari (user_id, alanlar)
values ('${KURUCU}', array[${kisitliAlanlar().map((a) => `'${a}'`).join(", ") || "null"}]::text[])
on conflict (user_id) do update set alanlar = excluded.alanlar;
`;

/*
  BİREYSEL BELGE TOHUMU (30.11.2026) — `ARVOOS_ONIZLEME_BIREYSEL_BELGE=1`.

  "Bireysel belgeye yalnızca abonenin kendisi erişir" kuralı
  ölçülemiyordu: varsayılan tohumda hiç bireysel ödeme yok, köprü ucu
  HER kimlik için boş dönüyor ve ölçüm "yalıtıldı" ile "herkese boş"
  arasını ayırt edemiyordu — yani kabul DOĞRULANAMADI kalıyordu.

  Ayrı anahtar bilerek: varsayılan tohuma ödeme eklemek Bireysel
  aboneler ve finans ekranlarının ölçülmüş sayılarını değiştirirdi
  (uzun tutar ve FDA tohumlarıyla aynı kalıp).

  İKİ abonenin de ödemesi var: tek taraflı bir tohumda "boş döndü"
  cevabı yalıtımı değil veri yokluğunu gösterirdi.
*/
const BIREYSEL_BELGE_TOHUMU = `
insert into public.subscriber_payments
  (id, subscriber_id, provider, merchant_oid, amount, currency, period_start, period_end, paid_at, created_at)
values
  ('ffff0000-0000-4000-8000-000000000001', 'eeee0000-0000-4000-8000-000000000001', 'paytr', 'BIREYSEL-AYSE-1',
   49900, 'TRY', now() - interval '5 days', now() + interval '25 days', now() - interval '5 days', now() - interval '5 days'),
  ('ffff0000-0000-4000-8000-000000000002', 'eeee0000-0000-4000-8000-000000000002', 'paytr', 'BIREYSEL-MEHMET-1',
   2900, 'USD', now() - interval '3 days', now() + interval '27 days', now() - interval '3 days', now() - interval '3 days')
on conflict (id) do nothing;
`;

/*
  TEST OTURUMLARI (30.11.2026) — `ARVOOS_ONIZLEME_TEST_OTURUMLARI=1`.

  Finans yetkilisi ile teknik personeli YAN YANA denemek için ikinci
  bir kurucu: aynı önizlemede, sunucuyu yeniden başlatmadan
  `/onizleme-oturum` ile geçiliyor. `ARVOOS_ONIZLEME_KISITLI` tek
  kullanıcının alanlarını değiştiriyor ve iki rolü karşılaştırmak için
  iki ayrı sunucu gerekiyordu.

  Kurucunun kendi satırı YAZILMIYOR: `platform_kurucu_alanlari`'nda
  satırı olmayan kurucu bütün alanlara açık (lib/konsol-alanlari →
  kapsamOku(null)). Teknik personelde finans YOK; ötekiler açık, yoksa
  "ücreti göremiyor ama paketi görebiliyor" kuralı sınanamazdı.
*/
/*
  KONSOLDA CRM (02.12.2026) — `ARVOOS_ONIZLEME_KONSOL_CRM=1`. Kurucunun
  kurumunda (Arvo) CRM modülü önizlemede kapalı; konsolun Talepler sayfası
  (Arvo'nun kendi CRM'i) bu yüzden açılmıyordu. Müşteri paneline özel
  tasarım değişikliklerinin konsolu ETKİLEMEDİĞİNİ ölçmek için açılıyor
  (önceki aday ile yeni aday aynı tohumla karşılaştırılır).
*/
const KONSOL_CRM_TOHUMU = `
insert into public.organization_modules (organization_id, module_code, is_enabled, configuration, enabled_at)
values ('${ARVO}', 'crm', true, '{}'::jsonb, now())
on conflict (organization_id, module_code) do update set is_enabled = true;
`;

/*
  KALABALIK LİSTE (02.12.2026) — `ARVOOS_ONIZLEME_KALABALIK=1` (akademik
  tohumla birlikte). AkademikMerkez'e 60 ek talep: liste 50'lik sayfayı
  aşsın ve başlıktan sıralamanın SAYFALAMADAN ÖNCE, bütün kayıtlara
  uygulandığı ölçülebilsin. Adlar ve tarihler bilerek dağınık sırada.

  08.12.2026: 55 teklif ve 55 sözleşme de (taslak/gönderilmiş, yani
  "Aktif" sekmesinde): Teklifler ve Sözleşmeler de 50'lik ilk grubu
  aşsın ve kaydırdıkça yükleme üç CRM tablosunda da ölçülebilsin.
  Eskiden yalnızca talepler kalabalıktı.
*/
const KALABALIK_TOHUMU = `
insert into public.crm_opportunities
  (id, organization_id, title, customer_name, stage, estimated_value, probability, source, assigned_employee_id, created_by, created_at, updated_at, expected_close_date, request_details)
select ('abab7000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, '${AKADEMIK}',
       'Toplu örnek talep ' || i,
       (array['Zeynep','Ahmet','Burcu','Cem','Derya','Elif','Furkan','Gizem','Hasan','İrem'])[1 + (i * 7) % 10] || ' ' ||
       (array['Aydın','Yıldız','Şahin','Demir','Çelik','Koç','Kurt','Öz','Ünal','Polat'])[1 + (i * 3) % 10] || ' ' || i,
       'lead', 0, 10, (array['Web sitesi','Instagram','Telefon','E-posta'])[1 + i % 4],
       case when i % 3 = 0 then 'abab1000-0000-4000-8000-000000000011'::uuid else null end,
       '${AKADEMIK_YONETICI}', now() - ((i * 37) % 60) * interval '1 day', now() - ((i * 13) % 60) * interval '1 hour',
       (current_date + ((i * 11) % 45))::date,
       '{"service_type":"Dil düzenleme"}'::jsonb
from generate_series(1, 60) as i
on conflict (id) do nothing;
insert into public.crm_proposals
  (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status,
   access_token_hash, created_by, created_at, updated_at, view_count,
   tax_status, tax_rate, net_amount, tax_amount, gross_amount,
   payment_plan_type, payment_schedule, revision_no)
select ('abab7100-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, '${AKADEMIK}',
       ('abab7000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
       'TKL-T' || lpad(i::text, 3, '0'), 'Toplu örnek teklif ' || i, 120000 + i * 1000, 'TRY',
       case when i % 2 = 0 then 'sent' else 'draft' end, md5('teklif' || i) || md5('t' || i),
       '${AKADEMIK_YONETICI}', now() - ((i * 29) % 50) * interval '1 day', now() - ((i * 17) % 50) * interval '1 hour', i % 4,
       'included', 20.00, round((120000 + i * 1000) / 1.2), (120000 + i * 1000) - round((120000 + i * 1000) / 1.2), 120000 + i * 1000,
       'cash', '[]'::jsonb, 1
from generate_series(1, 55) as i
on conflict (id) do nothing;
insert into public.crm_contracts
  (id, organization_id, opportunity_id, proposal_id, contract_no, title, amount, currency,
   status, access_token_hash, created_by, created_at, updated_at, view_count)
select ('abab7200-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, '${AKADEMIK}',
       ('abab7000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
       ('abab7100-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
       'SZL-T' || lpad(i::text, 3, '0'), 'Toplu örnek sözleşme ' || i, 120000 + i * 1000, 'TRY',
       case when i % 2 = 0 then 'sent' else 'draft' end, md5('sozlesme' || i) || md5('s' || i),
       '${AKADEMIK_YONETICI}', now() - ((i * 31) % 50) * interval '1 day', now() - ((i * 19) % 50) * interval '1 hour', i % 3
from generate_series(1, 55) as i
on conflict (id) do nothing;
`;

const TEKNIK = "cccc1111-0000-4000-8000-000000000001";
const TEST_OTURUMLARI_TOHUMU = `
insert into auth.users (id, email) values ('${TEKNIK}', 'teknik@ornek.test')
on conflict do nothing;

insert into public.organization_memberships
  (organization_id, user_id, role, permissions, is_active, joined_at, role_from_management)
values ('${ARVO}', '${TEKNIK}', 'owner', '{}'::jsonb, true, now(), false)
on conflict do nothing;

insert into public.platform_kurucu_alanlari (user_id, alanlar)
values ('${TEKNIK}', array['musteriler','destek','urunler','sistem'])
on conflict (user_id) do update set alanlar = excluded.alanlar;

/*
  KULLANIM SÖZLEŞMESİ ONAYI DA TOHUMDA. Onaysız kullanıcıya panel
  kabuğu HİÇ çizilmiyor, tam ekran onay penceresi açılıyor (layout →
  sozlesmeOnayGerekli) — doğru davranış, ama test oturumu her açılışta
  o pencereye düşerse rolü karşılaştıran kimse ekrana varamaz.
  Kurucunun onayı da varsayılan tohumda böyle veriliyor.
*/
insert into public.sozlesme_onaylari
  (user_id, belge, surum, dil, metin_ozeti, kaydirma_tamamlandi, onaylandi)
values ('${TEKNIK}', 'kullanim_sozlesmesi', '${SOZLESME_SURUMU}', 'tr',
        repeat('a', 64), true, now())
on conflict do nothing;

/*
  PERSONEL KAYDI DA VAR, çünkü profil bloğu adı oradan okuyor ve kayıt
  yoksa ROLE düşüyor (layout → konsolAdim). İki test oturumu da
  "Kurucu / Owner" yazınca hangi oturumda olunduğu ekrandan
  anlaşılmıyordu — rolü karşılaştıran biri için bu bilginin kendisi.
*/
insert into public.hr_employees
  (id, organization_id, user_id, full_name, job_title, email, employment_type, employment_status,
   can_receive_sales_requests, created_by, created_at, updated_at, commission_rate, operation_commission_rate)
values ('cccc1111-0000-4000-8000-0000000000e1', '${ARVO}', '${TEKNIK}', 'Teknik Personel', 'Teknik personel',
        'teknik@ornek.test', 'full_time', 'active', false, '${KURUCU}', now(), now(), 0, 0)
on conflict (id) do nothing;
`;

const FDA_TOHUMU = `
insert into auth.users (id, email) values
  ('bbbb0000-0000-4000-8000-000000000001', 'ikinci.kurucu@ornek.test')
on conflict do nothing;

/* İKİNCİ KURUCU: Ayarlar'ın yetki formu ancak başka bir kurucu varken çiziliyor. */
insert into public.organization_memberships
  (organization_id, user_id, role, permissions, is_active, joined_at, role_from_management)
values ('${ARVO}', 'bbbb0000-0000-4000-8000-000000000001', 'owner', '{}'::jsonb, true, now(), false)
on conflict do nothing;

/* ONAYLANMIŞ TAHSİLATLAR: biri TRY biri USD, ikisi de bu ay —
   liste doluyor ve "Bu ay" toplamı iki satır oluyor. */
insert into public.organization_payment_requests
  (id, organization_id, plan_code, amount, currency, payment_method, status, reference_no,
   receipt_path, bank_account_id, submitted_by, reviewed_by, reviewed_at, created_at, updated_at, product)
values
  /* Havale bildiriminde dekont ve hesap ZORUNLU
     (organization_payment_requests_transfer_fields); kısıt onay
     öncesi görülmesi gereken bilgiyi veritabanında da tutuyor. */
  ('eeee0000-0000-4000-8000-000000000001', '${MUSTERI}', 'enterprise', 123456789, 'TRY', 'bank_transfer', 'approved',
   'HVL-2026-0041', 'dekont/ornek-try.pdf', 'dddd0000-0000-4000-8000-000000000001',
   'aaaa0000-0000-4000-8000-000000000001', '${KURUCU}',
   now() - interval '5 days', now() - interval '6 days', now() - interval '5 days', 'arvoos'),
  ('eeee0000-0000-4000-8000-000000000002', '${MUSTERI2}', 'starter', 9876543, 'USD', 'bank_transfer', 'approved',
   'HVL-2026-0042', 'dekont/ornek-usd.pdf', 'dddd0000-0000-4000-8000-000000000002',
   '${YETKISIZ}', '${KURUCU}',
   now() - interval '2 days', now() - interval '3 days', now() - interval '2 days', 'arvoos')
on conflict (id) do nothing;

/*
  KUYRUĞU KAYDIRACAK KADAR TALEP. Yirmi kapanmış talep yalnızca HACİM
  için: "listeye dönünce kaydırma konumu korunuyor" ancak kayabilen
  bir listede ölçülebilir — tek satırlık kuyrukta test 0'ı 0'la
  karşılaştırır ve hiçbir şey kanıtlamaz (29.11.2026'da tam olarak
  böyle oldu).
*/
insert into public.support_tickets
  (id, organization_id, created_by, subject, category, priority, status,
   last_message_at, resolved_at, created_at, updated_at)
select
  ('ffffffff-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
  '${MUSTERI}', 'aaaa0000-0000-4000-8000-000000000001',
  'Kapanmış talep ' || lpad(i::text, 2, '0'),
  (array['general','technical','billing','feature'])[1 + (i % 4)],
  (array['low','normal','high'])[1 + (i % 3)],
  case when i % 5 = 0 then 'closed' else 'resolved' end,
  now() - ((60 - i) || ' days')::interval,
  now() - ((60 - i) || ' days')::interval,
  now() - ((70 - i) || ' days')::interval,
  now() - ((60 - i) || ' days')::interval
from generate_series(1, 20) as i
on conflict (id) do nothing;
`;

const HATIRLATMA_TOHUMU = `
insert into auth.users (id, email) values
  ('cccc0000-0000-4000-8000-000000000001', 'sahip@hatirlatma.test')
on conflict do nothing;

insert into public.organizations
  (id, name, slug, sector, status, plan_code, created_at, updated_at,
   provisioning_state, primary_color, kind, tracking_show_phases, grup_markasi)
values ('cccc1111-0000-4000-8000-000000000001', 'Hatırlatma Testi A.Ş.', 'hatirlatma', 'yazilim', 'active', 'starter',
        now() - interval '100 days', now(), 'active', '#1b3050', 'customer', true, false)
on conflict (id) do nothing;

insert into public.organization_memberships
  (organization_id, user_id, role, permissions, is_active, joined_at, role_from_management)
values ('cccc1111-0000-4000-8000-000000000001', 'cccc0000-0000-4000-8000-000000000001', 'owner', '{}'::jsonb, true, now(), false)
on conflict (organization_id, user_id) do nothing;

/* ÇEKİRDEK: TRY, dönem sonu 7 gün sonra → kademe 7, tutar ₺ ile. */
insert into public.organization_licenses
  (organization_id, plan_code, license_status, monthly_fee, para_birimi, user_limit, storage_limit_mb,
   ai_credit_limit, extra_user_fee, extra_user_cap, current_period_end, created_at, updated_at)
values ('cccc1111-0000-4000-8000-000000000001', 'starter', 'active', 239000, 'TRY', 25, 5120,
        0, 0, 0, (now() + interval '7 days'), now(), now())
on conflict (organization_id) do update set
  license_status = excluded.license_status, monthly_fee = excluded.monthly_fee,
  para_birimi = excluded.para_birimi, current_period_end = excluded.current_period_end;

/* ÜRÜN LİSANSLARI: biri USD (USD ile gider), biri birimi bozuk (hiç gitmez). */
insert into public.organization_product_licenses
  (organization_id, product, status, plan_code, monthly_fee, para_birimi, current_period_end, created_at, updated_at)
values ('cccc1111-0000-4000-8000-000000000001', 'arvolab', 'active', 'enterprise', 11900, 'USD',
        (now() + interval '7 days'), now(), now()),
       ('cccc1111-0000-4000-8000-000000000001', 'arc', 'active', 'enterprise', 2900, 'TRY',
        (now() + interval '7 days'), now(), now())
on conflict (organization_id, product) do update set
  status = excluded.status, monthly_fee = excluded.monthly_fee,
  para_birimi = excluded.para_birimi, current_period_end = excluded.current_period_end;

/*
  BOZUK BİRİM. Check kısıtı yalnızca TRY/USD'ye izin veriyor; canlıda
  böyle bir satır OLUŞAMAZ. Engelin çalıştığını göstermek için kısıt
  geçici kaldırılıp satır yazılıyor, sonra kısıt geri konmuyor
  (önizleme veritabanı geçici ve her açılışta yeniden kuruluyor).
*/
alter table public.organization_product_licenses
  drop constraint if exists organization_product_licenses_para_birimi_check;
update public.organization_product_licenses
  set para_birimi = 'EUR'
  where organization_id = 'cccc1111-0000-4000-8000-000000000001' and product = 'arc';

insert into public.sozlesme_onaylari
  (user_id, belge, surum, dil, metin_ozeti, kaydirma_tamamlandi, onaylandi)
values ('cccc0000-0000-4000-8000-000000000001', 'kullanim_sozlesmesi', '${SOZLESME_SURUMU}', 'tr',
        repeat('a', 64), true, now())
on conflict do nothing;
`;

/**
 * Oturumu kurar: rol ve JWT iddiası. `postgres` veritabanı sahibi
 * (tohum ve doğrulama için); `authenticated` gerçek kullanıcı, RLS
 * onun üzerinden işliyor.
 */
/*
  OTURUM + SORGU TEK KİLİT ALTINDA (30.11.2026).

  PGlite TEK BAĞLANTILI (AGENTS.md). Oturum bir bağlantı durumu: rol ve
  JWT iddiası `oturumAc` ile yazılıyor ve bir sonraki yazana kadar
  geçerli. Eskiden oturum istemci başına BİR KEZ kuruluyordu (önbellekli)
  ve sorgu daha sonra koşuyordu: aynı anda çalışan başka bir sorgu
  (RLS'siz yönetici istemcisi, başka bir kullanıcının isteği) araya girip
  rolü sıfırlıyor, sorgu RLS'SİZ koşuyordu. Talep detayında ölçüldü:
  kısıtlı satışçının "okuyabildiği fırsatlar" sorgusu başkasının
  fırsatını da döndürdü, oysa canlıda (her istek kendi bağlantısında)
  döndürmez. Önizlemede yetki kanıtı bu yüzden güvenilmezdi.

  Artık her zincir "oturumu kur → sorguyu çalıştır" adımlarını sırayla,
  başka bir zincir araya giremeden koşuyor. Zincirin içi (pgSorgu /
  pgRpc) yalnızca db'ye doğrudan gidiyor, istemciye geri dönmüyor; kilit
  yeniden girilmiyor.
*/
let kuyruk: Promise<unknown> = Promise.resolve();
export function kilitli<T>(is: () => Promise<T>): Promise<T> {
  const sonuc = kuyruk.then(is, is);
  kuyruk = sonuc.catch(() => undefined);
  return sonuc;
}

/* sifirla ve önizleme sorgu ucu da aynı bağlantıda oturum açıyor; aynı kilidi kullanıyorlar. */
/*
  OTURUM KİMLİĞİ DE JWT'DE (17.12.2026, Ayarlar → Güvenlik). Supabase
  JWT'si session_id taşıyor; oturum listesi, "diğer oturumu kapat" ve
  2FA'nın ikinci adımı ona bağlı (hesap_oturumlari). Önizleme girişi her
  oturuma yeni bir kimlik verir (db-istemci.ts → signInWithPassword).
  kullaniciId === ANON: çıkış yapılmış tarayıcı, anon rolüyle.
*/
export const ANON = "anon";
export async function oturumAc(db: Pg, kullaniciId: string | null, oturumId?: string | null) {
  await db.exec("reset role");
  if (kullaniciId === ANON) {
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ role: "anon" })]);
    await db.exec("set role anon");
    return;
  }
  await db.query("select set_config('request.jwt.claims', $1, false)", [
    kullaniciId ? JSON.stringify({ sub: kullaniciId, role: "authenticated", ...(oturumId ? { session_id: oturumId } : {}) }) : "",
  ]);
  if (kullaniciId) await db.exec("set role authenticated");
}

/*
  TOHUM. tests/db'deki senaryo verisinin arayüz karşılığı: kurucunun
  kendi kurumu, iki müşteri, bekleyen ödeme bildirimleri, açık bir
  destek talebi ve taslak bekleyen iki fiyat basamağı. Tutarlar ve
  adlar uydurma.
*/
const TOHUM = `

insert into auth.users (id, email) values
  ('${KURUCU}', 'kurucu@ornek.test'),
  ('${YETKISIZ}', 'yetkisiz@ornek.test'),
  ('aaaa0000-0000-4000-8000-000000000001', 'uye@akademi.test')
on conflict do nothing;

insert into public.plans (code, name, description, is_active, created_at) values
  ('starter', 'Başlangıç', 'Başlangıç paketi', true, now()),
  ('enterprise', 'Kurumsal', 'Kurumsal paket', true, now())
on conflict (code) do nothing;

insert into public.organizations
  (id, name, slug, sector, status, plan_code, created_at, updated_at,
   provisioning_state, primary_color, kind, tracking_show_phases, grup_markasi)
values
  ('${ARVO}', 'Arvo', 'arvo-os', 'yazilim', 'active', 'enterprise', now(), now(), 'active', '#1b3050', 'internal', true, false),
  ('${MUSTERI}', 'Akademi Yayıncılık', 'akademi', 'yayincilik', 'active', 'enterprise', now() - interval '300 days', now(), 'active', '#1b3050', 'customer', true, false),
  ('${MUSTERI2}', 'Ege Danışmanlık', 'ege', 'danismanlik', 'active', 'starter', now() - interval '200 days', now(), 'active', '#1b3050', 'customer', true, false)
on conflict (id) do nothing;

insert into public.organization_memberships
  (organization_id, user_id, role, permissions, is_active, joined_at, role_from_management)
values
  ('${ARVO}', '${KURUCU}', 'owner', '{}'::jsonb, true, now(), false),
  ('${MUSTERI2}', '${YETKISIZ}', 'owner', '{}'::jsonb, true, now(), false),
  ('${MUSTERI}', 'aaaa0000-0000-4000-8000-000000000001', 'owner', '{}'::jsonb, true, now(), false)
on conflict do nothing;

/* Demo kurum sahibinin kullanım sözleşmesi onayı (10.12.2026): imza tarihi eksik sözleşmelerin kabulü bu
   kurumun Kasım 2026 verisiyle yapılıyor; onaysız oturum tam ekran onay penceresine düşüp rapora varamıyordu. */
insert into public.sozlesme_onaylari
  (user_id, belge, surum, dil, metin_ozeti, kaydirma_tamamlandi, onaylandi)
values ('aaaa0000-0000-4000-8000-000000000001', 'kullanim_sozlesmesi', '${SOZLESME_SURUMU}', 'tr', repeat('a', 64), true, now())
on conflict do nothing;

insert into public.organization_licenses
  (organization_id, plan_code, license_status, trial_started_at, current_period_start, current_period_end,
   user_limit, storage_limit_mb, ai_credit_limit, ai_credits_used, module_limits,
   created_at, updated_at, monthly_fee, extra_user_fee, extra_user_cap)
values
  ('${ARVO}', 'enterprise', 'active', now() - interval '900 days', now() - interval '10 days', now() + interval '20 days',
   50, 10240, 0, 0, '{}'::jsonb, now(), now(), null, 0, 0),
  ('${MUSTERI}', 'enterprise', 'active', now() - interval '300 days', now() - interval '10 days', now() + interval '20 days',
   25, 10240, 0, 0, '{}'::jsonb, now(), now(), 450000, 0, 0),
  ('${MUSTERI2}', 'starter', 'past_due', now() - interval '200 days', now() - interval '40 days', now() - interval '10 days',
   10, 2048, 0, 0, '{}'::jsonb, now(), now(), 240000, 0, 0)
on conflict (organization_id) do nothing;

/*
  Aylık ücret INSERT'te yazılmıyor: tetikleyici lisans satırını paket
  varsayılanlarıyla dolduruyor ve monthly_fee null kalıyor (ölçüldü).
  Beklenen tutar bu alandan okunduğu için ekran "Beklenen tutar
  doğrulanamadı" diyordu. Ücret ayrı bir UPDATE ile yazılıyor.
*/
update public.organization_licenses set monthly_fee = 450000, user_limit = 25,
       /* ÖDEYEN ve TRY: aynı kurumun ArvoLab'ı USD, çekirdeği TRY —
          "Beklenen aylık" iki birimi yan yana göstermeli. */
       license_status = 'active', para_birimi = 'TRY',
       current_period_start = now() - interval '10 days',
       current_period_end = now() + interval '20 days'
 where organization_id = '${MUSTERI}';
update public.organization_licenses set monthly_fee = 240000, user_limit = 10
 where organization_id = '${MUSTERI2}';

insert into public.platform_bank_accounts
  (id, bank_name, account_holder, iban, currency, is_active, sort_order, created_at, updated_at)
values ('dddd0000-0000-4000-8000-000000000001', 'Örnek Bank', 'Arvo', 'TR000000000000000000000001', 'TRY', true, 1, now(), now()),
       /* USD hesabı: para birimi kartının "havale açık, kart
          DOĞRULANMADI" hâli ancak böyle görülebiliyor (28.11.2026). */
       ('dddd0000-0000-4000-8000-000000000002', 'Örnek Bank', 'Arvo', 'TR000000000000000000000002', 'USD', true, 2, now(), now())
on conflict (id) do nothing;

/* İki bekleyen bildirim: biri beklenenle UYUŞMUYOR (240.000 beklenirken
   180.000 bildirildi), biri tam tutarında. */
insert into public.organization_payment_requests
  (id, organization_id, plan_code, amount, currency, payment_method, status, submitted_by,
   created_at, updated_at, product, receipt_path, bank_account_id, reference_no, customer_note)
values
  ('bbbb0000-0000-4000-8000-000000000001', '${MUSTERI2}', 'starter', 180000, 'TRY', 'bank_transfer', 'pending', '${YETKISIZ}',
   now() - interval '1 day', now(), 'arvoos', 'dekont/ege.pdf',
   'dddd0000-0000-4000-8000-000000000001', 'ARV-2026-0143', 'Bu ay indirimli konuşmuştuk.'),
  ('bbbb0000-0000-4000-8000-000000000002', '${MUSTERI}', 'enterprise', 450000, 'TRY', 'bank_transfer', 'pending', 'aaaa0000-0000-4000-8000-000000000001',
   now() - interval '2 days', now(), 'arvoos', 'dekont/akademi.pdf',
   'dddd0000-0000-4000-8000-000000000001', 'ARV-2026-0144', null)
on conflict (id) do nothing;

insert into public.support_tickets
  (id, organization_id, created_by, subject, category, priority, status, last_message_at, created_at, updated_at)
values ('cccc0000-0000-4000-8000-000000000001', '${MUSTERI}', 'aaaa0000-0000-4000-8000-000000000001',
        'Fatura adresi güncellenmiyor', 'billing', 'high', 'open', now() - interval '1 day', now() - interval '2 days', now())
on conflict (id) do nothing;

insert into public.support_messages (id, ticket_id, organization_id, author_id, body, is_staff, created_at)
select gen_random_uuid(), 'cccc0000-0000-4000-8000-000000000001', '${MUSTERI}', 'aaaa0000-0000-4000-8000-000000000001',
       'Fatura adresimizi değiştirdik ama proformada eski adres görünüyor.', false, now() - interval '1 day'
where not exists (select 1 from public.support_messages where ticket_id = 'cccc0000-0000-4000-8000-000000000001');

/*
  İKİ ÜRÜNDE taslak: yayım kapsamının iki ürünü birden kapsadığı
  ekranda görülebilsin.

  PARA BİRİMİ DE TOHUMDA (28.11.2026). Çatışma hedefi (kod) değil
  (kod, para_birimi): anahtar genişledi ve eski hedef "no unique or
  exclusion constraint" ile düşüyordu. ArvoLab'a bir USD satırı da
  konuyor — fiyat çalışma alanının iki birimi yan yana gösterdiği ve
  yayım önizlemesinin birimi ayırt ettiği ekranda görülebilsin.
  arvoos-baslangic'in USD satırı BİLEREK yok: "bu planda USD fiyatı
  yayımlanmamış" hâli de bir durum.
*/
insert into public.platform_fiyat_listesi (kod, para_birimi, tur, aylik_kurus, taslak_kurus, taslak_bekliyor, yayimlandi_at, updated_at)
values
  ('arvoos-baslangic', 'TRY', 'plan', 239000, 259000, true, now(), now()),
  ('arvolab-arastirmaci', 'TRY', 'plan', 49900, 54900, true, now(), now()),
  ('arvolab-arastirmaci', 'USD', 'plan', 1490, 1690, true, now(), now()),
  /*
    UZUN TUTAR (29.11.2026). Telefonda taslak kutusu masaüstündeki
    sabit 96 px'le çiziliyordu ve altı haneli bir tutar
    ("1.234.567,89") kutuya sığmıyordu. Hatanın görülebilmesi için
    tohumda ikisi de uzun bir satır duruyor: yayındaki değer ve
    taslak, TRY ve USD.
  */
  ('arvoos-kurumsal', 'TRY', 'plan', 123456789, 198765432, false, now(), now()),
  ('arvoos-kurumsal', 'USD', 'plan', 9876543, 12345678, false, now(), now())
on conflict (kod, para_birimi) do update set
  aylik_kurus = excluded.aylik_kurus, taslak_kurus = excluded.taslak_kurus,
  taslak_bekliyor = excluded.taslak_bekliyor, yayimlandi_at = excluded.yayimlandi_at;

/* Kullanım Sözleşmesi ONAYLI: yoksa her panel sayfası tam ekran onay
   penceresiyle açılıyor ve altındaki ekrana tıklanamıyor. Sürüm
   gerçek sabitten (lib/sozlesme/kullanim-sozlesmesi). */
/*
  KARIŞIK TRY/USD VERİ (28.11.2026). Dört toplama ekranı (Müşteriler,
  Yenileme takvimi, Kurulumlar, Bireysel aboneler) ancak aynı listede
  iki birim varken sınanabiliyor: tek birimle her toplam doğru
  görünüyor ve kusur görünmez kalıyor.
*/
insert into public.organization_product_licenses
  (organization_id, product, status, plan_code, monthly_fee, para_birimi,
   current_period_start, current_period_end, updated_at)
values ('${MUSTERI}', 'arvolab', 'active', 'enterprise', 11900, 'USD',
        now() - interval '10 days', now() + interval '20 days', now())
on conflict (organization_id, product) do update
  set monthly_fee = excluded.monthly_fee, para_birimi = excluded.para_birimi,
      status = excluded.status, current_period_end = excluded.current_period_end;

/* Bireysel planlar: ArvoLab'ınki yayımlanmış TRY listesinden geliyor,
   ArvoARC'ınki plan satırından — birimi USD yapınca Bireysel aboneler
   ekranında iki birim yan yana duruyor. */
insert into public.product_plans (product, individual_monthly_fee, trial_days, para_birimi, updated_at)
values ('arvolab', 49900, 14, 'TRY', now()),
       ('arc', 2900, 14, 'USD', now())
on conflict (product) do update
  set individual_monthly_fee = excluded.individual_monthly_fee,
      para_birimi = excluded.para_birimi, trial_days = excluded.trial_days;

insert into public.product_subscribers
  (id, product, external_user_id, email, full_name, status, trial_ends_at,
   current_period_start, current_period_end, created_at, updated_at)
values ('eeee0000-0000-4000-8000-000000000001', 'arvolab', gen_random_uuid(),
        'ayse@ornek.test', 'Ayşe Yılmaz', 'active', null,
        now() - interval '5 days', now() + interval '25 days', now() - interval '40 days', now()),
       ('eeee0000-0000-4000-8000-000000000002', 'arc', gen_random_uuid(),
        'mehmet@ornek.test', 'Mehmet Demir', 'active', null,
        now() - interval '3 days', now() + interval '27 days', now() - interval '20 days', now())
on conflict (id) do nothing;

/*
  KURULUM İSTEĞİ: biri TRY biri USD. Kurulumlar ekranı bekleyen
  isteklerin tutarını topluyor ve hepsini ₺ ile yazıyordu; karışık
  veri olmadan bu görülmüyordu.

  Zincir gerekiyor: platform_subscription_requests.contract_id
  crm_contracts'e bağlı, o da fırsat + teklife. Üçü de burada
  kuruluyor.

  USD SÖZLEŞME BİR TEST KURGUSUDUR, ürün kararı değil: kiracının
  kendi CRM belgeleri çok para birimi KAPSAMI DIŞINDA ve bugün o
  tabloya USD yazan bir yol yok. Kurgu yalnızca konsol ekranının
  satırda YAZILI birimi okuduğunu kanıtlıyor; akışın kendisi
  UNVERIFIED olarak bildiriliyor.
*/

insert into public.crm_opportunities
  (id, organization_id, title, customer_name, stage, estimated_value, probability,
   created_by, created_at, updated_at, request_details)
values ('ffff0000-0000-4000-8000-000000000001', '${MUSTERI}', 'Kurulum talebi', 'Kuzey Eğitim',
        'won', 1200000, 100, '${KURUCU}', now() - interval '20 days', now(), '{}'::jsonb),
       ('ffff0000-0000-4000-8000-000000000002', '${MUSTERI}', 'Kurulum talebi (USD)', 'Nordic Press',
        'won', 240000, 100, '${KURUCU}', now() - interval '18 days', now(), '{}'::jsonb)
on conflict (id) do nothing;

insert into public.crm_proposals
  (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status,
   access_token_hash, created_by, created_at, updated_at, view_count,
   tax_status, tax_rate, net_amount, tax_amount, gross_amount,
   payment_plan_type, payment_schedule, revision_no)
values ('ffff1000-0000-4000-8000-000000000001', '${MUSTERI}', 'ffff0000-0000-4000-8000-000000000001',
        'TKL-9001', 'Kurulum teklifi', 1200000, 'TRY', 'accepted', repeat('a', 64),
        '${KURUCU}', now() - interval '19 days', now(), 1,
        'included', 20.00, 1000000, 200000, 1200000, 'cash', '[]'::jsonb, 1),
       ('ffff1000-0000-4000-8000-000000000002', '${MUSTERI}', 'ffff0000-0000-4000-8000-000000000002',
        'TKL-9002', 'Kurulum teklifi (USD)', 240000, 'USD', 'accepted', repeat('b', 64),
        '${KURUCU}', now() - interval '17 days', now(), 1,
        'included', 0.00, 240000, 0, 240000, 'cash', '[]'::jsonb, 1)
on conflict (id) do nothing;

insert into public.crm_contracts
  (id, organization_id, opportunity_id, proposal_id, contract_no, title, amount, currency,
   status, access_token_hash, created_by, created_at, updated_at, view_count)
values ('ffff2000-0000-4000-8000-000000000001', '${MUSTERI}', 'ffff0000-0000-4000-8000-000000000001',
        'ffff1000-0000-4000-8000-000000000001', 'SZL-9001', 'Kurulum sözleşmesi', 1200000, 'TRY',
        'signed', repeat('c', 64), '${KURUCU}', now() - interval '18 days', now(), 0),
       ('ffff2000-0000-4000-8000-000000000002', '${MUSTERI}', 'ffff0000-0000-4000-8000-000000000002',
        'ffff1000-0000-4000-8000-000000000002', 'SZL-9002', 'Kurulum sözleşmesi (USD)', 240000, 'USD',
        'signed', repeat('d', 64), '${KURUCU}', now() - interval '16 days', now(), 0)
on conflict (id) do nothing;

insert into public.platform_subscription_requests
  (id, contract_id, source_organization_id, target_organization_id, customer_name,
   contract_no, amount, currency, requested, status, created_at, updated_at)
values ('ffff3000-0000-4000-8000-000000000001', 'ffff2000-0000-4000-8000-000000000001',
        '${MUSTERI}', null, 'Kuzey Eğitim', 'SZL-9001', 1200000, 'TRY',
        '{"plan_code":"starter"}'::jsonb, 'pending', now() - interval '2 days', now()),
       ('ffff3000-0000-4000-8000-000000000002', 'ffff2000-0000-4000-8000-000000000002',
        '${MUSTERI}', null, 'Nordic Press', 'SZL-9002', 240000, 'USD',
        '{"plan_code":"starter"}'::jsonb, 'pending', now() - interval '1 day', now())
on conflict (id) do nothing;

insert into public.sozlesme_onaylari
  (user_id, belge, surum, dil, metin_ozeti, kaydirma_tamamlandi, onaylandi)
values ('${KURUCU}', 'kullanim_sozlesmesi', '${SOZLESME_SURUMU}', 'tr',
        repeat('a', 64), true, now()),
       /* Müşteri kurumun sahibi de onaylı: kiracı kabuğunda satın alma
          akışını sürmek için gerekiyor, yoksa tam ekran onay penceresi
          sayfanın üstünü kapatıyor ve hiçbir alana tıklanamıyor. */
       ('${YETKISIZ}', 'kullanim_sozlesmesi', '${SOZLESME_SURUMU}', 'tr',
        repeat('a', 64), true, now())
on conflict do nothing;
`;

/*
  AKADEMİK MÜŞTERİ PİLOTU (30.11.2026) — `ARVOOS_ONIZLEME_AKADEMIK=1`.

  Müşteri panelinin CRM → Talepler ve Talep Girişi ekranları
  varsayılan tohumda AÇILMIYORDU: örnek kurumlarda modül kaydı yok
  (arvo_modules dökümde veri taşımıyor), akademik aşamalar da yok —
  Talep Girişi'nin "Akademik künye" ve "Kapsam ve plan" bölümleri ancak
  kurumda `academic_review` aşaması varken çiziliyor (crm/talep-listesi.tsx).

  Kurum AkademikMerkez örneği: kurumsal rengi #0B2A5B. İki hesap:
  yönetici (owner) ve KISITLI satışçı (member) — kısıtlı rolün
  temsilci atayamadığı ("Bu talep otomatik olarak size atanacak") ve
  müşteri sorgulamayı göremediği hâl de aynı turda ölçülebilsin.
  Ekrana `app.localhost` ile girilir: önizlemede localhost yönetim
  konağı sayılıyor (scripts/onizleme/host-rules.ts), *.localhost değil.
*/
const AKADEMIK_TOHUMU = `
insert into public.arvo_modules (code, name, description, sort_order, is_active) values
  ('crm', 'Müşteri ve Satış', 'Talep, teklif, sözleşme', 10, true),
  ('operations', 'Operasyon', 'İşler ve adımlar', 20, true),
  ('finance', 'Finans', 'Cari ve tahsilat', 30, true),
  /* İK: personel detayındaki "açık talepler" sayacı ekranda doğrulanabilsin.
     Kapalıyken sayfa modül kapısına yönleniyor ve geliştirme sunucusunda
     istemci Router'ı "Rendered more hooks" ile çöküyor (ayrı iş). */
  ('hr', 'İnsan Kaynakları', 'Personel', 40, true),
  /* Arşiv (eski Belge Merkezi): canlı katalogda var ve 3 kurumda açık
     (17.12.2026). Önizleme kataloğunda HİÇ yoktu; menü grubu yalnızca bu
     koda bakıyordu ve Dokümanlar önizlemede hiç görünmüyordu. */
  ('documents', 'Belgeler', 'Teklif ve sözleşme arşivi', 45, true)
on conflict do nothing;

insert into auth.users (id, email) values
  ('${AKADEMIK_YONETICI}', 'deniz.yilmaz@akademikmerkez.test'),
  ('${AKADEMIK_SATIS}', 'merve.arslan@akademikmerkez.test'),
  ('${AKADEMIK_SATIS2}', 'emre.kaya@akademikmerkez.test'),
  ('${AKADEMIK_SEF}', 'selin.aydin@akademikmerkez.test')
on conflict do nothing;

insert into public.organizations
  (id, name, slug, sector, status, plan_code, created_at, updated_at,
   provisioning_state, primary_color, kind, tracking_show_phases, grup_markasi)
values ('${AKADEMIK}', 'AkademikMerkez', 'akademikmerkez', 'akademik', 'active', 'enterprise',
        now() - interval '120 days', now(), 'active', '#0B2A5B', 'customer', true, false)
on conflict (id) do nothing;

insert into public.organization_memberships
  (organization_id, user_id, role, permissions, is_active, joined_at, role_from_management)
values ('${AKADEMIK}', '${AKADEMIK_YONETICI}', 'owner', '{}'::jsonb, true, now(), false),
       ('${AKADEMIK}', '${AKADEMIK_SATIS}', 'member', '{}'::jsonb, true, now(), false),
       ('${AKADEMIK}', '${AKADEMIK_SATIS2}', 'member', '{}'::jsonb, true, now(), false),
       ('${AKADEMIK}', '${AKADEMIK_SEF}', 'manager', '{}'::jsonb, true, now(), false)
on conflict do nothing;

update public.organization_licenses
   set license_status = 'active', plan_code = 'enterprise', monthly_fee = 450000, para_birimi = 'TRY',
       current_period_start = now() - interval '10 days', current_period_end = now() + interval '20 days'
 where organization_id = '${AKADEMIK}';

insert into public.organization_modules (organization_id, module_code, is_enabled, configuration, enabled_at)
select '${AKADEMIK}', code, true, '{}'::jsonb, now() from public.arvo_modules where code in ('crm', 'operations', 'finance', 'hr', 'documents')
on conflict do nothing;

/* Arşiv'in yetkisiz hesabı (17.12.2026): Emre (Satış Personeli) için kişiye
   özel "Arşiv" (documents) modül yetkisi kapalı. Kabulde menüde görünmediği
   ve doğrudan adresin reddedildiği bu hesapla ölçülüyor; aynı roldeki Merve
   açık kalıyor (kişi düzeyi kural rolü ezmiyor, yalnızca o kişiyi kısıtlıyor). */
insert into public.member_module_permissions (organization_id, user_id, module_key, can_access, updated_at)
values ('${AKADEMIK}', '${AKADEMIK_SATIS2}', 'documents', false, now())
on conflict do nothing;

insert into public.organization_crm_stages (organization_id, code, name, probability, sort_order, is_terminal, is_active) values
  ('${AKADEMIK}', 'lead', 'Yeni Talep', 10, 10, false, true),
  ('${AKADEMIK}', 'pre_review', 'Ön İnceleme', 20, 20, false, true),
  ('${AKADEMIK}', 'academic_review', 'Akademik Değerlendirme', 30, 30, false, true),
  ('${AKADEMIK}', 'proposal_ready', 'Teklif Hazır', 50, 40, false, true),
  ('${AKADEMIK}', 'won', 'Kazanıldı', 100, 90, true, true),
  ('${AKADEMIK}', 'lost', 'Arşivlendi', 0, 99, true, true)
on conflict do nothing;

insert into public.hr_employees
  (id, organization_id, user_id, full_name, job_title, email, employment_type, employment_status,
   can_receive_sales_requests, created_at, updated_at, commission_rate, operation_commission_rate)
values ('abab1000-0000-4000-8000-000000000011', '${AKADEMIK}', '${AKADEMIK_YONETICI}', 'Deniz Yılmaz', 'Kurum Yöneticisi',
        'deniz.yilmaz@akademikmerkez.test', 'full_time', 'active', true, now(), now(), 0, 0),
       ('abab1000-0000-4000-8000-000000000012', '${AKADEMIK}', '${AKADEMIK_SATIS}', 'Merve Arslan', 'Satış Uzmanı',
        'merve.arslan@akademikmerkez.test', 'full_time', 'active', true, now(), now(), 0, 0),
       ('abab1000-0000-4000-8000-000000000013', '${AKADEMIK}', '${AKADEMIK_SATIS2}', 'Emre Kaya', 'Satış Uzmanı',
        'emre.kaya@akademikmerkez.test', 'full_time', 'active', true, now(), now(), 0, 0),
       ('abab1000-0000-4000-8000-000000000014', '${AKADEMIK}', '${AKADEMIK_SEF}', 'Selin Aydın', 'Satış Şefi',
        'selin.aydin@akademikmerkez.test', 'full_time', 'active', true, now(), now(), 0, 0)
on conflict do nothing;

insert into public.crm_opportunities
  (id, organization_id, title, customer_name, contact_phone, contact_email, stage, estimated_value, probability,
   source, assigned_employee_id, created_by, created_at, updated_at, request_details)
values
  ('abab2000-0000-4000-8000-000000000001', '${AKADEMIK}', 'Yüksek lisans tezi analiz desteği', 'Hakan Öztürk', '0532 111 22 33', 'h.ozturk@ornek.test',
   'academic_review', 0, 30, 'WhatsApp', 'abab1000-0000-4000-8000-000000000012', '${AKADEMIK_YONETICI}', now() - interval '2 days', now(),
   '{"service_type":"İstatistik analiz","academic_level":"Yüksek Lisans","university":"İstanbul Üniversitesi","department":"İşletme","language":"Türkçe","scope":"SPSS ile regresyon ve bulgular bölümü"}'::jsonb),
  ('abab2000-0000-4000-8000-000000000002', '${AKADEMIK}', 'Doktora tezi literatür taraması', 'Ece Güneş', '0533 222 33 44', null,
   'lead', 0, 10, 'Web sitesi', null, '${AKADEMIK_YONETICI}', now() - interval '1 day', now(),
   '{"service_type":"Literatür taraması","academic_level":"Doktora","university":"Ankara Üniversitesi","department":"Eğitim Bilimleri"}'::jsonb),
  ('abab2000-0000-4000-8000-000000000003', '${AKADEMIK}', 'Makale için veri seti düzenleme', 'Kemal Kılıç', null, 'k.kilic@ornek.test',
   'pre_review', 0, 20, 'E-posta', 'abab1000-0000-4000-8000-000000000011', '${AKADEMIK_YONETICI}', now() - interval '5 days', now(),
   '{"service_type":"Veri düzenleme","academic_level":"Doktora"}'::jsonb),
  ('abab2000-0000-4000-8000-000000000004', '${AKADEMIK}', 'Tez önerisi değerlendirme raporu', 'Ayşe Çelik', '0535 444 55 66', null,
   'proposal_ready', 0, 50, 'Referans', 'abab1000-0000-4000-8000-000000000012', '${AKADEMIK_YONETICI}', now() - interval '8 days', now(),
   '{"service_type":"Danışmanlık","academic_level":"Yüksek Lisans"}'::jsonb),
  ('abab2000-0000-4000-8000-000000000005', '${AKADEMIK}', 'Nitel veri analizi (kodlama ve tema)', 'Deniz Kaya', '0536 555 66 77', null,
   'lead', 0, 10, 'Instagram', null, '${AKADEMIK_SATIS}', now() - interval '3 hours', now(),
   '{"service_type":"İstatistik analiz","academic_level":"Yüksek Lisans"}'::jsonb),
  ('abab2000-0000-4000-8000-000000000006', '${AKADEMIK}', 'Bildiri özeti İngilizce düzenleme', 'Pınar Erdem', null, null,
   'lost', 0, 0, 'Telefon', 'abab1000-0000-4000-8000-000000000012', '${AKADEMIK_YONETICI}', now() - interval '20 days', now(),
   '{"service_type":"Dil düzenleme"}'::jsonb)
on conflict (id) do nothing;

/*
  ERİŞİM SINIRI İÇİN: Hakan Öztürk'ün (Merve'ye atanmış talep) aynı telefonla
  ESKİ bir kaydı, Deniz'e atanmış ve teklifli. Kısıtlı satışçı (Merve)
  bunun başlığını, tutarını ve temsilci adını geçmiş kartında, müşteri
  sayfasında ve otomatik notta GÖRMEMELİ. Başlık ve tutar ayırt edilsin
  diye belirgin: metinde aranıyor.
*/
insert into public.crm_opportunities
  (id, organization_id, title, customer_name, contact_phone, stage, estimated_value, probability,
   source, assigned_employee_id, created_by, created_at, updated_at, request_details)
values ('abab2000-0000-4000-8000-000000000007', '${AKADEMIK}', 'Gizli eski makale işi', 'Hakan Öztürk', '0532 111 22 33',
        'proposal', 0, 60, 'Referans', 'abab1000-0000-4000-8000-000000000011', '${AKADEMIK_YONETICI}',
        now() - interval '90 days', now() - interval '80 days', '{"service_type":"Dil düzenleme"}'::jsonb)
on conflict (id) do nothing;
insert into public.crm_proposals
  (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status,
   access_token_hash, created_by, created_at, updated_at, view_count,
   tax_status, tax_rate, net_amount, tax_amount, gross_amount,
   payment_plan_type, payment_schedule, revision_no)
values ('abab3000-0000-4000-8000-000000000007', '${AKADEMIK}', 'abab2000-0000-4000-8000-000000000007',
        'TKL-7777', 'Gizli eski makale teklifi', 7777700, 'TRY', 'accepted', repeat('e', 64),
        '${AKADEMIK_YONETICI}', now() - interval '85 days', now() - interval '80 days', 1,
        'included', 20.00, 6481417, 1296283, 7777700, 'cash', '[]'::jsonb, 1)
on conflict (id) do nothing;

/*
  DİŞLİ MENÜSÜ KABULÜ (02.12.2026): kapanmamış, sözleşmesiz bir taslak
  teklif — "Teklifi sil" yalnızca böyle bir teklifte görünüyor; silme
  onayından vazgeçme ve listeden silme bunun üzerinde sınanıyor.
*/
insert into public.crm_proposals
  (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status,
   access_token_hash, created_by, created_at, updated_at, view_count,
   tax_status, tax_rate, net_amount, tax_amount, gross_amount,
   payment_plan_type, payment_schedule, revision_no)
values ('abab3000-0000-4000-8000-000000000004', '${AKADEMIK}', 'abab2000-0000-4000-8000-000000000004',
        'TKL-1001', 'Tez önerisi değerlendirme raporu', 1800000, 'TRY', 'draft', repeat('d', 64),
        '${AKADEMIK_YONETICI}', now() - interval '1 day', now() - interval '1 day', 0,
        'included', 20.00, 1500000, 300000, 1800000, 'cash', '[]'::jsonb, 0)
on conflict (id) do nothing;

/*
  TEKLİF DETAYI KABULÜ (02.12.2026, onaylı Teklif Detayı): Kemal Kılıç'ın
  talebine (…003) iki taksitli, KDV istisna, gönderilmemiş taslak teklif.
  Bölüm kalemleri (kapsam, hizmet ve ücret, ödeme planı, geçerlilik) bunun
  üzerinde sınanıyor; vadeler now()'a göre, önizleme hangi gün açılırsa açılsın gelecekte.
*/
insert into public.crm_proposals
  (id, organization_id, opportunity_id, proposal_no, title, scope, amount, currency, status,
   access_token_hash, created_by, created_at, updated_at, view_count,
   tax_status, tax_rate, net_amount, tax_amount, gross_amount,
   payment_plan_type, payment_schedule, payment_plan, valid_until, revision_no)
values ('abab3000-0000-4000-8000-000000000003', '${AKADEMIK}', 'abab2000-0000-4000-8000-000000000003',
        'TKL-1048', 'Veri düzenleme teklifi',
        'Veri seti temizleme, standartlaştırma ve teslim formatına uygun çıktıların hazırlanması.',
        2400000, 'TRY', 'draft', repeat('c', 64),
        '${AKADEMIK_YONETICI}', now() - interval '2 days', now() - interval '2 days', 0,
        'exempt', 0, 2400000, 0, 2400000, 'custom',
        jsonb_build_array(
          jsonb_build_object('sequence', 1, 'label', '1. taksit', 'amount', 1200000, 'percentage', 50, 'due_date', to_char((now() at time zone 'Europe/Istanbul')::date + 6, 'YYYY-MM-DD')),
          jsonb_build_object('sequence', 2, 'label', '2. taksit', 'amount', 1200000, 'percentage', 50, 'due_date', to_char((now() at time zone 'Europe/Istanbul')::date + 20, 'YYYY-MM-DD'))),
        'Banka havalesi', ((now() at time zone 'Europe/Istanbul')::date + 27), 0)
on conflict (id) do nothing;

/*
  MÜŞTERİ SORGULA KABULÜ (02.12.2026). Emre'ye (member) kişi düzeyinde
  crm.musteri.sorgula İSTİSNASI yazılı ama yetenek rlsBagli: kişi
  satırı açma yönünde işlemez (lib/yetkiler.ts), Emre'de düğme, Ctrl+K
  ve sunucu işlemi kapalı kalmalı. Hakan Öztürk'ün aynı telefonla Emre'ye
  atanmış talebi kayıt sınırını sınamak için: yönetici 3 talep + 1
  teklif görür; atanmışlarla sınırlı bir kullanıcı yalnızca bunu.
*/
insert into public.member_capability_permissions (organization_id, user_id, capability_key, allowed, updated_at, updated_by)
values ('${AKADEMIK}', '${AKADEMIK_SATIS2}', 'crm.musteri.sorgula', true, now(), '${AKADEMIK_YONETICI}')
on conflict do nothing;
/*
  İŞ DETAYI YETKİSİZ SENARYOSU (07.12.2026). Kısıtlı satışçı (merve) RLS
  gereği yalnızca kendine atanmış işleri görüyor ve gördüğü her işte
  termin yetkisi var — yani "işi görüp terminini düzenleyemeyen" kişi
  önizlemede yoktu. Gerçekte bu, kurumun Ayarlar → Yetkilendirme'de kişi
  düzeyinde kısıtladığı bir şef: Selin (manager) bütün işleri görür,
  görev atama ve iş yönetimi ona kapalı (iki anahtar da rlsBagli, yani
  yalnızca kısıtlanabilir). CRM yetkileri değişmedi.
*/
insert into public.member_capability_permissions (organization_id, user_id, capability_key, allowed, updated_at, updated_by)
values ('${AKADEMIK}', '${AKADEMIK_SEF}', 'operations.gorev.ata', false, now(), '${AKADEMIK_YONETICI}'),
       ('${AKADEMIK}', '${AKADEMIK_SEF}', 'operations.is.yonet', false, now(), '${AKADEMIK_YONETICI}')
on conflict do nothing;
insert into public.crm_opportunities
  (id, organization_id, title, customer_name, contact_phone, stage, estimated_value, probability,
   source, assigned_employee_id, created_by, created_at, updated_at, request_details)
values ('abab2000-0000-4000-8000-000000000008', '${AKADEMIK}', 'Emre''nin makale düzeltme talebi', 'Hakan Öztürk', '0532 111 22 33',
        'pre_review', 0, 20, 'Telefon', 'abab1000-0000-4000-8000-000000000013', '${AKADEMIK_YONETICI}',
        now() - interval '10 days', now() - interval '9 days', '{"service_type":"Dil düzenleme"}'::jsonb)
on conflict (id) do nothing;

/*
  TAKİP / HATIRLATICI ÖRNEKLERİ (02.12.2026, CRM 2. etap; 20261202113602).
  Zamanlar now()'a göre: önizleme hangi gün açılırsa açılsın "geciken",
  "bugün" ve "ileride" dolu. Deniz'in teklife bağlı takibi bugünün son
  yarım saatinde (Türkiye); Takvim'den kalma bağsız bir randevu da var
  (Genel Bakış'ta "Randevu" olarak görünmeli). SZL-7777 sözleşme
  detayındaki "Hatırlatıcı ekle" için.
*/
insert into public.crm_contracts
  (id, organization_id, opportunity_id, proposal_id, contract_no, title, amount, currency,
   status, access_token_hash, created_by, created_at, updated_at, view_count)
values ('abab4000-0000-4000-8000-000000000007', '${AKADEMIK}', 'abab2000-0000-4000-8000-000000000007',
        'abab3000-0000-4000-8000-000000000007', 'SZL-7777', 'Gizli eski makale sözleşmesi', 7777700, 'TRY',
        'sent', repeat('f', 64), '${AKADEMIK_YONETICI}', now() - interval '79 days', now() - interval '79 days', 0)
on conflict (id) do nothing;
insert into public.crm_appointments
  (id, organization_id, employee_id, title, contact_name, contact_phone, note, starts_at, status, created_by,
   created_at, updated_at, opportunity_id, kayit_turu, kayit_id)
values
  ('abab5000-0000-4000-8000-000000000001', '${AKADEMIK}', 'abab1000-0000-4000-8000-000000000012',
   'Analiz kapsamını teyit et', 'Hakan Öztürk', '0532 111 22 33', 'SPSS sürümünü sor.', now() - interval '1 day', 'planned',
   '${AKADEMIK_SATIS}', now() - interval '3 days', now() - interval '3 days',
   'abab2000-0000-4000-8000-000000000001', 'talep', 'abab2000-0000-4000-8000-000000000001'),
  ('abab5000-0000-4000-8000-000000000002', '${AKADEMIK}', 'abab1000-0000-4000-8000-000000000012',
   'Teklif öncesi görüşme', 'Ayşe Çelik', '0535 444 55 66', null, now() + interval '3 days', 'planned',
   '${AKADEMIK_SATIS}', now() - interval '1 day', now() - interval '1 day',
   'abab2000-0000-4000-8000-000000000004', 'talep', 'abab2000-0000-4000-8000-000000000004'),
  ('abab5000-0000-4000-8000-000000000003', '${AKADEMIK}', 'abab1000-0000-4000-8000-000000000011',
   'Teklif dönüşünü sor', 'Hakan Öztürk', '0532 111 22 33', null,
   (date_trunc('day', now() at time zone 'Europe/Istanbul') + interval '23 hours 30 minutes') at time zone 'Europe/Istanbul', 'planned',
   '${AKADEMIK_YONETICI}', now() - interval '2 days', now() - interval '2 days',
   'abab2000-0000-4000-8000-000000000007', 'teklif', 'abab3000-0000-4000-8000-000000000007'),
  ('abab5000-0000-4000-8000-000000000004', '${AKADEMIK}', 'abab1000-0000-4000-8000-000000000011',
   'Tanıtım görüşmesi', 'Ankara Üniversitesi', null, 'Takvim''den kalan randevu.', now() - interval '2 hours', 'planned',
   '${AKADEMIK_YONETICI}', now() - interval '6 days', now() - interval '6 days', null, null, null)
on conflict (id) do nothing;

/*
  SÖZLEŞME DETAYI KABULÜ (02.12.2026, bölüm düzenleme). SZL-1048 taslak:
  Hakan Öztürk'ün Merve'ye atanmış talebinde (…001) — iki taksitli ödeme
  planı, iki adımlı iş planı ve imza son tarihi (onaylı mockup'taki gibi);
  Merve kendi sözleşmesinin kapsamını düzenleyebilir, imza son tarihini
  (crm.sozlesme.yonet) düzenleyemez. SZL-1049 imzalı: kalemler görünmemeli,
  değişiklik yalnızca ek protokolle.
  Kaynak teklifler TKL-1050/1051: teklif detayı kabulünün TKL-1048'iyle
  numara çakışmasın (iki blok birleşince tohum benzersizlik kısıtında
  düşüyordu — önizlemenin sağlık kontrolü yakaladı).
*/
insert into public.crm_proposals
  (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status,
   access_token_hash, created_by, created_at, updated_at, view_count,
   tax_status, tax_rate, net_amount, tax_amount, gross_amount,
   payment_plan_type, payment_schedule, revision_no)
values ('abab3000-0000-4000-8000-000000001048', '${AKADEMIK}', 'abab2000-0000-4000-8000-000000000001',
        'TKL-1050', 'Veri düzenleme teklifi', 2400000, 'TRY', 'accepted', repeat('7', 64),
        '${AKADEMIK_YONETICI}', now() - interval '4 days', now() - interval '3 days', 1,
        'included', 20.00, 2000000, 400000, 2400000, 'half', '[]'::jsonb, 0),
       ('abab3000-0000-4000-8000-000000001049', '${AKADEMIK}', 'abab2000-0000-4000-8000-000000000007',
        'TKL-1051', 'Makale dil düzenleme teklifi', 900000, 'TRY', 'accepted', repeat('8', 64),
        '${AKADEMIK_YONETICI}', now() - interval '30 days', now() - interval '29 days', 1,
        'included', 20.00, 750000, 150000, 900000, 'cash', '[]'::jsonb, 0)
on conflict (id) do nothing;
insert into public.crm_contracts
  (id, organization_id, opportunity_id, proposal_id, contract_no, title, scope, amount, currency,
   status, access_token_hash, created_by, created_at, updated_at, view_count,
   payment_plan_type, payment_plan, payment_schedule, work_plan, due_date, imza_son_tarihi,
   signed_name, signed_at, sent_at)
values ('abab4000-0000-4000-8000-000000001048', '${AKADEMIK}', 'abab2000-0000-4000-8000-000000000001',
        'abab3000-0000-4000-8000-000000001048', 'SZL-1048', 'Veri düzenleme sözleşmesi',
        'Veri temizleme, standardizasyon ve aktarım süreçlerinin yürütülmesi.', 2400000, 'TRY',
        'draft', repeat('9', 64), '${AKADEMIK_YONETICI}', now() - interval '3 days', now() - interval '3 days', 0,
        'half', 'Ön ödeme + son ödeme',
        jsonb_build_array(
          jsonb_build_object('sequence', 1, 'label', '1. taksit', 'percentage', 50, 'amount', 1200000, 'due_date', to_char((now() at time zone 'Europe/Istanbul')::date + 6, 'YYYY-MM-DD'), 'trigger', null),
          jsonb_build_object('sequence', 2, 'label', '2. taksit', 'percentage', 50, 'amount', 1200000, 'due_date', to_char((now() at time zone 'Europe/Istanbul')::date + 20, 'YYYY-MM-DD'), 'trigger', null)),
        jsonb_build_array(
          jsonb_build_object('sequence', 1, 'title', 'Analiz ve veri düzenleme', 'due_date', to_char((now() at time zone 'Europe/Istanbul')::date + 13, 'YYYY-MM-DD')),
          jsonb_build_object('sequence', 2, 'title', 'Teslim ve kapanış', 'due_date', to_char((now() at time zone 'Europe/Istanbul')::date + 20, 'YYYY-MM-DD'))),
        (now() at time zone 'Europe/Istanbul')::date + 20, (now() at time zone 'Europe/Istanbul')::date + 6,
        null, null, null),
       ('abab4000-0000-4000-8000-000000001049', '${AKADEMIK}', 'abab2000-0000-4000-8000-000000000007',
        'abab3000-0000-4000-8000-000000001049', 'SZL-1049', 'Makale dil düzenleme sözleşmesi',
        'Makalenin İngilizce dil düzenlemesi.', 900000, 'TRY',
        'signed', repeat('a', 64), '${AKADEMIK_YONETICI}', now() - interval '29 days', now() - interval '28 days', 2,
        'cash', 'Peşin', '[]'::jsonb, null, (now() at time zone 'Europe/Istanbul')::date + 10, null,
        'Hakan Öztürk', now() - interval '28 days', now() - interval '29 days')
on conflict (id) do nothing;

/*
  OPERASYONA DEVİR KABULÜ (08.12.2026, 20261208123741). AkademikMerkez'in
  devir formu kurumun KENDİ kaydı (Ayarlar → Operasyon → Devir formu);
  iki örnek alan: etik kurul onayı (zorunlu) ve sunum tarihi-saati.
  SZL-1052 imzalı ama işi yok: Merve'nin talebinde (…004), "Operasyona
  devir bekliyor" aşamasında; kabul betiği Merve olarak devreder,
  çift tıklamanın tek iş açtığını ölçer. Talep "kazanıldı"ya sözleşme
  yazıldıktan SONRA alınıyor: kazanma tetikleyicisi imzalı sözleşmesi
  olan talepte artık iş açmıyor (aynı migration).
*/
insert into public.operasyon_devir_alanlari (id, organization_id, etiket, tur, zorunlu, sira)
values ('abab6000-0000-4000-8000-000000000001', '${AKADEMIK}', 'Müşteri etik kurul sürecini kendisi yürüttü', 'onay', true, 10),
       ('abab6000-0000-4000-8000-000000000002', '${AKADEMIK}', 'Sunum tarihi ve saati', 'tarih_saat', false, 20)
on conflict (id) do nothing;
insert into public.crm_proposals
  (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status,
   access_token_hash, created_by, created_at, updated_at, view_count,
   tax_status, tax_rate, net_amount, tax_amount, gross_amount,
   payment_plan_type, payment_schedule, revision_no)
values ('abab3000-0000-4000-8000-000000001052', '${AKADEMIK}', 'abab2000-0000-4000-8000-000000000004',
        'TKL-1052', 'Tez önerisi değerlendirme teklifi', 1500000, 'TRY', 'accepted', repeat('1052', 16),
        '${AKADEMIK_SATIS}', now() - interval '6 days', now() - interval '2 days', 1,
        'included', 20.00, 1250000, 250000, 1500000, 'cash', '[]'::jsonb, 0)
on conflict (id) do nothing;
insert into public.crm_contracts
  (id, organization_id, opportunity_id, proposal_id, contract_no, title, scope, amount, currency,
   status, access_token_hash, created_by, created_at, updated_at, view_count,
   payment_plan_type, payment_plan, payment_schedule, work_plan, due_date, imza_son_tarihi,
   signed_name, signed_at, sent_at)
values ('abab4000-0000-4000-8000-000000001052', '${AKADEMIK}', 'abab2000-0000-4000-8000-000000000004',
        'abab3000-0000-4000-8000-000000001052', 'SZL-1052', 'Tez önerisi değerlendirme sözleşmesi',
        'Tez önerisinin yöntem ve kaynak açısından değerlendirilmesi, yazılı rapor.', 1500000, 'TRY',
        'signed', repeat('2501', 16), '${AKADEMIK_SATIS}', now() - interval '2 days', now() - interval '3 hours', 1,
        'cash', 'Peşin', '[]'::jsonb, null, (now() at time zone 'Europe/Istanbul')::date + 14, null,
        'Ayşe Çelik', now() - interval '3 hours', now() - interval '1 day')
on conflict (id) do nothing;
update public.crm_opportunities set stage = 'won' where id = 'abab2000-0000-4000-8000-000000000004';

insert into public.sozlesme_onaylari
  (user_id, belge, surum, dil, metin_ozeti, kaydirma_tamamlandi, onaylandi)
values ('${AKADEMIK_YONETICI}', 'kullanim_sozlesmesi', '${SOZLESME_SURUMU}', 'tr', repeat('a', 64), true, now()),
       ('${AKADEMIK_SATIS}', 'kullanim_sozlesmesi', '${SOZLESME_SURUMU}', 'tr', repeat('a', 64), true, now()),
       ('${AKADEMIK_SATIS2}', 'kullanim_sozlesmesi', '${SOZLESME_SURUMU}', 'tr', repeat('a', 64), true, now()),
       ('${AKADEMIK_SEF}', 'kullanim_sozlesmesi', '${SOZLESME_SURUMU}', 'tr', repeat('a', 64), true, now())
on conflict do nothing;
`;

/*
  ERİŞİMİ KAPALI KURUM (13.12.2026, React #310) — `ARVOOS_ONIZLEME_ERISIM_KAPALI=1`.
  Çekirdek lisansı askıda ('suspended') ayrı bir kurgusal kurum ve iki
  kullanıcısı: sahip (…f1, abonelik ekranına gidebilir) ve personel (…f2).
  İkisinin de tek çalışma alanı bu kurum, yani panelin her sayfası kilit
  ekranına inmeli (lib/panel-kabuk-yonlendirme). Ayrı bayrak: öteki
  kabullerin kurum sayıları değişmesin.
*/
export const KILITLI_KURUM = "abab0000-0000-4000-8000-0000000000f0";
export const KILITLI_SAHIP = "abab0000-0000-4000-8000-0000000000f1";
export const KILITLI_PERSONEL = "abab0000-0000-4000-8000-0000000000f2";
const ERISIM_KAPALI_TOHUMU = `
insert into auth.users (id, email) values
  ('${KILITLI_SAHIP}', 'sahip@kilitli.test'),
  ('${KILITLI_PERSONEL}', 'personel@kilitli.test')
on conflict do nothing;

insert into public.organizations
  (id, name, slug, sector, status, plan_code, created_at, updated_at,
   provisioning_state, primary_color, kind, tracking_show_phases, grup_markasi)
values ('${KILITLI_KURUM}', 'Kilitli Deneme Ltd.', 'kilitli-deneme', 'yazilim', 'active', 'starter',
        now() - interval '200 days', now(), 'active', '#1b3050', 'customer', true, false)
on conflict (id) do nothing;

insert into public.organization_memberships
  (organization_id, user_id, role, permissions, is_active, joined_at, role_from_management)
values ('${KILITLI_KURUM}', '${KILITLI_SAHIP}', 'owner', '{}'::jsonb, true, now(), false),
       ('${KILITLI_KURUM}', '${KILITLI_PERSONEL}', 'member', '{}'::jsonb, true, now(), false)
on conflict (organization_id, user_id) do nothing;

insert into public.organization_licenses
  (organization_id, plan_code, license_status, monthly_fee, para_birimi, user_limit, storage_limit_mb,
   ai_credit_limit, extra_user_fee, extra_user_cap, current_period_end, suspension_reason, created_at, updated_at)
values ('${KILITLI_KURUM}', 'starter', 'suspended', 239000, 'TRY', 25, 5120,
        0, 0, 0, (now() - interval '10 days'), 'Önizleme: ödeme alınamadı.', now(), now())
on conflict (organization_id) do update set
  license_status = excluded.license_status, suspension_reason = excluded.suspension_reason;

insert into public.sozlesme_onaylari
  (user_id, belge, surum, dil, metin_ozeti, kaydirma_tamamlandi, onaylandi)
values ('${KILITLI_SAHIP}', 'kullanim_sozlesmesi', '${SOZLESME_SURUMU}', 'tr', repeat('a', 64), true, now()),
       ('${KILITLI_PERSONEL}', 'kullanim_sozlesmesi', '${SOZLESME_SURUMU}', 'tr', repeat('a', 64), true, now())
on conflict do nothing;
`;

/*
  HİZMET DEVRİ (13.12.2026, 20261213102346) — `ARVOOS_ONIZLEME_HIZMET_DEVRI=1`
  (AKADEMIK ile). Talepte hizmeti ve özel alan yanıtları girilmiş, imzalı ve
  "Operasyona devir bekliyor"daki üç sözleşme: iki "Web Tasarım" (SZL-HZM1,
  SZL-HZM2), bir "Logo Tasarım" (SZL-HZM3). Hizmetler ve akışları kabul
  betiğinde arayüzden kurulur; tohum yalnızca CRM tarafını yazar. Ayrı
  bayrak: öteki kabullerin sözleşme ve kazanım sayıları değişmesin.
*/
const HIZMET_DEVRI_TOHUMU = `
insert into public.crm_opportunities
  (id, organization_id, title, customer_name, contact_phone, contact_email, stage, estimated_value, probability,
   source, assigned_employee_id, created_by, created_at, updated_at, request_details, hizmet_alanlari)
values
  ('abab2000-0000-4000-8000-0000000000e1', '${AKADEMIK}', 'Kurumsal web sitesi', 'Bora Aksoy', '0537 101 20 30', null,
   'proposal_ready', 0, 50, 'Referans', 'abab1000-0000-4000-8000-000000000012', '${AKADEMIK_SATIS}', now() - interval '6 days', now(),
   '{"service_type":"Web Tasarım"}'::jsonb,
   '[{"alan_id":"abab7000-0000-4000-8000-000000000001","etiket":"Sayfa sayısı","tur":"sayi","zorunlu":true,"deger":8},{"alan_id":"abab7000-0000-4000-8000-000000000002","etiket":"Paket","tur":"secim","zorunlu":false,"deger":"E-ticaret"}]'::jsonb),
  ('abab2000-0000-4000-8000-0000000000e2', '${AKADEMIK}', 'Tanıtım sitesi yenileme', 'Ceren Uçar', '0537 202 30 40', null,
   'proposal_ready', 0, 50, 'Web sitesi', 'abab1000-0000-4000-8000-000000000012', '${AKADEMIK_SATIS}', now() - interval '5 days', now(),
   '{"service_type":"Web Tasarım"}'::jsonb,
   '[{"alan_id":"abab7000-0000-4000-8000-000000000001","etiket":"Sayfa sayısı","tur":"sayi","zorunlu":true,"deger":5},{"alan_id":"abab7000-0000-4000-8000-000000000002","etiket":"Paket","tur":"secim","zorunlu":false,"deger":"Temel"}]'::jsonb),
  ('abab2000-0000-4000-8000-0000000000e3', '${AKADEMIK}', 'Logo ve kurumsal kimlik', 'Okan Demir', '0537 303 40 50', null,
   'proposal_ready', 0, 50, 'Instagram', 'abab1000-0000-4000-8000-000000000012', '${AKADEMIK_SATIS}', now() - interval '4 days', now(),
   '{"service_type":"Logo Tasarım"}'::jsonb,
   '[{"alan_id":"abab7000-0000-4000-8000-000000000003","etiket":"Renk sayısı","tur":"sayi","zorunlu":false,"deger":2}]'::jsonb)
on conflict (id) do nothing;
insert into public.crm_proposals
  (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status,
   access_token_hash, created_by, created_at, updated_at, view_count,
   tax_status, tax_rate, net_amount, tax_amount, gross_amount,
   payment_plan_type, payment_schedule, revision_no)
select ('abab3000-0000-4000-8000-0000000010' || k)::uuid, '${AKADEMIK}', ('abab2000-0000-4000-8000-0000000000' || k)::uuid,
       'TKL-HZM' || n, baslik || ' teklifi', 1200000, 'TRY', 'accepted', repeat(k || 'a1', 16),
       '${AKADEMIK_SATIS}', now() - interval '4 days', now() - interval '2 days', 1,
       'included', 20.00, 1000000, 200000, 1200000, 'cash', '[]'::jsonb, 0
from (values ('e1', 1, 'Kurumsal web sitesi'), ('e2', 2, 'Tanıtım sitesi yenileme'), ('e3', 3, 'Logo ve kurumsal kimlik')) as t(k, n, baslik)
on conflict (id) do nothing;
insert into public.crm_contracts
  (id, organization_id, opportunity_id, proposal_id, contract_no, title, scope, amount, currency,
   status, access_token_hash, created_by, created_at, updated_at, view_count,
   payment_plan_type, payment_plan, payment_schedule, work_plan, due_date, imza_son_tarihi,
   signed_name, signed_at, sent_at)
select ('abab4000-0000-4000-8000-0000000010' || k)::uuid, '${AKADEMIK}', ('abab2000-0000-4000-8000-0000000000' || k)::uuid,
       ('abab3000-0000-4000-8000-0000000010' || k)::uuid, 'SZL-HZM' || n, baslik || ' sözleşmesi',
       'Kapsam teklifte yazılı.', 1200000, 'TRY',
       'signed', repeat(k || 'b2', 16), '${AKADEMIK_SATIS}', now() - interval '2 days', now() - interval '2 hours', 1,
       'cash', 'Peşin', '[]'::jsonb, null, (now() at time zone 'Europe/Istanbul')::date + 30, null,
       musteri, now() - interval '2 hours', now() - interval '1 day'
from (values ('e1', 1, 'Kurumsal web sitesi', 'Bora Aksoy'), ('e2', 2, 'Tanıtım sitesi yenileme', 'Ceren Uçar'), ('e3', 3, 'Logo ve kurumsal kimlik', 'Okan Demir')) as t(k, n, baslik, musteri)
on conflict (id) do nothing;
update public.crm_opportunities set stage = 'won'
where id in ('abab2000-0000-4000-8000-0000000000e1', 'abab2000-0000-4000-8000-0000000000e2', 'abab2000-0000-4000-8000-0000000000e3');
`;

/*
  FİNANS (08.12.2026) — `ARVOOS_ONIZLEME_FINANS=1` (AKADEMIK + ISLER ile).
  Eskiden AkademikMerkez önizlemesinde hiç finans verisi yoktu ve
  accounts/reporting modülleri kapalıydı: Finans ekranları hata, raporlar
  gizliydi. Tohum gerçek akışın yazdığı kayıtları yazar (imza: plan +
  taksit + cari borç + taksit başına planlı gelir; tahsilat: credit;
  maliyet: kalem + tedarikçi ödemesi):
    - Geçmiş: geçen yılın Ocak'ından bu aya her ay bir sözleşme (beş
      müşteri sırayla), tek taksit, ödenmiş; ayın sözleşme maliyeti ve
      tedarikçi ödemesi; aylık kira + iletişim gideri; satış ve alış
      faturaları. Yıllık karşılaştırma bu satırlardan sınanır.
    - Bu ay: o ayın sözleşmesi bu hafta vadeli, açık.
    - Hakan Öztürk / SZL-1049: 3 taksit (geciken, bu hafta, gelecek),
      1. taksite KISMİ tahsilat, sözleşmeye bağlı ek hizmet; dış hizmet
      maliyeti KISMİ ödenmiş.
    - Ayşe Çelik / SZL-1052 + SZL-1053: biri gecikmiş taksit.
    - Selim Arıkan: hiç hareketi olmayan, sıfır bakiyeli müşteri.
    - Can Erdem: geçmişi olan, ARŞİVLENMİŞ müşteri.
  Kimlikler: cari abab8a00-…, talep abab8b00-…, teklif abab8c00-…,
  sözleşme abab8d00-… (geçmiş ay sırası), plan/taksit üretilen.
*/
/*
  KALABALIK FİNANS (09.12.2026) — FINANS + KALABALIK birlikte. Finans
  listeleri kaydırdıkça yükleniyor (grup 50); birden çok grubun aynı
  sırada geldiğini görmek için 130 cari: "Liste Carisi 001…130", tekler
  kurumsal, çiftler bireysel (Tip süzgeciyle 65'er — iki grup), her
  birinde farklı tutarda elle borç (sözleşmesiz müşterinin bakiyesi
  defter borcundan gelir, alacaklariKur). Her üç cariden biri vadesi
  geçmiş. Kimlikler abab8f00-…-000000000001…130.
*/
const FINANS_KALABALIK_TOHUMU = `
insert into public.account_parties (id, organization_id, party_type, name, email, phone, is_active, created_by, created_at, updated_at, musteri_tipi)
select ('abab8f00-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, '${AKADEMIK}', 'customer', 'Liste Carisi ' || lpad(i::text, 3, '0'),
  'cari' || i || '@liste.test', '0539' || lpad((1000000 + i)::text, 7, '0'), true, '${AKADEMIK_YONETICI}', now() - (i || ' days')::interval, now(),
  case when i % 2 = 1 then 'kurumsal' else 'bireysel' end
from generate_series(1, 130) i;
insert into public.account_entries (organization_id, party_id, entry_type, source_type, amount, currency, description, reference_no, transaction_date, due_date, created_by)
select '${AKADEMIK}', ('abab8f00-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'debit', 'manual', ((i * 7919) % 997 + 1) * 1000, 'TRY',
  'Hizmet bedeli · liste örneği', 'LST-' || i, current_date - (i % 40), case when i % 3 = 0 then current_date - 5 else current_date + 20 end, '${AKADEMIK_YONETICI}'
from generate_series(1, 130) i;
`;

const FINANS_TOHUMU = `
insert into public.arvo_modules (code, name, description, sort_order, is_active) values
  ('accounts', 'Cari Hesaplar', 'Cari ve tahsilat', 35, true),
  ('reporting', 'Raporlama', 'Rapor merkezi', 50, true)
on conflict do nothing;
insert into public.organization_modules (organization_id, module_code, is_enabled, configuration, enabled_at)
select '${AKADEMIK}', code, true, '{}'::jsonb, now() from public.arvo_modules where code in ('accounts', 'reporting')
on conflict do nothing;

insert into public.account_parties (id, organization_id, party_type, name, tax_number, tax_office, email, phone, address, is_active, created_by, created_at, updated_at, musteri_tipi, arsivlendi_at) values
  ('abab8a00-0000-4000-8000-000000000001', '${AKADEMIK}', 'customer', 'Hakan Öztürk', null, null, 'hakan.ozturk@ornek.test', '05321112233', 'Kadıköy, İstanbul', true, '${AKADEMIK_YONETICI}', now() - interval '40 days', now() - interval '2 days', 'bireysel', null),
  ('abab8a00-0000-4000-8000-000000000002', '${AKADEMIK}', 'customer', 'Ayşe Çelik', null, null, 'ayse.celik@ornek.test', '05334445566', 'Çankaya, Ankara', true, '${AKADEMIK_YONETICI}', now() - interval '20 days', now() - interval '3 hours', 'bireysel', null),
  ('abab8a00-0000-4000-8000-000000000003', '${AKADEMIK}', 'customer', 'Marmara Akademi Yayıncılık A.Ş.', '6120458731', 'Kozyatağı', 'muhasebe@marmaraakademi.test', '02164440011', 'Ataşehir, İstanbul', true, '${AKADEMIK_YONETICI}', now() - interval '700 days', now() - interval '20 days', 'kurumsal', null),
  ('abab8a00-0000-4000-8000-000000000004', '${AKADEMIK}', 'customer', 'Deniz Kaplan', null, null, 'deniz.kaplan@ornek.test', '05357778899', 'Bornova, İzmir', true, '${AKADEMIK_YONETICI}', now() - interval '690 days', now() - interval '25 days', 'bireysel', null),
  ('abab8a00-0000-4000-8000-000000000005', '${AKADEMIK}', 'customer', 'Ege Bilim Danışmanlık Ltd. Şti.', '3310987456', 'Karşıyaka', 'finans@egebilim.test', '02323330022', 'Karşıyaka, İzmir', true, '${AKADEMIK_YONETICI}', now() - interval '680 days', now() - interval '30 days', 'kurumsal', null),
  ('abab8a00-0000-4000-8000-000000000006', '${AKADEMIK}', 'customer', 'Can Erdem', null, null, 'can.erdem@ornek.test', '05361234567', 'Nilüfer, Bursa', true, '${AKADEMIK_YONETICI}', now() - interval '670 days', now() - interval '60 days', 'bireysel', now() - interval '45 days'),
  ('abab8a00-0000-4000-8000-000000000007', '${AKADEMIK}', 'customer', 'Lale Güneş', null, null, 'lale.gunes@ornek.test', '05377654321', 'Odunpazarı, Eskişehir', true, '${AKADEMIK_YONETICI}', now() - interval '660 days', now() - interval '35 days', 'bireysel', null),
  ('abab8a00-0000-4000-8000-000000000008', '${AKADEMIK}', 'customer', 'Selim Arıkan', null, null, 'selim.arikan@ornek.test', '05381239876', null, true, '${AKADEMIK_YONETICI}', now() - interval '1 day', now() - interval '1 day', 'bireysel', null),
  ('abab8a00-0000-4000-8000-000000000011', '${AKADEMIK}', 'supplier', 'Atlas Çeviri Hizmetleri', '1234567890', 'Beşiktaş', 'fatura@atlasceviri.test', '02122223344', 'Beşiktaş, İstanbul', true, '${AKADEMIK_YONETICI}', now() - interval '700 days', now() - interval '10 days', 'kurumsal', null),
  ('abab8a00-0000-4000-8000-000000000012', '${AKADEMIK}', 'supplier', 'Veri Analiz Ofisi', '2345678901', 'Çankaya', 'muhasebe@verianaliz.test', '03124445566', 'Çankaya, Ankara', true, '${AKADEMIK_YONETICI}', now() - interval '700 days', now() - interval '10 days', 'kurumsal', null),
  ('abab8a00-0000-4000-8000-000000000013', '${AKADEMIK}', 'supplier', 'Kırtasiye Dünyası', '3456789012', 'Kadıköy', null, '02163334455', 'Kadıköy, İstanbul', true, '${AKADEMIK_YONETICI}', now() - interval '700 days', now() - interval '10 days', 'kurumsal', null),
  ('abab8a00-0000-4000-8000-000000000014', '${AKADEMIK}', 'supplier', 'Bulut İletişim A.Ş.', '4567890123', 'Şişli', 'kurumsal@bulutiletisim.test', '08502223344', 'Şişli, İstanbul', true, '${AKADEMIK_YONETICI}', now() - interval '700 days', now() - interval '10 days', 'kurumsal', null),
  ('abab8a00-0000-4000-8000-000000000015', '${AKADEMIK}', 'supplier', 'Merkez Gayrimenkul', '5678901234', 'Kadıköy', null, '02165556677', 'Kadıköy, İstanbul', true, '${AKADEMIK_YONETICI}', now() - interval '700 days', now() - interval '10 days', 'kurumsal', null)
on conflict (id) do nothing;

/* İmza akışının yazdığı kayıtlar: plan, taksitler, cari borç, taksit başına planlı gelir. */
create or replace function pg_temp.plan_kur(p_sozlesme uuid, p_party uuid, p_vadeler date[], p_tutarlar bigint[], p_imza date)
returns uuid language plpgsql as $f$
declare
  c record; v_plan uuid := gen_random_uuid(); v_taksit uuid; i int;
begin
  select * into c from public.crm_contracts where id = p_sozlesme;
  insert into public.payment_plans (id, organization_id, contract_id, party_id, total_amount, currency, status, created_by)
  values (v_plan, c.organization_id, c.id, p_party, c.amount, 'TRY', 'active', c.created_by);
  update public.crm_contracts set party_id = p_party, payment_plan_id = v_plan where id = p_sozlesme;
  for i in 1 .. array_length(p_vadeler, 1) loop
    v_taksit := gen_random_uuid();
    insert into public.payment_installments (id, organization_id, payment_plan_id, installment_no, due_date, amount, status)
    values (v_taksit, c.organization_id, v_plan, i, p_vadeler[i], p_tutarlar[i], 'pending');
    insert into public.finance_transactions (organization_id, transaction_type, status, title, counterparty, category, amount, currency,
      due_date, notes, created_by, party_id, payment_installment_id, created_at, updated_at)
    values (c.organization_id, 'income', 'planned', c.title, (select name from public.account_parties where id = p_party), 'Sözleşme Tahsilatı',
      p_tutarlar[i], 'TRY', p_vadeler[i], 'Sözleşme ' || c.contract_no || ' · ' || i || '. taksit', c.created_by, p_party, v_taksit,
      p_imza::timestamp, p_imza::timestamp);
  end loop;
  insert into public.account_entries (organization_id, party_id, entry_type, source_type, amount, currency, description, reference_no,
    transaction_date, due_date, created_by, contract_id)
  values (c.organization_id, p_party, 'debit', 'crm_contract', c.amount, 'TRY', c.title, c.contract_no, p_imza, p_vadeler[1], c.created_by, c.id);
  return v_plan;
end $f$;

/* Tahsilat: credit; uzlaştırma tetikleyicisi taksidi kapatır, planlı geliri "ödendi" yapar (paid_at tahsilat günü olsun). */
create or replace function pg_temp.tahsil(p_party uuid, p_tutar bigint, p_gun date, p_yontem text, p_taksit uuid, p_aciklama text)
returns void language plpgsql as $f$
begin
  insert into public.account_entries (organization_id, party_id, entry_type, source_type, amount, currency, description, reference_no,
    transaction_date, created_by, odeme_yontemi, uygulanan_taksit_id, created_at)
  values ('${AKADEMIK}', p_party, 'credit', 'payment', p_tutar, 'TRY', p_aciklama, 'TAH:' || gen_random_uuid()::text, p_gun,
    '${AKADEMIK_YONETICI}', p_yontem, p_taksit, p_gun::timestamp + interval '11 hours');
  update public.finance_transactions f set paid_at = (p_gun::timestamp + interval '11 hours') at time zone 'Europe/Istanbul'
   where f.party_id = p_party and f.transaction_type = 'income' and f.status = 'paid' and f.paid_at > now() - interval '1 minute';
  update public.payment_installments i set paid_at = (p_gun::timestamp + interval '11 hours') at time zone 'Europe/Istanbul'
   where i.status = 'paid' and i.paid_at > now() - interval '1 minute'
     and i.payment_plan_id in (select id from public.payment_plans where party_id = p_party);
end $f$;

do $tohum$
declare
  bugun date := (now() at time zone 'Europe/Istanbul')::date;
  bas date := (date_trunc('year', (now() at time zone 'Europe/Istanbul')) - interval '1 year')::date;
  ay date; m int := 0; musteri uuid; tutar bigint; imza date; vade date; plan uuid; taksit uuid; kalem uuid; gider uuid;
  sozlesme uuid; teklif uuid; talep uuid; tedarikci uuid; maliyet bigint; ara bigint;
  yontemler text[] := array['havale_eft', 'kredi_karti', 'havale_eft', 'nakit', 'havale_eft'];
  musteriler uuid[] := array['abab8a00-0000-4000-8000-000000000003', 'abab8a00-0000-4000-8000-000000000004', 'abab8a00-0000-4000-8000-000000000005',
                             'abab8a00-0000-4000-8000-000000000007', 'abab8a00-0000-4000-8000-000000000006']::uuid[];
  hizmetler text[] := array['Tez istatistik analizi', 'Makale dil düzenleme', 'Ölçek uyarlama', 'Literatür taraması', 'Anket veri analizi'];
begin
  -- Geçmiş müşterilerin talepleri (her müşteriye bir talep, kazanıldı).
  for m in 1 .. 5 loop
    insert into public.crm_opportunities (id, organization_id, title, customer_name, stage, estimated_value, probability, source,
      assigned_employee_id, created_by, created_at, updated_at, request_details)
    values (('abab8b00-0000-4000-8000-' || lpad(m::text, 12, '0'))::uuid, '${AKADEMIK}', 'Dönemsel hizmet · ' || (select name from public.account_parties where id = musteriler[m]),
      (select name from public.account_parties where id = musteriler[m]), 'won', 1000000, 100, 'Referans', 'abab1000-0000-4000-8000-000000000011',
      '${AKADEMIK_YONETICI}', bas::timestamp, bas::timestamp,
      jsonb_build_object('service_type', hizmetler[m], 'customer_type', case when m in (1, 3) then 'Kurumsal' else 'Bireysel' end))
    on conflict (id) do nothing;
  end loop;

  m := 0;
  ay := bas;
  while ay <= date_trunc('month', bugun)::date loop
    m := m + 1;
    musteri := musteriler[1 + (m - 1) % 5];
    talep := ('abab8b00-0000-4000-8000-' || lpad((1 + (m - 1) % 5)::text, 12, '0'))::uuid;
    teklif := ('abab8c00-0000-4000-8000-' || lpad(m::text, 12, '0'))::uuid;
    sozlesme := ('abab8d00-0000-4000-8000-' || lpad(m::text, 12, '0'))::uuid;
    tutar := 900000 + ((m * 137) % 9) * 50000;
    imza := ay + 2;
    vade := case when ay = date_trunc('month', bugun)::date then bugun + 3 else imza + 10 end;
    insert into public.crm_proposals (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status, access_token_hash,
      created_by, created_at, updated_at, view_count, tax_status, tax_rate, net_amount, tax_amount, gross_amount, payment_plan_type, payment_schedule, revision_no, sent_at)
    values (teklif, '${AKADEMIK}', talep, 'TKL-F' || lpad(m::text, 3, '0'), hizmetler[1 + (m - 1) % 5] || ' teklifi', tutar, 'TRY', 'accepted',
      md5('fteklif' || m) || md5('ft' || m), '${AKADEMIK_YONETICI}', (imza - 5)::timestamp, (imza - 2)::timestamp, 1,
      'included', 20.00, round(tutar / 1.2), tutar - round(tutar / 1.2), tutar, 'cash', '[]'::jsonb, 0, (imza - 5)::timestamp);
    insert into public.crm_contracts (id, organization_id, opportunity_id, proposal_id, contract_no, title, scope, amount, currency, status,
      access_token_hash, created_by, created_at, updated_at, view_count, payment_plan_type, payment_plan, payment_schedule, due_date,
      signed_name, signed_at, sent_at)
    values (sozlesme, '${AKADEMIK}', talep, teklif, 'SZL-F' || lpad(m::text, 3, '0'), hizmetler[1 + (m - 1) % 5] || ' sözleşmesi',
      'Dönemsel hizmet.', tutar, 'TRY', case when ay = date_trunc('month', bugun)::date then 'signed' else 'completed' end,
      md5('fsozlesme' || m) || md5('fs' || m), '${AKADEMIK_YONETICI}', (imza - 1)::timestamp, imza::timestamp, 1, 'cash', 'Peşin', '[]'::jsonb, vade,
      (select name from public.account_parties where id = musteri), imza::timestamp + interval '10 hours', (imza - 1)::timestamp);
    plan := pg_temp.plan_kur(sozlesme, musteri, array[vade], array[tutar], imza);
    select id into taksit from public.payment_installments where payment_plan_id = plan;
    -- Satış faturası: sözleşmeye ve müşteriye bağlı (bakiyeye etkisi yok).
    ara := round(tutar / 1.2);
    insert into public.finans_faturalari (organization_id, yon, fatura_no, party_id, contract_id, belge_tarihi, vade_tarihi, ara_toplam, kdv_orani, kdv_tutari, toplam, pdf_yolu, created_by)
    values ('${AKADEMIK}', 'satis', 'SF-' || extract(year from imza)::int || '-' || lpad(m::text, 4, '0'), musteri, sozlesme, imza, vade, ara, 20, tutar - ara, tutar,
      case when m % 3 = 0 then null else '${AKADEMIK}/satis/SF-' || m || '.pdf' end, '${AKADEMIK_YONETICI}');
    if ay < date_trunc('month', bugun)::date then
      perform pg_temp.tahsil(musteri, tutar, vade, yontemler[1 + m % 5], taksit, 'Tahsilat · SZL-F' || lpad(m::text, 3, '0'));
    else
      -- Bu ayın sözleşmesine bugün kısmi tahsilat: "Bu ay tahsil edilen" kartı ve kısmi durum sınansın.
      perform pg_temp.tahsil(musteri, round(tutar * 0.3)::bigint, bugun, 'kredi_karti', taksit, 'Tahsilat · SZL-F' || lpad(m::text, 3, '0') || ' (kısmi)');
    end if;
    -- Sözleşme maliyeti + tedarikçi ödemesi (geçmiş aylarda tamamı ödenmiş).
    tedarikci := case when m % 2 = 0 then 'abab8a00-0000-4000-8000-000000000011'::uuid else 'abab8a00-0000-4000-8000-000000000012'::uuid end;
    maliyet := round(tutar * (0.25 + (m % 4) * 0.05));
    kalem := gen_random_uuid();
    insert into public.contract_cost_items (id, organization_id, contract_id, category, description, supplier, amount, cost_date, status,
      reference_no, created_by, created_at, updated_at, tedarikci_id)
    values (kalem, '${AKADEMIK}', sozlesme, 'Dış hizmet', case when m % 2 = 0 then 'Çeviri desteği' else 'Veri analizi desteği' end,
      (select name from public.account_parties where id = tedarikci), maliyet, imza + 4, 'planned', null, '${AKADEMIK_YONETICI}',
      (imza + 4)::timestamp, (imza + 4)::timestamp, tedarikci);
    if ay < date_trunc('month', bugun)::date then
      insert into public.tedarikci_odemeleri (organization_id, maliyet_kalemi_id, tutar, odeme_tarihi, odeme_yontemi, created_by, created_at)
      values ('${AKADEMIK}', kalem, maliyet, imza + 12, 'havale_eft', '${AKADEMIK_YONETICI}', (imza + 12)::timestamp);
      ara := round(maliyet / 1.2);
      insert into public.finans_faturalari (organization_id, yon, fatura_no, party_id, maliyet_kalemi_id, belge_tarihi, vade_tarihi, ara_toplam, kdv_orani, kdv_tutari, toplam, created_by)
      values ('${AKADEMIK}', 'alis', 'AF-' || extract(year from imza)::int || '-' || lpad(m::text, 4, '0'), tedarikci, kalem, imza + 5, imza + 12, ara, 20, maliyet - ara, maliyet, '${AKADEMIK_YONETICI}');
    end if;
    -- Genel giderler: kira (ayın 5'i) ve iletişim (ayın 12'si).
    gider := gen_random_uuid();
    insert into public.finance_transactions (id, organization_id, transaction_type, status, title, counterparty, category, amount, currency,
      due_date, created_by, created_at, updated_at, tedarikci_id, party_id)
    values (gider, '${AKADEMIK}', 'expense', 'planned', 'Ofis kirası · ' || to_char(ay, 'MM.YYYY'), 'Merkez Gayrimenkul', 'Kira', 450000, 'TRY',
      ay + 4, '${AKADEMIK_YONETICI}', ay::timestamp, ay::timestamp, 'abab8a00-0000-4000-8000-000000000015', 'abab8a00-0000-4000-8000-000000000015');
    if ay + 4 < bugun - 7 then
      insert into public.tedarikci_odemeleri (organization_id, gider_id, tutar, odeme_tarihi, odeme_yontemi, created_by)
      values ('${AKADEMIK}', gider, 450000, ay + 4, 'havale_eft', '${AKADEMIK_YONETICI}');
    end if;
    gider := gen_random_uuid();
    insert into public.finance_transactions (id, organization_id, transaction_type, status, title, counterparty, category, amount, currency,
      due_date, created_by, created_at, updated_at, tedarikci_id, party_id)
    values (gider, '${AKADEMIK}', 'expense', 'planned', 'İnternet ve iletişim · ' || to_char(ay, 'MM.YYYY'), 'Bulut İletişim A.Ş.', 'İletişim', 65000, 'TRY',
      ay + 11, '${AKADEMIK_YONETICI}', ay::timestamp, ay::timestamp, 'abab8a00-0000-4000-8000-000000000014', 'abab8a00-0000-4000-8000-000000000014');
    if ay + 11 < bugun then
      insert into public.tedarikci_odemeleri (organization_id, gider_id, tutar, odeme_tarihi, odeme_yontemi, created_by)
      values ('${AKADEMIK}', gider, 65000, ay + 11, 'kredi_karti', '${AKADEMIK_YONETICI}');
    end if;
    ay := (ay + interval '1 month')::date;
  end loop;
  -- Gelecek ayın kirası (planlanan ödeme).
  insert into public.finance_transactions (organization_id, transaction_type, status, title, counterparty, category, amount, currency,
    due_date, created_by, created_at, updated_at, tedarikci_id, party_id)
  values ('${AKADEMIK}', 'expense', 'planned', 'Ofis kirası · ' || to_char(ay, 'MM.YYYY'), 'Merkez Gayrimenkul', 'Kira', 450000, 'TRY',
    ay + 4, '${AKADEMIK_YONETICI}', now(), now(), 'abab8a00-0000-4000-8000-000000000015', 'abab8a00-0000-4000-8000-000000000015');

  -- Hakan Öztürk · SZL-1049 (₺9.000): üç taksit, 1. taksite kısmi tahsilat, ek hizmet, kısmi ödenmiş dış hizmet.
  plan := pg_temp.plan_kur('abab4000-0000-4000-8000-000000001049', 'abab8a00-0000-4000-8000-000000000001',
    array[bugun - 12, bugun + 3, bugun + 33], array[300000, 300000, 300000]::bigint[], bugun - 28);
  select id into taksit from public.payment_installments where payment_plan_id = plan and installment_no = 1;
  perform pg_temp.tahsil('abab8a00-0000-4000-8000-000000000001', 120000, bugun - 10, 'havale_eft', taksit, 'Tahsilat · SZL-1049 1. taksit (kısmi)');
  insert into public.account_entries (organization_id, party_id, entry_type, source_type, amount, currency, description, reference_no,
    transaction_date, due_date, created_by, contract_id)
  values ('${AKADEMIK}', 'abab8a00-0000-4000-8000-000000000001', 'debit', 'manual', 150000, 'TRY', 'Ek hizmet · Ek tablo ve grafik düzenleme',
    'EKH:tohum-1049', bugun - 4, bugun + 10, '${AKADEMIK_YONETICI}', 'abab4000-0000-4000-8000-000000001049');
  kalem := 'abab8e00-0000-4000-8000-000000000001';
  insert into public.contract_cost_items (id, organization_id, contract_id, category, description, supplier, amount, cost_date, status,
    created_by, created_at, updated_at, tedarikci_id)
  values (kalem, '${AKADEMIK}', 'abab4000-0000-4000-8000-000000001049', 'Dış hizmet', 'Anadil editör kontrolü', 'Atlas Çeviri Hizmetleri',
    300000, bugun - 9, 'planned', '${AKADEMIK_YONETICI}', now() - interval '9 days', now() - interval '9 days', 'abab8a00-0000-4000-8000-000000000011');
  insert into public.tedarikci_odemeleri (organization_id, maliyet_kalemi_id, tutar, odeme_tarihi, odeme_yontemi, aciklama, created_by)
  values ('${AKADEMIK}', kalem, 100000, bugun - 6, 'havale_eft', 'Ön ödeme', '${AKADEMIK_YONETICI}');
  insert into public.contract_cost_items (organization_id, contract_id, category, description, supplier, amount, cost_date, status,
    created_by, created_at, updated_at, tedarikci_id)
  values ('${AKADEMIK}', 'abab4000-0000-4000-8000-000000001049', 'Malzeme', 'Baskı ve ciltleme', 'Kırtasiye Dünyası',
    45000, bugun - 3, 'planned', '${AKADEMIK_YONETICI}', now() - interval '3 days', now() - interval '3 days', 'abab8a00-0000-4000-8000-000000000013');

  -- Ayşe Çelik · SZL-1052 (₺15.000, tek taksit) + SZL-1053 (₺9.000, iki taksit; ilki gecikmiş).
  plan := pg_temp.plan_kur('abab4000-0000-4000-8000-000000001052', 'abab8a00-0000-4000-8000-000000000002',
    array[bugun + 20], array[1500000]::bigint[], bugun);
  plan := pg_temp.plan_kur('abab4000-0000-4000-8000-000000001053', 'abab8a00-0000-4000-8000-000000000002',
    array[bugun - 5, bugun + 25], array[450000, 450000]::bigint[], bugun - 4);

  -- Geciken genel gider (planlı, vadesi geçmiş) ve iade örneği.
  insert into public.finance_transactions (organization_id, transaction_type, status, title, counterparty, category, amount, currency,
    due_date, created_by, created_at, updated_at, tedarikci_id, party_id)
  values ('${AKADEMIK}', 'expense', 'planned', 'Kırtasiye alımı', 'Kırtasiye Dünyası', 'Ofis giderleri', 127500, 'TRY',
    bugun - 6, '${AKADEMIK_YONETICI}', now() - interval '12 days', now() - interval '12 days', 'abab8a00-0000-4000-8000-000000000013', 'abab8a00-0000-4000-8000-000000000013');
  perform pg_temp.tahsil('abab8a00-0000-4000-8000-000000000004', 50000, bugun - 45, 'havale_eft', null, 'Tahsilat · fazla ödeme');
  insert into public.account_entries (organization_id, party_id, entry_type, source_type, amount, currency, description, reference_no,
    transaction_date, created_by)
  values ('${AKADEMIK}', 'abab8a00-0000-4000-8000-000000000004', 'debit', 'adjustment', 50000, 'TRY', 'İade · fazla ödeme',
    'IADE:tohum-1', bugun - 40, '${AKADEMIK_YONETICI}');
end
$tohum$;

/*
  KURUM YÖNETİCİSİ (admin) PERSONASI (09.12.2026, cari hareket RLS'i
  20261209035723). Finans yetkisi rolün varsayılanından gelen, kurum
  sahibi OLMAYAN biri: ekstre ve tahsilatın owner'a özel kalmadığını
  bununla görüyoruz. Personel kaydı bilerek yok — İK ve prim sayıları
  değişmesin; panel adı rolden düşer.
*/
insert into auth.users (id, email) values ('abab0000-0000-4000-8000-000000000015', 'kerem.tan@akademikmerkez.test')
on conflict do nothing;
insert into public.organization_memberships (organization_id, user_id, role, permissions, is_active, joined_at, role_from_management)
values ('${AKADEMIK}', 'abab0000-0000-4000-8000-000000000015', 'admin', '{}'::jsonb, true, now(), false)
on conflict do nothing;
insert into public.sozlesme_onaylari (user_id, belge, surum, dil, metin_ozeti, kaydirma_tamamlandi, onaylandi)
values ('abab0000-0000-4000-8000-000000000015', 'kullanim_sozlesmesi', '${SOZLESME_SURUMU}', 'tr', repeat('a', 64), true, now())
on conflict do nothing;

/*
  YÖNETİCİ OLMAYAN FİNANS PERSONELİ (18.12.2026, finans düzeltme/silme
  yetkisi). Nihan Kaya (member): kişi düzeyinde Finans'ı görür ve iş
  maliyeti/ödeme girer (finance.gor, finance.maliyet.yonet: rlsBagli
  değil, kişiye açılabilir). Kayıt DÜZELTME/SİLME kişi satırında da
  "açık" yazılı ama yetenek rlsBagli (yalnızca Kurum Sahibi ve Yönetici):
  menüde Düzenle/Sil çıkmamalı, doğrudan sunucu işlemi ve RPC
  reddedilmeli. Kabul bunu sınar; personel kaydı bilerek yok (İK ve prim
  sayıları değişmesin).
*/
insert into auth.users (id, email) values ('abab0000-0000-4000-8000-000000000016', 'nihan.kaya@akademikmerkez.test')
on conflict do nothing;
insert into public.organization_memberships (organization_id, user_id, role, permissions, is_active, joined_at, role_from_management)
values ('${AKADEMIK}', 'abab0000-0000-4000-8000-000000000016', 'member', '{}'::jsonb, true, now(), false)
on conflict do nothing;
insert into public.sozlesme_onaylari (user_id, belge, surum, dil, metin_ozeti, kaydirma_tamamlandi, onaylandi)
values ('abab0000-0000-4000-8000-000000000016', 'kullanim_sozlesmesi', '${SOZLESME_SURUMU}', 'tr', repeat('a', 64), true, now())
on conflict do nothing;
insert into public.member_capability_permissions (organization_id, user_id, capability_key, allowed, updated_at, updated_by)
values ('${AKADEMIK}', 'abab0000-0000-4000-8000-000000000016', 'finance.gor', true, now(), '${AKADEMIK_YONETICI}'),
       ('${AKADEMIK}', 'abab0000-0000-4000-8000-000000000016', 'finance.maliyet.yonet', true, now(), '${AKADEMIK_YONETICI}'),
       ('${AKADEMIK}', 'abab0000-0000-4000-8000-000000000016', 'finance.kayit.duzelt', true, now(), '${AKADEMIK_YONETICI}')
on conflict do nothing;

/*
  DÖVİZ ÖRNEĞİ (09.12.2026, raporlarda para birimi). Bu ay imzalanmış bir
  USD sözleşme ($2.500), teklifi, planı ve cari borcu; $1.000 kısmi
  tahsilat, $600 ödenmiş dış hizmet, $150 ödenmiş USD gider ve USD satış
  faturası. Raporların TRY toplamları bunları İÇERMEMELİ; her biri
  "Döviz işlemleri" bölümünde ve Excel'in Döviz sekmesinde görünmeli.
*/
insert into public.account_parties (id, organization_id, party_type, name, tax_number, tax_office, email, phone, address, is_active, created_by, created_at, updated_at, musteri_tipi, arsivlendi_at)
values ('abab8a00-0000-4000-8000-000000000009', '${AKADEMIK}', 'customer', 'Northbridge Research Ltd.', null, null, 'accounts@northbridge.test', '+442070000000', 'London, UK', true,
  '${AKADEMIK_YONETICI}', now() - interval '30 days', now() - interval '2 days', 'kurumsal', null)
on conflict (id) do nothing;
do $doviz$
declare
  bugun date := (now() at time zone 'Europe/Istanbul')::date;
  imza date := bugun - 6;
  v_plan uuid := 'abab8f00-0000-4000-8000-000000000001';
  v_taksit uuid := 'abab8f00-0000-4000-8000-000000000002';
  kalem uuid := 'abab8f00-0000-4000-8000-000000000003';
  gider uuid := 'abab8f00-0000-4000-8000-000000000004';
  musteri uuid := 'abab8a00-0000-4000-8000-000000000009';
  talep uuid := 'abab8b00-0000-4000-8000-000000000099';
  teklif uuid := 'abab8c00-0000-4000-8000-000000000099';
  sozlesme uuid := 'abab8d00-0000-4000-8000-000000000099';
begin
  insert into public.crm_opportunities (id, organization_id, title, customer_name, stage, estimated_value, probability, source,
    assigned_employee_id, created_by, created_at, updated_at, request_details)
  values (talep, '${AKADEMIK}', 'Yurt dışı hizmet · Northbridge Research Ltd.', 'Northbridge Research Ltd.', 'won', 0, 100, 'Web sitesi',
    'abab1000-0000-4000-8000-000000000011', '${AKADEMIK_YONETICI}', (imza - 20)::timestamp, imza::timestamp,
    jsonb_build_object('service_type', 'Makale dil düzenleme', 'customer_type', 'Kurumsal'))
  on conflict (id) do nothing;
  insert into public.crm_proposals (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status, access_token_hash,
    created_by, created_at, updated_at, view_count, tax_status, tax_rate, net_amount, tax_amount, gross_amount, payment_plan_type, payment_schedule, revision_no, sent_at)
  values (teklif, '${AKADEMIK}', talep, 'TKL-USD01', 'Makale dil düzenleme teklifi (USD)', 250000, 'USD', 'accepted',
    md5('fteklif-usd') || md5('ft-usd'), '${AKADEMIK_YONETICI}', (imza - 5)::timestamp, (imza - 2)::timestamp, 1,
    'excluded', 0, 250000, 0, 250000, 'cash', '[]'::jsonb, 0, (imza - 5)::timestamp)
  on conflict (id) do nothing;
  insert into public.crm_contracts (id, organization_id, opportunity_id, proposal_id, contract_no, title, scope, amount, currency, status,
    access_token_hash, created_by, created_at, updated_at, view_count, payment_plan_type, payment_plan, payment_schedule, due_date,
    signed_name, signed_at, sent_at)
  values (sozlesme, '${AKADEMIK}', talep, teklif, 'SZL-USD01', 'Makale dil düzenleme sözleşmesi (USD)', 'Yurt dışı hizmet.', 250000, 'USD', 'signed',
    md5('fsozlesme-usd') || md5('fs-usd'), '${AKADEMIK_YONETICI}', (imza - 1)::timestamp, imza::timestamp, 1, 'cash', 'Peşin', '[]'::jsonb, bugun + 14,
    'Northbridge Research Ltd.', imza::timestamp + interval '10 hours', (imza - 1)::timestamp)
  on conflict (id) do nothing;
  insert into public.payment_plans (id, organization_id, contract_id, party_id, total_amount, currency, status, created_by)
  values (v_plan, '${AKADEMIK}', sozlesme, musteri, 250000, 'USD', 'active', '${AKADEMIK_YONETICI}');
  update public.crm_contracts set party_id = musteri, payment_plan_id = v_plan where id = sozlesme;
  insert into public.payment_installments (id, organization_id, payment_plan_id, installment_no, due_date, amount, status)
  values (v_taksit, '${AKADEMIK}', v_plan, 1, bugun + 14, 250000, 'pending');
  insert into public.finance_transactions (organization_id, transaction_type, status, title, counterparty, category, amount, currency,
    due_date, notes, created_by, party_id, payment_installment_id, created_at, updated_at)
  values ('${AKADEMIK}', 'income', 'planned', 'Makale dil düzenleme sözleşmesi (USD)', 'Northbridge Research Ltd.', 'Sözleşme Tahsilatı',
    250000, 'USD', bugun + 14, 'Sözleşme SZL-USD01 · 1. taksit', '${AKADEMIK_YONETICI}', musteri, v_taksit, imza::timestamp, imza::timestamp);
  insert into public.account_entries (organization_id, party_id, entry_type, source_type, amount, currency, description, reference_no,
    transaction_date, due_date, created_by, contract_id)
  values ('${AKADEMIK}', musteri, 'debit', 'crm_contract', 250000, 'USD', 'Makale dil düzenleme sözleşmesi (USD)', 'SZL-USD01', imza, bugun + 14, '${AKADEMIK_YONETICI}', sozlesme);
  insert into public.account_entries (organization_id, party_id, entry_type, source_type, amount, currency, description, reference_no,
    transaction_date, created_by, odeme_yontemi, uygulanan_taksit_id, created_at)
  values ('${AKADEMIK}', musteri, 'credit', 'payment', 100000, 'USD', 'Tahsilat · SZL-USD01 (kısmi)', 'TAH:tohum-usd-1', bugun - 2,
    '${AKADEMIK_YONETICI}', 'havale_eft', v_taksit, (bugun - 2)::timestamp + interval '11 hours');
  insert into public.finans_faturalari (organization_id, yon, fatura_no, party_id, contract_id, belge_tarihi, vade_tarihi, ara_toplam, kdv_orani, kdv_tutari, toplam, para_birimi, created_by)
  values ('${AKADEMIK}', 'satis', 'SF-USD-0001', musteri, sozlesme, imza, bugun + 14, 250000, 0, 0, 250000, 'USD', '${AKADEMIK_YONETICI}');
  -- contract_cost_items para birimi sütunu taşımıyor: iş maliyeti her ekranda TRY okunur. Eskiden açıklama (USD) diyordu,
  -- listede ₺600,00 görünüyordu; kaynak TRY olduğu için açıklama düzeltildi (09.12.2026).
  insert into public.contract_cost_items (id, organization_id, contract_id, category, description, supplier, amount, cost_date, status,
    created_by, created_at, updated_at, tedarikci_id)
  values (kalem, '${AKADEMIK}', sozlesme, 'Dış hizmet', 'Anadil editör kontrolü (USD işe TRY maliyet)', 'Atlas Çeviri Hizmetleri', 60000, imza + 1, 'planned',
    '${AKADEMIK_YONETICI}', (imza + 1)::timestamp, (imza + 1)::timestamp, 'abab8a00-0000-4000-8000-000000000011');
  insert into public.tedarikci_odemeleri (organization_id, maliyet_kalemi_id, tutar, odeme_tarihi, odeme_yontemi, aciklama, created_by)
  values ('${AKADEMIK}', kalem, 60000, imza + 2, 'havale_eft', 'TRY ödeme', '${AKADEMIK_YONETICI}');
  insert into public.finance_transactions (id, organization_id, transaction_type, status, title, counterparty, category, amount, currency,
    due_date, created_by, created_at, updated_at, tedarikci_id, party_id)
  values (gider, '${AKADEMIK}', 'expense', 'planned', 'Dil kontrol yazılımı aboneliği (USD)', 'Bulut İletişim A.Ş.', 'Yazılım', 15000, 'USD',
    bugun - 3, '${AKADEMIK_YONETICI}', (bugun - 4)::timestamp, (bugun - 4)::timestamp, 'abab8a00-0000-4000-8000-000000000014', 'abab8a00-0000-4000-8000-000000000014');
  insert into public.tedarikci_odemeleri (organization_id, gider_id, tutar, odeme_tarihi, odeme_yontemi, created_by)
  values ('${AKADEMIK}', gider, 15000, bugun - 3, 'kredi_karti', '${AKADEMIK_YONETICI}');
  /* TCMB karşılığı kabulü (17.12.2026): geçen haftanın CUMARTESİ günü (TCMB bülten yayımlamaz →
     önceki cuma kuru) ve 20 gün İLERİ tarihli (son yayımlanan kurla "Tahmini karşılık") iki USD gider. */
  insert into public.finance_transactions (organization_id, transaction_type, status, title, counterparty, category, amount, currency,
    due_date, created_by, created_at, updated_at, tedarikci_id, party_id)
  values ('${AKADEMIK}', 'expense', 'planned', 'Bulut sunucu yenilemesi (hafta sonu, USD)', 'Bulut İletişim A.Ş.', 'Yazılım', 4200, 'USD',
    bugun - (extract(isodow from bugun)::int + 1), '${AKADEMIK_YONETICI}', now() - interval '10 days', now() - interval '10 days', 'abab8a00-0000-4000-8000-000000000014', 'abab8a00-0000-4000-8000-000000000014');
  insert into public.finance_transactions (organization_id, transaction_type, status, title, counterparty, category, amount, currency,
    due_date, created_by, created_at, updated_at, tedarikci_id, party_id)
  values ('${AKADEMIK}', 'expense', 'planned', 'Yurt dışı danışmanlık (ileri tarih, USD)', 'Atlas Çeviri Hizmetleri', 'Dış hizmet', 30000, 'USD',
    bugun + 20, '${AKADEMIK_YONETICI}', now(), now(), null, null);
end
$doviz$;

/*
  UZUN AD + UZUN E-POSTA + ÇOK PARA BİRİMLİ BAKİYE (09.12.2026, müşteri
  çekmecesi yerleşim kabulü). Biri vadesi geçmiş TRY, biri USD iki imzalı
  sözleşme: çekmecedeki finans özeti iki birimi ayrı satırda, gecikmişi
  ayrı etikette göstermeli; başlık ve e-posta taşmamalı.
*/
insert into public.account_parties (id, organization_id, party_type, name, tax_number, tax_office, email, phone, address, is_active, created_by, created_at, updated_at, musteri_tipi, arsivlendi_at)
values ('abab8a00-0000-4000-8000-000000000019', '${AKADEMIK}', 'customer', 'Uluslararası Bilimsel Yayıncılık ve Akademik Danışmanlık Hizmetleri Anonim Şirketi', '9876543210', 'Büyük Mükellefler',
  'muhasebe.tahsilat.birimi@uluslararasi-bilimsel-yayincilik-danismanlik.test', '+902123334455', 'Maslak Mahallesi, Büyükdere Caddesi No: 255, Kat 17, Sarıyer / İstanbul', true,
  '${AKADEMIK_YONETICI}', now() - interval '60 days', now() - interval '3 days', 'kurumsal', null)
on conflict (id) do nothing;
do $cokbirim$
declare
  bugun date := (now() at time zone 'Europe/Istanbul')::date;
  musteri uuid := 'abab8a00-0000-4000-8000-000000000019';
  talep uuid := 'abab8b00-0000-4000-8000-000000000098';
  teklif_try uuid := 'abab8c00-0000-4000-8000-000000000098';
  teklif_usd uuid := 'abab8c00-0000-4000-8000-000000000097';
  sozlesme_try uuid := 'abab8d00-0000-4000-8000-000000000098';
  sozlesme_usd uuid := 'abab8d00-0000-4000-8000-000000000097';
begin
  insert into public.crm_opportunities (id, organization_id, title, customer_name, stage, estimated_value, probability, source,
    assigned_employee_id, created_by, created_at, updated_at, request_details)
  values (talep, '${AKADEMIK}', 'Kurumsal yayın danışmanlığı · Uluslararası Bilimsel Yayıncılık', 'Uluslararası Bilimsel Yayıncılık ve Akademik Danışmanlık Hizmetleri Anonim Şirketi', 'won', 0, 100, 'Web sitesi',
    'abab1000-0000-4000-8000-000000000011', '${AKADEMIK_YONETICI}', (bugun - 50)::timestamp, (bugun - 40)::timestamp,
    jsonb_build_object('service_type', 'Akademik çeviri', 'customer_type', 'Kurumsal'))
  on conflict (id) do nothing;
  insert into public.crm_proposals (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status, access_token_hash,
    created_by, created_at, updated_at, view_count, tax_status, tax_rate, net_amount, tax_amount, gross_amount, payment_plan_type, payment_schedule, revision_no, sent_at)
  values
    (teklif_try, '${AKADEMIK}', talep, 'TKL-UBY01', 'Kitap bölümü çevirisi ve dil düzenlemesi (TRY)', 1875000, 'TRY', 'accepted',
      md5('fteklif-uby1') || md5('ft-uby1'), '${AKADEMIK_YONETICI}', (bugun - 45)::timestamp, (bugun - 42)::timestamp, 1,
      'excluded', 0, 1875000, 0, 1875000, 'cash', '[]'::jsonb, 0, (bugun - 45)::timestamp),
    (teklif_usd, '${AKADEMIK}', talep, 'TKL-UBY02', 'Uluslararası dergi gönderim desteği (USD)', 320000, 'USD', 'accepted',
      md5('fteklif-uby2') || md5('ft-uby2'), '${AKADEMIK_YONETICI}', (bugun - 20)::timestamp, (bugun - 18)::timestamp, 1,
      'excluded', 0, 320000, 0, 320000, 'cash', '[]'::jsonb, 0, (bugun - 20)::timestamp)
  on conflict (id) do nothing;
  insert into public.crm_contracts (id, organization_id, opportunity_id, proposal_id, contract_no, title, scope, amount, currency, status,
    access_token_hash, created_by, created_at, updated_at, view_count, payment_plan_type, payment_plan, payment_schedule, due_date,
    signed_name, signed_at, sent_at)
  values
    (sozlesme_try, '${AKADEMIK}', talep, teklif_try, 'SZL-UBY01', 'Kitap bölümü çevirisi ve dil düzenlemesi', 'Kurumsal yayın.', 1875000, 'TRY', 'signed',
      md5('fsozlesme-uby1') || md5('fs-uby1'), '${AKADEMIK_YONETICI}', (bugun - 41)::timestamp, (bugun - 40)::timestamp, 1, 'cash', 'Peşin', '[]'::jsonb, bugun - 12,
      'Uluslararası Bilimsel Yayıncılık', (bugun - 40)::timestamp + interval '10 hours', (bugun - 41)::timestamp),
    (sozlesme_usd, '${AKADEMIK}', talep, teklif_usd, 'SZL-UBY02', 'Uluslararası dergi gönderim desteği (USD)', 'Kurumsal yayın.', 320000, 'USD', 'signed',
      md5('fsozlesme-uby2') || md5('fs-uby2'), '${AKADEMIK_YONETICI}', (bugun - 17)::timestamp, (bugun - 16)::timestamp, 1, 'cash', 'Peşin', '[]'::jsonb, bugun + 20,
      'Uluslararası Bilimsel Yayıncılık', (bugun - 16)::timestamp + interval '10 hours', (bugun - 17)::timestamp)
  on conflict (id) do nothing;
  update public.crm_contracts set party_id = musteri where id in (sozlesme_try, sozlesme_usd);
  insert into public.account_entries (organization_id, party_id, entry_type, source_type, amount, currency, description, reference_no,
    transaction_date, due_date, created_by, contract_id)
  values
    ('${AKADEMIK}', musteri, 'debit', 'crm_contract', 1875000, 'TRY', 'Kitap bölümü çevirisi ve dil düzenlemesi', 'SZL-UBY01', bugun - 40, bugun - 12, '${AKADEMIK_YONETICI}', sozlesme_try),
    ('${AKADEMIK}', musteri, 'debit', 'crm_contract', 320000, 'USD', 'Uluslararası dergi gönderim desteği (USD)', 'SZL-UBY02', bugun - 16, bugun + 20, '${AKADEMIK_YONETICI}', sozlesme_usd);
end
$cokbirim$;
`;

/*
  PLANA DAHİL EK HİZMET (18.12.2026, ARVOOS_ONIZLEME_EK_HIZMET_PLAN=1;
  FINANS_TOHUMU'ndan sonra). Canlıdaki SOZ-2026-000059'un birebir
  tutarları: sözleşme ₺19.000, 3. gün ₺7.000 ek hizmet "taksitlere
  dağıtıldı" (plan ₺26.000; ek hizmet payment_plan_id ile plana bağlı),
  üç hedefsiz tahsilat ₺6.333 + ₺9.833,50 + ₺9.833,50. Alacak hesabı ek
  hizmeti bir kez daha kalem sayınca 3. taksit ₺7.000 "vadesi geçen"
  kalıyordu (lib/finans/alacak-kalemleri.ts). İkinci müşteri GERÇEK bir
  kısmi tahsilat: 3. taksitin yarısı (₺4.916,75) gelmiş; açık kalmalı.
  Tarihler bugüne göre canlıdaki aralıklarla (imza −56, taksitler −56 /
  −36 / −14 gün). Kayıtlar tohum sahibiyle yazılıyor: plan bağını
  istemciden kapatan koruma (arvo_ek_hizmet_plan_koru) yalnızca
  authenticated/anon'a bakar.
*/
const EK_HIZMET_PLAN_TOHUMU = `
do $ekplan$
declare
  bugun date := (now() at time zone 'Europe/Istanbul')::date;
  imza date := bugun - 56;
  i int; musteri uuid; talep uuid; teklif uuid; sozlesme uuid; plan uuid; t1 uuid; t2 uuid; t3 uuid; ad text; no text; son bigint;
begin
  for i in 1 .. 2 loop
    musteri := ('abab8a00-0000-4000-8000-00000000ec0' || i)::uuid;
    talep := ('abab2000-0000-4000-8000-00000000ec0' || i)::uuid;
    teklif := ('abab8e00-0000-4000-8000-00000000ec0' || i)::uuid;
    sozlesme := ('abab8d00-0000-4000-8000-00000000ec0' || i)::uuid;
    plan := ('abab8f00-0000-4000-8000-00000000ec0' || i)::uuid;
    t1 := ('abab8b00-0000-4000-8000-00000000ec' || i || '1')::uuid;
    t2 := ('abab8b00-0000-4000-8000-00000000ec' || i || '2')::uuid;
    t3 := ('abab8b00-0000-4000-8000-00000000ec' || i || '3')::uuid;
    ad := case i when 1 then 'Melis Aydın' else 'Kaan Yurt' end;
    no := 'SZL-EKP0' || i;
    -- 2. müşteride 3. tahsilat taksitin yarısı (gerçek kısmi tahsilat).
    son := case i when 1 then 983350 else 491675 end;
    insert into public.account_parties (id, organization_id, party_type, name, email, phone, is_active, created_by, created_at, updated_at, musteri_tipi)
    values (musteri, '${AKADEMIK}', 'customer', ad, 'ekplan' || i || '@ornek.test', '0539000000' || i, true, '${AKADEMIK_YONETICI}', imza::timestamp, imza::timestamp, 'bireysel')
    on conflict (id) do nothing;
    insert into public.crm_opportunities (id, organization_id, title, customer_name, stage, estimated_value, probability, source,
      assigned_employee_id, created_by, created_at, updated_at, request_details)
    values (talep, '${AKADEMIK}', 'Tez+Analiz+Makale+Sunum · ' || ad, ad, 'won', 0, 100, 'Web sitesi',
      'abab1000-0000-4000-8000-000000000011', '${AKADEMIK_YONETICI}', (imza - 10)::timestamp, imza::timestamp,
      jsonb_build_object('service_type', 'Tez danışmanlığı', 'customer_type', 'Bireysel'))
    on conflict (id) do nothing;
    insert into public.crm_proposals (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status, access_token_hash,
      created_by, created_at, updated_at, view_count, tax_status, tax_rate, net_amount, tax_amount, gross_amount, payment_plan_type, payment_schedule, revision_no, sent_at)
    values (teklif, '${AKADEMIK}', talep, 'TKL-EKP0' || i, 'Tez+Analiz+Makale+Sunum teklifi', 1900000, 'TRY', 'accepted',
      md5('ekplan-teklif' || i) || md5('ekp' || i), '${AKADEMIK_YONETICI}', (imza - 3)::timestamp, (imza - 1)::timestamp, 1,
      'included', 20.00, 1583333, 316667, 1900000, 'half', '[]'::jsonb, 0, (imza - 3)::timestamp)
    on conflict (id) do nothing;
    insert into public.crm_contracts (id, organization_id, opportunity_id, proposal_id, contract_no, title, scope, amount, currency, status,
      access_token_hash, created_by, created_at, updated_at, view_count, payment_plan_type, payment_plan, payment_schedule, due_date,
      signed_name, signed_at, sent_at)
    values (sozlesme, '${AKADEMIK}', talep, teklif, no, 'Tez+Analiz+Makale+Sunum', 'Tez+Analiz+Makale+Sunum', 1900000, 'TRY', 'signed',
      md5('ekplan-sozlesme' || i) || md5('eks' || i), '${AKADEMIK_YONETICI}', imza::timestamp, imza::timestamp, 1, 'half',
      'Ön Ödeme - Son Ödeme', '[]'::jsonb, null, ad, imza::timestamp + interval '20 hours', imza::timestamp)
    on conflict (id) do nothing;
    -- Plan, ek hizmet dağıtıldıktan SONRAKİ hâliyle: toplam ₺26.000, üç taksit.
    insert into public.payment_plans (id, organization_id, contract_id, party_id, total_amount, currency, status, created_by)
    values (plan, '${AKADEMIK}', sozlesme, musteri, 2600000, 'TRY', 'active', '${AKADEMIK_YONETICI}');
    update public.crm_contracts set party_id = musteri, payment_plan_id = plan where id = sozlesme;
    insert into public.payment_installments (id, organization_id, payment_plan_id, installment_no, due_date, amount, status) values
      (t1, '${AKADEMIK}', plan, 1, imza, 633300, 'pending'),
      (t2, '${AKADEMIK}', plan, 2, bugun - 36, 983350, 'pending'),
      (t3, '${AKADEMIK}', plan, 3, bugun - 14, 983350, 'pending');
    insert into public.account_entries (organization_id, party_id, entry_type, source_type, amount, currency, description, reference_no,
      transaction_date, due_date, created_by)
    values ('${AKADEMIK}', musteri, 'debit', 'crm_contract', 1900000, 'TRY', 'Tez+Analiz+Makale+Sunum', no, imza, bugun - 26, '${AKADEMIK_YONETICI}');
    -- Ek hizmet: taksitlere dağıtılmış (payment_plan_id), sözleşme bağı yok — canlıdaki kayıtla aynı.
    insert into public.account_entries (organization_id, party_id, entry_type, source_type, amount, currency, description, reference_no,
      transaction_date, due_date, created_by, payment_plan_id)
    values ('${AKADEMIK}', musteri, 'debit', 'manual', 700000, 'TRY', 'Ek hizmet · Reaction Paper (Eleştirel değerlendirme yazısı)',
      'EKH:ekplan-' || i, bugun - 53, bugun - 36, '${AKADEMIK_YONETICI}', plan);
    -- Üç tahsilat, hiçbiri kaleme hedeflenmemiş (canlıda olduğu gibi); uzlaştırma tetikleyicisi taksit durumlarını yazar.
    insert into public.account_entries (organization_id, party_id, entry_type, source_type, amount, currency, description, reference_no,
      transaction_date, created_by, created_at) values
      ('${AKADEMIK}', musteri, 'credit', 'payment', 633300, 'TRY', 'Müşteri tahsilatı', 'TAH:ekplan-' || i || '-1', imza, '${AKADEMIK_YONETICI}', imza::timestamp + interval '11 hours'),
      ('${AKADEMIK}', musteri, 'credit', 'payment', 983350, 'TRY', 'Müşteri tahsilatı', 'TAH:ekplan-' || i || '-2', bugun - 36, '${AKADEMIK_YONETICI}', (bugun - 36)::timestamp + interval '11 hours'),
      ('${AKADEMIK}', musteri, 'credit', 'payment', son, 'TRY', 'Müşteri tahsilatı', 'TAH:ekplan-' || i || '-3', bugun - 13, '${AKADEMIK_YONETICI}', (bugun - 13)::timestamp + interval '11 hours');
  end loop;
end
$ekplan$;
`;

/*
  İMZADA TAKSİT TAKVİMİ (18.12.2026, ARVOOS_ONIZLEME_IMZA_TAKVIM=1;
  FINANS_TOHUMU'ndan sonra). Canlıdaki Süleyman Aslanyürek'in birebir
  tutarları: SZL-IMZ01 ₺3.000 peşin (ödendi) ve SZL-IMZ02 — teklif ₺4.800,
  sözleşme imzadan önce ₺4.000'e düşürülmüş, müşteri ₺4.000 ödemiş.
  Sözleşmeler GERÇEK imza işleviyle (public.sign_crm_contract) imzalanıyor:
  plan, taksit, cari borç ve planlı gelir tohumda elle değil imzada
  doğuyor; yani ekranda görülen, yüklü işlev gövdesinin ürettiği şey.
  Eski gövde SZL-IMZ02'ye ₺4.800'lük taksit yazıyor ve alacak kalemleri
  ekstre ₺0,00 iken ₺800 "vadesi geçen" gösteriyordu
  (20261218145525). İkinci müşteri GERÇEK kısmi tahsilat: ₺5.000'lik
  sözleşmeye ₺2.000 ödenmiş; ₺3.000 açık ve gecikmiş kalmalı.
  İmza bugünün tarihini yazdığı için tarihler imzadan sonra geçmişe
  çekiliyor (tohum sahibiyle; istemci yolu yok).
*/
const IMZA_TAKVIM_TOHUMU = `
do $imzatakvim$
declare
  bugun date := (now() at time zone 'Europe/Istanbul')::date;
  r record; talep uuid; teklif uuid; sozlesme uuid; jeton text;
begin
  insert into public.account_parties (id, organization_id, party_type, name, email, phone, is_active, created_by, created_at, updated_at, musteri_tipi) values
    ('abab9100-0000-4000-8000-0000000000c1', '${AKADEMIK}', 'customer', 'Selim Aslantepe', 'imzatakvim1@ornek.test', '05390000071', true, '${AKADEMIK_YONETICI}', (bugun - 60)::timestamp, (bugun - 60)::timestamp, 'bireysel'),
    ('abab9100-0000-4000-8000-0000000000c2', '${AKADEMIK}', 'customer', 'Derya Kısmi', 'imzatakvim2@ornek.test', '05390000072', true, '${AKADEMIK_YONETICI}', (bugun - 30)::timestamp, (bugun - 30)::timestamp, 'bireysel')
  on conflict (id) do nothing;
  for r in select * from (values
      -- no, müşteri adı, telefon, teklif tutarı, sözleşme tutarı, imza günü (bugünden geri), tahsilat
      (1, 'SZL-IMZ01', 'Selim Aslantepe', '05390000071', 300000::bigint, 300000::bigint, 57, 300000::bigint),
      (2, 'SZL-IMZ02', 'Selim Aslantepe', '05390000071', 480000::bigint, 400000::bigint, 43, 400000::bigint),
      (3, 'SZL-IMZ03', 'Derya Kısmi',     '05390000072', 500000::bigint, 500000::bigint, 20, 200000::bigint)
    ) as x(i, no, ad, tel, teklif_tutari, sozlesme_tutari, gun, tahsilat)
  loop
    talep := ('abab9120-0000-4000-8000-00000000000' || r.i)::uuid;
    teklif := ('abab91e0-0000-4000-8000-00000000000' || r.i)::uuid;
    sozlesme := ('abab91d0-0000-4000-8000-00000000000' || r.i)::uuid;
    jeton := 'onizleme-imza-takvim-' || r.i;
    insert into public.crm_opportunities (id, organization_id, title, customer_name, contact_phone, stage, estimated_value, probability, source,
      assigned_employee_id, created_by, created_at, updated_at, request_details)
    values (talep, '${AKADEMIK}', 'Çeviri · ' || r.ad, r.ad, r.tel, 'contract', 0, 90, 'Web sitesi',
      'abab1000-0000-4000-8000-000000000011', '${AKADEMIK_YONETICI}', (bugun - r.gun - 2)::timestamp, (bugun - r.gun)::timestamp,
      jsonb_build_object('service_type', 'Akademik çeviri', 'customer_type', 'Bireysel'));
    insert into public.crm_proposals (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status, access_token_hash,
      created_by, created_at, updated_at, view_count, tax_status, tax_rate, net_amount, tax_amount, gross_amount, payment_plan_type, payment_schedule, revision_no, sent_at)
    values (teklif, '${AKADEMIK}', talep, 'TKL-IMZ0' || r.i, 'Çeviri teklifi', r.teklif_tutari, 'TRY', 'accepted',
      md5('imza-takvim-teklif' || r.i), '${AKADEMIK_YONETICI}', (bugun - r.gun - 1)::timestamp, (bugun - r.gun)::timestamp, 1,
      'included', 20.00, r.teklif_tutari, 0, r.teklif_tutari, 'cash',
      jsonb_build_array(jsonb_build_object('label', 'Peşin Ödeme', 'amount', r.teklif_tutari, 'due_date', (bugun - r.gun)::text, 'sequence', 1, 'percentage', 100)),
      0, (bugun - r.gun - 1)::timestamp);
    -- Sözleşme teklifin kopyası; IMZ02'de tutar VE kendi takvimi imzadan önce ₺4.000'e düşürülmüş (canlıdaki gibi).
    insert into public.crm_contracts (id, organization_id, opportunity_id, proposal_id, contract_no, title, scope, amount, currency, status,
      access_token_hash, created_by, created_at, updated_at, view_count, payment_plan_type, payment_plan, payment_schedule, due_date, sent_at)
    values (sozlesme, '${AKADEMIK}', talep, teklif, r.no, 'Çeviri', 'Akademik çeviri', r.sozlesme_tutari, 'TRY', 'sent',
      encode(extensions.digest(jeton, 'sha256'), 'hex'), '${AKADEMIK_YONETICI}', (bugun - r.gun)::timestamp, (bugun - r.gun)::timestamp, 1,
      'cash', 'Peşin Ödeme',
      jsonb_build_array(jsonb_build_object('label', 'Peşin Ödeme', 'amount', r.sozlesme_tutari, 'due_date', (bugun - r.gun)::text, 'sequence', 1, 'percentage', 100)),
      null, (bugun - r.gun)::timestamp);
    perform public.sign_crm_contract(jeton, r.ad, '127.0.0.1', 'onizleme-tohum');
    -- İmza bugünü yazdı; canlıdaki gibi geçmiş güne çek.
    update public.crm_contracts set signed_at = (bugun - r.gun)::timestamp + interval '15 hours' where id = sozlesme;
    update public.account_entries set transaction_date = bugun - r.gun, due_date = bugun - r.gun
     where organization_id = '${AKADEMIK}' and reference_no = r.no and entry_type = 'debit';
    -- Hedefsiz tahsilat (canlıdaki gibi); uzlaştırma tetikleyicisi taksit durumunu yazar.
    insert into public.account_entries (organization_id, party_id, entry_type, source_type, amount, currency, description, reference_no,
      transaction_date, created_by, created_at)
    values ('${AKADEMIK}', (select party_id from public.crm_contracts where id = sozlesme), 'credit', 'payment', r.tahsilat, 'TRY',
      'Müşteri tahsilatı', 'TAH:imza-takvim-' || r.i, bugun - r.gun, '${AKADEMIK_YONETICI}', (bugun - r.gun)::timestamp + interval '16 hours');
  end loop;
end
$imzatakvim$;
`;

/*
  TEDARİKÇİ CARİLERİ (18.12.2026, ARVOOS_ONIZLEME_TEDARIKCI=1;
  FINANS_TOHUMU'ndan sonra). Canlıdaki gibi tedarikçinin adını YALNIZCA
  METİN olarak taşıyan eski genel giderler (tedarikci_id boş) ve bir
  pasif tedarikçi:
    - "ATLAS ÇEVİRİ HİZMETLERİ": kayıtlı "Atlas Çeviri Hizmetleri" ile
      katlanmış adı birebir → güvenilir eşleşme (raporlanır, BAĞLANMAZ).
    - "Bulut İletişim": "Bulut İletişim A.Ş."nin içinde → belirsiz.
    - "Gizem Atar" (Personel Primi): hiçbir tedarikçi → eşleşmiyor.
    - "Eski Matbaa Ltd.": pasif; Maliyet ekle listesinde görünmez,
      Tedarikçiler'in Pasif sekmesinde görünür.
  Kimlikler abab9200-… (başka tohumla çakışmaz).
*/
const TEDARIKCI_TOHUMU = `
do $tedarikci$
declare
  bugun date := (now() at time zone 'Europe/Istanbul')::date;
begin
  insert into public.account_parties (id, organization_id, party_type, name, tax_number, is_active, created_by, created_at, updated_at) values
    ('abab9200-0000-4000-8000-000000000001', '${AKADEMIK}', 'supplier', 'Eski Matbaa Ltd.', '9988776655', false, '${AKADEMIK_YONETICI}', now() - interval '400 days', now() - interval '90 days'),
    ('abab9200-0000-4000-8000-000000000002', '${AKADEMIK}', 'supplier', 'Eski Arşiv Hizmetleri Ltd.', '9988776611', true, '${AKADEMIK_YONETICI}', now() - interval '200 days', now() - interval '30 days')
  on conflict (id) do nothing;
  /* Gider açma kuralından (19.12.2026) ÖNCE kaydedilmiş tek başına alış faturası: maliyete bağlı değil, vadesi geçti.
     Tedarikçi carisinde kendi tutarıyla borç ve gecikmiş borç olmalı. */
  insert into public.finans_faturalari (id, organization_id, yon, fatura_no, party_id, belge_tarihi, vade_tarihi, ara_toplam, kdv_orani, kdv_tutari, toplam, para_birimi, aciklama, created_by, created_at) values
    ('abab9220-0000-4000-8000-000000000001', '${AKADEMIK}', 'alis', 'AF-ESKI-77', 'abab9200-0000-4000-8000-000000000002', bugun - 30, bugun - 10, 300000, 20, 60000, 360000, 'TRY', 'Arşiv taraması (eski kayıt)', '${AKADEMIK_YONETICI}', (bugun - 30)::timestamp)
  on conflict (id) do nothing;
  insert into public.finance_transactions (id, organization_id, transaction_type, status, title, counterparty, category, amount, currency,
    due_date, created_by, created_at, updated_at) values
    ('abab9210-0000-4000-8000-000000000001', '${AKADEMIK}', 'expense', 'planned', 'Eski çeviri desteği', 'ATLAS ÇEVİRİ HİZMETLERİ', 'Dış hizmet', 250000, 'TRY', bugun - 70, '${AKADEMIK_YONETICI}', (bugun - 75)::timestamp, (bugun - 75)::timestamp),
    ('abab9210-0000-4000-8000-000000000002', '${AKADEMIK}', 'expense', 'planned', 'Eski hat faturası', 'Bulut İletişim', 'İletişim', 89000, 'TRY', bugun - 40, '${AKADEMIK_YONETICI}', (bugun - 45)::timestamp, (bugun - 45)::timestamp),
    ('abab9210-0000-4000-8000-000000000003', '${AKADEMIK}', 'expense', 'planned', 'Kasım primi', 'Gizem Atar', 'Personel Primi', 150000, 'TRY', bugun - 20, '${AKADEMIK_YONETICI}', (bugun - 25)::timestamp, (bugun - 25)::timestamp)
  on conflict (id) do nothing;
end
$tedarikci$;
`;

/*
  RPR-07 KENAR DURUMLARI (10.12.2026, ARVOOS_ONIZLEME_TEKLIF_KALABALIK=1): örnek veride revizyon zinciri, dönemler arası
  kabul/imza, tarihli yanıt ve 5'ten fazla imza bekleyen sözleşme yok; Teklif ve Sözleşme raporunun bu kuralları ekranda
  sınanamıyordu. Kimlikler abab8e00-… (başka tohumla çakışmaz). Yalnız yerel kabul sunucusunda kullanılır.
    - Revizyon zinciri TKL-R01: 1. revizyon geçen ay gönderildi ve yenisiyle değiştirildi, 2. revizyon bu ay gönderildi ve
      kabul edildi (yanıt tarihli).
    - TKL-K01: geçen ay gönderildi, bu ay kabul edildi (dönemler arası kabul).
    - TKL-D01: bu ay gönderildi, müşteri reddetti (yanıt tarihli).
    - SZL-K01: geçen ay gönderildi, bu ay imzalandı (dönemler arası imza).
    - SZL-B01…B06: imza bekleyen altı sözleşme (Tümünü gör).
*/
const TEKLIF_KALABALIK_TOHUMU = `
do $teklifkalabalik$
declare
  bugun date := (now() at time zone 'Europe/Istanbul')::date;
  talep uuid := 'abab8b00-0000-4000-8000-000000000001';
  i int;
begin
  insert into public.crm_proposals (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status, archive_reason, access_token_hash,
    created_by, created_at, updated_at, view_count, tax_status, tax_rate, net_amount, tax_amount, gross_amount, payment_plan_type, payment_schedule,
    revision_no, root_proposal_id, previous_revision_id, sent_at, responded_at, customer_responded_at)
  values
    ('abab8e00-0000-4000-8000-000000000001', '${AKADEMIK}', talep, 'TKL-R01', 'Revizyonlu teklif (1. revizyon)', 1200000, 'TRY', 'archived', 'superseded',
      md5('tk-r01a'), '${AKADEMIK_YONETICI}', (bugun - 25)::timestamp, (bugun - 5)::timestamp, 1, 'excluded', 0, 1200000, 0, 1200000, 'cash', '[]'::jsonb,
      1, null, null, (bugun - 25)::timestamp + interval '9 hours', null, null),
    ('abab8e00-0000-4000-8000-000000000002', '${AKADEMIK}', talep, 'TKL-R01-2', 'Revizyonlu teklif (2. revizyon)', 1350000, 'TRY', 'accepted', null,
      md5('tk-r01b'), '${AKADEMIK_YONETICI}', (bugun - 5)::timestamp, (bugun - 2)::timestamp, 1, 'excluded', 0, 1350000, 0, 1350000, 'cash', '[]'::jsonb,
      2, 'abab8e00-0000-4000-8000-000000000001', 'abab8e00-0000-4000-8000-000000000001', (bugun - 5)::timestamp + interval '9 hours', (bugun - 2)::timestamp + interval '9 hours', null),
    ('abab8e00-0000-4000-8000-000000000003', '${AKADEMIK}', talep, 'TKL-K01', 'Geçen ay gönderilip bu ay kabul edilen', 800000, 'TRY', 'accepted', null,
      md5('tk-k01'), '${AKADEMIK_YONETICI}', (bugun - 14)::timestamp, (bugun - 6)::timestamp, 1, 'excluded', 0, 800000, 0, 800000, 'cash', '[]'::jsonb,
      1, null, null, (bugun - 14)::timestamp + interval '9 hours', (bugun - 6)::timestamp + interval '9 hours', null),
    ('abab8e00-0000-4000-8000-000000000004', '${AKADEMIK}', talep, 'TKL-D01', 'Bu ay gönderilip reddedilen', 600000, 'TRY', 'rejected', null,
      md5('tk-d01'), '${AKADEMIK_YONETICI}', (bugun - 8)::timestamp, (bugun - 4)::timestamp, 1, 'excluded', 0, 600000, 0, 600000, 'cash', '[]'::jsonb,
      1, null, null, (bugun - 8)::timestamp + interval '9 hours', (bugun - 4)::timestamp + interval '9 hours', (bugun - 4)::timestamp + interval '9 hours')
  on conflict (id) do nothing;

  insert into public.crm_contracts (id, organization_id, opportunity_id, proposal_id, contract_no, title, scope, amount, currency, status,
    access_token_hash, created_by, created_at, updated_at, view_count, payment_plan_type, payment_plan, payment_schedule, due_date, signed_name, signed_at, sent_at)
  values ('abab8e00-0000-4000-8000-000000000010', '${AKADEMIK}', talep, 'abab8e00-0000-4000-8000-000000000003', 'SZL-K01', 'Geçen ay gönderilip bu ay imzalanan', 'Kenar durumu.', 900000, 'TRY', 'signed',
    md5('sz-k01'), '${AKADEMIK_YONETICI}', (bugun - 15)::timestamp, (bugun - 3)::timestamp, 1, 'cash', 'Peşin', '[]'::jsonb, bugun + 30,
    'Kenar Müşteri', (bugun - 3)::timestamp + interval '10 hours', (bugun - 15)::timestamp + interval '9 hours')
  on conflict (id) do nothing;

  for i in 1..6 loop
    /* Her sözleşmenin kendi teklifi (proposal_id tekil); TASLAK: süreç sayılmaz, teklif sayılarını değiştirmez. */
    insert into public.crm_proposals (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status, access_token_hash,
      created_by, created_at, updated_at, view_count, tax_status, tax_rate, net_amount, tax_amount, gross_amount, payment_plan_type, payment_schedule, revision_no)
    values (('abab8e00-0000-4000-8000-0000000000' || (30 + i))::uuid, '${AKADEMIK}', talep, 'TKL-B0' || i, 'İmza bekleyen sözleşmenin teklifi ' || i,
      (300000 + i * 50000), 'TRY', 'draft', md5('tk-b0' || i), '${AKADEMIK_YONETICI}', (bugun - i * 7 - 2)::timestamp, (bugun - i * 7 - 2)::timestamp, 0,
      'excluded', 0, (300000 + i * 50000), 0, (300000 + i * 50000), 'cash', '[]'::jsonb, 1)
    on conflict (id) do nothing;
    insert into public.crm_contracts (id, organization_id, opportunity_id, proposal_id, contract_no, title, scope, amount, currency, status,
      access_token_hash, created_by, created_at, updated_at, view_count, first_viewed_at, payment_plan_type, payment_plan, payment_schedule, due_date, sent_at)
    values (('abab8e00-0000-4000-8000-0000000000' || (20 + i))::uuid, '${AKADEMIK}', talep, ('abab8e00-0000-4000-8000-0000000000' || (30 + i))::uuid, 'SZL-B0' || i, 'İmza bekleyen sözleşme ' || i, 'Kenar durumu.',
      (300000 + i * 50000), 'TRY', 'sent', md5('sz-b0' || i), '${AKADEMIK_YONETICI}', (bugun - i * 7)::timestamp, (bugun - i * 7)::timestamp,
      case when i % 2 = 0 then i else 0 end, case when i % 2 = 0 then (bugun - i * 7 + 1)::timestamp end, 'cash', 'Peşin', '[]'::jsonb, bugun + 30,
      (bugun - i * 7)::timestamp + interval '9 hours')
    on conflict (id) do nothing;
  end loop;
end
$teklifkalabalik$;
`;

/*
  RPR-05 KENAR DURUMLARI (10.12.2026, ARVOOS_ONIZLEME_PERSONEL_KALABALIK=1): örnek veride satış/operasyon kaydı olan
  personel 5'i aşmıyor; Personel raporunun "Tümünü gör"ü ekranda sınanamıyordu. Kimlikler abab9e00-… (başka tohumla
  çakışmaz). Yalnız yerel kabul sunucusunda kullanılır.
    - Yedi ek personel; her birine bu ay açılmış birer talep ve birer devam eden iş.
    - TLP-P01: geçen ay açıldı, bu ay ilk sözleşmesi imzalandı → Kazanılan sütununda var, dönüşümün payında yok.
*/
const PERSONEL_KALABALIK_TOHUMU = `
do $personelkalabalik$
declare
  bugun date := (now() at time zone 'Europe/Istanbul')::date;
  ay_basi date := date_trunc('month', (now() at time zone 'Europe/Istanbul'))::date;
  adlar text[] := array['Ahmet Çelik', 'Burcu Şahin', 'Cem Doğan', 'Dilek Koç', 'Erkan Aksoy', 'Fulya Polat', 'Gökhan Tekin'];
  i int;
  kisi uuid;
begin
  for i in 1..7 loop
    kisi := ('abab9e00-0000-4000-8000-00000000000' || i)::uuid;
    insert into public.hr_employees (id, organization_id, full_name, job_title, email, employment_type, employment_status,
      can_receive_sales_requests, created_at, updated_at, commission_rate, operation_commission_rate)
    values (kisi, '${AKADEMIK}', adlar[i], case when i % 2 = 0 then 'Proje Uzmanı' else 'Satış Uzmanı' end,
      'kenar' || i || '@akademikmerkez.test', 'full_time', 'active', true, now(), now(), 0, 0)
    on conflict (id) do nothing;
    insert into public.crm_opportunities (id, organization_id, title, customer_name, stage, estimated_value, probability, source,
      assigned_employee_id, created_by, created_at, updated_at)
    values (('abab9e00-0000-4000-8000-0000000001' || lpad(i::text, 2, '0'))::uuid, '${AKADEMIK}', 'Kenar talep ' || i, 'Kenar Müşteri ' || i,
      'lead', 0, 10, 'Web', kisi, '${AKADEMIK_YONETICI}', ay_basi::timestamp + interval '9 hours', ay_basi::timestamp + interval '9 hours')
    on conflict (id) do nothing;
    insert into public.operation_workflows (organization_id, title, customer_name, status, priority, due_date, created_by, waiting_party, assigned_employee_id)
    values ('${AKADEMIK}', 'Kenar iş ' || i, 'Kenar Müşteri ' || i, 'in_progress', 'normal', bugun + 10 + i, '${AKADEMIK_YONETICI}', 'us', kisi);
  end loop;

  /* Geçen ay açılıp bu ay kazanılan talep: ilk imza bu ay. */
  insert into public.crm_opportunities (id, organization_id, title, customer_name, stage, estimated_value, probability, source,
    assigned_employee_id, created_by, created_at, updated_at)
  values ('abab9e00-0000-4000-8000-000000000201', '${AKADEMIK}', 'TLP-P01 geçen ay açılan, bu ay kazanılan', 'Kenar Müşteri P', 'won', 600000, 100, 'Web',
    'abab9e00-0000-4000-8000-000000000001', '${AKADEMIK_YONETICI}', (ay_basi - 10)::timestamp + interval '9 hours', ay_basi::timestamp + interval '11 hours')
  on conflict (id) do nothing;
  insert into public.crm_proposals (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status, access_token_hash,
    created_by, created_at, updated_at, view_count, tax_status, tax_rate, net_amount, tax_amount, gross_amount, payment_plan_type, payment_schedule, revision_no)
  values ('abab9e00-0000-4000-8000-000000000301', '${AKADEMIK}', 'abab9e00-0000-4000-8000-000000000201', 'TKL-P01', 'Kenar teklif P', 600000, 'TRY', 'accepted',
    md5('tk-p01'), '${AKADEMIK_YONETICI}', (ay_basi - 9)::timestamp, ay_basi::timestamp, 1, 'excluded', 0, 600000, 0, 600000, 'cash', '[]'::jsonb, 1)
  on conflict (id) do nothing;
  insert into public.crm_contracts (id, organization_id, opportunity_id, proposal_id, contract_no, title, scope, amount, currency, status,
    access_token_hash, created_by, created_at, updated_at, view_count, payment_plan_type, payment_plan, payment_schedule, due_date, signed_name, signed_at, sent_at)
  values ('abab9e00-0000-4000-8000-000000000401', '${AKADEMIK}', 'abab9e00-0000-4000-8000-000000000201', 'abab9e00-0000-4000-8000-000000000301', 'SZL-P01',
    'Kenar sözleşme P', 'Kenar durumu.', 600000, 'TRY', 'signed', md5('sz-p01'), '${AKADEMIK_YONETICI}', (ay_basi - 8)::timestamp, ay_basi::timestamp + interval '10 hours',
    1, 'cash', 'Peşin', '[]'::jsonb, bugun + 30, 'Kenar Müşteri P', ay_basi::timestamp + interval '10 hours', (ay_basi - 8)::timestamp + interval '9 hours')
  on conflict (id) do nothing;
end
$personelkalabalik$;
`;

/*
  DEMO KURUMDA RAPORLAR (10.12.2026, ARVOOS_ONIZLEME_DEMO_RAPOR=1): demo kurumda (11111111-…) imza tarihi boş iki imzalı
  sözleşme var (Kasım 2026, ₺12.000 + 2.400 USD) ama paketinde raporlama yok; rapor adresi "modül kapalı"ya
  yönleniyordu. Ortak imza kuralının ekran/Excel/PDF kabulü için modüller yalnız yerel sunucuda açılıyor.
*/
const DEMO_RAPOR_TOHUMU = `
insert into public.organization_modules (organization_id, module_code, is_enabled, configuration, enabled_at)
select '${MUSTERI}', code, true, '{}'::jsonb, now() from public.arvo_modules where code in ('crm', 'operations', 'finance', 'hr', 'reporting')
on conflict (organization_id, module_code) do update set is_enabled = true;
`;

/*
  İK PRİM KABULÜ (10.12.2026, ARVOOS_ONIZLEME_PRIM=1; AKADEMIK + ISLER + FINANS ile). Bütün tarihler BU AYA göre
  (ay_basi + n gün), tohum hangi gün kurulursa kurulsun senaryo aynı:

  OPERASYON (departman "Operasyon", kural: asıl sorumlu atanan işin bağlı sözleşme tutarının %5'i):
   • Kerem Usta: İŞ-P1 ₺20.000, İŞ-P2 ₺30.000, İŞ-P3 ₺50.000 → ₺5.000 (talimattaki kabul örneği).
   • İŞ-P4 ₺40.000: önce Kerem (ay+1), sonra Tuna Saha (ay+5) — yeniden atama aynı işe ikinci %5 doğurmamalı.
   • İŞ-P5 ₺10.000 iptal (prim yok), İŞ-P6 sözleşmesiz (doğrulanamayan), İŞ-P7 USD 1.000 (ayrı toplam).
  SATIŞ (Aylin Demir, Bora Güler):
   • %3 imzalı sözleşme + %2 tahsilat + yeni müşteri ₺1.000 + hedef ₺2.500 (Aylin, hedef ₺150.000) + Bora'ya kademeli
     (₺100.000'e kadar %1, üstü %2, aşan kısma; %3 kuralıyla birlikte uygulanmaz → öncelik).
   • SZL-P1 ₺120.000 (KDV dahil, net ₺100.000) Aylin, yeni müşteri; imzadan SONRA fırsat Bora'ya geçiyor (prim Aylin'de kalmalı).
     Kısmi tahsilat ₺50.000 (ay+4) ve ona bağlı ₺10.000 iade (ay+7).
   • SZL-P2 ₺60.000 Aylin (eski müşteri) → hedef ₺180.000 ≥ ₺150.000.
   • İŞ-P1'in sözleşmesi Aylin'in: aynı sözleşmeden hem satış hem operasyon primi.
   • SZL-P3 ₺150.000 Bora; SZL-P4 temsilcisiz (imza anındaki temsilci doğrulanamadı → doğrulama formu).
   • SZL-P5 ₺40.000 Aylin, GEÇEN AY imzalı: talep devri sonrası geçmiş ay raporu ve primi (İK kabulü).
   • SZL-P6 ₺30.000 / SZL-P7 ₺50.000: migration öncesi imzalı + devredilmiş; geçmiş yok → doğrulanamadı / geçmiş var → Aylin.
  Kerem'in panel kullanıcısı var (üye): yetkisizken yalnız kendi onaylı primini görmeli.
*/
/*
  BİLDİRİMLER (13.12.2026) — `ARVOOS_ONIZLEME_BILDIRIM=1` (AKADEMIK + ISLER
  ile). Sıfırlama bütün bildirimleri siliyor ve tohumda hiç bildirim
  yoktu: zil, çekmece ve Bildirimler sayfası önizlemede hep boştu.
  Kabul için gereken hâller:
    - Bugün / Dün / Daha önce grupları;
    - talep (Talepler), operasyon işi (Operasyon), kurum içi yorum
      (tetikleyiciyle, gerçek akıştaki gibi), duyuru ve ödeme modülleri;
    - okunmuş ve okunmamış satırlar;
    - ERİŞİLEMEYEN kayıt iki yoldan: silinmiş talep (…099, hiç yok) ve
      Merve'nin RLS'te göremediği talep (…007, Deniz'in gizli talebi).
  Kimlikler abab6b00-…: kabul betiği satırları adla bulur.
*/
const BILDIRIM_TOHUMU = `
insert into public.notifications (id, organization_id, user_id, audience, category, title, message, action_url, metadata, read_at, created_at) values
  ('abab6b00-0000-4000-8000-000000000001', '${AKADEMIK}', '${AKADEMIK_YONETICI}', 'organization', 'sales_assignment',
   'Yeni talep ataması', 'Kemal Kılıç müşterisinin talebi size atandı.', '/panel/crm/requests/abab2000-0000-4000-8000-000000000003',
   '{"opportunity_id":"abab2000-0000-4000-8000-000000000003","assigned_by":"${AKADEMIK_SEF}"}'::jsonb, null, now() - interval '12 minutes'),
  ('abab6b00-0000-4000-8000-000000000002', '${AKADEMIK}', '${AKADEMIK_YONETICI}', 'organization', 'operation_assignment',
   'Yeni iş ataması', 'Bir operasyon işi size atandı.', '/panel/operations/abab9000-0000-4000-8000-000000000004',
   '{"workflow_id":"abab9000-0000-4000-8000-000000000004","assigned_by":"${AKADEMIK_SEF}"}'::jsonb, null, now() - interval '40 minutes'),
  ('abab6b00-0000-4000-8000-000000000003', '${AKADEMIK}', '${AKADEMIK_YONETICI}', 'organization', 'site_lead',
   'Web sitesinden yeni talep', 'Ece Güneş web sitesinden talep bıraktı.', '/panel/crm/requests/abab2000-0000-4000-8000-000000000002',
   '{"opportunity_id":"abab2000-0000-4000-8000-000000000002","reference":"WEB-2041"}'::jsonb, null, now() - interval '1 day'),
  ('abab6b00-0000-4000-8000-000000000004', '${AKADEMIK}', null, 'organization', 'management_announcement',
   'Haftalık ekip toplantısı', 'Cuma 10:00''da haftalık değerlendirme toplantısı var. Açık işlerinizin durumunu güncelleyip gelin.', '/panel/notifications',
   '{}'::jsonb, null, now() - interval '1 day 2 hours'),
  ('abab6b00-0000-4000-8000-000000000005', '${AKADEMIK}', '${AKADEMIK_YONETICI}', 'organization', 'operation_step_due',
   'Adım termini yaklaşıyor', 'Bir işin adım termini yaklaşıyor.', '/panel/operations/abab9000-0000-4000-8000-000000000008',
   '{"workflow_id":"abab9000-0000-4000-8000-000000000008"}'::jsonb, now() - interval '4 days', now() - interval '4 days'),
  ('abab6b00-0000-4000-8000-000000000006', '${AKADEMIK}', '${AKADEMIK_YONETICI}', 'organization', 'sales_assignment',
   'Yeni talep ataması', 'Silinen bir talep size atanmıştı.', '/panel/crm/requests/abab2000-0000-4000-8000-000000000099',
   '{"opportunity_id":"abab2000-0000-4000-8000-000000000099"}'::jsonb, null, now() - interval '3 days'),
  ('abab6b00-0000-4000-8000-000000000007', '${AKADEMIK}', '${AKADEMIK_YONETICI}', 'organization', 'subscription_reminder',
   'Abonelik yenileme hatırlatması', 'ArvoOS aboneliğinizin yenilenmesine 7 gün kaldı.', '/panel/billing',
   '{}'::jsonb, now() - interval '6 days', now() - interval '6 days'),
  ('abab6b00-0000-4000-8000-000000000011', '${AKADEMIK}', '${AKADEMIK_SATIS}', 'organization', 'sales_assignment',
   'Yeni talep ataması', 'Hakan Öztürk müşterisinin talebi size atandı.', '/panel/crm/requests/abab2000-0000-4000-8000-000000000001',
   '{"opportunity_id":"abab2000-0000-4000-8000-000000000001","assigned_by":"${AKADEMIK_YONETICI}"}'::jsonb, null, now() - interval '20 minutes'),
  ('abab6b00-0000-4000-8000-000000000012', '${AKADEMIK}', '${AKADEMIK_SATIS}', 'organization', 'sales_assignment',
   'Yeni talep ataması', 'Bir talep size atanmıştı.', '/panel/crm/requests/abab2000-0000-4000-8000-000000000007',
   '{"opportunity_id":"abab2000-0000-4000-8000-000000000007"}'::jsonb, null, now() - interval '2 days')
on conflict (id) do nothing;
/* Kurum içi yorum: tetikleyici (notify_crm_internal_comment) yönetime ve
   temsilciye bildirimi kendisi yazar; yazana (Merve) yazmaz. */
insert into public.crm_internal_comments (id, organization_id, opportunity_id, context_type, context_id, body, created_by, created_at)
values ('abab6b00-0000-4000-8000-000000000021', '${AKADEMIK}', 'abab2000-0000-4000-8000-000000000001', 'request',
        'abab2000-0000-4000-8000-000000000001', 'Hakan Bey regresyon bölümünü cuma gününe kadar istiyor; veri setini bugün gönderecek.',
        '${AKADEMIK_SATIS}', now() - interval '5 minutes')
on conflict (id) do nothing;
`;

const MESAJ_DIS_KULLANICI = "abab8e00-0000-4000-8000-000000000001";
/*
  MÜŞTERİ PORTALI VE SORU-CEVAP DEVRİ (13.12.2026, 20261213191828) —
  `ARVOOS_ONIZLEME_PORTAL=1` (AKADEMIK ile). AkademikMerkez'in dört örnek
  soru şablonu (ikisi tüm hizmetler, ikisi "İstatistik analiz") ve takip
  kodu SABİT iki imzalı, devir bekleyen sözleşme (Merve'nin talebi):
    - SZL-PRT1 · AKM7P1: kabul betiği buradan soru gönderir, müşteri
      cevaplar, Merve devreder, Emre geç cevabı görür.
    - SZL-PRT2 · AKM7P2: hiç soru yok (portalın boş durumu).
  Kod tetikleyicide verilen değerle kalır (arvo_contract_tracking_code).
  Ayrı bayrak: öteki kabullerin sözleşme ve kazanım sayıları değişmesin.
*/
/*
  TAKİP PORTALI GİRİŞ MARKASI (15.12.2026) — `ARVOOS_ONIZLEME_PORTAL=1` ile.
  Giriş ekranının sol üstü kurumun doğrulanmış özel alan adına bağlı
  (lib/takip-markasi → girisMarkasi). AkademikMerkez'in alan adı yok:
  /durum/akademikmerkez yalnızca ArvoOS logosunu gösterir. Doğrulanmış
  hâller için üç kurgusal kurum (logolar gömülü SVG, dış adrese gitmez):
    bilgeakademi → doğrulanmış + renkli logo + ters (beyaz) logo → ters logo
    mavitez      → doğrulanmış + yalnızca renkli logo → kurum adı metin
                   (renkli logo lacivert zeminde kullanılmaz, levha yok)
    atlastez     → doğrulanmış, logo yok → kurum adı metin
  Bir de alan adı tanımlı ama doğrulanmamış kurum: bekleyentez (ArvoOS).
*/
const PORTAL_MARKA_TOHUMU = `
insert into public.organizations
  (id, name, slug, sector, status, plan_code, created_at, updated_at,
   provisioning_state, primary_color, kind, tracking_show_phases, grup_markasi,
   custom_domain, custom_domain_status, logo_url, logo_acik_url)
values
  ('abab7300-0000-4000-8000-000000000001', 'Bilge Akademi', 'bilgeakademi', 'akademik', 'active', 'enterprise', now() - interval '90 days', now(), 'active', '#c8102e', 'customer', true, false,
   'takip.bilgeakademi.test', 'verified', 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMDAiIGhlaWdodD0iNjAiIHZpZXdCb3g9IjAgMCAzMDAgNjAiPjxjaXJjbGUgY3g9IjMwIiBjeT0iMzAiIHI9IjI0IiBmaWxsPSIjYzgxMDJlIi8+PHBhdGggZD0iTTE4IDQwIEwzMCAxNiBMNDIgNDAgWiIgZmlsbD0iI2ZmZiIvPjx0ZXh0IHg9IjY2IiB5PSIzOSIgZm9udC1mYW1pbHk9IkFyaWFsLEhlbHZldGljYSxzYW5zLXNlcmlmIiBmb250LXNpemU9IjI2IiBmb250LXdlaWdodD0iNzAwIiBmaWxsPSIjN2EwYTFjIj5CaWxnZSBBa2FkZW1pPC90ZXh0Pjwvc3ZnPg==', 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMDAiIGhlaWdodD0iNjAiIHZpZXdCb3g9IjAgMCAzMDAgNjAiPjxjaXJjbGUgY3g9IjMwIiBjeT0iMzAiIHI9IjI0IiBmaWxsPSIjZmZmIi8+PHBhdGggZD0iTTE4IDQwIEwzMCAxNiBMNDIgNDAgWiIgZmlsbD0iIzA4MTQyYSIvPjx0ZXh0IHg9IjY2IiB5PSIzOSIgZm9udC1mYW1pbHk9IkFyaWFsLEhlbHZldGljYSxzYW5zLXNlcmlmIiBmb250LXNpemU9IjI2IiBmb250LXdlaWdodD0iNzAwIiBmaWxsPSIjZmZmIj5CaWxnZSBBa2FkZW1pPC90ZXh0Pjwvc3ZnPg=='),
  ('abab7300-0000-4000-8000-000000000002', 'Mavi Tez Danışmanlık', 'mavitez', 'akademik', 'active', 'enterprise', now() - interval '80 days', now(), 'active', '#0a6c74', 'customer', true, false,
   'takip.mavitez.test', 'verified', 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMjAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTIwIDEwMCI+PHJlY3QgeD0iMzUiIHk9IjYiIHdpZHRoPSI1MCIgaGVpZ2h0PSI1MCIgcng9IjEwIiBmaWxsPSIjMGE2Yzc0Ii8+PHRleHQgeD0iNjAiIHk9IjQwIiBmb250LWZhbWlseT0iQXJpYWwsSGVsdmV0aWNhLHNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iMjQiIGZvbnQtd2VpZ2h0PSI3MDAiIGZpbGw9IiNmZmYiIHRleHQtYW5jaG9yPSJtaWRkbGUiPk08L3RleHQ+PHRleHQgeD0iNjAiIHk9Ijg2IiBmb250LWZhbWlseT0iQXJpYWwsSGVsdmV0aWNhLHNhbnMtc2VyaWYiIGZvbnQtc2l6ZT0iMTgiIGZvbnQtd2VpZ2h0PSI3MDAiIGZpbGw9IiMwYTZjNzQiIHRleHQtYW5jaG9yPSJtaWRkbGUiPk1hdmkgVGV6PC90ZXh0Pjwvc3ZnPg==', null),
  ('abab7300-0000-4000-8000-000000000003', 'Atlas Tez Merkezi', 'atlastez', 'akademik', 'active', 'enterprise', now() - interval '70 days', now(), 'active', '#1b3050', 'customer', true, false,
   'takip.atlastez.test', 'verified', null, null),
  ('abab7300-0000-4000-8000-000000000004', 'Bekleyen Tez Ofisi', 'bekleyentez', 'akademik', 'active', 'enterprise', now() - interval '60 days', now(), 'active', '#1b3050', 'customer', true, false,
   'takip.bekleyentez.test', 'pending', 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMDAiIGhlaWdodD0iNjAiIHZpZXdCb3g9IjAgMCAzMDAgNjAiPjxjaXJjbGUgY3g9IjMwIiBjeT0iMzAiIHI9IjI0IiBmaWxsPSIjYzgxMDJlIi8+PHBhdGggZD0iTTE4IDQwIEwzMCAxNiBMNDIgNDAgWiIgZmlsbD0iI2ZmZiIvPjx0ZXh0IHg9IjY2IiB5PSIzOSIgZm9udC1mYW1pbHk9IkFyaWFsLEhlbHZldGljYSxzYW5zLXNlcmlmIiBmb250LXNpemU9IjI2IiBmb250LXdlaWdodD0iNzAwIiBmaWxsPSIjN2EwYTFjIj5CaWxnZSBBa2FkZW1pPC90ZXh0Pjwvc3ZnPg==', 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMDAiIGhlaWdodD0iNjAiIHZpZXdCb3g9IjAgMCAzMDAgNjAiPjxjaXJjbGUgY3g9IjMwIiBjeT0iMzAiIHI9IjI0IiBmaWxsPSIjZmZmIi8+PHBhdGggZD0iTTE4IDQwIEwzMCAxNiBMNDIgNDAgWiIgZmlsbD0iIzA4MTQyYSIvPjx0ZXh0IHg9IjY2IiB5PSIzOSIgZm9udC1mYW1pbHk9IkFyaWFsLEhlbHZldGljYSxzYW5zLXNlcmlmIiBmb250LXNpemU9IjI2IiBmb250LXdlaWdodD0iNzAwIiBmaWxsPSIjZmZmIj5CaWxnZSBBa2FkZW1pPC90ZXh0Pjwvc3ZnPg==')
on conflict (id) do nothing;
`;

const PORTAL_TOHUMU = `
insert into public.musteri_soru_sablonlari (id, organization_id, hizmet_adi, soru, tur, secenekler, sira) values
  ('abab7100-0000-4000-8000-000000000001', '${AKADEMIK}', null, 'Verileriniz hazır mı?', 'secenek', '{"Evet, hazır","Kısmen hazır","Hayır, henüz değil"}', 10),
  ('abab7100-0000-4000-8000-000000000002', '${AKADEMIK}', null, 'Sunum tarihiniz ne zaman?', 'tarih', '{}', 20),
  ('abab7100-0000-4000-8000-000000000003', '${AKADEMIK}', 'İstatistik analiz', 'Etik kurul başvurunuzu yaptınız mı?', 'secenek', '{"Evet, onaylandı","Başvuru yapıldı, sonuç bekleniyor","Hayır"}', 30),
  ('abab7100-0000-4000-8000-000000000004', '${AKADEMIK}', 'İstatistik analiz', 'Analiz yönteminiz belli mi?', 'kisa_metin', '{}', 40)
on conflict (id) do nothing;
insert into public.crm_opportunities
  (id, organization_id, title, customer_name, contact_phone, contact_email, stage, estimated_value, probability,
   source, assigned_employee_id, created_by, created_at, updated_at, request_details)
values
  ('abab2000-0000-4000-8000-0000000000f1', '${AKADEMIK}', 'Doktora tezi istatistik analizi', 'Zeynep Kaya', '0538 111 22 33', null,
   'proposal_ready', 0, 50, 'Web sitesi', 'abab1000-0000-4000-8000-000000000012', '${AKADEMIK_SATIS}', now() - interval '7 days', now(),
   '{"service_type":"İstatistik analiz"}'::jsonb),
  ('abab2000-0000-4000-8000-0000000000f2', '${AKADEMIK}', 'Makale dil düzenleme', 'Kerem Aydın', '0538 444 55 66', null,
   'proposal_ready', 0, 50, 'Referans', 'abab1000-0000-4000-8000-000000000012', '${AKADEMIK_SATIS}', now() - interval '6 days', now(),
   '{"service_type":"Dil düzenleme"}'::jsonb)
on conflict (id) do nothing;
insert into public.crm_proposals
  (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status,
   access_token_hash, created_by, created_at, updated_at, view_count,
   tax_status, tax_rate, net_amount, tax_amount, gross_amount,
   payment_plan_type, payment_schedule, revision_no, responded_at, response_ip)
select ('abab3000-0000-4000-8000-0000000010' || k)::uuid, '${AKADEMIK}', ('abab2000-0000-4000-8000-0000000000' || k)::uuid,
       'TKL-PRT' || n, baslik || ' teklifi', 1800000, 'TRY', 'accepted', repeat(k || 'c3', 16),
       '${AKADEMIK_SATIS}', now() - interval '5 days', now() - interval '3 days', 1,
       'included', 20.00, 1500000, 300000, 1800000, 'cash', '[]'::jsonb, 0,
       -- Müşteri teklifi bağlantıdan kabul etti: portal "Teklifinizi onaylayın" demesin (arvo_proposal_customer_decided).
       now() - interval '3 days', '10.0.0.7'
from (values ('f1', 1, 'Doktora tezi istatistik analizi'), ('f2', 2, 'Makale dil düzenleme')) as t(k, n, baslik)
on conflict (id) do nothing;
insert into public.crm_contracts
  (id, organization_id, opportunity_id, proposal_id, contract_no, title, scope, amount, currency,
   status, access_token_hash, created_by, created_at, updated_at, view_count,
   payment_plan_type, payment_plan, payment_schedule, work_plan, due_date, imza_son_tarihi,
   signed_name, signed_at, sent_at, tracking_code)
select ('abab4000-0000-4000-8000-0000000010' || k)::uuid, '${AKADEMIK}', ('abab2000-0000-4000-8000-0000000000' || k)::uuid,
       ('abab3000-0000-4000-8000-0000000010' || k)::uuid, 'SZL-PRT' || n, baslik || ' sözleşmesi',
       'Kapsam teklifte yazılı.', 1800000, 'TRY',
       'signed', repeat(k || 'd4', 16), '${AKADEMIK_SATIS}', now() - interval '3 days', now() - interval '1 day', 1,
       'cash', 'Peşin', '[]'::jsonb, null, (now() at time zone 'Europe/Istanbul')::date + 45, null,
       musteri, now() - interval '1 day', now() - interval '2 days', kod
from (values ('f1', 1, 'Doktora tezi istatistik analizi', 'Zeynep Kaya', 'AKM7P1'), ('f2', 2, 'Makale dil düzenleme', 'Kerem Aydın', 'AKM7P2')) as t(k, n, baslik, musteri, kod)
on conflict (id) do nothing;
update public.crm_opportunities set stage = 'won'
where id in ('abab2000-0000-4000-8000-0000000000f1', 'abab2000-0000-4000-8000-0000000000f2');
`;

/*
  DOÇENTLİK PUAN HESAPLAYICISI (13.12.2026, 20261213200910) —
  `ARVOOS_ONIZLEME_DOCENTLIK=1` (AKADEMIK ile).
    - Kurumda açık (docentlik_kurum_ayarlari; canlıda platform yazar).
    - Sağlık Bilimleri · Mart 2027 DEMO seti (sürüm 1): kuralları
      tests/fixtures/docentlik-saglik-kurallari.json, yani ArvoLab'in
      index.html eşiklerinden türetilmiş ÖRNEK. "Demo · Resmî doğrulama
      bekliyor" olarak görünür ve yalnızca DENEME formlarını puanlar.
      Eskiden (7d8fb4ed) bu set "dogrulandi" tohumlanıyordu ve gerçek
      adayın formu da onunla ön puan alıyordu.
    - Sağlık Bilimleri · Mart 2027 RESMÎ set (sürüm 2), TASLAK:
      lib/docentlik/resmi/saglik-bilimleri.json, ÜAK Tablo 10'dan madde
      madde kaynak + sayfa ile. Mart 2027 tablosu ÜAK'ta henüz
      yayımlanmadığı için dönem belgesi boş; onaylanamaz. Bu yüzden gerçek
      adayın teslimi "Kriter doğrulaması bekleniyor" kalır.
    - D1 Dr. Ayşe Demir: Merve'nin talebi, kabul edilmiş teklif ve devir
      bekleyen imzalı sözleşme (SZL-DOC1) — devir çekmecesindeki özet.
    - D2 Dr. Murat Yıldız: açık talep; süresi DOLMUŞ bir bağlantısı var
      (anahtar sabit, kabul betiği açar).
  Ayrı bayrak: öteki kabullerin talep ve sözleşme sayıları değişmesin.
*/
const AYDINLATMA_TOHUMU = JSON.stringify({
  veri_sorumlusu: "AkademikMerkez Eğitim ve Danışmanlık Ltd. Şti. (“Kurum”), 6698 sayılı KVKK kapsamında veri sorumlusudur. Adres: Örnek Mah. Deneme Sok. No:1 Çankaya/Ankara · KVKK başvuru: kvkk@akademikmerkez.test",
  amac: "Doçentlik başvurunuzun ön değerlendirmesini yapmak, ÜAK kriterlerine göre beyana dayalı ön puan ve uzman değerlendirmesi hazırlamak, eksik bilgi ve belgeler için sizinle iletişim kurmak ve danışmanlık hizmetini yürütmek.",
  hukuki_sebep: "KVKK m.5/2-c (sözleşmenin kurulması veya ifası) ve m.5/2-f (meşru menfaat: değerlendirme kaydının saklanması). Açık rızaya dayanan işleme formda ayrıca sorulur.",
  toplama_yontemi: "Bu çevrim içi formda yazdığınız bilgiler ve yüklediğiniz belgeler elektronik ortamda toplanır. Ad ve e-posta danışmanınızın açtığı talep kaydından gelir ve yeniden sorulmaz.",
  aktarim: "Bilgileriniz yalnızca danışmanınız ve değerlendirmeyi yapan uzmanlarla paylaşılır. Yapay zekâ hizmetine kişisel verileriniz ve belgeleriniz gönderilmez; yalnızca ÜAK'ın yayımladığı kriter belgesi işlenir.",
  haklar: "KVKK m.11 uyarınca verilerinizin işlenip işlenmediğini öğrenme, bilgi talep etme, düzeltilmesini, silinmesini isteme, itiraz etme ve zararın giderilmesini talep etme haklarına sahipsiniz. Başvuru: kvkk@akademikmerkez.test",
}).replace(/'/g, "''");
/*
  EKİM 2026 PDF TEST SETLERİ (16.12.2026). Ortak önizlemede "Puanı
  oluşmamış teslimleri hesapla" iki adayda da düşüyordu:
    - Dr. Can Öztürk (Eğitim Bilimleri · Ekim 2026): alanın HİÇ seti yoktu
      (kabul akışı PDF'i elle yüklüyordu);
    - Dr. Elif Kaya (Sağlık Bilimleri · Ekim 2026): set vardı ama Mart
      2027 dönemine Ekim 2026 tablosundan elle girilmiş Deneme setiydi
      (PDF'ten çıkarılmamış, kaynak_sha256 yok) — ön hesaplamaya girmez.
  İki set de dönemin ÜAK PDF'inden hazırlanmış kayıtlardan (Eğitim:
  docentlik-arvoai-egitim.json, Sağlık: docentlik-arvoai-kaydi.json);
  belgenin sayfa metinleri de yükleniyor ki kural kaynakları gerçek PDF
  metniyle denetlensin (Sağlık 74/74, Eğitim 94/94; Sağlık'ın iki koşulu
  ÜAK 2025 Ekim kılavuzunda, SHA-256'sı kayıttakiyle aynı). Dönem
  doğrulanmış, uzman incelemesine gönderilmiş, ONAYLANMAMIŞ: ön hesaplama
  uzman onayı beklemeden çalışır, onay ayrı adımdır.
*/
const UAK_LISTE = "https://www.uak.gov.tr/page/docentlik-basvuru-sartlari-kLPHX";
function docentlikPdfSetleriTohumu(egitimJson: string, egitimSayfaJson: string, saglikJson: string, saglikSayfaJson: string): string {
  const q = (v: unknown) => JSON.stringify(v).replace(/'/g, "''");
  const egitim = JSON.parse(egitimJson) as { belgeler: { url: string; sha256: string }[]; kurallar: Record<string, unknown> };
  const saglik = JSON.parse(saglikJson) as { belgeler: { url: string; sha256: string; ad: string }[]; kurallar: Record<string, unknown> };
  const egitimSayfa = JSON.parse(egitimSayfaJson) as Record<string, string[]>;
  const saglikSayfa = JSON.parse(saglikSayfaJson) as Record<string, string[]>;
  const eb = egitim.belgeler[0];
  // Eğitim PDF'i dönem yazmıyor (s. 1); personelin doğruladığı dönem Ekim 2026, tablo o dönemin belgesi (Deneme değil).
  const egitimKurallari = { ...egitim.kurallar, belge: { ad: "TABLO 1. EĞİTİM BİLİMLERİ TEMEL ALAN", tablo_url: eb.url, liste_url: UAK_LISTE, hazirlanan_donem: "2026-10", not: "Ekim 2026 dönemi tablosundan hazırlanmış PDF test seti; dönem ÜAK başvuru şartları sayfasından doğrulandı." } };
  const belgeler: { url: string; ad: string; sha: string; sayfalar: string[] }[] = [
    { url: eb.url, ad: "ÜAK Tablo 1 · Eğitim Bilimleri", sha: eb.sha256, sayfalar: egitimSayfa[eb.url] },
    ...saglik.belgeler.map((b) => ({ url: b.url, ad: b.ad, sha: b.sha256, sayfalar: saglikSayfa[b.url] })),
  ];
  for (const b of belgeler) if (!b.sayfalar?.length) throw new Error(`Önizleme tohumu: ${b.url} sayfa metni fikstürde yok`);
  const set = (id: string, alan: string, tablo: number, ad: string, kurallar: unknown, sha: string) => `
  ('${id}', '${AKADEMIK}', '${alan}', '2026-10', 1, '${ad}', '${q(kurallar)}'::jsonb, 'taslak', 'resmi',
   ${tablo}, '${sha}', 'dogrulandi', '${UAK_LISTE}', now() - interval '1 day', 'Merve Arslan', '${AKADEMIK_SATIS}', now() - interval '2 days', now() - interval '1 day')`;
  return `
insert into public.docentlik_kriter_belgeleri (organization_id, url, ad, sha256, sayfalar, yukleyen_ad, created_at)
values ${belgeler.map((b) => `('${AKADEMIK}', '${b.url}', '${q(b.ad).slice(1, -1)}', '${b.sha}', '${q(b.sayfalar)}'::jsonb, 'Merve Arslan', now() - interval '2 days')`).join(",\n       ")};
insert into public.docentlik_kriter_setleri
  (id, organization_id, temel_alan, donem, surum, ad, kurallar, durum, tur,
   tablo_no, kaynak_sha256, donem_durumu, donem_belgesi_url, incelemeye_gonderildi_at, incelemeye_gonderen_ad, created_by, created_at, updated_at)
values ${set("abab7200-0000-4000-8000-000000000011", "Eğitim Bilimleri", 1, "Eğitim Bilimleri · ÜAK Tablo 1 (Ekim 2026 PDF test seti)", egitimKurallari, eb.sha256)},
${set("abab7200-0000-4000-8000-000000000012", "Sağlık Bilimleri", 10, "Sağlık Bilimleri · ÜAK Tablo 10 (Ekim 2026 PDF test seti)", saglik.kurallar, saglik.belgeler[0].sha256)}
on conflict (id) do nothing;`;
}
export const DOCENTLIK_SURESI_DOLMUS_ANAHTAR = "onizleme_docentlik_suresi_dolmus_0000000001";
function docentlikTohumu(demoJson: string, resmiJson: string, beyanJson: string, egitimBeyanJson: string): string {
  const egitimBeyan = JSON.stringify(JSON.parse(egitimBeyanJson)).replace(/'/g, "''");
  const kurallar = JSON.stringify(JSON.parse(demoJson)).replace(/'/g, "''");
  const resmi = JSON.stringify(JSON.parse(resmiJson)).replace(/'/g, "''");
  /*
    D3'ün (Dr. Elif Kaya) dördüncü makalesinin JCR dilimi BOŞ (14.12.2026): onaylı setle puanlanınca rapor
    o satırı "Bilgi bekleniyor" yazar (0 değil), toplamı "hariç" diye etiketler ve dilimi soran ek soruyu
    hazırlar. Birim testlerin fikstürü (docentlik-ornek-beyan.json) değişmez; yalnızca önizleme tohumu.
  */
  const beyanNesnesi = JSON.parse(beyanJson) as { yayinlar: { q: string }[] };
  if (beyanNesnesi.yayinlar[3]) beyanNesnesi.yayinlar[3].q = "";
  const beyan = JSON.stringify(beyanNesnesi).replace(/'/g, "''");
  return `
insert into public.docentlik_kurum_ayarlari (organization_id, acik) values ('${AKADEMIK}', true) on conflict do nothing;
-- KVKK aydınlatma metni (14.12.2026, 20261214175317): KAYDEDİLMİŞ ama ONAYLANMAMIŞ. Kabul akışı kurumun
-- onay adımını gösterir: onaydan önce bağlantı açılamaz ve aday formu "henüz yayımlanmadı" der.
update public.docentlik_kurum_ayarlari set
  aydinlatma = '${AYDINLATMA_TOHUMU}'::jsonb,
  acik_riza_metni = 'Değerlendirme sonucumun ve anonimleştirilmiş puan dökümümün, AkademikMerkez''in hizmet kalitesini ölçmek amacıyla kurum içinde istatistik olarak kullanılmasına açık rıza veriyorum.',
  aydinlatma_surum = 1, aydinlatma_kaydeden_ad = 'Deniz Yılmaz', aydinlatma_kayit_at = now() - interval '1 day'
where organization_id = '${AKADEMIK}' and aydinlatma_surum = 0;
insert into public.docentlik_kriter_setleri
  (id, organization_id, temel_alan, donem, surum, ad, kurallar, durum, tur, donem_belgesi_url, created_by, created_at, updated_at)
values
  ('abab7200-0000-4000-8000-000000000001', '${AKADEMIK}', 'Sağlık Bilimleri', '2027-03', 1,
   'Sağlık Bilimleri · örnek tablo (ArvoLab eşikleri)', '${kurallar}'::jsonb, 'taslak', 'demo', null,
   '${AKADEMIK_YONETICI}', now() - interval '3 days', now() - interval '3 days'),
  ('abab7200-0000-4000-8000-000000000002', '${AKADEMIK}', 'Sağlık Bilimleri', '2027-03', 2,
   'Sağlık Bilimleri · ÜAK Tablo 10 (2026 Ekim tablosundan)', '${resmi}'::jsonb, 'taslak', 'resmi', null,
   '${AKADEMIK_YONETICI}', now() - interval '1 day', now() - interval '1 day')
on conflict (id) do nothing;
-- Kriter onay uzmanı AÇIK atamayla (20261214060010): Selin (şef) atanmış, Deniz (Kurum Sahibi) atanmamış —
-- rol tek başına onay vermiyor. Mart 2027 seti dönem belgesi olmadığı için Selin'e de kapalı.
insert into public.docentlik_kriter_uzmanlari (organization_id, user_id, uzman_ad, atayan_user_id, atayan_ad, created_at)
values ('${AKADEMIK}', '${AKADEMIK_SEF}', 'Selin Aydın', '${AKADEMIK_YONETICI}', 'Deniz Yılmaz', now() - interval '1 day')
on conflict do nothing;
insert into public.crm_opportunities
  (id, organization_id, title, customer_name, contact_phone, contact_email, stage, estimated_value, probability,
   source, assigned_employee_id, created_by, created_at, updated_at, request_details)
values
  ('abab2000-0000-4000-8000-0000000000d1', '${AKADEMIK}', 'Doçentlik başvuru danışmanlığı', 'Dr. Ayşe Demir', '0532 700 10 01', 'ayse.demir@ornek.test',
   'proposal_ready', 0, 50, 'Web sitesi', 'abab1000-0000-4000-8000-000000000012', '${AKADEMIK_SATIS}', now() - interval '9 days', now(),
   '{"service_type":"Doçentlik danışmanlığı"}'::jsonb),
  ('abab2000-0000-4000-8000-0000000000d2', '${AKADEMIK}', 'Doçentlik ön değerlendirme', 'Dr. Murat Yıldız', '0532 700 10 02', 'murat.yildiz@ornek.test',
   'pre_review', 0, 30, 'Referans', 'abab1000-0000-4000-8000-000000000012', '${AKADEMIK_SATIS}', now() - interval '5 days', now(),
   '{"service_type":"Doçentlik danışmanlığı"}'::jsonb),
  -- D5 (15.12.2026): UZUN ad ve başlık. Bağlantı çekmecesinin talep seçicisi uzun metni kutuda "…" ile kısaltıyor mu, listede tamamını gösteriyor mu.
  ('abab2000-0000-4000-8000-0000000000d5', '${AKADEMIK}', 'Doçentlik başvurusu için Mart 2027 dönemi Eğitim Bilimleri temel alanında kapsamlı ön değerlendirme, yayın puanlaması ve eksik belge danışmanlığı',
   'Prof. Dr. Ayşe Nur Karaosmanoğlu-Büyükçekmeceli', '0532 700 10 05', 'aysenur.karaosmanoglu@ornek.test',
   'pre_review', 0, 30, 'Referans', 'abab1000-0000-4000-8000-000000000012', '${AKADEMIK_SATIS}', now() - interval '1 day', now(),
   '{"service_type":"Doçentlik danışmanlığı"}'::jsonb)
on conflict (id) do nothing;
insert into public.crm_proposals
  (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status,
   access_token_hash, created_by, created_at, updated_at, view_count,
   tax_status, tax_rate, net_amount, tax_amount, gross_amount,
   payment_plan_type, payment_schedule, revision_no, responded_at, response_ip)
values ('abab3000-0000-4000-8000-0000000010d1', '${AKADEMIK}', 'abab2000-0000-4000-8000-0000000000d1', 'TKL-DOC1',
  'Doçentlik başvuru danışmanlığı teklifi', 2400000, 'TRY', 'accepted', repeat('d1c3', 16),
  '${AKADEMIK_SATIS}', now() - interval '6 days', now() - interval '4 days', 1,
  'included', 20.00, 2000000, 400000, 2400000, 'cash', '[]'::jsonb, 0, now() - interval '4 days', '10.0.0.8')
on conflict (id) do nothing;
insert into public.crm_contracts
  (id, organization_id, opportunity_id, proposal_id, contract_no, title, scope, amount, currency,
   status, access_token_hash, created_by, created_at, updated_at, view_count,
   payment_plan_type, payment_plan, payment_schedule, work_plan, due_date, imza_son_tarihi,
   signed_name, signed_at, sent_at, tracking_code)
values ('abab4000-0000-4000-8000-0000000010d1', '${AKADEMIK}', 'abab2000-0000-4000-8000-0000000000d1', 'abab3000-0000-4000-8000-0000000010d1',
  'SZL-DOC1', 'Doçentlik başvuru danışmanlığı sözleşmesi', 'Kapsam teklifte yazılı.', 2400000, 'TRY',
  'signed', repeat('d1d4', 16), '${AKADEMIK_SATIS}', now() - interval '4 days', now() - interval '1 day', 1,
  'cash', 'Peşin', '[]'::jsonb, null, (now() at time zone 'Europe/Istanbul')::date + 60, null,
  'Dr. Ayşe Demir', now() - interval '1 day', now() - interval '3 days', 'AKM7D1')
on conflict (id) do nothing;
update public.crm_opportunities set stage = 'won' where id = 'abab2000-0000-4000-8000-0000000000d1';
insert into public.docentlik_formlari
  (id, organization_id, opportunity_id, aday_ad, aday_eposta, temel_alan, donem, son_gecerlilik,
   olusturan_user_id, olusturan_ad, created_at, updated_at)
values ('abab7300-0000-4000-8000-000000000001', '${AKADEMIK}', 'abab2000-0000-4000-8000-0000000000d2', 'Dr. Murat Yıldız', 'murat.yildiz@ornek.test',
  'Sağlık Bilimleri', '2027-03', now() - interval '1 day', '${AKADEMIK_SATIS}', 'Merve Arslan', now() - interval '15 days', now() - interval '1 day')
on conflict (id) do nothing;
insert into public.docentlik_form_baglantilari (form_id, anahtar)
values ('abab7300-0000-4000-8000-000000000001', '${DOCENTLIK_SURESI_DOLMUS_ANAHTAR}') on conflict do nothing;
-- 14.12.2026: GERÇEK (deneme olmayan) bir aday teslim etti ama alan + dönem için onaylı set yok → "Kriter
-- doğrulaması bekleniyor". Kabul akışı: PDF'ten taslak → Selin onaylar → "Onaylı setle puanla" → uzman hesabı.
-- Dönemi EKİM 2026: elimizdeki ÜAK tablosu o dönemin belgesi. Eskiden Mart 2027'ydi ve önizlemede Ekim 2026
-- belgesiyle hazırlanan Mart 2027 seti onaylanıp gerçek adayı puanlıyordu; o set artık Deneme (onaylanamaz).
insert into public.crm_opportunities
  (id, organization_id, title, customer_name, contact_phone, contact_email, stage, estimated_value, probability,
   source, assigned_employee_id, created_by, created_at, updated_at, request_details)
values ('abab2000-0000-4000-8000-0000000000d3', '${AKADEMIK}', 'Doçentlik dosya hazırlığı', 'Dr. Elif Kaya', '0532 700 10 03', 'elif.kaya@ornek.test',
   'pre_review', 0, 40, 'Web sitesi', 'abab1000-0000-4000-8000-000000000012', '${AKADEMIK_SATIS}', now() - interval '4 days', now(),
   '{"service_type":"Doçentlik danışmanlığı"}'::jsonb)
on conflict (id) do nothing;
insert into public.docentlik_formlari
  (id, organization_id, opportunity_id, aday_ad, aday_eposta, temel_alan, donem, son_gecerlilik,
   teslim, teslim_at, kriter_durumu, olusturan_user_id, olusturan_ad, created_at, updated_at)
values ('abab7300-0000-4000-8000-000000000003', '${AKADEMIK}', 'abab2000-0000-4000-8000-0000000000d3', 'Dr. Elif Kaya', 'elif.kaya@ornek.test',
  'Sağlık Bilimleri', '2026-10', now() + interval '10 days', '${beyan}'::jsonb, now() - interval '2 days', 'bekleniyor',
  '${AKADEMIK_SATIS}', 'Merve Arslan', now() - interval '4 days', now() - interval '2 days')
on conflict (id) do nothing;
-- 15.12.2026: Eğitim Bilimleri adayı (Dr. Can Öztürk, Ekim 2026) teslim etti; Eğitim seti yok → "bekleniyor".
-- Kabul akışı: Merve ÜAK Tablo 1 PDF'ini yükler → dönemi doğrular → gönderir → Selin onaylar → "Onaylı setle
-- puanla" → uzman hesabı bent bent. Beyan birim testiyle ORTAK fikstürde (docentlik-ornek-beyan-egitim.json).
insert into public.crm_opportunities
  (id, organization_id, title, customer_name, contact_phone, contact_email, stage, estimated_value, probability,
   source, assigned_employee_id, created_by, created_at, updated_at, request_details)
values ('abab2000-0000-4000-8000-0000000000d6', '${AKADEMIK}', 'Doçentlik ön değerlendirme · Eğitim Bilimleri', 'Dr. Can Öztürk', '0532 700 10 06', 'can.ozturk@ornek.test',
   'pre_review', 0, 40, 'Referans', 'abab1000-0000-4000-8000-000000000012', '${AKADEMIK_SATIS}', now() - interval '3 days', now(),
   '{"service_type":"Doçentlik danışmanlığı"}'::jsonb)
on conflict (id) do nothing;
insert into public.docentlik_formlari
  (id, organization_id, opportunity_id, aday_ad, aday_eposta, temel_alan, donem, son_gecerlilik,
   teslim, teslim_at, kriter_durumu, olusturan_user_id, olusturan_ad, created_at, updated_at)
values ('abab7300-0000-4000-8000-000000000006', '${AKADEMIK}', 'abab2000-0000-4000-8000-0000000000d6', 'Dr. Can Öztürk', 'can.ozturk@ornek.test',
  'Eğitim Bilimleri', '2026-10', now() + interval '10 days', '${egitimBeyan}'::jsonb, now() - interval '1 day', 'bekleniyor',
  '${AKADEMIK_SATIS}', 'Merve Arslan', now() - interval '3 days', now() - interval '1 day')
on conflict (id) do nothing;
`;
}

/*
  ANALİTİK (17.12.2026) — `ARVOOS_ONIZLEME_ANALITIK=1` (AKADEMIK ile).
  Modül satırı canlı migration'ın aynısı (20261022092820: arvo_modules +
  kurumda satır); AkademikMerkez'de AÇIK, öteki kurumlarda kapalı satır
  yok (modül kapısı "satır yok"u kapalı sayıyor). Yetki rolden:
  analitik.gor varsayılanı sahip + yönetici + şef (lib/yetkiler.ts).
  Bir site ve son 60 güne yayılmış, belirlenimci (rastgele değil) olaylar:
  aynı tohum her koşuda aynı sayıları verir, ölçüm karşılaştırılabilir.
  Zaman now()'dan GERİYE: gelecekte damgalı olay Canlı ekranını bozardı;
  analitik_ozet günü Türkiye saatine göre diliyor.
*/
const ANALITIK_TOHUMU = `
insert into public.arvo_modules (code, name, description, sort_order, is_active)
values ('analitik', 'Analitik', 'Web sitesi trafiği: ziyaretçi, kaynak, kampanya, ülke ve dönüşüm', 95, true)
on conflict (code) do update set is_active = true;
insert into public.organization_modules (organization_id, module_code, is_enabled, configuration, enabled_at)
values ('${AKADEMIK}', 'analitik', true, '{}'::jsonb, now())
on conflict (organization_id, module_code) do update set is_enabled = true;
insert into public.analitik_siteler (id, organization_id, ad, alan_adi, anahtar, ilk_olay_at, son_olay_at, created_at)
values ('abab7400-0000-4000-8000-000000000001', '${AKADEMIK}', 'AkademikMerkez web sitesi', 'akademikmerkez.com', 'onizlemeanalitik0001', now() - interval '60 days', now() - interval '5 minutes', now() - interval '61 days')
on conflict (id) do nothing;
insert into public.analitik_olaylar (site_id, organization_id, created_at, tur, yol, kaynak, kampanya, ortam, ulke, sehir, cihaz, tarayici, ziyaretci)
select 'abab7400-0000-4000-8000-000000000001', '${AKADEMIK}',
  now() - make_interval(days => d) - make_interval(mins => (v * 37 + s * 7) % 1200),
  'sayfa',
  (array['/', '/hizmetler', '/docentlik', '/iletisim', '/blog/docentlik-basvurusu', '/fiyatlar'])[1 + (v + s + d) % 6],
  (array['Google', 'Doğrudan', 'Instagram', 'LinkedIn', 'Google', 'Facebook'])[1 + (v * 3 + d) % 6],
  case when (v + d) % 9 = 0 then 'aralik-docentlik' end,
  case when (v + d) % 9 = 0 then 'sosyal' end,
  (array['TR', 'TR', 'TR', 'TR', 'DE', 'NL', 'US'])[1 + (v * 5 + d) % 7],
  (array['İstanbul', 'Ankara', 'İzmir', 'Bursa', 'Berlin', 'Amsterdam', 'New York'])[1 + (v * 5 + d) % 7],
  (array['mobil', 'masaustu', 'mobil', 'tablet', 'masaustu'])[1 + (v * 7 + d) % 5],
  (array['Chrome', 'Safari', 'Instagram', 'Firefox', 'Edge'])[1 + (v * 11 + d) % 5],
  md5('onizleme-' || d || '-' || v)
from generate_series(0, 59) d
cross join lateral generate_series(1, 18 + (d * 7) % 15) v
cross join lateral generate_series(1, 1 + (v + d) % 3) s;
insert into public.analitik_olaylar (site_id, organization_id, created_at, tur, yol, kaynak, ulke, sehir, cihaz, tarayici, ziyaretci)
select 'abab7400-0000-4000-8000-000000000001', '${AKADEMIK}',
  now() - make_interval(days => d) - make_interval(mins => (v * 37) % 1200),
  'form', '/iletisim',
  (array['Google', 'Doğrudan', 'Instagram', 'LinkedIn', 'Google', 'Facebook'])[1 + (v * 3 + d) % 6],
  'TR', 'İstanbul', 'mobil', 'Chrome', md5('onizleme-' || d || '-' || v)
from generate_series(0, 59) d
cross join lateral generate_series(1, 18 + (d * 7) % 15) v
where (v * 7 + d) % 11 = 0;
`;

const MESAJ_TOHUMU = `
insert into public.arvo_modules (code, name, description, sort_order, is_active)
values ('messages', 'Mesajlar', 'Kurum içi mesajlaşma', 60, true) on conflict do nothing;
insert into public.organization_modules (organization_id, module_code, is_enabled, configuration, enabled_at)
select '${AKADEMIK}', code, true, '{}'::jsonb, now() from public.arvo_modules where code = 'messages'
on conflict do nothing;

insert into public.message_channels (id, organization_id, name, description, is_private, created_by, created_at, updated_at, channel_type, direct_key) values
  ('abab8c00-0000-4000-8000-000000000001', '${AKADEMIK}', 'direct:${AKADEMIK_YONETICI}:${AKADEMIK_SATIS}', 'Kişiye özel ekip sohbeti', true,
   '${AKADEMIK_YONETICI}', now() - interval '3 days', now(), 'direct', '${AKADEMIK_YONETICI}:${AKADEMIK_SATIS}'),
  ('abab8c00-0000-4000-8000-000000000002', '${AKADEMIK}', 'Satış ekibi', 'Satış ekibinin ortak sohbeti', true,
   '${AKADEMIK_SEF}', now() - interval '10 days', now(), 'channel', null),
  ('abab8c00-0000-4000-8000-000000000003', '${AKADEMIK}', 'direct:${AKADEMIK_YONETICI}:${AKADEMIK_SEF}', 'Kişiye özel ekip sohbeti', true,
   '${AKADEMIK_SEF}', now() - interval '6 days', now(), 'direct', '${AKADEMIK_YONETICI}:${AKADEMIK_SEF}')
on conflict (id) do nothing;

insert into public.message_channel_members (channel_id, organization_id, user_id, created_at, channel_created_by, channel_direct_key) values
  ('abab8c00-0000-4000-8000-000000000001', '${AKADEMIK}', '${AKADEMIK_YONETICI}', now() - interval '3 days', '${AKADEMIK_YONETICI}', '${AKADEMIK_YONETICI}:${AKADEMIK_SATIS}'),
  ('abab8c00-0000-4000-8000-000000000001', '${AKADEMIK}', '${AKADEMIK_SATIS}', now() - interval '3 days', '${AKADEMIK_YONETICI}', '${AKADEMIK_YONETICI}:${AKADEMIK_SATIS}'),
  ('abab8c00-0000-4000-8000-000000000002', '${AKADEMIK}', '${AKADEMIK_YONETICI}', now() - interval '10 days', '${AKADEMIK_SEF}', null),
  ('abab8c00-0000-4000-8000-000000000002', '${AKADEMIK}', '${AKADEMIK_SATIS}', now() - interval '10 days', '${AKADEMIK_SEF}', null),
  ('abab8c00-0000-4000-8000-000000000002', '${AKADEMIK}', '${AKADEMIK_SATIS2}', now() - interval '10 days', '${AKADEMIK_SEF}', null),
  ('abab8c00-0000-4000-8000-000000000002', '${AKADEMIK}', '${AKADEMIK_SEF}', now() - interval '10 days', '${AKADEMIK_SEF}', null),
  ('abab8c00-0000-4000-8000-000000000003', '${AKADEMIK}', '${AKADEMIK_YONETICI}', now() - interval '6 days', '${AKADEMIK_SEF}', '${AKADEMIK_YONETICI}:${AKADEMIK_SEF}'),
  ('abab8c00-0000-4000-8000-000000000003', '${AKADEMIK}', '${AKADEMIK_SEF}', now() - interval '6 days', '${AKADEMIK_SEF}', '${AKADEMIK_YONETICI}:${AKADEMIK_SEF}')
on conflict do nothing;

/* Sıra önemli: kanal özeti (son mesaj, önizleme) tetikleyiciyle güncelleniyor. */
insert into public.internal_messages (id, organization_id, channel_id, sender_id, body, created_at) values
  ('abab8d00-0000-4000-8000-000000000001', '${AKADEMIK}', 'abab8c00-0000-4000-8000-000000000003', '${AKADEMIK_SEF}', 'Aylık satış raporunu cuma sabahına kadar paylaşabilir misin?', now() - interval '5 days'),
  ('abab8d00-0000-4000-8000-000000000002', '${AKADEMIK}', 'abab8c00-0000-4000-8000-000000000003', '${AKADEMIK_YONETICI}', 'Olur, perşembe akşamı gönderirim.', now() - interval '5 days' + interval '20 minutes'),
  ('abab8d00-0000-4000-8000-000000000011', '${AKADEMIK}', 'abab8c00-0000-4000-8000-000000000002', '${AKADEMIK_SEF}', 'Bu hafta tez danışmanlığı talepleri arttı; dönüşleri aynı gün yapalım.', now() - interval '1 day 4 hours'),
  ('abab8d00-0000-4000-8000-000000000012', '${AKADEMIK}', 'abab8c00-0000-4000-8000-000000000002', '${AKADEMIK_SATIS2}', 'Elimdeki üç talebe bugün dönüyorum.', now() - interval '1 day 3 hours'),
  ('abab8d00-0000-4000-8000-000000000021', '${AKADEMIK}', 'abab8c00-0000-4000-8000-000000000001', '${AKADEMIK_YONETICI}', 'Merve, Hakan Bey''in teklifi bugün çıkabilir mi?', now() - interval '3 hours'),
  ('abab8d00-0000-4000-8000-000000000022', '${AKADEMIK}', 'abab8c00-0000-4000-8000-000000000001', '${AKADEMIK_SATIS}', 'Taslak hazır, fiyatı Selin Hanım''la netleştiriyorum.', now() - interval '2 hours 40 minutes'),
  ('abab8d00-0000-4000-8000-000000000023', '${AKADEMIK}', 'abab8c00-0000-4000-8000-000000000001', '${AKADEMIK_SATIS}', 'Öğleden sonra gönderiyorum, size de kopya düşerim.', now() - interval '25 minutes')
on conflict (id) do nothing;

insert into public.message_read_states (organization_id, channel_id, user_id, last_read_at, updated_at) values
  ('${AKADEMIK}', 'abab8c00-0000-4000-8000-000000000003', '${AKADEMIK_YONETICI}', now() - interval '4 days', now() - interval '4 days'),
  ('${AKADEMIK}', 'abab8c00-0000-4000-8000-000000000003', '${AKADEMIK_SEF}', now() - interval '4 days', now() - interval '4 days'),
  ('${AKADEMIK}', 'abab8c00-0000-4000-8000-000000000002', '${AKADEMIK_YONETICI}', now() - interval '1 day', now() - interval '1 day'),
  ('${AKADEMIK}', 'abab8c00-0000-4000-8000-000000000001', '${AKADEMIK_YONETICI}', now() - interval '3 hours', now() - interval '3 hours'),
  ('${AKADEMIK}', 'abab8c00-0000-4000-8000-000000000001', '${AKADEMIK_SATIS}', now() - interval '20 minutes', now() - interval '20 minutes')
on conflict do nothing;

/* BAŞKA KURUM: Demo kurumunda bir kullanıcı ve onun sohbeti. Deniz bu
   sohbeti okuyamamalı; dış kullanıcı da AkademikMerkez sohbetine yazamamalı. */
insert into auth.users (id, email) values ('${MESAJ_DIS_KULLANICI}', 'dis.kullanici@ornek.test') on conflict do nothing;
insert into public.organization_memberships (organization_id, user_id, role, permissions, is_active, joined_at, role_from_management)
values ('${MUSTERI}', '${MESAJ_DIS_KULLANICI}', 'member', '{}'::jsonb, true, now(), false) on conflict do nothing;
insert into public.message_channels (id, organization_id, name, description, is_private, created_by, created_at, updated_at, channel_type, direct_key)
values ('abab8c00-0000-4000-8000-0000000000f1', '${MUSTERI}', 'Dış kurum ekibi', 'Başka kurumun sohbeti', false, '${MESAJ_DIS_KULLANICI}', now() - interval '2 days', now(), 'channel', null)
on conflict (id) do nothing;
insert into public.message_channel_members (channel_id, organization_id, user_id, created_at, channel_created_by)
values ('abab8c00-0000-4000-8000-0000000000f1', '${MUSTERI}', '${MESAJ_DIS_KULLANICI}', now() - interval '2 days', '${MESAJ_DIS_KULLANICI}') on conflict do nothing;
insert into public.internal_messages (id, organization_id, channel_id, sender_id, body, created_at)
values ('abab8d00-0000-4000-8000-0000000000f1', '${MUSTERI}', 'abab8c00-0000-4000-8000-0000000000f1', '${MESAJ_DIS_KULLANICI}', 'Başka kurumun gizli mesajı', now() - interval '2 days')
on conflict (id) do nothing;
`;

const PRIM_TOHUMU = `
insert into auth.users (id, email) values ('abab7f00-0000-4000-8000-000000000001', 'kerem.usta@akademikmerkez.test') on conflict do nothing;
insert into public.organization_memberships (organization_id, user_id, role, permissions, is_active, joined_at, role_from_management)
values ('${AKADEMIK}', 'abab7f00-0000-4000-8000-000000000001', 'member', '{}'::jsonb, true, now(), false) on conflict do nothing;
/* Kullanım sözleşmesi onayı: yoksa Kerem'in her oturumu onay penceresinde açılıyor ve "kendi primim" ekranına tıklanamıyordu (İK kabulü). */
insert into public.sozlesme_onaylari (user_id, belge, surum, dil, metin_ozeti, kaydirma_tamamlandi, onaylandi)
values ('abab7f00-0000-4000-8000-000000000001', 'kullanim_sozlesmesi', '${SOZLESME_SURUMU}', 'tr', repeat('a', 64), true, now()) on conflict do nothing;
insert into public.hr_departments (id, organization_id, name, code, is_active) values
  ('abab7d00-0000-4000-8000-000000000001', '${AKADEMIK}', 'Operasyon', 'OPR', true),
  ('abab7d00-0000-4000-8000-000000000002', '${AKADEMIK}', 'Satış', 'SAT', true)
on conflict (id) do nothing;
insert into public.hr_employees (id, organization_id, user_id, department_id, full_name, job_title, email, employment_type, employment_status,
  can_receive_sales_requests, created_at, updated_at, commission_rate, operation_commission_rate) values
  ('abab7e00-0000-4000-8000-000000000001', '${AKADEMIK}', 'abab7f00-0000-4000-8000-000000000001', 'abab7d00-0000-4000-8000-000000000001', 'Kerem Usta', 'Saha Teknisyeni', 'kerem.usta@akademikmerkez.test', 'full_time', 'active', false, now(), now(), 0, 0),
  ('abab7e00-0000-4000-8000-000000000002', '${AKADEMIK}', null, 'abab7d00-0000-4000-8000-000000000001', 'Tuna Saha', 'Saha Teknisyeni', 'tuna.saha@akademikmerkez.test', 'full_time', 'active', false, now(), now(), 0, 0),
  ('abab7e00-0000-4000-8000-000000000003', '${AKADEMIK}', null, 'abab7d00-0000-4000-8000-000000000002', 'Aylin Demir', 'Satış Uzmanı', 'aylin.demir@akademikmerkez.test', 'full_time', 'active', true, now(), now(), 0, 0),
  ('abab7e00-0000-4000-8000-000000000004', '${AKADEMIK}', null, 'abab7d00-0000-4000-8000-000000000002', 'Bora Güler', 'Satış Uzmanı', 'bora.guler@akademikmerkez.test', 'full_time', 'active', true, now(), now(), 0, 0)
on conflict (id) do nothing;
insert into public.account_parties (id, organization_id, party_type, name, email, is_active, created_by, created_at, updated_at, musteri_tipi)
values ('abab7a00-0000-4000-8000-000000000001', '${AKADEMIK}', 'customer', 'Yeni Ufuk Eğitim Ltd. Şti.', 'muhasebe@yeniufuk.test', true, '${AKADEMIK_YONETICI}', now() - interval '20 days', now(), 'kurumsal')
on conflict (id) do nothing;

/* Fırsat + teklif + imzalı sözleşme. Temsilci fırsattan: imza tetikleyicisi imza_temsilcisi_id'yi oradan yazar. */
create or replace function pg_temp.prim_sozlesme(p_no text, p_temsilci uuid, p_party uuid, p_brut bigint, p_net bigint, p_para text, p_imza timestamptz)
returns uuid language plpgsql as $f$
declare
  v_firsat uuid := gen_random_uuid(); v_teklif uuid := gen_random_uuid(); v_sozlesme uuid := gen_random_uuid();
begin
  insert into public.crm_opportunities (id, organization_id, title, customer_name, stage, estimated_value, probability, source,
    assigned_employee_id, created_by, created_at, updated_at)
  values (v_firsat, '${AKADEMIK}', p_no || ' talebi', (select name from public.account_parties where id = p_party), 'won', p_brut, 100, 'Referans',
    p_temsilci, '${AKADEMIK_YONETICI}', p_imza - interval '10 days', p_imza);
  insert into public.crm_proposals (id, organization_id, opportunity_id, proposal_no, title, amount, currency, status, access_token_hash,
    created_by, created_at, updated_at, view_count, tax_status, tax_rate, net_amount, tax_amount, gross_amount, payment_plan_type, payment_schedule, revision_no)
  values (v_teklif, '${AKADEMIK}', v_firsat, replace(p_no, 'SZL', 'TKL'), p_no || ' teklifi', p_brut, p_para, 'accepted', md5(p_no || 'tk'),
    '${AKADEMIK_YONETICI}', p_imza - interval '8 days', p_imza, 1,
    case when p_net = p_brut then 'excluded' else 'included' end, case when p_net = p_brut then 0 else 20 end, p_net, p_brut - p_net, p_brut, 'cash', '[]'::jsonb, 0);
  insert into public.crm_contracts (id, organization_id, opportunity_id, proposal_id, contract_no, title, scope, amount, currency, status,
    access_token_hash, created_by, created_at, updated_at, view_count, payment_plan_type, payment_plan, payment_schedule, due_date, signed_name, signed_at, sent_at, party_id)
  values (v_sozlesme, '${AKADEMIK}', v_firsat, v_teklif, p_no, p_no || ' hizmet sözleşmesi', 'Prim kabulü örnek kapsamı.', p_brut, p_para, 'signed',
    md5(p_no || 'sz'), '${AKADEMIK_YONETICI}', p_imza - interval '3 days', p_imza, 1, 'cash', 'Peşin', '[]'::jsonb, (p_imza + interval '30 days')::date,
    (select name from public.account_parties where id = p_party), p_imza, p_imza - interval '2 days', p_party);
  return v_sozlesme;
end $f$;

/* İş + atama geçmişi (tetikleyicinin "şimdi" kaydı yerine senaryonun tarihleri). */
create or replace function pg_temp.prim_is(p_id uuid, p_baslik text, p_sozlesme uuid, p_durum text, p_atamalar uuid[], p_gunler timestamptz[])
returns void language plpgsql as $f$
declare i int; n int := coalesce(array_length(p_atamalar, 1), 0);
begin
  insert into public.operation_workflows (id, organization_id, title, customer_name, status, priority, start_date, due_date,
    assigned_employee_id, created_by, waiting_party, contract_id, created_at, updated_at)
  values (p_id, '${AKADEMIK}', p_baslik, 'Prim kabulü', p_durum, 'normal', p_gunler[1]::date, (p_gunler[1] + interval '20 days')::date,
    case when n > 0 then p_atamalar[n] else null end, '${AKADEMIK_YONETICI}', 'us', p_sozlesme, p_gunler[1], now());
  delete from public.operasyon_atama_gecmisi where workflow_id = p_id;
  for i in 1 .. n loop
    insert into public.operasyon_atama_gecmisi (organization_id, workflow_id, employee_id, basladi, bitti)
    values ('${AKADEMIK}', p_id, p_atamalar[i], p_gunler[i], case when i < n then p_gunler[i + 1] else null end);
  end loop;
  if p_sozlesme is not null then update public.crm_contracts set workflow_id = p_id where id = p_sozlesme; end if;
end $f$;

do $primtohum$
declare
  ay timestamptz := (date_trunc('month', now() at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul') + interval '10 hours';
  kerem uuid := 'abab7e00-0000-4000-8000-000000000001'; tuna uuid := 'abab7e00-0000-4000-8000-000000000002';
  aylin uuid := 'abab7e00-0000-4000-8000-000000000003'; bora uuid := 'abab7e00-0000-4000-8000-000000000004';
  eski uuid := 'abab8a00-0000-4000-8000-000000000003'; yeni uuid := 'abab7a00-0000-4000-8000-000000000001';
  s1 uuid; s2 uuid; s3 uuid; s4 uuid; s6 uuid; s7 uuid; j1 uuid; j2 uuid; j3 uuid; j4 uuid; j5 uuid; j7 uuid; j8 uuid; j9 uuid; tahsilat uuid := gen_random_uuid();
  opr uuid := 'abab7d00-0000-4000-8000-000000000001'; k_yuzde uuid := 'abab7c00-0000-4000-8000-000000000003';
begin
  /* Operasyon sözleşmeleri (İŞ-P1'inki Aylin'in; diğerleri Bora'nın — aynı sözleşmeden satış + operasyon primi). */
  j1 := pg_temp.prim_sozlesme('SZL-P11', aylin, eski, 2000000, 2000000, 'TRY', ay);
  j2 := pg_temp.prim_sozlesme('SZL-P12', bora, eski, 3000000, 3000000, 'TRY', ay);
  j3 := pg_temp.prim_sozlesme('SZL-P13', bora, eski, 5000000, 5000000, 'TRY', ay);
  j4 := pg_temp.prim_sozlesme('SZL-P14', bora, eski, 4000000, 4000000, 'TRY', ay);
  j5 := pg_temp.prim_sozlesme('SZL-P15', bora, eski, 1000000, 1000000, 'TRY', ay);
  j7 := pg_temp.prim_sozlesme('SZL-P17', bora, eski, 100000, 100000, 'USD', ay);
  perform pg_temp.prim_is('abab7b00-0000-4000-8000-000000000001', 'Kurulum · İŞ-P1', j1, 'in_progress', array[kerem], array[ay + interval '1 day']);
  perform pg_temp.prim_is('abab7b00-0000-4000-8000-000000000002', 'Kurulum · İŞ-P2', j2, 'in_progress', array[kerem], array[ay + interval '2 days']);
  perform pg_temp.prim_is('abab7b00-0000-4000-8000-000000000003', 'Kurulum · İŞ-P3', j3, 'completed', array[kerem], array[ay + interval '3 days']);
  perform pg_temp.prim_is('abab7b00-0000-4000-8000-000000000004', 'Bakım · İŞ-P4 (yeniden atandı)', j4, 'in_progress', array[kerem, tuna], array[ay + interval '1 day', ay + interval '5 days']);
  perform pg_temp.prim_is('abab7b00-0000-4000-8000-000000000005', 'Bakım · İŞ-P5 (iptal)', j5, 'cancelled', array[tuna], array[ay + interval '2 days']);
  perform pg_temp.prim_is('abab7b00-0000-4000-8000-000000000006', 'Keşif · İŞ-P6 (sözleşmesiz)', null, 'planned', array[tuna], array[ay + interval '4 days']);
  perform pg_temp.prim_is('abab7b00-0000-4000-8000-000000000007', 'Yurt dışı kurulum · İŞ-P7 (USD)', j7, 'in_progress', array[tuna], array[ay + interval '6 days']);

  /* Satış sözleşmeleri. */
  s1 := pg_temp.prim_sozlesme('SZL-P01', aylin, yeni, 12000000, 10000000, 'TRY', ay + interval '2 days');
  s2 := pg_temp.prim_sozlesme('SZL-P02', aylin, eski, 6000000, 6000000, 'TRY', ay + interval '6 days');
  s3 := pg_temp.prim_sozlesme('SZL-P03', bora, eski, 15000000, 15000000, 'TRY', ay + interval '3 days');
  s4 := pg_temp.prim_sozlesme('SZL-P04', null, eski, 2500000, 2500000, 'TRY', ay + interval '4 days');
  /* Geçen ay imzalanmış Aylin sözleşmesi (11.12.2026): İK kabulü talebi arayüzden Bora'ya devredip geçen ayın
     Personel Performansı raporunda ve prim hesabında satışın Aylin'de kaldığını, sonra geri alıyor. */
  perform pg_temp.prim_sozlesme('SZL-P05', aylin, eski, 4000000, 4000000, 'TRY', ay - interval '1 month' + interval '5 days');
  /*
    MIGRATION ÖNCESİ İMZALANMIŞ, SONRADAN DEVREDİLMİŞ İKİ SÖZLEŞME (11.12.2026). İkisi de geçen ay Aylin'in
    imzası, talep sonra Bora'ya geçti; migration 20261210203332'nin eski kayıtları bulacağı hâl kuruluyor
    (temsilci boş, kapsam migration anında başlıyor) ve aynı geri doldurma işlevi çağrılıyor:
      • SZL-P06 ₺30.000 — atama geçmişi YOK (yalnız "başlangıç" satırı, şimdiden) → kimseye yazılmaz,
        "İmza anındaki temsilci doğrulanamadı" (rapor şeridi, Excel, prim doğrulama formu).
      • SZL-P07 ₺50.000 — güvenilir geçmiş imza anını KAPSIYOR (Aylin imzadan önce, Bora sonra) → Aylin.
        Canlıda migration anında böyle bir sözleşme olamaz (geçmiş tablosu o anda kuruluyor); burada
        kuralın iki dalını da ekranda sınamak için geçmiş elle yazılıyor.
  */
  s6 := pg_temp.prim_sozlesme('SZL-P06', aylin, eski, 3000000, 3000000, 'TRY', ay - interval '1 month' + interval '8 days');
  s7 := pg_temp.prim_sozlesme('SZL-P07', aylin, eski, 5000000, 5000000, 'TRY', ay - interval '1 month' + interval '9 days');
  update public.crm_contracts set imza_temsilcisi_id = null where id in (s6, s7);
  update public.crm_opportunities set assigned_employee_id = bora
    where id in (select opportunity_id from public.crm_contracts where id in (s6, s7));
  delete from public.crm_talep_atama_gecmisi
    where opportunity_id in (select opportunity_id from public.crm_contracts where id in (s6, s7));
  insert into public.crm_talep_atama_gecmisi (organization_id, opportunity_id, employee_id, basladi, kaynak)
    select '${AKADEMIK}', opportunity_id, bora, now(), 'baslangic' from public.crm_contracts where id = s6;
  insert into public.crm_talep_atama_gecmisi (organization_id, opportunity_id, employee_id, basladi, bitti)
    select '${AKADEMIK}'::uuid, c.opportunity_id, aylin, c.signed_at - interval '10 days', c.signed_at + interval '5 days' from public.crm_contracts c where c.id = s7
    union all
    select '${AKADEMIK}'::uuid, c.opportunity_id, bora, c.signed_at + interval '5 days', null::timestamptz from public.crm_contracts c where c.id = s7;
  perform private.imza_temsilcilerini_gecmisten_yaz();

  /*
    OPERASYON ATAMASI GEÇMİŞTEN (11.12.2026, migration 20261210203332).
      • İŞ-P8 ₺20.000: iki ay önce ATANMADAN açıldı, geçen ay Kerem'e atandı, bu ay Tuna'ya devredildi ve
        Tuna tamamladı. Atama %5'i (₺1.000) GEÇEN AY Kerem'e; "Tamamlanan iş ₺500" BU AY Tuna'ya; açıldığı
        ayda prim yok. Eskiden atama günü işin açıldığı gün, kişi bugünkü sorumluydu (Tuna, iki ay önce).
      • İŞ-P9 ₺10.000: kayıt başlangıcından önce açılmış (geçen ay), geçmişinde yalnız "başlangıç" satırı
        var → "Atama bilgisi doğrulanamadı", hesap dışında; Prim Hesaplama → Doğrula ile kişi + tarih +
        dayanak girilince kendi ayına düşer.
  */
  j8 := pg_temp.prim_sozlesme('SZL-P18', bora, eski, 2000000, 2000000, 'TRY', ay - interval '2 months' + interval '2 days');
  perform pg_temp.prim_is('abab7b00-0000-4000-8000-000000000008', 'Kurulum · İŞ-P8 (üç ay)', j8, 'completed',
    array[null, kerem, tuna]::uuid[], array[ay - interval '2 months' + interval '3 days', ay - interval '1 month' + interval '4 days', ay + interval '2 days']);
  update public.operation_workflows set delivered_at = ay + interval '4 days' where id = 'abab7b00-0000-4000-8000-000000000008';
  j9 := pg_temp.prim_sozlesme('SZL-P19', bora, eski, 1000000, 1000000, 'TRY', ay - interval '1 month' + interval '1 day');
  perform pg_temp.prim_is('abab7b00-0000-4000-8000-000000000009', 'Bakım · İŞ-P9 (eski, ataması bilinmiyor)', j9, 'in_progress',
    array[tuna], array[ay - interval '1 month' + interval '2 days']);
  delete from public.operasyon_atama_gecmisi where workflow_id = 'abab7b00-0000-4000-8000-000000000009';
  insert into public.operasyon_atama_gecmisi (organization_id, workflow_id, employee_id, basladi, kaynak)
  values ('${AKADEMIK}', 'abab7b00-0000-4000-8000-000000000009', tuna, now() - interval '1 hour', 'baslangic');

  /* İmzadan sonra temsilci değişti: prim imza anındaki temsilcide (Aylin) kalmalı. */
  update public.crm_opportunities set assigned_employee_id = bora where id = (select opportunity_id from public.crm_contracts where id = s1);

  /* Kısmi tahsilat ve ona bağlı iade. */
  insert into public.account_entries (id, organization_id, party_id, entry_type, source_type, amount, currency, description, reference_no,
    transaction_date, created_by, contract_id, odeme_yontemi, created_at)
  values (tahsilat, '${AKADEMIK}', yeni, 'credit', 'payment', 5000000, 'TRY', 'SZL-P01 kısmi tahsilat', 'TAH:P01-1', (ay + interval '4 days')::date,
    '${AKADEMIK_YONETICI}', s1, 'havale_eft', ay + interval '4 days');
  insert into public.account_entries (organization_id, party_id, entry_type, source_type, amount, currency, description, reference_no,
    transaction_date, created_by, contract_id, iade_kaynak_id, created_at)
  values ('${AKADEMIK}', yeni, 'debit', 'adjustment', 1000000, 'TRY', 'SZL-P01 kısmi iade', 'IADE:P01-1', (ay + interval '7 days')::date,
    '${AKADEMIK_YONETICI}', s1, tahsilat, ay + interval '7 days');

  insert into public.hr_personel_hedefleri (organization_id, employee_id, donem, tutar, olusturan)
  values ('${AKADEMIK}', aylin, date_trunc('month', now() at time zone 'Europe/Istanbul')::date, 15000000, '${AKADEMIK_YONETICI}')
  on conflict do nothing;

  insert into public.hr_prim_kurallari (id, organization_id, ad, ekip, tur, olay, kapsam_personel, kapsam_departman, gecerli_bas, matrah,
    oran, sabit_tutar, para_birimi, kademeler, kademe_yontemi, hedef_esigi, birlikte_kurallar, oncelik, aciklama, olusturan) values
  ('abab7c00-0000-4000-8000-000000000001', '${AKADEMIK}', 'Operasyon asıl sorumlu %5', 'operasyon', 'atama_yuzde', 'atama', '{}', array[opr], '2026-01-01', 'kdv_dahil',
    5, null, 'TRY', '[]', null, 100, '{}', 10, 'Varsayılan operasyon kuralı', '${AKADEMIK_YONETICI}'),
  ('abab7c00-0000-4000-8000-000000000002', '${AKADEMIK}', 'Satış tahsilat %2', 'satis', 'tahsilat_yuzde', 'tahsilat', array[aylin, bora], '{}', '2026-01-01', 'kdv_dahil',
    2, null, 'TRY', '[]', null, 100, '{}', 20, null, '${AKADEMIK_YONETICI}'),
  (k_yuzde, '${AKADEMIK}', 'İmzalı sözleşme %3', 'satis', 'sozlesme_yuzde', 'imza', array[aylin, bora], '{}', '2026-01-01', 'kdv_dahil',
    3, null, 'TRY', '[]', null, 100, array['abab7c00-0000-4000-8000-000000000005']::uuid[], 30, null, '${AKADEMIK_YONETICI}'),
  ('abab7c00-0000-4000-8000-000000000004', '${AKADEMIK}', 'Bora kademeli satış', 'satis', 'satis_kademeli', 'imza', array[bora], '{}', '2026-01-01', 'kdv_dahil',
    null, null, 'TRY', '[{"esik":0,"oran":1},{"esik":10000000,"oran":2}]', 'asan_kisim', 100, '{}', 25, 'Eşiği aşan kısma', '${AKADEMIK_YONETICI}'),
  ('abab7c00-0000-4000-8000-000000000005', '${AKADEMIK}', 'Yeni müşteri primi', 'satis', 'yeni_musteri', 'imza', array[aylin, bora], '{}', '2026-01-01', 'kdv_dahil',
    null, 100000, 'TRY', '[]', null, 100, array[k_yuzde]::uuid[], 40, 'İlk imzalı sözleşme', '${AKADEMIK_YONETICI}'),
  ('abab7c00-0000-4000-8000-000000000006', '${AKADEMIK}', 'Aylık satış hedefi primi', 'satis', 'satis_hedef', 'donem', array[aylin], '{}', '2026-01-01', 'kdv_dahil',
    null, 250000, 'TRY', '[]', null, 100, '{}', 50, null, '${AKADEMIK_YONETICI}'),
  ('abab7c00-0000-4000-8000-000000000007', '${AKADEMIK}', 'Tamamlanan iş primi', 'operasyon', 'tamamlanan_is', 'tamamlanma', '{}', array[opr], '2026-01-01', 'kdv_dahil',
    null, 50000, 'TRY', '[]', null, 100, '{}', 60, 'Teslim anındaki asıl sorumluya', '${AKADEMIK_YONETICI}')
  on conflict (id) do nothing;
end
$primtohum$;
`;

/*
  ONAYLI VE ESKİ KRİTER SETİ (17.12.2026, performans turu 4). Varsayılan
  tohumdaki bütün setler taslak; Kriter setleri sekmesinin onaylı ve eski
  satırlarına ait "Yeni sürüm oluştur" çekmecesi önizlemede hiç
  görünmüyordu, yükü de ölçülemiyordu. Bayrakla (ARVOOS_ONIZLEME_KRITER_ONAYLI=1)
  Sağlık Bilimleri Mart 2026 için iki sürüm eklenir: sürüm 1 geri çekilmiş
  (eski), sürüm 2 onaylı. Kurallar Tablo 10 PDF test setinin (…012)
  kopyası. Onay ve geri çekme tetikleyicileri UPDATE'te çalıştığı için
  satırlar bu durumlarla EKLENİYOR (onaylı/geri çekilmiş satır kaynak adı,
  https adresi, tarihi ve dönem belgesi ister: _dogrulama_check, _dogrulanmis_belge_check); uzman onayının kendisi burada
  sınanmıyor (kriter-kabul onu arayüzden yapıyor). Adayların dönemi Mart
  2026 değil: ön puanlar değişmez.
*/
const KRITER_ONAYLI_TOHUMU = `
insert into public.docentlik_kriter_setleri
  (id, organization_id, temel_alan, donem, surum, ad, kurallar, durum, tur, tablo_no, donem_durumu,
   kaynak_adi, kaynak_url, kaynak_tarihi, donem_belgesi_url,
   dogrulayan_user_id, dogrulayan_ad, dogrulama_at, created_by, created_at, updated_at)
select v.id::uuid, s.organization_id, s.temel_alan, '2026-03', v.surum, v.ad, s.kurallar, v.durum, 'resmi', s.tablo_no, 'dogrulandi',
       'ÜAK Tablo 10 · Sağlık Bilimleri', coalesce(s.donem_belgesi_url, 'https://www.uak.gov.tr/'), (now() - (v.gun + 2) * interval '1 day')::date,
       coalesce(s.donem_belgesi_url, 'https://www.uak.gov.tr/'),
       '${AKADEMIK_SEF}', 'Selin Aydın', now() - v.gun * interval '1 day', '${AKADEMIK_YONETICI}', now() - (v.gun + 1) * interval '1 day', now() - v.gun * interval '1 day'
from public.docentlik_kriter_setleri s
cross join (values
  ('abab7200-0000-4000-8000-000000000021', 1, 'Sağlık Bilimleri · ÜAK Tablo 10 (Mart 2026, sürüm 1)', 'geri_cekildi', 40),
  ('abab7200-0000-4000-8000-000000000022', 2, 'Sağlık Bilimleri · ÜAK Tablo 10 (Mart 2026, sürüm 2)', 'dogrulandi', 20)
) as v(id, surum, ad, durum, gun)
where s.id = 'abab7200-0000-4000-8000-000000000012'
on conflict (id) do nothing;`;
