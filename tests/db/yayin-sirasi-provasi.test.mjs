/*
  YAYIN SIRASI PROVASI (28.11.2026).

  Geçiş on migration'a yayıldı ve canlıya ELLE, SQL Editor'den
  uygulanıyor. Her adımın ARASINDA bir ara durum var: uygulamanın hangi
  sürümü o ara durumda çalışıyor, USD hangi adımda açılabiliyor? Soru
  yoruma bırakılmayacak kadar pahalı (29.10.2026'da bir migration dört
  gün uygulanmadan kaldı), bu yüzden ölçülüyor.

  Her adımda şemayı sıfırdan kurup altı yolu deniyoruz:

    eskiYazma    main @ 5ef77c8e'in taslak yazması: on conflict (kod)
    yeniYazma    bu daldaki yol: önce güncelle, yoksa ekle
    usdSatiri    aynı kodun ikinci (USD) satırı açılabiliyor mu
    yeniYayim    imza veritabanından okunup geri gönderiliyor
    beklenti     ödeme isteğine beklenen tutar yazılabiliyor mu
    birimKapisi  ödeme onayında para birimi denetimi var mı

  Çıktı PR'daki tabloyu BESLEYEN ölçüm: tablo elle yazılmıyor, bu
  testin yazdırdığı satırlardan geliyor.
*/
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { BEKLEYEN_MIGRATIONLAR, SEMA, veritabani } from "./ortam.mjs";

/* Geçişin on dosyası, uygulama sırasıyla. govde-tamam: adımlar
   bilerek birikimli uygulanıyor; ölçülen şey tam olarak "bu dosyaya
   kadar uygulanmışken ne oluyor". */
const ADIMLAR = [
  ["S0 · geçiş öncesi", null],
  ["S1 · 20261128114027 fiyat listesi para birimi", "20261128114027_fiyat_listesi_para_birimi.sql"],
  ["S2 · 20261128120350 lisans birimi + USD anahtarı", "20261128120350_lisans_para_birimi_ve_usd_anahtari.sql"],
  ["S3 · 20261128122145 bileşik anahtar", "20261128122145_fiyat_para_birimi_anahtari.sql"],
  ["S4 · 20261128122230 ödeme birimi denetimi", "20261128122230_odeme_para_birimi_dogrulamasi.sql"],
  ["S5 · 20261128133418 ISO kısıtları", "20261128133418_para_birimi_iso_kisitlari.sql"],
  ["S6 · 20261128140008 tahsilat kırılımı", "20261128140008_tahsilat_ozeti_birim_kirilimi.sql"],
  ["S7 · 20261128150343 beklenen tutar", "20261128150343_odeme_istegi_beklenen_tutar.sql"],
  /* Prova KASIM PARA BİRİMİ geçişini canlandırıyor: bu adım
     arvo_activate_product_period'u o günkü gövdesiyle yeniden yazıyor ve
     ölçülen şey tam olarak "bu dosyaya kadar uygulanmışken ne oluyor".
     İşlevin bugünkü gövdesi (20261129195631, ürün kataloğu kısıtı)
     provanın konusu değil; onu da uygulamak adımların anlamını bozardı.
     Kataloğun kendi senaryoları tests/db/urun-katalogu.test.mjs'te. */
  ["S8 · 20261128151822 ilk satın alma serbest", "20261128151822_ilk_satin_almada_birim_serbest.sql"], // govde-tamam: prova o günkü gövdeyi ölçüyor (üstteki not)
  ["S9 · 20261128153345 kiracı güncelleme", "20261128153345_odeme_istegi_kiraci_guncelleme.sql"],
  ["S10 · 20261128164703 aylık tahsilat kırılımı", "20261128164703_tahsilat_aylik_birim_kirilimi.sql"],
];
const GECIS = ADIMLAR.slice(1).map(([, ad]) => ad);
const TABAN = BEKLEYEN_MIGRATIONLAR.filter((ad) => !GECIS.includes(ad));

const KOD = "arvolab-arastirmaci";
const KURUCU = "00000000-0000-4000-8000-0000000da001";
const ARVO = "00000000-0000-4000-8000-0000000da0a1";
const MUSTERI = "00000000-0000-4000-8000-0000000da0a2";

/** Bir yolu dener: true = çalıştı, false = düştü. */
async function dener(db, calistir) {
  await db.exec("begin");
  try {
    await calistir();
    return true;
  } catch {
    return false;
  } finally {
    try { await db.exec("rollback"); } catch { /* bağlantı düştüyse önemsiz */ }
  }
}

async function durum(db) {
  await db.exec(`
    insert into auth.users (id,email) values ('${KURUCU}','kurucu@arvo-os.com') on conflict (id) do nothing;
    insert into public.plans (code,name,description) values ('starter','Başlangıç','') on conflict (code) do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${ARVO}','ArvoOS','arvo-os','active','starter'),
      ('${MUSTERI}','Müşteri','musteri-prova','active','starter') on conflict (id) do nothing;
    insert into public.organization_memberships (organization_id,user_id,role,is_active)
      values ('${ARVO}','${KURUCU}','owner',true) on conflict do nothing;
    delete from public.platform_fiyat_listesi where kod = '${KOD}';
    insert into public.platform_fiyat_listesi (kod, tur, aylik_kurus, taslak_kurus, taslak_bekliyor, yayimlandi_at, updated_at)
    values ('${KOD}', 'plan', 499000, 499000, false, now(), now());
  `);

  const eskiYazma = await dener(db, () => db.query(
    `insert into public.platform_fiyat_listesi (kod, tur, taslak_kurus, taslak_bekliyor, updated_at)
     values ($1, 'plan', 549000, true, now())
     on conflict (kod) do update set taslak_kurus = excluded.taslak_kurus`, [KOD]));

  const yeniYazma = await dener(db, async () => {
    const g = await db.query(
      `update public.platform_fiyat_listesi set taslak_kurus = 549000, taslak_bekliyor = true
        where kod = $1 returning kod`, [KOD]);
    if (!g.rows.length) throw new Error("satır yok");
  });

  const usdSatiri = await dener(db, () => db.query(
    `insert into public.platform_fiyat_listesi (kod, para_birimi, tur, aylik_kurus, taslak_bekliyor, updated_at)
     values ($1, 'USD', 'plan', 11900, false, now())`, [KOD]));

  const yeniYayim = await dener(db, async () => {
    await db.exec(`update public.platform_fiyat_listesi set taslak_bekliyor = false where taslak_bekliyor;
                   update public.platform_fiyat_listesi set taslak_kurus = 549000, taslak_bekliyor = true where kod = '${KOD}';`);
    await db.exec(`set role authenticated`);
    await db.query(`select set_config('request.jwt.claims', $1, true)`,
      [JSON.stringify({ sub: KURUCU, role: "authenticated" })]);
    const imza = (await db.query("select public.platform_fiyat_kapsam_imzasi() as i")).rows[0].i;
    const n = (await db.query("select public.platform_fiyatlari_yayimla($1) as n", [imza])).rows[0].n;
    await db.exec("reset role");
    if (Number(n) !== 1) throw new Error("yayım geçmedi");
  });

  const beklenti = await dener(db, () => db.query(
    `insert into public.organization_payment_requests
       (organization_id, product, plan_code, amount, currency, beklenen_tutar, beklenen_para_birimi,
        payment_method, status, submitted_by)
     values ($1, 'arvolab', 'enterprise', 11900, 'USD', 11900, 'USD', 'bank_transfer', 'awaiting_receipt', $2)`,
    [MUSTERI, KURUCU]));

  const birimKapisi = (await db.query(`
    select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and p.proname = 'para_birimi_coz'`)).rows[0].n > 0;

  return { eskiYazma, yeniYazma, usdSatiri, yeniYayim, beklenti, birimKapisi };
}

const sonuclar = [];

before(async () => {
  for (let i = 0; i < ADIMLAR.length; i += 1) {
    const [ad] = ADIMLAR[i];
    const liste = [...TABAN, ...GECIS.slice(0, i)];
    const db = await veritabani(SEMA, liste);
    sonuclar.push([ad, await durum(db)]);
  }
  /* Tablo PR'a elle yazılmıyor: ölçümden çıkıyor. */
  const isaret = (v) => (v ? "evet" : "hayır");
  console.log("\n| Adım | eski yazma | yeni yazma | USD satırı | yeni yayım | beklenti | birim kapısı |");
  console.log("| --- | --- | --- | --- | --- | --- | --- |");
  for (const [ad, d] of sonuclar) {
    console.log(`| ${ad} | ${isaret(d.eskiYazma)} | ${isaret(d.yeniYazma)} | ${isaret(d.usdSatiri)} | ${isaret(d.yeniYayim)} | ${isaret(d.beklenti)} | ${isaret(d.birimKapisi)} |`);
  }
  console.log("");
});

const adim = (kod) => sonuclar.find(([ad]) => ad.startsWith(kod))[1];

test("YENİ SÜRÜM HER ADIMDA YAZABİLİYOR: dağıtım penceresinde kör nokta yok", () => {
  for (const [ad, d] of sonuclar) assert.equal(d.yeniYazma, true, `${ad}: yeni sürüm yazamıyor`);
});

test("YENİ SÜRÜMÜN YAYIMI HER ADIMDA ÇALIŞIYOR (imza veritabanından)", () => {
  for (const [ad, d] of sonuclar) assert.equal(d.yeniYayim, true, `${ad}: yayım düştü`);
});

test("ESKİ SÜRÜM S3'E KADAR ÇALIŞIYOR, S3'TEN SONRA YAZAMIYOR", () => {
  for (const kod of ["S0", "S1", "S2"]) {
    assert.equal(adim(kod).eskiYazma, true, `${kod}: eski sürüm yazabilmeli`);
  }
  for (const kod of ["S3", "S4", "S5", "S6", "S7", "S8", "S9", "S10"]) {
    assert.equal(adim(kod).eskiYazma, false, `${kod}: eski sürümün yazması düşmeli (on conflict (kod))`);
  }
});

test("USD FİYATI ANCAK S3'TEN SONRA GİRİLEBİLİYOR", () => {
  for (const kod of ["S0", "S1", "S2"]) {
    assert.equal(adim(kod).usdSatiri, false, `${kod}: ikinci birim satırı açılmamalı`);
  }
  for (const kod of ["S3", "S10"]) {
    assert.equal(adim(kod).usdSatiri, true, `${kod}: USD satırı açılabilmeli`);
  }
});

test("ÖDEME BEKLENTİSİ ANCAK S7'DEN SONRA YAZILABİLİYOR", () => {
  for (const kod of ["S0", "S3", "S6"]) assert.equal(adim(kod).beklenti, false, `${kod}: beklenti sütunu olmamalı`);
  for (const kod of ["S7", "S8", "S9", "S10"]) assert.equal(adim(kod).beklenti, true, `${kod}: beklenti yazılabilmeli`);
});

test("ÖDEME BİRİMİ KAPISI S4'TE AÇILIYOR", () => {
  for (const kod of ["S0", "S1", "S2", "S3"]) assert.equal(adim(kod).birimKapisi, false, `${kod}: kapı olmamalı`);
  for (const kod of ["S4", "S10"]) assert.equal(adim(kod).birimKapisi, true, `${kod}: kapı olmalı`);
});
