/*
  KURUM SAHİBİ KENDİ KURUM AYARLARI (20261212202715).

  Meşru yol: kurum sahibi kendi kurumunun kurumsal kimlik, resmi bilgiler
  ve alan adı alanlarını kaydeder (eskiden RLS 0 satır döndürüyordu).
  Saldırı yolları: paket, abonelik durumu, kurum adı/türü, paket modülleri
  ve lisans değişmez; başka kurumun satırı değişmez; yönetici ve satış
  personeli kurum satırını değiştirmez; alan adı kanıtı (verified, DNS
  kayıtları) tarayıcı oturumuyla yazılamaz. Kurucu ve service_role'ün
  yolları açık kalır.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const SINIR = /yalnızca kurumsal kimlik, resmi bilgiler ve alan adı/;
const PAKET = /Özel kurum paketinde/;
const KANIT = /yalnızca sunucu tarafından yazılır/;
const RLS_YA_DA_YETKI = /row-level security|permission denied/;

const KURUM = "00000000-0000-4000-8000-000000000b01";
const OZEL = "00000000-0000-4000-8000-000000000b02";
const BASKA = "00000000-0000-4000-8000-000000000b03";
const ARVO = "00000000-0000-4000-8000-000000000b04";
const SAHIP = "00000000-0000-4000-8000-000000000b11";
const YONETICI = "00000000-0000-4000-8000-000000000b12";
const SATISCI = "00000000-0000-4000-8000-000000000b13";
const OZEL_SAHIP = "00000000-0000-4000-8000-000000000b14";
const BASKA_SAHIP = "00000000-0000-4000-8000-000000000b15";
const KURUCU = "00000000-0000-4000-8000-000000000b16";

let db;
before(async () => { db = await veritabani(); });
const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];
/* Değişmemeli: ya yetki/RLS hatası ya da 0 satır. Savepoint içinde — hata dış işlemi bozmasın. */
async function degismez(sql, p = [], not = sql) {
  await db.query("savepoint degismez");
  let satir;
  try {
    satir = (await db.query(sql, p)).rows.length;
    await db.query("release savepoint degismez");
  } catch (e) {
    await db.query("rollback to savepoint degismez");
    assert.match(e.message, RLS_YA_DA_YETKI, not);
    return;
  }
  assert.equal(satir, 0, not);
}

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id,email) values
      ('${SAHIP}','s@k.tt'),('${YONETICI}','y@k.tt'),('${SATISCI}','m@k.tt'),('${OZEL_SAHIP}','o@k.tt'),('${BASKA_SAHIP}','b@k.tt'),('${KURUCU}','f@arvo.tt');
    insert into public.plans (code,name,description) values ('starter','Başlangıç',''),('enterprise','Özel kurum','') on conflict do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${KURUM}','Akademik Merkez','am-ks-tt','active','starter'),
      ('${OZEL}','Özel Kurum','oz-ks-tt','active','enterprise'),
      ('${BASKA}','Başka Kurum','bk-ks-tt','active','starter'),
      ('${ARVO}','ArvoOS','arvo-os','active','enterprise');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${YONETICI}','admin'),('${KURUM}','${SATISCI}','member'),
      ('${OZEL}','${OZEL_SAHIP}','owner'),('${BASKA}','${BASKA_SAHIP}','owner'),('${ARVO}','${KURUCU}','owner');
  `);
}

describe("kurum sahibi kendi kurum ayarları", () => {
  test("kurumsal kimlik ve resmi bilgiler kaydedilir (meşru yol)", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "authenticated", SAHIP);
      const kimlik = await db.query(`update public.organizations set contact_phone='0212 555 01 99', primary_color='#1f6f5c', logo_url='https://ornek.tt/logo.png', revision_days=14, tracking_show_phases=true, updated_at=now() where id=$1 returning id`, [KURUM]);
      assert.equal(kimlik.rows.length, 1, "kurumsal kimlik güncellenmeli");
      const resmi = await db.query(`update public.organizations set legal_name='Akademik Merkez Ltd.', tax_office='Kadıköy', tax_number='1234567890', iban=null where id=$1 returning id`, [KURUM]);
      assert.equal(resmi.rows.length, 1, "resmi bilgiler güncellenmeli");
      await rol(db, "postgres");
      const s = await tek(`select contact_phone, primary_color, legal_name, revision_days from public.organizations where id=$1`, [KURUM]);
      assert.deepEqual(s, { contact_phone: "0212 555 01 99", primary_color: "#1f6f5c", legal_name: "Akademik Merkez Ltd.", revision_days: 14 });
    }));

  test("paket, abonelik durumu, kurum adı, tür ve kurulum durumu değişmez", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "authenticated", SAHIP);
      for (const set of [`plan_code='enterprise'`, `status='suspended'`, `name='Yeni Ad'`, `slug='yeni-slug'`, `kind='internal'`, `provisioning_state='ready'`, `brand_color='#000000'`, `grup_markasi=true`, `display_name='X'`]) {
        await reddedilir(db, `update public.organizations set ${set} where id='${KURUM}'`, [], /yalnızca kurumsal kimlik|row-level security|abonelik|status/i);
      }
      // İzinli bir alanla yasak bir alan birlikte de reddedilir (kaçak sütun).
      await reddedilir(db, `update public.organizations set contact_phone='1', plan_code='enterprise' where id='${KURUM}'`, [], SINIR);
      await rol(db, "postgres");
      const s = await tek(`select plan_code, status, name from public.organizations where id=$1`, [KURUM]);
      assert.deepEqual(s, { plan_code: "starter", status: "active", name: "Akademik Merkez" });
    }));

  test("paket modülleri ve lisans kurum sahibine kapalı kalır", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "postgres");
      await db.exec(`insert into public.arvo_modules (code,name,description,sort_order,is_active) values ('crm','CRM','',1,true),('finance','Finans','',2,true) on conflict do nothing`);
      await db.query(`insert into public.organization_modules (organization_id,module_code,is_enabled) values ($1,'crm',true) on conflict do nothing`, [KURUM]);
      await rol(db, "authenticated", SAHIP);
      await degismez(`update public.organization_modules set is_enabled=false where organization_id=$1 returning module_code`, [KURUM], "paket modülü kurum sahibince kapatılamamalı");
      await reddedilir(db, `insert into public.organization_modules (organization_id,module_code,is_enabled) values ('${KURUM}','finance',true)`, [], RLS_YA_DA_YETKI);
      await degismez(`update public.organization_licenses set plan_code='enterprise', license_status=license_status where organization_id=$1 returning organization_id`, [KURUM], "lisans satırı kurum sahibince değiştirilememeli");
      await rol(db, "postgres");
      assert.equal((await tek(`select is_enabled from public.organization_modules where organization_id=$1 and module_code='crm'`, [KURUM])).is_enabled, true);
      // Lisans satırı gerçekten var (kurum açılınca tetikleyici yazar); yoksa üstteki kontrol boşa ölçerdi.
      assert.equal((await tek(`select plan_code from public.organization_licenses where organization_id=$1`, [KURUM]))?.plan_code !== "enterprise", true);
      assert.equal((await db.query(`select 1 from public.organization_licenses where organization_id=$1`, [KURUM])).rows.length, 1, "lisans satırı tohumda olmalı");
    }));

  test("başka kurumun satırı, yönetici ve satış personeli değiştiremez", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "authenticated", SAHIP);
      assert.equal((await db.query(`update public.organizations set contact_phone='9' where id=$1 returning id`, [BASKA])).rows.length, 0, "başka kurum");
      await rol(db, "authenticated", YONETICI);
      assert.equal((await db.query(`update public.organizations set contact_phone='9' where id=$1 returning id`, [KURUM])).rows.length, 0, "yönetici (bilerek kapalı)");
      await rol(db, "authenticated", SATISCI);
      assert.equal((await db.query(`update public.organizations set contact_phone='9' where id=$1 returning id`, [KURUM])).rows.length, 0, "satış personeli");
      await rol(db, "anon");
      await degismez(`update public.organizations set contact_phone='9' where id=$1 returning id`, [KURUM], "anon");
      await rol(db, "postgres");
      assert.equal((await tek(`select contact_phone from public.organizations where id=$1`, [BASKA])).contact_phone, null);
    }));

  test("alan adı: yalnızca Özel kurum paketinde bağlanır, kaldırmak serbest, kanıt sunucuda", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "authenticated", SAHIP);
      await reddedilir(db, `update public.organizations set custom_domain='panel.am.tt' where id='${KURUM}'`, [], PAKET);
      await rol(db, "authenticated", OZEL_SAHIP);
      // Tarayıcıdan "verified" denense bile alan adı doğrulanmamış başlar.
      await db.query(`update public.organizations set custom_domain='panel.oz.tt', custom_domain_status='verified', custom_domain_verification='[{"type":"A"}]'::jsonb where id=$1`, [OZEL]);
      await rol(db, "postgres");
      assert.deepEqual(await tek(`select custom_domain, custom_domain_status, custom_domain_verification from public.organizations where id=$1`, [OZEL]), { custom_domain: "panel.oz.tt", custom_domain_status: "pending", custom_domain_verification: null });
      await rol(db, "authenticated", OZEL_SAHIP);
      await reddedilir(db, `update public.organizations set custom_domain_status='verified' where id='${OZEL}'`, [], KANIT);
      await reddedilir(db, `update public.organizations set custom_domain_verification='[{"type":"A"}]'::jsonb where id='${OZEL}'`, [], KANIT);
      // Sunucu (service_role) Vercel sonucunu yazar.
      await rol(db, "service_role");
      await db.query(`update public.organizations set custom_domain_status='verified', custom_domain_verification='[{"type":"A","name":"panel","value":"76.76.21.21"}]'::jsonb where id=$1`, [OZEL]);
      await rol(db, "postgres");
      assert.equal((await tek(`select custom_domain_status from public.organizations where id=$1`, [OZEL])).custom_domain_status, "verified");
      // Alan adı değişince eski kanıt taşınmaz.
      await rol(db, "authenticated", OZEL_SAHIP);
      await db.query(`update public.organizations set custom_domain='yeni.oz.tt' where id=$1`, [OZEL]);
      await rol(db, "postgres");
      assert.deepEqual(await tek(`select custom_domain_status, custom_domain_verification from public.organizations where id=$1`, [OZEL]), { custom_domain_status: "pending", custom_domain_verification: null });
      // Kaldırmak her pakette serbest: başlangıç paketindeki kurumun eski alan adı.
      await db.query(`update public.organizations set custom_domain='eski.am.tt', custom_domain_status='verified' where id=$1`, [KURUM]);
      await rol(db, "authenticated", SAHIP);
      assert.equal((await db.query(`update public.organizations set custom_domain=null, custom_domain_status=null, custom_domain_verification=null where id=$1 returning id`, [KURUM])).rows.length, 1);
      await rol(db, "postgres");
      assert.deepEqual(await tek(`select custom_domain, custom_domain_status from public.organizations where id=$1`, [KURUM]), { custom_domain: null, custom_domain_status: null });
    }));

  test("kurucu ve service_role yolları açık kalır", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "authenticated", KURUCU);
      assert.equal((await db.query(`update public.organizations set plan_code='enterprise' where id=$1 returning id`, [KURUM])).rows.length, 1, "kurucu paketi değiştirebilmeli");
      await rol(db, "service_role");
      assert.equal((await db.query(`update public.organizations set name='Servis' where id=$1 returning id`, [KURUM])).rows.length, 1, "service_role sınırın dışında");
    }));
});
