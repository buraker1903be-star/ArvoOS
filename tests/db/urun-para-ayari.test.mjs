/*
  ÜRÜN BAŞINA USD ANAHTARI — ERİŞİM (28.11.2026, migration 20261128120350).

  `platform_urun_para_ayarlari` iç bir karar tablosu: hangi üründe USD
  satışının açık olduğunu kurucu belirliyor. Kiracı bunu görmemeli —
  kendi ekranında hangi birimle ödeyebileceğini ödeme akışı zaten
  söylüyor, ayarın kendisi iç bilgi.

  Yeni tabloya RLS politikası yazıldığında meşru akış da sınanmalı
  (AGENTS.md): kurucu yazabiliyor mu, okuyabiliyor mu.
*/
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUCU = "00000000-0000-4000-8000-0000000ca001";
const YABANCI = "00000000-0000-4000-8000-0000000ca002";
const ARVO = "00000000-0000-4000-8000-0000000ca0a1";
const BASKA = "00000000-0000-4000-8000-0000000ca0a2";

let db;

before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id,email) values ('${KURUCU}','kurucu@arvo-os.com'),('${YABANCI}','yabanci@deneme.com');
    insert into public.plans (code,name,description) values ('starter','Başlangıç','') on conflict (code) do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${ARVO}','ArvoOS','arvo-os','active','starter'),
      ('${BASKA}','Başka Kurum','baska-kurum','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role,is_active) values
      ('${ARVO}','${KURUCU}','owner',true),
      ('${BASKA}','${YABANCI}','owner',true);
  `);
});

test("kurucu anahtarı açıp kapatabiliyor", async () =>
  islem(db, async () => {
    await rol(db, "authenticated", KURUCU);
    await db.query(
      `insert into public.platform_urun_para_ayarlari (product, usd_satis_acik, guncelleyen)
       values ('arvoos', true, $1)`, [KURUCU]);
    const okunan = await db.query("select product, usd_satis_acik from public.platform_urun_para_ayarlari");
    assert.deepEqual(okunan.rows, [{ product: "arvoos", usd_satis_acik: true }]);

    await db.query("update public.platform_urun_para_ayarlari set usd_satis_acik = false where product = 'arvoos'");
    const kapali = await db.query("select usd_satis_acik from public.platform_urun_para_ayarlari where product = 'arvoos'");
    assert.equal(kapali.rows[0].usd_satis_acik, false);
  }));

test("kiracı kullanıcısı anahtarı GÖREMİYOR ve YAZAMIYOR", async () =>
  islem(db, async () => {
    await rol(db, "postgres");
    await db.exec(`insert into public.platform_urun_para_ayarlari (product, usd_satis_acik) values ('arvolab', true);`);

    await rol(db, "authenticated", YABANCI);
    const okuma = await db.query("select product from public.platform_urun_para_ayarlari");
    assert.equal(okuma.rows.length, 0, "kiracı iç kararı görmüyor");

    /* Yazma da kapalı: RLS with check kurucuyu arıyor. */
    await reddedilir(
      db,
      `insert into public.platform_urun_para_ayarlari (product, usd_satis_acik) values ('arc', true)`,
      [],
      /row-level security|policy/i,
    );
  }));

test("anon tabloyu hiç göremiyor", async () =>
  islem(db, async () => {
    await rol(db, "postgres");
    await db.exec(`insert into public.platform_urun_para_ayarlari (product, usd_satis_acik) values ('randevu', true);`);
    await rol(db, "anon");
    await reddedilir(db, "select product from public.platform_urun_para_ayarlari", [], /permission denied|row-level/i);
  }));
