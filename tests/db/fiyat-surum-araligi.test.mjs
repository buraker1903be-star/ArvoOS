/*
  FİYAT YÖNETİMİNDE İKİ UYGULAMA SÜRÜMÜ (28.11.2026; aralık yarısı
  01.12.2026'da kaldırıldı).

  Çok para birimi geçişi iki migration'a bölünmüştü ve bu dosya
  canlıdaki ARALIĞI ölçüyordu: 20261128114027 uygulanmış,
  20261128122145 henüz uygulanmamışken (birincil anahtar hâlâ `kod`)
  uygulamanın yeni sürümü ne yapıyor. Ölçümün iki sonucu kodu
  değiştirdi ve ikisi aşağıda hâlâ sabitleniyor:

   1. Yeni sürüm `upsert` KULLANAMIYOR. `on conflict (kod)` bileşik
      şemada, `on conflict (kod, para_birimi)` eklemeli şemada
      "no unique or exclusion constraint" ile düşüyor — hangi hedefi
      yazarsak uygulamayı tek bir şemaya çivilemiş oluyoruz. Yeni sürüm
      bu yüzden ÖNCE GÜNCELLE, YOKSA EKLE yapıyor.
   2. Kapsam imzasını uygulama HESAPLAMIYOR, veritabanından okuyor.
      Eskiden iki yerde yaşıyordu: aralıkta işlev "kod:tutar", uygulama
      "kod:birim:tutar" üretiyor, imza hiç tutmuyor ve YAYIM HİÇ
      ÇALIŞMIYORDU.

  ARALIK YARISI ARTIK ÖLÇÜLEMİYOR. "Eklemeli şema" listeden kesilen
  migration'larla kuruluyordu (SEMA + 20261128122145'ten öncekiler);
  01.12.2026'da döküm yenilendi, 122145 artık DÖKÜMÜN İÇİNDE ve
  migration bekleyenler listesinden çıktı. Dökümün üstünde o şemayı
  kurmanın yolu yok — migration'ı geri almak gerekirdi. Yarım kalan
  ölçüm sessizce yeşil kalan bir teste dönmesin diye kaldırıldı; aynı
  gün aynı sebeple tests/db/para-birimi-gecis-sirasi.test.mjs ve
  tests/db/yayin-sirasi-provasi.test.mjs de kaldırıldı (ikisi tümüyle
  aralık ölçümüydü). Ölçümün sonuçları docs/para-birimi-gecis-plani.md
  içinde tablolarıyla duruyor; aralık canlıda 28.11.2026'da kapandı.

  ESKİ SÜRÜM (main @ 5ef77c8e) son şemada da koşuyor, çünkü geri dönüş
  kararı buna bağlı: bileşik şemada yazma yolu ÇALIŞMIYOR, yani "eski
  sürüme dön" bir seçenek değil.
*/
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUCU = "00000000-0000-4000-8000-00000000f001";
const ARVO = "00000000-0000-4000-8000-00000000f0a1";
const KOD = "arvolab-arastirmaci";

let bilesik;

/** Kurucu bağlamı + tek bir TRY satırı. */
async function kur(db) {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id,email) values ('${KURUCU}','kurucu@arvo-os.com') on conflict (id) do nothing;
    insert into public.plans (code,name,description) values ('starter','Başlangıç','') on conflict (code) do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${ARVO}','ArvoOS','arvo-os','active','starter') on conflict (id) do nothing;
    insert into public.organization_memberships (organization_id,user_id,role,is_active) values
      ('${ARVO}','${KURUCU}','owner',true) on conflict do nothing;
  `);
}

/** Yalnızca TRY satırı, yayında; bekleyen başka taslak yok. */
async function tekSatir(db) {
  await rol(db, "postgres");
  await db.exec(`
    update public.platform_fiyat_listesi set taslak_bekliyor = false where taslak_bekliyor;
    delete from public.platform_fiyat_listesi where kod = '${KOD}';
    insert into public.platform_fiyat_listesi (kod, para_birimi, tur, aylik_kurus, taslak_kurus, taslak_bekliyor, yayimlandi_at, updated_at)
    values ('${KOD}', 'TRY', 'plan', 499000, 499000, false, now(), now());
  `);
}

/* ---------- YENİ SÜRÜMÜN SQL'İ (bu daldaki actions.ts) ---------- */

/** Taslak kaydetme: ÖNCE GÜNCELLE, YOKSA EKLE (upsert değil). */
async function yeniTaslakKaydet(db, birim, kurus) {
  const g = await db.query(
    `update public.platform_fiyat_listesi
        set taslak_kurus = $3, taslak_bekliyor = true, updated_at = now()
      where kod = $1 and para_birimi = $2
      returning kod`,
    [KOD, birim, kurus]);
  if (g.rows.length) return "guncelledi";
  await db.query(
    `insert into public.platform_fiyat_listesi (kod, para_birimi, tur, taslak_kurus, taslak_bekliyor, updated_at)
     values ($1, $2, 'plan', $3, true, now())`,
    [KOD, birim, kurus]);
  return "ekledi";
}

/** Yayım: imza VERİTABANINDAN okunuyor, sonra aynı metin geri gidiyor. */
async function yeniYayimla(db) {
  const imza = (await db.query("select public.platform_fiyat_kapsam_imzasi() as i")).rows[0].i;
  const n = (await db.query("select public.platform_fiyatlari_yayimla($1) as n", [imza])).rows[0].n;
  return { imza, n: Number(n) };
}

before(async () => {
  bilesik = await veritabani();
  await kur(bilesik);
});

/* ================= BİLEŞİK ŞEMA (canlının şeması) ================= */

test("BİLEŞİK ŞEMA · YENİ SÜRÜM: aynı taslak yolu iki birimde çalışıyor", async () =>
  islem(bilesik, async () => {
    await tekSatir(bilesik);
    assert.equal(await yeniTaslakKaydet(bilesik, "TRY", 549000), "guncelledi");
    assert.equal(await yeniTaslakKaydet(bilesik, "USD", 11900), "ekledi", "USD satırı burada açılıyor");
    const s = await bilesik.query(
      `select para_birimi, taslak_kurus from public.platform_fiyat_listesi
        where kod = $1 order by para_birimi`, [KOD]);
    assert.deepEqual(s.rows.map((r) => [r.para_birimi, Number(r.taslak_kurus)]), [["TRY", 549000], ["USD", 11900]]);
  }));

test("BİLEŞİK ŞEMA · YENİ SÜRÜM: yayım ÇALIŞIYOR (imza yine veritabanından)", async () =>
  islem(bilesik, async () => {
    await tekSatir(bilesik);
    await yeniTaslakKaydet(bilesik, "TRY", 549000);
    await yeniTaslakKaydet(bilesik, "USD", 11900);
    await rol(bilesik, "authenticated", KURUCU);
    const { imza, n } = await yeniYayimla(bilesik);
    assert.equal(imza, `${KOD}:TRY:549000|${KOD}:USD:11900`, "son şemada biçim kod:birim:tutar");
    assert.equal(n, 2);
    /* AYNI uygulama kodu, iki şema, iki farklı imza biçimi, iki
       çalışan yayım: biçim sorusu uygulamadan tamamen çıktı. */
  }));

test("BİLEŞİK ŞEMA · ESKİ SÜRÜM: yazma yolu DÜŞÜYOR — geri dönüş bir seçenek değil", async () =>
  islem(bilesik, async () => {
    await tekSatir(bilesik);
    await rol(bilesik, "postgres");
    /*
      Bu yüzden "USD satırları yayından kaldırılırsa eski sürüme dönmek
      güvenli" DEĞİL: `on conflict (kod)` satırların İÇERİĞİNE değil
      ANAHTARA bakıyor, USD satırı hiç olmasa bile düşüyor.
    */
    await reddedilir(
      bilesik,
      `insert into public.platform_fiyat_listesi (kod, tur, taslak_kurus, taslak_bekliyor, updated_at)
       values ($1, 'plan', 549000, true, now())
       on conflict (kod) do update set taslak_kurus = excluded.taslak_kurus`,
      [KOD],
      /no unique or exclusion constraint/i,
    );
  }));

test("BİLEŞİK ŞEMA · ESKİ SÜRÜM: tek satır varken bile upsert düşüyor (USD yok)", async () =>
  islem(bilesik, async () => {
    await tekSatir(bilesik);
    await rol(bilesik, "postgres");
    const sayi = (await bilesik.query(
      "select count(*)::int as n from public.platform_fiyat_listesi where para_birimi = 'USD'")).rows[0].n;
    assert.equal(Number(sayi), 0, "veritabanında hiç USD satırı yok");
    await reddedilir(
      bilesik,
      `insert into public.platform_fiyat_listesi (kod, tur, taslak_kurus, taslak_bekliyor, updated_at)
       values ($1, 'plan', 549000, true, now())
       on conflict (kod) do update set taslak_kurus = excluded.taslak_kurus`,
      [KOD],
      /no unique or exclusion constraint/i,
    );
  }));
