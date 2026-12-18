/*
  KAYDA BAĞLI HATIRLATICI (02.12.2026, 20261202113602).

  Hatırlatıcı crm_appointments satırı; talep, teklif ya da sözleşmeye
  isteğe bağlı bağla. Sınananlar:
    1) Meşru yollar açık: satışçı kendi talebine/teklifine hatırlatıcı
       ekler, erteler (starts_at), tamamlar (status); yönetici kurumun
       herhangi bir kaydına ekler; kayda bağlı OLMAYAN eski randevu
       eskisi gibi yazılır.
    2) Restrictive RLS: satışçı göremediği talebe (kimliğini bilse bile)
       hatırlatıcı bağlayamaz, var olan hatırlatıcısını göremediği bir
       talebe taşıyamaz.
    3) Tetikleyici: teklif/sözleşme başka bir talebe aitse ya da talep
       başka kurumdaysa bağ reddedilir; kısıt üç sütunun birlikte dolu ya
       da birlikte boş olmasını ister.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUM = "00000000-0000-4000-8000-000000000201";
const BASKA_KURUM = "00000000-0000-4000-8000-000000000202";
const SAHIP = "00000000-0000-4000-8000-000000000203";
const MUDUR = "00000000-0000-4000-8000-000000000204";
const SATISCI = "00000000-0000-4000-8000-000000000205";
const DIGER = "00000000-0000-4000-8000-000000000206";
const FIRSAT = "00000000-0000-4000-8000-000000000207";
const DIGER_FIRSAT = "00000000-0000-4000-8000-000000000208";
const TEKLIF = "00000000-0000-4000-8000-000000000209";
const DIGER_TEKLIF = "00000000-0000-4000-8000-000000000210";
const YABANCI_FIRSAT = "00000000-0000-4000-8000-000000000211";

let db;
before(async () => {
  db = await veritabani();
});

const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id,email) values
      ('${SAHIP}','sahip@am.com'),('${MUDUR}','mudur@am.com'),('${SATISCI}','satisci@am.com'),('${DIGER}','diger@am.com');
    insert into public.plans (code,name,description) values ('starter','Başlangıç','') on conflict do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${KURUM}','Akademik Merkez','akademik-merkez-h','active','starter'),
      ('${BASKA_KURUM}','Başka','baska-kurum-h','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${MUDUR}','manager'),
      ('${KURUM}','${SATISCI}','member'),('${KURUM}','${DIGER}','member');
  `);
  const satisci = await tek(
    `insert into public.hr_employees (organization_id,user_id,full_name,employment_type,employment_status)
     values ($1,$2,'Satışçı','full_time','active') returning id`, [KURUM, SATISCI]);
  const diger = await tek(
    `insert into public.hr_employees (organization_id,user_id,full_name,employment_type,employment_status)
     values ($1,$2,'Diğer','full_time','active') returning id`, [KURUM, DIGER]);
  const mudur = await tek(
    `insert into public.hr_employees (organization_id,user_id,full_name,employment_type,employment_status)
     values ($1,$2,'Müdür','full_time','active') returning id`, [KURUM, MUDUR]);
  await db.exec(`
    insert into public.crm_opportunities (id,organization_id,title,customer_name,created_by,assigned_employee_id) values
      ('${FIRSAT}','${KURUM}','Tez','Ayşe Yılmaz','${SAHIP}','${satisci.id}'),
      ('${DIGER_FIRSAT}','${KURUM}','Makale','Ali Kaya','${SAHIP}','${diger.id}'),
      ('${YABANCI_FIRSAT}','${BASKA_KURUM}','Yabancı','Zeynep','${SAHIP}',null);
    insert into public.crm_proposals (id,organization_id,opportunity_id,proposal_no,title,access_token_hash,created_by,status,amount) values
      ('${TEKLIF}','${KURUM}','${FIRSAT}','TKF-H-1','Tez','x1','${SAHIP}','draft',100000),
      ('${DIGER_TEKLIF}','${KURUM}','${DIGER_FIRSAT}','TKF-H-2','Makale','x2','${SAHIP}','draft',100000);
  `);
  return { satisci: satisci.id, diger: diger.id, mudur: mudur.id };
}

const EKLE = `insert into public.crm_appointments
  (organization_id, employee_id, title, starts_at, created_by, opportunity_id, kayit_turu, kayit_id)
  values ($1, $2, $3, now() + interval '1 day', $4, $5, $6, $7) returning id`;

describe("kayda bağlı hatırlatıcı", () => {
  test("satışçı kendi talebine ve teklifine ekler, erteler, tamamlar", () =>
    islem(db, async () => {
      const k = await tohum();
      await rol(db, "authenticated", SATISCI);
      const talep = await tek(EKLE, [KURUM, k.satisci, "Takip: Tez", SATISCI, FIRSAT, "talep", FIRSAT]);
      const teklif = await tek(EKLE, [KURUM, k.satisci, "Takip: TKF-H-1", SATISCI, FIRSAT, "teklif", TEKLIF]);
      assert.ok(talep.id && teklif.id);
      const ertele = await db.query(`update public.crm_appointments set starts_at = now() + interval '3 days' where id = $1`, [talep.id]);
      assert.equal(ertele.affectedRows, 1, "erteleme yazılmalı");
      const tamamla = await db.query(`update public.crm_appointments set status = 'done' where id = $1`, [teklif.id]);
      assert.equal(tamamla.affectedRows, 1, "tamamlama yazılmalı");
      const acik = await db.query(`select kayit_turu from public.crm_appointments where status = 'planned'`);
      assert.deepEqual(acik.rows.map((r) => r.kayit_turu), ["talep"]);
    }));

  test("kayda bağlı olmayan randevu eskisi gibi yazılıyor", () =>
    islem(db, async () => {
      const k = await tohum();
      await rol(db, "authenticated", SATISCI);
      const r = await tek(EKLE, [KURUM, k.satisci, "Tanıtım görüşmesi", SATISCI, null, null, null]);
      assert.ok(r.id);
    }));

  test("yönetici kurumun herhangi bir talebine ekliyor", () =>
    islem(db, async () => {
      const k = await tohum();
      await rol(db, "authenticated", MUDUR);
      const r = await tek(EKLE, [KURUM, k.mudur, "Takip: Makale", MUDUR, DIGER_FIRSAT, "talep", DIGER_FIRSAT]);
      assert.ok(r.id);
    }));

  test("satışçı göremediği talebe bağlayamıyor, hatırlatıcısını oraya taşıyamıyor", () =>
    islem(db, async () => {
      const k = await tohum();
      await rol(db, "authenticated", SATISCI);
      await reddedilir(db, EKLE, [KURUM, k.satisci, "Takip: Makale", SATISCI, DIGER_FIRSAT, "talep", DIGER_FIRSAT], /row-level security/);
      await reddedilir(db, EKLE, [KURUM, k.satisci, "Takip: TKF-H-2", SATISCI, DIGER_FIRSAT, "teklif", DIGER_TEKLIF], /row-level security/);
      const r = await tek(EKLE, [KURUM, k.satisci, "Takip: Tez", SATISCI, FIRSAT, "talep", FIRSAT]);
      await reddedilir(db, `update public.crm_appointments set opportunity_id = $2, kayit_id = $2 where id = $1`, [r.id, DIGER_FIRSAT], /row-level security/);
    }));

  test("tutarsız bağ reddediliyor: başka talebin teklifi, başka kurumun talebi, yarım bağ", () =>
    islem(db, async () => {
      const k = await tohum();
      await rol(db, "authenticated", SAHIP);
      const sahipKaydi = await tek(
        `select id from public.hr_employees where user_id = $1`, [MUDUR]);
      await reddedilir(db, EKLE, [KURUM, sahipKaydi.id, "Yanlış teklif", SAHIP, FIRSAT, "teklif", DIGER_TEKLIF], /bu talebe ait değil/);
      await rol(db, "postgres");
      await reddedilir(db, EKLE, [KURUM, k.mudur, "Yabancı talep", SAHIP, YABANCI_FIRSAT, "talep", YABANCI_FIRSAT], /bu kurumda bulunamadı/);
      await reddedilir(db, EKLE, [KURUM, k.mudur, "Yarım bağ", SAHIP, FIRSAT, null, null], /crm_appointments_kayit_bagi_check/);
      await reddedilir(db, EKLE, [KURUM, k.mudur, "Talep kimliği farklı", SAHIP, FIRSAT, "talep", DIGER_FIRSAT], /crm_appointments_kayit_bagi_check/);
    }));
});
