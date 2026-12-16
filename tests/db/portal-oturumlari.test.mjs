/*
  MÜŞTERİ PORTALI OTURUMLARI — KİM GÖRÜR, KİM YAZAR (16.12.2026).

  Üst çubuktaki "Müşteri · N" sayacı crm_portal_oturumlari'ni
  personelin KENDİ istemcisiyle okuyor; sınırı politika çiziyor:
  sözleşmeyi görebilen oturumunu da görür. Bu dosya o sözleşmeyi
  sabitliyor:
    - kurum sahibi bütün açık oturumları görür,
    - satış temsilcisi (member) yalnızca kendisine atanmış fırsatın
      sözleşmesindeki oturumu görür — başka müşterinin adı ve dosyası
      ona hiçbir yoldan dönmez,
    - başka kurumun üyesi hiçbir şey görmez,
    - anon ve authenticated hiçbir satır yazamaz (yazma yalnızca
      sunucudan, service_role ile, takip kodu kapısından sonra).
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUM = "00000000-0000-4000-8000-0000000001a1";
const YABANCI_KURUM = "00000000-0000-4000-8000-0000000001a2";
const SAHIP = "00000000-0000-4000-8000-0000000001b1";
const TEMSILCI = "00000000-0000-4000-8000-0000000001b2";
const YABANCI = "00000000-0000-4000-8000-0000000001b3";
const FIRSAT_ATANMIS = "00000000-0000-4000-8000-0000000001c1";
const FIRSAT_BASKA = "00000000-0000-4000-8000-0000000001c2";
const SOZ_ATANMIS = "00000000-0000-4000-8000-0000000001d1";
const SOZ_BASKA = "00000000-0000-4000-8000-0000000001d2";
const TEKLIF_A = "00000000-0000-4000-8000-0000000001f1";
const TEKLIF_B = "00000000-0000-4000-8000-0000000001f2";
const OTURUM_1 = "00000000-0000-4000-8000-0000000001e1";
const OTURUM_2 = "00000000-0000-4000-8000-0000000001e2";
const OTURUM_3 = "00000000-0000-4000-8000-0000000001e3";

let db;
before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values
      ('${SAHIP}','sahip@portal.test'),('${TEMSILCI}','temsilci@portal.test'),('${YABANCI}','yabanci@portal.test');
    insert into public.plans (code, name, description) values ('starter','Başlangıç','') on conflict do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${KURUM}','Portal Kurumu','portal-kurumu','active','starter'),
      ('${YABANCI_KURUM}','Öteki Kurum','oteki-kurum','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${TEMSILCI}','member'),('${YABANCI_KURUM}','${YABANCI}','owner');
  `);
  const temsilciKaydi = (await db.query(
    `insert into public.hr_employees (organization_id,user_id,full_name,employment_type,employment_status)
     values ($1,$2,'Temsilci Kişi','full_time','active') returning id`, [KURUM, TEMSILCI])).rows[0];
  await db.query(
    `insert into public.crm_opportunities (id,organization_id,title,customer_name,created_by,assigned_employee_id) values
       ($1,$3,'Tez','Ayşe Çelik',$4,$5),($2,$3,'Makale','Hakan Öztürk',$4,null)`,
    [FIRSAT_ATANMIS, FIRSAT_BASKA, KURUM, SAHIP, temsilciKaydi.id]);
  await db.query(
    `insert into public.crm_proposals (id,organization_id,opportunity_id,proposal_no,title,access_token_hash,created_by,status) values
       ($1,$3,$4,'TKF-PA','Tez','x',$6,'accepted'),($2,$3,$5,'TKF-PB','Makale','y',$6,'accepted')`,
    [TEKLIF_A, TEKLIF_B, KURUM, FIRSAT_ATANMIS, FIRSAT_BASKA, SAHIP]);
  await db.query(
    `insert into public.crm_contracts (id,organization_id,opportunity_id,proposal_id,contract_no,title,access_token_hash,amount,status,start_date,created_by,tracking_code) values
       ($1,$3,$4,$7,'SZL-A','Tez','x',100000,'signed',current_date,$6,'PRTA01'),
       ($2,$3,$5,$8,'SZL-B','Makale','y',100000,'signed',current_date,$6,'PRTB01')`,
    [SOZ_ATANMIS, SOZ_BASKA, KURUM, FIRSAT_ATANMIS, FIRSAT_BASKA, SAHIP, TEKLIF_A, TEKLIF_B]);
  // Ayşe iki sekmede (aynı dosya), Hakan bir sekmede.
  await db.query(
    `insert into public.crm_portal_oturumlari (id,organization_id,contract_id) values
       ($1,$4,$5),($2,$4,$5),($3,$4,$6)`,
    [OTURUM_1, OTURUM_2, OTURUM_3, KURUM, SOZ_ATANMIS, SOZ_BASKA]);
});

const gorulenler = (kisi) => islem(db, async () => {
  await rol(db, "authenticated", kisi);
  return (await db.query(`select id, contract_id from public.crm_portal_oturumlari order by id`)).rows;
});

describe("crm_portal_oturumlari", () => {
  test("kurum sahibi kurumun bütün oturumlarını görür", async () => {
    const satirlar = await gorulenler(SAHIP);
    assert.deepEqual(satirlar.map((s) => s.id), [OTURUM_1, OTURUM_2, OTURUM_3]);
  });

  test("satış temsilcisi yalnızca kendisine atanmış sözleşmenin oturumlarını görür", async () => {
    const satirlar = await gorulenler(TEMSILCI);
    assert.deepEqual(satirlar.map((s) => s.contract_id), [SOZ_ATANMIS, SOZ_ATANMIS]);
  });

  test("başka kurumun üyesi hiçbir oturum görmez", async () => {
    assert.equal((await gorulenler(YABANCI)).length, 0);
  });

  test("anon okuyamaz, anon ve authenticated yazamaz", async () => {
    await islem(db, async () => {
      await rol(db, "anon");
      await reddedilir(db, `select 1 from public.crm_portal_oturumlari`, [], /permission denied/);
      await reddedilir(db,
        `insert into public.crm_portal_oturumlari (id,organization_id,contract_id) values (gen_random_uuid(),$1,$2)`,
        [KURUM, SOZ_ATANMIS], /permission denied/);
      await rol(db, "authenticated", SAHIP);
      await reddedilir(db,
        `insert into public.crm_portal_oturumlari (id,organization_id,contract_id) values (gen_random_uuid(),$1,$2)`,
        [KURUM, SOZ_ATANMIS], /permission denied/);
      await reddedilir(db, `update public.crm_portal_oturumlari set ended_at = now(), bitis_nedeni = 'yeni_sorgu'`,
        [], /permission denied/);
      await reddedilir(db, `delete from public.crm_portal_oturumlari`, [], /permission denied/);
    });
  });

  test("bitiş nedeni ile bitiş zamanı birlikte yazılır", async () => {
    await islem(db, async () => {
      await rol(db, "postgres");
      await reddedilir(db, `update public.crm_portal_oturumlari set ended_at = now() where id = $1`,
        [OTURUM_1], /crm_portal_oturumlari_bitis_tutarli/);
      await reddedilir(db, `update public.crm_portal_oturumlari set ended_at = now(), bitis_nedeni = 'zaman_asimi' where id = $1`,
        [OTURUM_1], /crm_portal_oturumlari_bitis_check/);
    });
  });
});
