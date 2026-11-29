/*
  ÇOK PARA BİRİMLİ YAYIM — İKİ BAĞIMSIZ OTURUM (28.11.2026).

  `fiyat-yayim-esanzamanli.test.mjs` kapsam kilidini tek para birimiyle
  sınıyor. Bileşik anahtarla (20261128122145) yeni bir soru çıktı: aynı
  planın TRY ve USD satırı AYRI iki karardır. Bir kurucu TRY zammını
  önizlerken başka bir sekme ya da başka bir kurucu aynı planın USD
  taslağını açarsa, eski onay USD'yi de yayımlamamalı — ve tersi.

  PGlite burada hiçbir şey ölçemiyor: tek bağlantılı olduğu için
  "iki oturum" diye yazılan test aslında tek oturumda koşar ve YEŞİL
  kalır (AGENTS.md). Bu dosya gerçek bir PostgreSQL kümesinde, her
  oturum kendi `psql` süreci olarak koşuyor.

  Sınanan dört şey:
   1. TRY onayı alınmışken araya giren USD taslağı yayımı düşürüyor;
      HİÇBİR satır yayımlanmıyor.
   2. B'nin HENÜZ COMMIT ETMEDİĞİ USD taslağı A'nın TRY yayımını ne
      bekletiyor ne bozuyor. (İlk beklenti "bekler"di; ölçüm düzeltti —
      kilidin yüklemi A'nın anlık görüntüsünde değerlendiriliyor.
      Gerekçe testin içinde.)
   3. Yazma onaylanan (kod, BİRİM, tutar) üçlüleriyle sınırlı: yalnızca
      USD onaylanmışsa TRY taslağı taslakta kalıyor.
   4. Aynı tutar farklı birim = farklı karar: TRY onayıyla USD
      yayımlanamıyor.
*/
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { Oturum, POSTGRES_YOK, kumeyiKur } from "./ortam-pg.mjs";

const KURUCU = "00000000-0000-4000-8000-0000000f0001";
const ARVO = "00000000-0000-4000-8000-0000000f00a1";
const LAB = "arvolab-arastirmaci";

describe("çok para birimli yayım · iki bağımsız oturum", { skip: POSTGRES_YOK ?? false }, () => {
  let kume;
  let S;
  let A;
  let B;

  const kurucuOl = (o) => o.calistir(
    `set role authenticated; select set_config('request.jwt.claims', '{"sub":"${KURUCU}","role":"authenticated"}', false);`);

  /** Yalnızca TRY taslağı bekliyor; USD satırı yayında ve taslaksız. */
  const tohum = () => S.calistir(`
    update public.platform_fiyat_listesi set taslak_bekliyor = false where taslak_bekliyor;
    delete from public.platform_fiyat_listesi where kod = '${LAB}';
    insert into public.platform_fiyat_listesi (kod, para_birimi, tur, aylik_kurus, taslak_kurus, taslak_bekliyor, yayimlandi_at, updated_at)
    values ('${LAB}', 'TRY', 'plan', 499000, 549000, true, now(), now()),
           ('${LAB}', 'USD', 'plan',   1490,   1490, false, now(), now());
  `);

  const durum = async () => {
    const { satirlar } = await S.calistir(
      `select para_birimi || ' ' || aylik_kurus || ' ' || taslak_kurus || ' ' || taslak_bekliyor
         from public.platform_fiyat_listesi where kod = '${LAB}' order by para_birimi;`);
    return satirlar;
  };

  const imza = async (o) => (await o.calistir("select public.platform_fiyat_kapsam_imzasi();")).satirlar[0];

  before(async () => {
    kume = await kumeyiKur();
    S = new Oturum(kume.soket, "S");
    A = new Oturum(kume.soket, "A");
    B = new Oturum(kume.soket, "B");
    const kurulum = await S.calistir(`
      insert into auth.users (id, email) values ('${KURUCU}', 'kurucu@arvo-os.com');
      insert into public.plans (code, name, description) values ('starter', 'Başlangıç', '')
        on conflict (code) do nothing;
      insert into public.organizations (id, name, slug, status, plan_code) values
        ('${ARVO}', 'ArvoOS', 'arvo-os', 'active', 'starter');
      insert into public.organization_memberships (organization_id, user_id, role, is_active) values
        ('${ARVO}', '${KURUCU}', 'owner', true);
    `);
    assert.equal(kurulum.hata, null, `tohum kurulamadı: ${kurulum.hata}`);
    await kurucuOl(A);
    await kurucuOl(B);
  });

  after(() => {
    for (const o of [S, A, B]) o?.kapat();
    kume?.kapat();
  });

  test("TRY onayı alınmışken araya giren USD taslağı yayımı düşürüyor", async () => {
    await tohum();
    const onay = await imza(A);
    assert.equal(onay, `${LAB}:TRY:549000`, "A yalnızca TRY zammını görüyor");

    /* B aynı planın USD taslağını açıyor ve COMMIT ediyor. */
    const eklendi = await B.calistir(
      `update public.platform_fiyat_listesi set taslak_kurus = 1690, taslak_bekliyor = true
         where kod = '${LAB}' and para_birimi = 'USD';`);
    assert.equal(eklendi.hata, null);

    const sonuc = await A.calistir(`select public.platform_fiyatlari_yayimla('${onay}');`);
    assert.match(sonuc.hata ?? "", /önizlemeden sonra değişti/);
    /* HİÇBİRİ yayımlanmadı: TRY tutarı eski, USD tutarı eski. */
    assert.deepEqual(await durum(), ["TRY 499000 549000 true", "USD 1490 1690 true"]);
  });

  test("B'nin HENÜZ COMMIT ETMEDİĞİ USD taslağı A'nın TRY yayımını ne bekletiyor ne bozuyor", async () => {
    await tohum();
    const onay = await imza(A);

    /* B bir işlem içinde USD satırını taslağa alıyor; henüz COMMIT yok. */
    await B.calistir("begin;");
    await B.calistir(
      `update public.platform_fiyat_listesi set taslak_kurus = 1690, taslak_bekliyor = true
         where kod = '${LAB}' and para_birimi = 'USD';`);

    await A.calistir("begin;");
    const yayim = A.baslat(`select public.platform_fiyatlari_yayimla('${onay}');`);

    /*
      ÖLÇÜM, BEKLENTİYİ DÜZELTTİ (28.11.2026). Bu test ilk yazılışında
      "A, B'nin kilidini bekler" diye kuruluyordu ve DÜŞTÜ. Sebep
      yapısal: işlevin kilidi `where taslak_bekliyor` yüklemiyle
      satır seçiyor ve yüklem A'NIN ANLIK GÖRÜNTÜSÜNDE değerlendiriliyor.
      B'nin satırı o görüntüde hâlâ "taslak değil", dolayısıyla A onu
      kilitlemeye hiç kalkmıyor — beklemiyor.

      Kural yine de çiğnenmiyor, çünkü güvenlik iki yerden geliyor:
      imza denetimi (B COMMIT ettiyse A reddedilir, 1. senaryo) ve
      yazmanın onaylanan üçlülerle sınırlı olması (20261127191104).
      Burada ölçülen şey ikincisi: A YALNIZCA kendi onayladığı TRY
      satırını yayımlıyor, B'nin taslağına dokunmuyor.
    */
    assert.equal(await Oturum.bekliyorMu(yayim), false, "A beklemiyor: B'nin satırı A'nın görüntüsünde taslak değil");
    const sonuc = await yayim;
    assert.equal(sonuc.hata, null, `yayım geçmeliydi: ${sonuc.hata}`);
    assert.equal(sonuc.satirlar[0], "1", "yalnızca TRY satırı yayımlandı");
    await A.calistir("commit;");
    await B.calistir("commit;");

    /* TRY yayımlandı, USD taslağı YERİNDE ve yayımlanmadı. */
    assert.deepEqual(await durum(), ["TRY 549000 549000 false", "USD 1490 1690 true"]);
  });

  test("yazma onaylanan (kod, BİRİM, tutar) üçlüsüyle sınırlı: TRY taslakta kalıyor", async () => {
    await tohum();
    /* İki birim de taslakta. */
    await S.calistir(
      `update public.platform_fiyat_listesi set taslak_kurus = 1690, taslak_bekliyor = true
         where kod = '${LAB}' and para_birimi = 'USD';`);

    /* Kontrolün arkasındaki pencerenin karşılığı: yalnızca USD üçlüsü
       onaylanmışsa yazma yalnızca onu yazıyor. */
    const yazilan = await A.calistir(
      `select private.fiyat_kapsam_yayimla('${LAB}:USD:1690', now());`);
    assert.equal(yazilan.hata, null);
    assert.equal(yazilan.satirlar[0], "1", "tek satır yazıldı");
    assert.deepEqual(await durum(), ["TRY 499000 549000 true", "USD 1690 1690 false"]);
  });

  test("aynı tutar farklı birim = farklı karar: TRY onayıyla USD yayımlanmıyor", async () => {
    await tohum();
    /* İki birimin taslağı da AYNI rakam: 1690. Birim olmasa imza
       ayırt edemezdi. */
    await S.calistir(`
      update public.platform_fiyat_listesi set taslak_kurus = 1690, taslak_bekliyor = true where kod = '${LAB}';
    `);
    const yazilan = await A.calistir(
      `select private.fiyat_kapsam_yayimla('${LAB}:TRY:1690', now());`);
    assert.equal(yazilan.hata, null);
    assert.equal(yazilan.satirlar[0], "1");
    /* USD satırı yayımlanmadı: onay TRY'ye verilmişti. */
    assert.deepEqual(await durum(), ["TRY 1690 1690 false", "USD 1490 1690 true"]);
  });
});
