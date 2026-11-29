/*
  PANELDEN ÜRÜN TANIMI — veritabanı tarafı (29.11.2026).

  Ürün eklemek 29.11.2026'ya kadar bir dağıtım işiydi: ürün kodu
  tabloların `check` kısıtlarında tek tek yazılıydı. Kısıtlar
  `platform_urunleri`ne yabancı anahtara çevrildi (20261129195631), yani
  "şu dört kod" yerine "katalogda olan bir kod".

  BU TESTİN İŞİ ikisini birden göstermek:

   1. MEŞRU AKIŞ YEŞİL. Kataloğa eklenen bir ürünün lisansı, ödeme
      isteği ve proforması yazılabiliyor. AGENTS.md: bir tabloya koruma
      eklerken o tabloya yazan meşru yolların senaryosu da sınanır —
      19.09.2026'da teklif dondurma kuralı yalnızca saldırı
      senaryolarıyla sınanmış ve müşterinin onayını canlıda kırmıştı.

   2. KORUMALAR AYAKTA. Katalogda olmayan kod reddediliyor; ürün kodu
      değişmiyor; kodda tanımlı ürün silinmiyor; lisansı olan ürün
      silinmiyor; çekirdek (ArvoOS) ek ürün lisansı tablosuna
      giremiyor; yazma yalnızca kurucuda.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUCU = "00000000-0000-4000-8000-00000000d001";
const YABANCI = "00000000-0000-4000-8000-00000000d002";
const ARVO = "00000000-0000-4000-8000-00000000d010";
const MUSTERI = "00000000-0000-4000-8000-00000000d011";

let db;

before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  /* Kurucu: 'arvo-os' kurumunun etkin owner'ı (is_arvoos_founder onu
     arıyor). Yabancı: başka kurumun owner'ı — oturumu var, kurucu değil. */
  await db.exec(`
    insert into auth.users (id,email) values
      ('${KURUCU}','kurucu@arvo-os.com'),('${YABANCI}','yabanci@deneme.com');
    insert into public.plans (code,name,description) values ('starter','Başlangıç','')
      on conflict (code) do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${ARVO}','ArvoOS','arvo-os','active','starter'),
      ('${MUSTERI}','Deneme Kurum','deneme-kurum','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role,is_active) values
      ('${ARVO}','${KURUCU}','owner',true),
      ('${MUSTERI}','${YABANCI}','owner',true);
  `);
});

/** Panelin yaptığı işin SQL karşılığı: kurucu oturumunda yeni ürün. */
async function urunEkle(kod = "arvodesk", rozet = "DK") {
  await rol(db, "authenticated", KURUCU);
  await db.query(
    `insert into public.platform_urunleri (kod, ad, rozet, aciklama, adres, kopru_adresi, kopru_sir_degiskeni, sira)
     values ($1, 'ArvoDesk', $2, 'Masaüstü destek', 'https://desk.arvo-os.com', 'https://desk.arvo-os.com/api/kopru', 'ARVODESK_BRIDGE_SECRET', 50)`,
    [kod, rozet],
  );
}

describe("ürün kataloğu", () => {
  test("kodda tanımlı dört ürün tohumlanmış; çekirdek yalnızca ArvoOS", () =>
    islem(db, async () => {
      await rol(db, "postgres");
      const { rows } = await db.query(
        `select kod, kodda_tanimli, cekirdek from public.platform_urunleri order by sira`);
      assert.deepEqual(rows.map((r) => r.kod), ["arvoos", "arvolab", "arc", "randevu"]);
      assert.ok(rows.every((r) => r.kodda_tanimli), "dördü de kodda tanımlı olmalı");
      assert.deepEqual(rows.filter((r) => r.cekirdek).map((r) => r.kod), ["arvoos"]);
    }));

  test("kurucu ürün ekliyor; yabancı eklemiyor", () =>
    islem(db, async () => {
      await urunEkle();
      await rol(db, "postgres");
      const { rows } = await db.query(`select ad from public.platform_urunleri where kod = 'arvodesk'`);
      assert.equal(rows[0]?.ad, "ArvoDesk");

      /* Yabancının INSERT'i RLS'e takılıyor: yetkisi var (grant), satırı
         politika eliyor. */
      await rol(db, "authenticated", YABANCI);
      await reddedilir(db,
        `insert into public.platform_urunleri (kod, ad, rozet) values ('baska', 'Başka', 'BK')`,
        [], /row-level security|violates/i);
    }));

  test("anon kataloğu hiç okuyamıyor", () =>
    islem(db, async () => {
      await rol(db, "anon");
      await reddedilir(db, `select kod from public.platform_urunleri`, [], /permission denied/i);
    }));

  test("oturumu olan kiracı kataloğu OKUYOR (kendi ekranında ürün adı yazması gerekiyor)", () =>
    islem(db, async () => {
      await rol(db, "authenticated", YABANCI);
      const { rows } = await db.query(`select kod from public.platform_urunleri where kod = 'arvolab'`);
      assert.equal(rows.length, 1);
    }));
});

describe("ürün kodunun korunması", () => {
  test("kod değiştirilemez: lisans ve ödeme satırları ona bağlı", () =>
    islem(db, async () => {
      await urunEkle();
      await rol(db, "authenticated", KURUCU);
      await reddedilir(db,
        `update public.platform_urunleri set kod = 'arvodesk2' where kod = 'arvodesk'`,
        [], /kodu değiştirilemez/i);
    }));

  test("kodda tanımlı ürün silinemez", () =>
    islem(db, async () => {
      await rol(db, "authenticated", KURUCU);
      await reddedilir(db,
        `delete from public.platform_urunleri where kod = 'arvolab'`,
        [], /silinemez/i);
    }));

  test("panelden eklenen ürün kodda tanımlı ya da çekirdek açılamaz", () =>
    islem(db, async () => {
      await rol(db, "authenticated", KURUCU);
      await reddedilir(db,
        `insert into public.platform_urunleri (kod, ad, rozet, kodda_tanimli) values ('sahte', 'Sahte', 'SH', true)`,
        [], /kodda tanımlı ya da çekirdek/i);
    }));

  test("kodda tanımlı işareti sonradan da çevrilemez", () =>
    islem(db, async () => {
      await urunEkle();
      await rol(db, "authenticated", KURUCU);
      await reddedilir(db,
        `update public.platform_urunleri set kodda_tanimli = true where kod = 'arvodesk'`,
        [], /panelden değişmez/i);
    }));

  test("rozet benzersiz: iki ürün aynı simgeyle görünemez", () =>
    islem(db, async () => {
      await rol(db, "authenticated", KURUCU);
      /* ArvoLab'ın rozeti LB; aynısını almak 15.10.2026'da düzeltilen
         hatanın ta kendisi (dört ürün de "AR" görünüyordu). */
      await reddedilir(db,
        `insert into public.platform_urunleri (kod, ad, rozet) values ('arvodesk', 'ArvoDesk', 'LB')`,
        [], /platform_urunleri_rozet_key|duplicate/i);
    }));

  /*
    ADRES KURALININ VERİTABANI İKİZİ, ORTAK ÖRNEK TABLOSUYLA.

    Sunucu köprü adresini çağırıyor; iç ağ ve bulut üst verisi kapalı.
    Kural iki yerde yazılı çünkü biri KISIT İFADESİNDE çalışmak zorunda
    ve TS'i çağıramıyor (lib/genel-adres.ts). Örnekler bu yüzden ortak:
    aynı tabloyu tests/unit/genel-adres.test.ts de sınıyor, biri
    gevşetilirse öteki düşer (AGENTS.md: TS ikizi olan türetilmiş kural).
  */
  test("adres kuralı TS ikiziyle aynı örnek tablosunu geçiyor", () =>
    islem(db, async () => {
      const tablo = JSON.parse(fs.readFileSync(
        path.resolve(import.meta.dirname, "../fixtures/genel-adresler.json"), "utf8"));
      await rol(db, "postgres");
      for (const o of tablo.ornekler) {
        const { rows } = await db.query(`select public.arvo_genel_https_adres($1) as genel`, [o.adres]);
        assert.equal(rows[0].genel, o.genel, `${o.adres || "(boş)"} — ${o.neden}`);
      }
    }));

  /* AGENTS.md: yeni fonksiyonun ardından revoke + yalnızca gerekene
     grant. Kısıt ifadesi YAZAN rolün yetkisiyle işliyor, o yüzden
     authenticated'a verilmek zorunda; anon bu tabloya yazmıyor. */
  test("adres işlevi anon'a kapalı, authenticated'a açık", () =>
    islem(db, async () => {
      await rol(db, "anon");
      await reddedilir(db, `select public.arvo_genel_https_adres('https://x.com')`, [], /permission denied/i);
      await rol(db, "authenticated", KURUCU);
      const { rows } = await db.query(`select public.arvo_genel_https_adres('https://desk.arvo-os.com') as g`);
      assert.equal(rows[0].g, true);
    }));

  test("geçersiz köprü adresi kısıta takılıyor", () =>
    islem(db, async () => {
      await rol(db, "authenticated", KURUCU);
      for (const adres of ["http://desk.arvo-os.com", "https://localhost/kopru", "https://169.254.169.254/"]) {
        await reddedilir(db,
          `insert into public.platform_urunleri (kod, ad, rozet, kopru_adresi) values ('arvodesk', 'ArvoDesk', 'DK', $1)`,
          [adres], /platform_urunleri_kopru_adresi_check/i);
      }
    }));

  test("köprü anahtarı NEXT_PUBLIC_ değişkeninde tutulamaz", () =>
    islem(db, async () => {
      await rol(db, "authenticated", KURUCU);
      await reddedilir(db,
        `insert into public.platform_urunleri (kod, ad, rozet, kopru_adresi, kopru_sir_degiskeni)
         values ('arvodesk', 'ArvoDesk', 'DK', 'https://desk.arvo-os.com/k', 'NEXT_PUBLIC_DESK_SECRET')`,
        [], /platform_urunleri_kopru_degisken_check/i);
    }));
});

describe("panelden eklenen ürünün akışları", () => {
  test("lisans, ödeme isteği ve proforma yazılabiliyor", () =>
    islem(db, async () => {
      await urunEkle();
      await rol(db, "postgres");

      /* 1. LİSANS. Kısıt eskiden ('arvolab','arc','randevu') idi;
         yabancı anahtar sayesinde kataloğa eklenen ürün kabul ediliyor. */
      await db.query(`
        insert into public.organization_product_licenses (organization_id, product, status, plan_code, monthly_fee, current_period_end)
        values ('${MUSTERI}', 'arvodesk', 'active', 'starter', 490000, now() + interval '1 month')`);

      /* 2. ÖDEME İSTEĞİ. */
      const { rows: istek } = await db.query(`
        insert into public.organization_payment_requests (organization_id, product, plan_code, amount, currency, payment_method, status, submitted_by)
        values ('${MUSTERI}', 'arvodesk', 'starter', 490000, 'TRY', 'bank_transfer', 'awaiting_receipt', '${YABANCI}')
        returning id`);
      assert.ok(istek[0].id);

      /* 3. PROFORMA. */
      const { rows: proforma } = await db.query(`
        insert into public.platform_proformalari
          (product, organization_id, musteri_adi, kalemler, ara_toplam, kdv_orani, kdv, toplam, gecerlilik_tarihi, olusturan)
        values ('arvodesk', '${MUSTERI}', 'Deneme Kurum',
          '[{"aciklama":"ArvoDesk aboneliği","miktar":1,"birim_fiyat":408333}]'::jsonb,
          408333, 20, 81667, 490000, current_date + 15, '${KURUCU}')
        returning proforma_no`);
      assert.match(proforma[0].proforma_no, /^PRF-/);
    }));

  test("ödeme onayı lisansı açıyor (arvo_activate_product_period kataloğa bakıyor)", () =>
    islem(db, async () => {
      await urunEkle();
      await rol(db, "postgres");
      /* Fonksiyon ürünü üç koda karşı sınıyordu: panelden tanımlanan
         ürünün ödemesi onaylandığında "Bilinmeyen ürün" ile düşerdi. */
      const { rows } = await db.query(
        `select private.arvo_activate_product_period('${MUSTERI}', 'arvodesk', 'starter', 490000, 'TRY', 'paytr', '${KURUCU}') as son`);
      assert.ok(rows[0].son, "dönem sonu dönmeli");
      const lisans = await db.query(
        `select status from public.organization_product_licenses where organization_id = '${MUSTERI}' and product = 'arvodesk'`);
      assert.equal(lisans.rows[0].status, "active");
    }));

  test("katalogda olmayan ürün hiçbir tabloya yazılamıyor", () =>
    islem(db, async () => {
      await rol(db, "postgres");
      await reddedilir(db, `
        insert into public.organization_product_licenses (organization_id, product, status)
        values ('${MUSTERI}', 'yokboyle', 'active')`, [], /urun_fkey|foreign key/i);
      await reddedilir(db, `
        insert into public.organization_payment_requests (organization_id, product, plan_code, amount, currency, payment_method, status, submitted_by)
        values ('${MUSTERI}', 'yokboyle', 'starter', 100, 'TRY', 'bank_transfer', 'awaiting_receipt', '${YABANCI}')`,
        [], /urun_fkey|foreign key/i);
    }));

  test("çekirdek ürün ek lisans tablosuna giremiyor", () =>
    islem(db, async () => {
      await rol(db, "postgres");
      /* ArvoOS'un aboneliği organization_licenses'ta; buraya yazılan bir
         'arvoos' satırı iki yerde iki ayrı lisans demekti. */
      await reddedilir(db, `
        insert into public.organization_product_licenses (organization_id, product, status)
        values ('${MUSTERI}', 'arvoos', 'active')`, [], /cekirdek_haric/i);
    }));

  test("lisansı olan ürün silinemiyor", () =>
    islem(db, async () => {
      await urunEkle();
      await rol(db, "postgres");
      await db.query(`
        insert into public.organization_product_licenses (organization_id, product, status)
        values ('${MUSTERI}', 'arvodesk', 'active')`);
      await rol(db, "authenticated", KURUCU);
      await reddedilir(db,
        `delete from public.platform_urunleri where kod = 'arvodesk'`,
        [], /urun_fkey|foreign key|still referenced/i);
    }));

  test("bağlı kaydı olmayan ürün silinebiliyor", () =>
    islem(db, async () => {
      await urunEkle();
      await rol(db, "authenticated", KURUCU);
      await db.query(`delete from public.platform_urunleri where kod = 'arvodesk'`);
      await rol(db, "postgres");
      const { rows } = await db.query(`select count(*) n from public.platform_urunleri where kod = 'arvodesk'`);
      assert.equal(Number(rows[0].n), 0);
    }));
});
