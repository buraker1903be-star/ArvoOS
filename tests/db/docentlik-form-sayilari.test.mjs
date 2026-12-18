/*
  DOÇENTLİK SEKME SAYILARI TEK TARAMADA (17.12.2026, 20261217134646).

  docentlik_form_sayilari, Aday formları sekmesinin eskiden dört `head`
  sorgusu + puansız sayımıyla aldığı sayıları tek taramada veriyor. Rozet
  listeyle AYNI süzgeçten gelmek zorunda (AGENTS.md); bu test yeni işlevin
  ESKİ yolla (page.tsx → suz) birebir aynı sayıları verdiğini sabitliyor:
    - dört sekme + puansız, sınır anı (son_gecerlilik = an) dahil,
    - RLS: satış temsilcisi yalnızca kendi talebinin formunu sayar,
      başka kurumun üyesi sıfır görür, hesaplayıcı kapalıyken sıfır,
    - anon çağıramaz.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUM = "00000000-0000-4000-8000-00000000d5a1";
const BASKA = "00000000-0000-4000-8000-00000000d5a2";
const SAHIP = "00000000-0000-4000-8000-00000000d5b1";
const SATIS = "00000000-0000-4000-8000-00000000d5b2";
const YABANCI = "00000000-0000-4000-8000-00000000d5b3";
const SATIS_CALISAN = "00000000-0000-4000-8000-00000000d5e1";
const F_SATIS = "00000000-0000-4000-8000-00000000d5f1";
const F_DIGER = "00000000-0000-4000-8000-00000000d5f2";
const AN = "2026-12-17T10:00:00Z";

let db;
before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  const form = (firsat, ad, son, { iptal = null, teslim = null } = {}) =>
    `('${KURUM}','${firsat}','${ad}','${son}',${iptal ? `'${iptal}'` : "null"},${teslim ? `'${teslim}','{}'::jsonb,'bekleniyor'` : "null,null,null"})`;
  await db.exec(`
    insert into auth.users (id, email) values ('${SAHIP}','s@d.test'),('${SATIS}','t@d.test'),('${YABANCI}','y@d.test');
    insert into public.plans (code, name, description) values ('starter','B','') on conflict do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${KURUM}','Doçent','docent-say','active','starter'),('${BASKA}','Öteki','oteki-docent','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${SATIS}','member'),('${BASKA}','${YABANCI}','owner');
    insert into public.hr_employees (id,organization_id,user_id,full_name,employment_status,can_receive_sales_requests) values
      ('${SATIS_CALISAN}','${KURUM}','${SATIS}','Merve Satış','active',true);
    insert into public.crm_opportunities (id,organization_id,title,customer_name,created_by,assigned_employee_id) values
      ('${F_SATIS}','${KURUM}','Doçentlik A','Can','${SAHIP}','${SATIS_CALISAN}'),
      ('${F_DIGER}','${KURUM}','Doçentlik B','Elif','${SAHIP}',null);
    insert into public.docentlik_kurum_ayarlari (organization_id, acik) values ('${KURUM}', true), ('${BASKA}', true)
      on conflict (organization_id) do update set acik = true;
    insert into public.docentlik_formlari (organization_id,opportunity_id,aday_ad,son_gecerlilik,iptal_at,teslim_at,teslim,kriter_durumu) values
      ${form(F_SATIS, "Açık bir", "2026-12-20T00:00:00Z")},
      ${form(F_SATIS, "Teslim bir", "2026-12-10T00:00:00Z", { teslim: "2026-12-09T00:00:00Z" })},
      ${form(F_SATIS, "Süresi dolan", "2026-12-01T00:00:00Z")},
      ${form(F_DIGER, "Sınırda", AN)},
      ${form(F_DIGER, "İptal", "2026-12-30T00:00:00Z", { iptal: "2026-12-05T00:00:00Z" })},
      ${form(F_DIGER, "Teslim iki", "2026-12-30T00:00:00Z", { teslim: "2026-12-12T00:00:00Z" })},
      ${form(F_DIGER, "Açık iki", "2027-01-05T00:00:00Z")};
  `);
});

/* Sayfanın ESKİ yolu (page.tsx → suz + puansız sayımı), aynı süzgeçlerle. */
async function eskiYol(kurum) {
  const say = async (kosul) => (await db.query(`select count(*)::int n from public.docentlik_formlari where organization_id = $1 and ${kosul}`, [kurum, AN])).rows[0].n;
  return {
    tumu: await say("$2::timestamptz is not null"),
    acik: await say("teslim_at is null and iptal_at is null and son_gecerlilik > $2"),
    teslim: await say("teslim_at is not null and $2::timestamptz is not null"),
    kapali: await say("teslim_at is null and (iptal_at is not null or son_gecerlilik <= $2)"),
    puansiz: await say("kriter_durumu = 'bekleniyor' and teslim_at is not null and $2::timestamptz is not null"),
  };
}
const yeniYol = async (kurum) => (await db.query(`select public.docentlik_form_sayilari($1,$2) j`, [kurum, AN])).rows[0].j;

describe("docentlik_form_sayilari", () => {
  test("kurum sahibi: dört sekme + puansız eski yolla aynı (sınır anı kapalıda)", async () => {
    await islem(db, async () => {
      await rol(db, "authenticated", SAHIP);
      const yeni = await yeniYol(KURUM);
      assert.deepEqual(yeni, await eskiYol(KURUM));
      assert.deepEqual(yeni, { tumu: 7, acik: 2, teslim: 2, kapali: 3, puansiz: 2 });
    });
  });

  test("satış temsilcisi yalnızca kendi talebinin formlarını sayar (RLS)", async () => {
    await islem(db, async () => {
      await rol(db, "authenticated", SATIS);
      const yeni = await yeniYol(KURUM);
      assert.deepEqual(yeni, await eskiYol(KURUM));
      assert.deepEqual(yeni, { tumu: 3, acik: 1, teslim: 1, kapali: 1, puansiz: 1 });
    });
  });

  test("başka kurumun üyesi sıfır görür; hesaplayıcı kapalıyken sahip de sıfır", async () => {
    await islem(db, async () => {
      await rol(db, "authenticated", YABANCI);
      assert.deepEqual(await yeniYol(KURUM), { tumu: 0, acik: 0, teslim: 0, kapali: 0, puansiz: 0 });
    });
    await islem(db, async () => {
      await rol(db, "postgres");
      await db.query(`update public.docentlik_kurum_ayarlari set acik = false where organization_id = $1`, [KURUM]);
      await rol(db, "authenticated", SAHIP);
      assert.equal((await yeniYol(KURUM)).tumu, 0);
    });
  });

  test("anon çağıramaz", async () => {
    await islem(db, async () => {
      await rol(db, "anon");
      await reddedilir(db, `select public.docentlik_form_sayilari($1,$2)`, [KURUM, AN], /permission denied/);
    });
  });
});
