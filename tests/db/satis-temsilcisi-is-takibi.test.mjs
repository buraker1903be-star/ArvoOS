/*
  SATIŞ TEMSİLCİSİ KENDİ İŞİNİ TAKİP EDER (08.12.2026, 20261208151500).

  1. Yöneticinin devrettiği işi sözleşmenin satış temsilcisi okur: iş,
     görevler, ek sorumlular, devir kaydı; kipi "takip".
  2. Başka temsilcinin işini okuyamaz; kip listesinde o iş yok.
  3. Takip yalnızca okuma: iş/görev güncellemesi 0 satır, görev ve ek
     sorumlu ekleme, iç yorum reddedilir, silme 0 satır.
  4. Kayıt geçmişi (activity_logs) takipçiye açılmaz; işin sorumlusu görür.
  5. Ölçüt devreden değil fırsattaki temsilci: temsilci değişince takip
     yeni temsilciye geçer. Üyeliği pasif olan takip edemez.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const SAHIP = "00000000-0000-4000-8000-000000000e01";
const YONETICI = "00000000-0000-4000-8000-000000000e02";
const SATIS = "00000000-0000-4000-8000-000000000e03";
const SATIS2 = "00000000-0000-4000-8000-000000000e04";
const OPS = "00000000-0000-4000-8000-000000000e05";
const KURUM = "00000000-0000-4000-8000-000000000ea1";
const SATIS_CALISAN = "00000000-0000-4000-8000-000000000eb3";
const SATIS2_CALISAN = "00000000-0000-4000-8000-000000000eb4";
const OPS_CALISAN = "00000000-0000-4000-8000-000000000eb5";
const FIRSAT = "00000000-0000-4000-8000-000000000ec1";
const FIRSAT2 = "00000000-0000-4000-8000-000000000ec2";
const IMZA = "data:image/png;base64," + "A".repeat(300);

let db;
before(async () => { db = await veritabani(); });
const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];
const satirlar = async (sql, p = []) => (await db.query(sql, p)).rows;

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values ('${SAHIP}','s@x.com'),('${YONETICI}','y@x.com'),('${SATIS}','t@x.com'),('${SATIS2}','t2@x.com'),('${OPS}','o@x.com');
    insert into public.plans (code, name, description) values ('starter','B','');
    insert into public.organizations (id,name,slug,status,plan_code) values ('${KURUM}','AM','am-takip','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${YONETICI}','manager'),('${KURUM}','${SATIS}','member'),
      ('${KURUM}','${SATIS2}','member'),('${KURUM}','${OPS}','member');
    insert into public.hr_employees (id,organization_id,user_id,full_name,employment_status,can_receive_sales_requests) values
      ('${SATIS_CALISAN}','${KURUM}','${SATIS}','Merve Satış','active',true),
      ('${SATIS2_CALISAN}','${KURUM}','${SATIS2}','Emre Satış','active',true),
      ('${OPS_CALISAN}','${KURUM}','${OPS}','Okan Operasyon','active',false);
    insert into public.crm_opportunities (id,organization_id,title,customer_name,contact_email,created_by,assigned_employee_id) values
      ('${FIRSAT}','${KURUM}','Tez analizi','Ayşe Yılmaz','a@x.com','${SAHIP}','${SATIS_CALISAN}'),
      ('${FIRSAT2}','${KURUM}','Makale düzenleme','Can Demir','c@x.com','${SAHIP}','${SATIS2_CALISAN}');
  `);
}

/** Teklif → kabul → imza (uygulamanın RPC'leri), sonra YÖNETİCİ devreder. */
async function imzalaVeDevret(firsat, musteri) {
  await rol(db, "authenticated", SAHIP);
  const teklif = await tek(`select * from public.create_crm_proposal_v2($1,'İş','Kapsam',1200000,'included','cash','Peşin','[]'::jsonb,current_date+30,null)`, [firsat]);
  const { issue_crm_proposal_link: jeton } = await tek(`select public.issue_crm_proposal_link($1)`, [teklif.proposal_id]);
  const sonuc = await tek(`select * from public.respond_to_crm_proposal($1,'accept')`, [jeton]);
  await rol(db, "anon");
  const imza = await tek(`select * from public.sign_crm_contract_v2($1,$2,$3,'10.0.0.1','T')`, [sonuc.contract_token, musteri, IMZA]);
  assert.equal(imza.result_status, "signed");
  await rol(db, "authenticated", YONETICI);
  const { is_id } = await tek(`select public.operasyona_devret($1,$2,'high','Yönetici devretti.','{}'::jsonb) as is_id`, [sonuc.contract_id, OPS_CALISAN]);
  await rol(db, "postgres");
  await db.query(`insert into public.operation_workflow_assignees (organization_id, workflow_id, employee_id) values ($1,$2,$3)`, [KURUM, is_id, OPS_CALISAN]).catch(() => undefined);
  return is_id;
}

const kipler = async (kullanici, isler) => {
  await rol(db, "authenticated", kullanici);
  return satirlar(`select workflow_id, kip from public.arvo_is_erisim_kipleri($1::uuid[]) order by kip`, [isler]);
};

describe("satış temsilcisi iş takibi", () => {
  test("yöneticinin devrettiği işi temsilci okur (iş, görevler, sorumlular, devir); kipi takip", () => islem(db, async () => {
    await tohum();
    const is1 = await imzalaVeDevret(FIRSAT, "Ayşe Yılmaz");
    await rol(db, "postgres");
    assert.equal((await tek(`select created_by from public.operation_workflows where id=$1`, [is1])).created_by, YONETICI);

    await rol(db, "authenticated", SATIS);
    const is = await tek(`select id, priority, assigned_employee_id from public.operation_workflows where id=$1`, [is1]);
    assert.ok(is, "temsilci işi görmeli");
    assert.equal(is.priority, "high");
    assert.equal(is.assigned_employee_id, OPS_CALISAN);
    assert.ok((await tek(`select count(*)::int n from public.operation_steps where workflow_id=$1`, [is1])).n > 0, "görevler görünmeli");
    assert.equal((await tek(`select count(*)::int n from public.operation_workflow_assignees where workflow_id=$1`, [is1])).n, 1);
    assert.equal((await tek(`select devir_notu from public.operasyon_devirleri where workflow_id=$1`, [is1])).devir_notu, "Yönetici devretti.");
    assert.deepEqual(await kipler(SATIS, [is1]), [{ workflow_id: is1, kip: "takip" }]);
    assert.deepEqual(await kipler(OPS, [is1]), [{ workflow_id: is1, kip: "tam" }]);
  }));

  test("başka temsilcinin işi görünmez; kip listesinde yok", () => islem(db, async () => {
    await tohum();
    const is1 = await imzalaVeDevret(FIRSAT, "Ayşe Yılmaz");
    const is2 = await imzalaVeDevret(FIRSAT2, "Can Demir");
    await rol(db, "authenticated", SATIS);
    assert.equal((await tek(`select count(*)::int n from public.operation_workflows where id=$1`, [is2])).n, 0);
    assert.equal((await tek(`select count(*)::int n from public.operation_steps where workflow_id=$1`, [is2])).n, 0);
    assert.equal((await tek(`select count(*)::int n from public.operasyon_devirleri where workflow_id=$1`, [is2])).n, 0);
    assert.deepEqual(await kipler(SATIS, [is1, is2]), [{ workflow_id: is1, kip: "takip" }]);
    assert.deepEqual(await kipler(SATIS2, [is1, is2]), [{ workflow_id: is2, kip: "takip" }]);
  }));

  test("takip salt okunur: iş ve görev güncellemesi 0 satır, ekleme ve iç yorum reddedilir, silme 0 satır", () => islem(db, async () => {
    await tohum();
    const is1 = await imzalaVeDevret(FIRSAT, "Ayşe Yılmaz");
    await rol(db, "authenticated", SATIS);
    for (const set of ["due_date = current_date + 90", "status = 'completed'", "priority = 'low'", `assigned_employee_id = '${SATIS_CALISAN}'`]) {
      assert.equal((await satirlar(`update public.operation_workflows set ${set} where id=$1 returning id`, [is1])).length, 0, set);
    }
    assert.equal((await satirlar(`update public.operation_steps set status='done', due_date=current_date where workflow_id=$1 returning id`, [is1])).length, 0);
    assert.equal((await satirlar(`update public.operation_steps set assigned_employee_id=$2 where workflow_id=$1 returning id`, [is1, SATIS_CALISAN])).length, 0);
    await reddedilir(db, `insert into public.operation_steps (organization_id, workflow_id, title, sort_order) values ($1,$2,'Sızma',99)`, [KURUM, is1], /row-level security/);
    await reddedilir(db, `insert into public.operation_workflow_assignees (organization_id, workflow_id, employee_id) values ($1,$2,$3)`, [KURUM, is1, SATIS_CALISAN], /row-level security/);
    await reddedilir(db, `insert into public.operation_workflow_comments (organization_id, workflow_id, body, created_by) values ($1,$2,'not',$3)`, [KURUM, is1, SATIS], /row-level security/);
    assert.equal((await satirlar(`delete from public.operation_steps where workflow_id=$1 returning id`, [is1])).length, 0);
    assert.equal((await satirlar(`delete from public.operation_workflows where id=$1 returning id`, [is1])).length, 0);
    await rol(db, "postgres");
    const sonra = await tek(`select status, priority, assigned_employee_id from public.operation_workflows where id=$1`, [is1]);
    assert.deepEqual(sonra, { status: "planned", priority: "high", assigned_employee_id: OPS_CALISAN });
  }));

  test("kayıt geçmişi takipçiye açılmaz; işin sorumlusu görür", () => islem(db, async () => {
    await tohum();
    const is1 = await imzalaVeDevret(FIRSAT, "Ayşe Yılmaz");
    await rol(db, "postgres");
    await db.query(`insert into public.activity_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata) values ($1,$2,'update','operation_workflow',$3,'{}'::jsonb)`, [KURUM, OPS, is1]);
    await rol(db, "authenticated", SATIS);
    assert.equal((await tek(`select count(*)::int n from public.activity_logs where entity_type='operation_workflow' and entity_id=$1`, [is1])).n, 0);
    await rol(db, "authenticated", OPS);
    assert.equal((await tek(`select count(*)::int n from public.activity_logs where entity_type='operation_workflow' and entity_id=$1`, [is1])).n, 1);
  }));

  test("ölçüt fırsattaki temsilci: temsilci değişince takip geçer; pasif üyelik takip edemez", () => islem(db, async () => {
    await tohum();
    const is1 = await imzalaVeDevret(FIRSAT, "Ayşe Yılmaz");
    await rol(db, "postgres");
    await db.query(`update public.crm_opportunities set assigned_employee_id=$2 where id=$1`, [FIRSAT, SATIS2_CALISAN]);
    assert.deepEqual(await kipler(SATIS, [is1]), []);
    assert.deepEqual(await kipler(SATIS2, [is1]), [{ workflow_id: is1, kip: "takip" }]);
    await rol(db, "postgres");
    await db.query(`update public.organization_memberships set is_active=false where organization_id=$1 and user_id=$2`, [KURUM, SATIS2]);
    await rol(db, "authenticated", SATIS2);
    assert.equal((await tek(`select count(*)::int n from public.operation_workflows where id=$1`, [is1])).n, 0);
  }));
});
