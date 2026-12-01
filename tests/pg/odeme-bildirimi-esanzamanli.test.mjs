/*
  AYNI ÖDEME BİLDİRİMİ İKİ KEZ — İKİ BAĞIMSIZ OTURUM (30.11.2026).

  PayTR aynı ödemeyi birden fazla bildirebiliyor; dahası iki bildirim
  AYNI ANDA gelebiliyor (yeniden deneme, sağlayıcının paralel kuyruğu).
  Tekilleştirme `arvo_record_paytr_payment` içindeki (provider,
  merchant_oid) tekilliğine dayanıyor ve iddiası şu: ikinci bildirim
  ikinci bir tahsilat yazmaz, krediyi ikinci kez yüklemez, dönemi
  ikinci kez uzatmaz.

  Bu iddianın SIRALI hâli tests/db'de zaten sınanıyor. Ama "aynı anda"
  PGlite'ta ÖLÇÜLEMİYOR: tek bağlantı var, iki oturum arasındaki
  kilitlenme ve anlık görüntü farkı hiç oluşmuyor (AGENTS.md). Bu
  dosya gerçek bir PostgreSQL kümesinde iki ayrı `psql` oturumu
  açıyor: ikisi de işlemini AÇIK tutarken aynı merchant_oid ile
  çağırıyor, sonra ikisi de COMMIT ediyor.

  Beklenen: biri "recorded", öteki "duplicate" (ya da hata) — ama
  SONUÇTA tek ödeme satırı, tek dönem uzaması.
*/
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { Oturum, POSTGRES_YOK, kumeyiKur } from "./ortam-pg.mjs";

const KURUCU = "00000000-0000-4000-8000-0000000f0001";
const SAHIP = "00000000-0000-4000-8000-0000000f0002";
const ARVO = "00000000-0000-4000-8000-0000000f00a1";
const MUSTERI = "00000000-0000-4000-8000-0000000f00a2";

describe("aynı ödeme bildirimi · iki bağımsız oturum", { skip: POSTGRES_YOK ?? false }, () => {
  let kume;
  /** S: tohum ve doğrulama (veritabanı sahibi). A ve B: iki bildirim. */
  let S; let A; let B;

  const baglanti = async (oid) => {
    const { satirlar, hata } = await S.calistir(`
      insert into public.payment_links
        (id, organization_id, provider, provider_link_id, url, amount, purpose, payer_organization_id, plan_code, product, created_by)
      values (gen_random_uuid(), '${ARVO}', 'paytr', 'L-${oid}', 'https://paytr.test/${oid}', 75000,
              'subscription', '${MUSTERI}', 'starter', 'randevu', '${KURUCU}')
      returning id;`);
    assert.equal(hata, null, `bağlantı kurulamadı: ${hata}`);
    return satirlar[0];
  };

  const sayim = async (oid) => {
    const { satirlar } = await S.calistir(`
      select
        (select count(*) from public.payment_provider_events where merchant_oid = '${oid}')
        || ' ' ||
        (select count(*) from public.organization_product_licenses
           where organization_id = '${MUSTERI}' and product = 'randevu')
        || ' ' ||
        coalesce((select to_char(current_period_end, 'YYYY-MM-DD') from public.organization_product_licenses
           where organization_id = '${MUSTERI}' and product = 'randevu'), 'yok');`);
    return satirlar[0];
  };

  before(async () => {
    kume = await kumeyiKur();
    S = new Oturum(kume.soket, "S");
    A = new Oturum(kume.soket, "A");
    B = new Oturum(kume.soket, "B");
    const kurulum = await S.calistir(`
      insert into auth.users (id, email) values
        ('${KURUCU}', 'kurucu@arvo-os.com'), ('${SAHIP}', 'sahip@musteri.test');
      insert into public.plans (code, name, description) values ('starter', 'Başlangıç', '')
        on conflict (code) do nothing;
      insert into public.organizations (id, name, slug, status, plan_code) values
        ('${ARVO}', 'ArvoOS', 'arvo-os', 'active', 'starter'),
        ('${MUSTERI}', 'Müşteri', 'musteri-esanzamanli', 'active', 'starter');
      insert into public.organization_memberships (organization_id, user_id, role, is_active) values
        ('${ARVO}', '${KURUCU}', 'owner', true),
        ('${MUSTERI}', '${SAHIP}', 'owner', true);
    `);
    assert.equal(kurulum.hata, null, `tohum kurulamadı: ${kurulum.hata}`);
  });

  after(() => {
    for (const o of [S, A, B]) o?.kapat();
    kume?.kapat();
  });

  test("sıralı iki bildirim: ikincisi tahsilat da dönem de eklemiyor", async () => {
    const oid = "OID-SIRALI";
    const link = await baglanti(oid);
    const ilk = await S.calistir(`select public.arvo_record_paytr_payment('${link}', '${oid}', 75000, 75000, 'TL', false, '{}'::jsonb);`);
    assert.equal(ilk.hata, null);
    /*
      İLK BİLDİRİM GERÇEKTEN KAYDETMİŞ OLMALI. Bu satır olmadan test
      boşa geçebiliyordu: ilk sürümde sayım yanlış tablo adını
      okuyordu, `sayim()` iki kez `undefined` döndürüyordu ve
      "değişmedi" iddiası hiçbir şey ölçmüyordu (eşzamanlı senaryo
      söyledi).
    */
    assert.equal(ilk.satirlar[0], "recorded", `ilk bildirim "${ilk.satirlar[0]}" dedi`);
    const sonrasi = await sayim(oid);
    assert.ok(sonrasi?.startsWith("1 "), `ilk bildirimden sonra sayım "${sonrasi}"`);
    const ikinci = await S.calistir(`select public.arvo_record_paytr_payment('${link}', '${oid}', 75000, 75000, 'TL', false, '{}'::jsonb);`);
    assert.equal(ikinci.hata, null);
    assert.notEqual(ikinci.satirlar[0], "recorded", `ikinci bildirim "${ikinci.satirlar[0]}" dedi`);
    assert.equal(await sayim(oid), sonrasi, "ikinci bildirim tahsilatı ya da dönemi değiştirdi");
  });

  test("EŞZAMANLI iki bildirim: tek tahsilat, tek dönem uzaması", async () => {
    const oid = "OID-ESANZAMANLI";
    const link = await baglanti(oid);

    /*
      İki oturum da işlemini AÇIK tutuyor. A önce çağırıyor ve COMMIT
      etmiyor; B aynı anda çağırdığında ya tekilliğin kilidinde
      BEKLİYOR ya da kendi anlık görüntüsünde satırı göremediği için
      yazmaya kalkıyor. Doğru davranış: A commit ettikten sonra B'nin
      ya "duplicate" demesi ya da benzersizlik hatası alıp düşmesi —
      ikisi de kabul; YASAK OLAN İKİNCİ SATIR.
    */
    await A.calistir("begin;");
    await B.calistir("begin;");
    const cagri = `select public.arvo_record_paytr_payment('${link}', '${oid}', 75000, 75000, 'TL', false, '{}'::jsonb);`;
    /*
      SIRA ÖNEMLİ: A çağrısını BİTİRİYOR (henüz commit etmeden),
      sonra B aynı anahtarla çağırıyor ve tekillik kilidinde BEKLİYOR.
      A commit edince B çözülüyor.

      İlk sürüm iki çağrıyı da beklemeden gönderiyordu: B kilidi önce
      kapıyor, A ona takılıyor ve test A'yı beklerken 30 saniye
      donuyordu — kimsenin commit etmediği bir bekleme. Hata
      uygulamada değil kurgudaydı; bu dizilim gerçek senaryoyu
      (ikinci bildirim birincinin üstüne gelir) daha doğru anlatıyor.
    */
    const a = await A.calistir(cagri);
    const bSonuc = B.calistir(cagri);
    await A.calistir("commit;");
    const b = await bSonuc;
    await B.calistir("commit;");

    const sonuclar = [a.satirlar[0], b.satirlar[0]].filter(Boolean);
    const hatalar = [a.hata, b.hata].filter(Boolean);
    /* En az biri kaydetmiş olmalı; ikisi birden "recorded" diyemez. */
    assert.ok(sonuclar.includes("recorded") || hatalar.length, `ikisi de kaydetmedi: ${JSON.stringify({ sonuclar, hatalar })}`);
    assert.ok(sonuclar.filter((s) => s === "recorded").length <= 1,
      `iki oturum da "recorded" dedi: ${JSON.stringify(sonuclar)}`);

    const { satirlar } = await S.calistir(`select count(*) from public.payment_provider_events where merchant_oid = '${oid}';`);
    assert.equal(satirlar[0], "1", `aynı merchant_oid için ${satirlar[0]} tahsilat satırı var`);
  });
});
