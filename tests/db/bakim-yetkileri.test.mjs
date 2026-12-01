// BAKIM TABLOLARINDA VE ÖZET GÖRÜNÜMÜNDE YETKİ KATMANI (30.11.2026).
//
// 20261130130628 nesneleri `grant select, insert` niyetiyle kuruyor,
// ama temizlik satırı `revoke all … from public, anon` authenticated'ı
// kapsamadığı için Supabase'in varsayılanı (ALL) yerinde kalıyordu.
// 20261130223346 onu alıyor.
//
// BU TEST İKİ YÖNE DE BAKIYOR, çünkü yetki kısan bir migration'da
// kolay hata "fazlasını kapatmak": AGENTS.md'de yazılı olan ders bu
// (19.09.2026, teklif dondurma kuralı yalnızca saldırı senaryolarıyla
// sınandı ve müşterinin onayını canlıda kırdı). O yüzden önce MEŞRU
// AKIŞ, sonra kapanması gereken kapılar.
//
// Kapanan kapılar RLS'le DEĞİL yetkiyle sınanıyor: RLS zaten
// engelliyordu (UPDATE/DELETE politikası yok), yani "satır
// etkilenmedi" testi migration olmadan da yeşil kalırdı ve hiçbir şey
// ölçmezdi. Ölçülen şey hatanın 42501 (permission denied) olması.
//
// TRUNCATE ÇALIŞTIRILMIYOR: tabloyu gerçekten boşaltmak yerine
// has_table_privilege ile soruluyor. TRUNCATE tek katmanda duruyor
// (RLS'e tabi değil), bu yüzden hakkın kendisinin gitmesi gerekiyor.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUCU = "00000000-0000-4000-8000-0000000be001";
const ARVO = "00000000-0000-4000-8000-0000000be0a0";
const MUSTERI = "00000000-0000-4000-8000-0000000be0a1";
const DUYURU = "00000000-0000-4000-8000-0000000be0d1";

let db;
before(async () => {
  db = await veritabani();
  // Tohum İŞLEM DIŞINDA: aşağıdaki senaryolar kendi işlemlerini geri
  // alıyor, duyuru satırı hepsinde hazır bulunmalı.
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values ('${KURUCU}', 'kurucu.be@example.com');
    insert into public.plans (code, name, description) values ('starter', 'Başlangıç', '') on conflict do nothing;
    insert into public.organizations (id, name, slug, status, plan_code) values
      ('${ARVO}', 'Arvo BE', 'arvo-os', 'active', 'starter'),
      ('${MUSTERI}', 'Müşteri BE', 'musteri-be', 'active', 'starter');
    insert into public.organization_memberships (organization_id, user_id, role) values
      ('${ARVO}', '${KURUCU}', 'owner');
    insert into public.platform_bakim_duyurulari
      (id, istek_anahtari, baslik, mesaj, baslangic, bitis, urunler, olusturan)
    values ('${DUYURU}', '22222222-2222-4222-8222-222222222222', 'ArvoLab bakımı', 'metin',
            '2026-12-03T02:00:00+03', '2026-12-03T04:00:00+03', array['arvolab'], '${KURUCU}');
    insert into public.platform_bakim_gonderimleri (duyuru_id, kanal, hedef, kurum_id, durum)
    values ('${DUYURU}', 'panel', '${MUSTERI}', '${MUSTERI}', 'hata');
  `);
});

const sor = async (sql, p = []) => (await db.query(sql, p)).rows;

describe("bakım tablolarında authenticated yetkisi", () => {
  /*
    MEŞRU AKIŞ — EKRANIN YAPTIĞI ŞEY.

    Duyuru formu kullanıcı oturumuyla INSERT ediyor (actions.ts 177),
    liste ve şerit sayıları aynı oturumla okuyor (page.tsx 69-80).
    Bu senaryo migration'ın fazlasını kapatmadığının kanıtı: SELECT ve
    INSERT elinden alınsaydı bakım ekranı hiç açılmazdı.
  */
  test("kurucu duyuruyu okuyabiliyor ve yenisini açabiliyor", async () => {
    await islem(db, async () => {
      await rol(db, "authenticated", KURUCU);
      const okunan = await sor(`select id, baslik from public.platform_bakim_duyurulari where id = $1`, [DUYURU]);
      assert.equal(okunan.length, 1, "kurucu var olan duyuruyu okuyamadı");
      assert.equal(okunan[0].baslik, "ArvoLab bakımı");

      const yazilan = await sor(`
        insert into public.platform_bakim_duyurulari
          (istek_anahtari, baslik, mesaj, baslangic, bitis, urunler, olusturan)
        values (gen_random_uuid(), 'ArvoCal bakımı', 'metin',
                '2026-12-05T02:00:00+03', '2026-12-05T03:00:00+03', array['randevu'], $1)
        returning id
      `, [KURUCU]);
      assert.equal(yazilan.length, 1, "kurucu yeni duyuru açamadı");
    });
  });

  /*
    Teslim durumu ekranda gösteriliyor: gönderim satırları ve özet
    görünümü kullanıcı oturumuyla okunuyor (page.tsx 92). SELECT bu
    tabloda da kalmalı — görünüm zaten onun üstünde duruyor.
  */
  test("kurucu gönderim satırlarını ve özet görünümünü okuyabiliyor", async () => {
    await islem(db, async () => {
      await rol(db, "authenticated", KURUCU);
      const satirlar = await sor(`select durum from public.platform_bakim_gonderimleri where duyuru_id = $1`, [DUYURU]);
      assert.equal(satirlar.length, 1, "kurucu gönderim satırını okuyamadı");
      const ozet = await sor(`select kanal, hata from public.platform_bakim_ozeti where duyuru_id = $1`, [DUYURU]);
      assert.deepEqual(ozet, [{ kanal: "panel", hata: 1 }], "özet görünümü kurucuya kapandı");
    });
  });

  /*
    SERVİS İŞLEMLERİ — service_role'a dokunulmadığının kanıtı.

    Üçü de sunucu anahtarıyla yapılıyor ve migration onları
    kapsamıyor; kapsasaydı bakım duyurusu hiç gönderilemezdi:
    yayımlama `yayimlandi` damgasını yazıyor (actions.ts 204),
    gönderim satırını açıyor (94) ve sonucunu işliyor (107),
    yeniden deneme de işlevle alıcıyı talep ediyor (254).
  */
  test("servis işlemleri çalışmaya devam ediyor", async () => {
    await islem(db, async () => {
      await rol(db, "service_role", null);

      await db.query(`update public.platform_bakim_duyurulari set yayimlandi = now() where id = $1`, [DUYURU]);
      const damga = await sor(`select yayimlandi from public.platform_bakim_duyurulari where id = $1`, [DUYURU]);
      assert.ok(damga[0].yayimlandi, "servis yayımlandı damgasını yazamadı");

      await db.query(`
        insert into public.platform_bakim_gonderimleri (duyuru_id, kanal, hedef, kurum_id, durum)
        values ($1, 'eposta', 'alici.be@example.com', null, 'gonderiliyor')
      `, [DUYURU]);

      await db.query(`
        update public.platform_bakim_gonderimleri set durum = 'tamam', guncellendi = now()
         where duyuru_id = $1 and kanal = 'eposta'
      `, [DUYURU]);

      /* Yeniden deneme işlevi: 'hata'daki panel satırını talep ediyor
         ve onu 'gonderiliyor'a çeviriyor. service_role çağırabilmeli,
         yoksa "Düşenleri yeniden dene" hiç çalışmaz. */
      const talep = await sor(`select hedef, kurum_id from public.bakim_gonderim_talebi($1, 'panel')`, [DUYURU]);
      assert.deepEqual(talep, [{ hedef: MUSTERI, kurum_id: MUSTERI }], "yeniden deneme alıcıyı talep etmedi");
    });
  });

  /*
    KAPANAN KAPILAR. Hata 42501 bekleniyor — "permission denied".
    Migration uygulanmazsa bu dört sorgu HATA VERMEZ (RLS sessizce
    sıfır satır eler) ve test "Sorgu reddedilmeliydi" ile düşer;
    instrümanı bu şekilde doğrulandı.
  */
  test("kurucu duyuruyu güncelleyemiyor ve silemiyor", async () => {
    await islem(db, async () => {
      await rol(db, "authenticated", KURUCU);
      await reddedilir(db, `update public.platform_bakim_duyurulari set baslik = 'değişti' where id = $1`,
        [DUYURU], /permission denied for table platform_bakim_duyurulari/);
      await reddedilir(db, `delete from public.platform_bakim_duyurulari where id = $1`,
        [DUYURU], /permission denied for table platform_bakim_duyurulari/);
    });
  });

  test("kurucu gönderim satırını yazamıyor", async () => {
    await islem(db, async () => {
      await rol(db, "authenticated", KURUCU);
      /* Teslim durumu bir ÖLÇÜM: elle 'tamam' yazılabilseydi
         gönderilmeyen bir bildirim gönderilmiş görünürdü. */
      await reddedilir(db, `
        insert into public.platform_bakim_gonderimleri (duyuru_id, kanal, hedef, durum)
        values ($1, 'panel', 'elle@example.com', 'tamam')
      `, [DUYURU], /permission denied for table platform_bakim_gonderimleri/);
      await reddedilir(db, `update public.platform_bakim_gonderimleri set durum = 'tamam' where duyuru_id = $1`,
        [DUYURU], /permission denied for table platform_bakim_gonderimleri/);
      await reddedilir(db, `delete from public.platform_bakim_gonderimleri where duyuru_id = $1`,
        [DUYURU], /permission denied for table platform_bakim_gonderimleri/);
    });
  });

  /*
    ETKİN İZİN TABLOSU. has_table_privilege doğrudan verilen ve rol
    üyeliğiyle DEVRALINAN hakların bileşimini söylüyor; tek tek
    `revoke` yazmak yerine `revoke all` seçilmesinin de sınandığı
    yer burası (Postgres 17'de eklenen MAINTAIN dahil).

    TRUNCATE burada ÖZELLİKLE önemli: RLS'e tabi olmayan tek hak o,
    yani kalsaydı tabloyu boşaltma yetkisi gerçekten elde kalırdı.
    Çalıştırılmıyor, soruluyor.
  */
  test("authenticated'ta yalnızca gereken haklar kalıyor", async () => {
    const haklar = ["select", "insert", "update", "delete", "truncate", "references", "trigger"];
    const olcum = async (tablo) => {
      const satir = (await db.query(
        `select ${haklar.map((h, i) => `has_table_privilege('authenticated', $1, '${h}') as h${i}`).join(", ")}`,
        [tablo],
      )).rows[0];
      return haklar.filter((_, i) => satir[`h${i}`]);
    };
    assert.deepEqual(await olcum("public.platform_bakim_duyurulari"), ["select", "insert"],
      "duyuru tablosunda fazla hak kaldı");
    assert.deepEqual(await olcum("public.platform_bakim_gonderimleri"), ["select"],
      "gönderim tablosunda fazla hak kaldı");
    /* GÖRÜNÜM de ölçülüyor. Gruplayan bir görünüme zaten INSERT
       edilemez (Postgres "cannot insert into view" der), yani oradaki
       yazma hakkı bugün bir şey yapmıyordu; TRUNCATE ile MAINTAIN ise
       görünümde hiçbir anlam taşımadan duruyordu. Ölçüm hakkın
       KENDİSİNİ soruyor — "nasılsa kullanılamaz" bir yetki gerekçesi
       değil. */
    assert.deepEqual(await olcum("public.platform_bakim_ozeti"), ["select"],
      "özet görünümünde fazla hak kaldı");

    /* anon'un durumu DEĞİŞMEDİ: kuran migration onu zaten kapatmıştı,
       bu migration ona dokunmuyor. Burada olması bir gerileme
       testidir — `revoke all … from authenticated` yazarken yanlışlıkla
       anon'a grant açılmadığını da söylüyor. */
    for (const tablo of ["public.platform_bakim_duyurulari", "public.platform_bakim_gonderimleri", "public.platform_bakim_ozeti"]) {
      const anon = (await db.query(`select has_table_privilege('anon', $1, 'select') as okur`, [tablo])).rows[0];
      assert.equal(anon.okur, false, `anon ${tablo} okuyabiliyor`);
    }
  });

  /*
    service_role'un hakları eksilmemiş olmalı: gönderim satırını o
    yazıyor ve bayat satırları o temizliyor.
  */
  test("service_role'un hakları eksilmedi", async () => {
    for (const tablo of ["public.platform_bakim_duyurulari", "public.platform_bakim_gonderimleri"]) {
      for (const hak of ["select", "insert", "update", "delete"]) {
        const satir = (await db.query(`select has_table_privilege('service_role', $1, $2) as var`, [tablo, hak])).rows[0];
        assert.equal(satir.var, true, `service_role ${tablo} üzerinde ${hak} kaybetti`);
      }
    }
    /* Görünümde yalnızca SELECT sınanıyor: ona yazmak hiçbir rol için
       mümkün değil, okumak ise konsolun şeridini besliyor. */
    const ozet = (await db.query(
      `select has_table_privilege('service_role', 'public.platform_bakim_ozeti', 'select') as var`)).rows[0];
    assert.equal(ozet.var, true, "service_role özet görünümünü okuyamıyor");
  });
});
