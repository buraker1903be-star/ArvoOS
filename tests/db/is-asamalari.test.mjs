/*
  İŞLER LİSTESİNİN AŞAMALARI İŞ BAŞINA DENETİMLE (17.12.2026, 20261217045048).

  operasyon_is_asamalari görev politikasını görev satırı yerine (iş, kurum)
  çifti başına işletiyor. Kapsam değişmemeli: her kullanıcı için işlevin
  döndürdüğü satırlar, AYNI kullanıcının operation_steps'i RLS'li okumasıyla
  birebir aynı olmalı. Sınanan kullanıcılar:
    - sahip (bütün işler),
    - atanmış personel (yalnızca kendi işi),
    - atanmamış personel (hiçbiri),
    - satış takipçisi (sözleşmesinin fırsatı kendisine atanmış iş — 20261208151500),
    - Operasyon modülü kapalı personel (atanmış olsa da hiçbiri),
    - başka kurumun sahibi (hiçbiri), anon (çağıramaz).
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const K = "00000000-0000-4000-8000-00000000a5a1";
const DIS_K = "00000000-0000-4000-8000-00000000a5a2";
const SAHIP = "00000000-0000-4000-8000-00000000a5b1";
const ATANMIS = "00000000-0000-4000-8000-00000000a5b2";
const ATANMAMIS = "00000000-0000-4000-8000-00000000a5b3";
const SATIS = "00000000-0000-4000-8000-00000000a5b4";
const KAPALI = "00000000-0000-4000-8000-00000000a5b5";
const DIS = "00000000-0000-4000-8000-00000000a5b6";
const C = (n) => `00000000-0000-4000-8000-00000000a5c${n}`;
const IS = (n) => `00000000-0000-4000-8000-00000000a5d${n}`;
const FIRSAT = "00000000-0000-4000-8000-00000000a5e1";
const TEKLIF = "00000000-0000-4000-8000-00000000a5e2";
const SOZ = "00000000-0000-4000-8000-00000000a5e3";
const TUM = [IS(1), IS(2), IS(3), IS(4)];

let db;
before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values
      ('${SAHIP}','s@a.test'),('${ATANMIS}','a@a.test'),('${ATANMAMIS}','n@a.test'),('${SATIS}','t@a.test'),('${KAPALI}','k@a.test'),('${DIS}','d@a.test');
    insert into public.plans (code, name, description) values ('starter','B','') on conflict do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${K}','Aşama','asama','active','starter'),('${DIS_K}','Dış','dis-asama','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${K}','${SAHIP}','owner'),('${K}','${ATANMIS}','member'),('${K}','${ATANMAMIS}','member'),
      ('${K}','${SATIS}','member'),('${K}','${KAPALI}','member'),('${DIS_K}','${DIS}','owner');
    insert into public.hr_employees (id,organization_id,user_id,full_name,employment_status) values
      ('${C(1)}','${K}','${ATANMIS}','Atanmış','active'),('${C(2)}','${K}','${ATANMAMIS}','Atanmamış','active'),
      ('${C(3)}','${K}','${SATIS}','Satış','active'),('${C(4)}','${K}','${KAPALI}','Kapalı','active');
    insert into public.member_module_permissions (organization_id,user_id,module_key,can_access) values ('${K}','${KAPALI}','operations',false);
    insert into public.operation_workflows (id,organization_id,title,status,priority,created_by,assigned_employee_id) values
      ('${IS(1)}','${K}','Tez','in_progress','normal','${SAHIP}','${C(1)}'),
      ('${IS(2)}','${K}','Makale','planned','normal','${SAHIP}',null),
      ('${IS(3)}','${K}','Satıştan gelen','planned','normal','${SAHIP}',null),
      ('${IS(4)}','${K}','Kapalının işi','planned','normal','${SAHIP}','${C(4)}');
    insert into public.crm_opportunities (id,organization_id,title,customer_name,contact_email,created_by,assigned_employee_id)
      values ('${FIRSAT}','${K}','Satış','Ayşe','a@x.com','${SAHIP}','${C(3)}');
    insert into public.crm_proposals (id,organization_id,opportunity_id,proposal_no,title,access_token_hash,created_by,status)
      values ('${TEKLIF}','${K}','${FIRSAT}','TKF-AS','Satış','x','${SAHIP}','accepted');
    insert into public.crm_contracts (id,organization_id,opportunity_id,proposal_id,contract_no,title,access_token_hash,amount,status,start_date,created_by,tracking_code)
      values ('${SOZ}','${K}','${FIRSAT}','${TEKLIF}','SZL-AS','Satış','x',100000,'signed',current_date,'${SAHIP}','ASM001');
    update public.operation_workflows set contract_id='${SOZ}' where id='${IS(3)}';
  `);
  /* Görevler: her işe üç, sıraları karışık yazılıyor (işlev sıralı döndürmeli). */
  for (const [i, is] of TUM.entries()) {
    await db.query(`insert into public.operation_steps (organization_id,workflow_id,title,phase_title,sort_order,is_completed) values
      ($1,$2,'Analiz','Yürütme',2,false),($1,$2,'Kabul','Hazırlık',1,true),($1,$2,'Teslim','Teslim',3,false)`, [K, is]);
    void i;
  }
});

const islevle = (kullanici) => islem(db, async () => {
  await rol(db, "authenticated", kullanici);
  return (await db.query(`select workflow_id, title, phase_title, sort_order, is_completed from public.operasyon_is_asamalari($1::uuid[])`, [TUM])).rows;
});
const tablodan = (kullanici) => islem(db, async () => {
  await rol(db, "authenticated", kullanici);
  return (await db.query(`select workflow_id, title, phase_title, sort_order, is_completed from public.operation_steps
    where workflow_id = any($1::uuid[]) order by workflow_id, sort_order, id`, [TUM])).rows;
});
const isler = (satirlar) => [...new Set(satirlar.map((r) => r.workflow_id))].sort();

describe("operasyon_is_asamalari", () => {
  for (const [ad, kullanici, beklenen] of [
    ["sahip", SAHIP, TUM],
    ["atanmış personel", ATANMIS, [IS(1)]],
    ["atanmamış personel", ATANMAMIS, []],
    ["satış takipçisi", SATIS, [IS(3)]],
    ["Operasyon modülü kapalı personel", KAPALI, []],
    ["başka kurumun sahibi", DIS, []],
  ]) {
    test(`RLS'li tablo okumasıyla birebir aynı: ${ad}`, async () => {
      const [islevSatirlari, tabloSatirlari] = [await islevle(kullanici), await tablodan(kullanici)];
      assert.deepEqual(islevSatirlari, tabloSatirlari);
      assert.deepEqual(isler(islevSatirlari), [...beklenen].sort());
    });
  }

  test("işin görevleri sıra numarasına göre gelir (aşama hesabı ilk açık görevi arar)", async () => {
    const r = (await islevle(SAHIP)).filter((x) => x.workflow_id === IS(1));
    /* İş açılınca standart görevler de ekleniyor (10..80); yalnızca sıra ve elle yazılanların varlığı sınanıyor. */
    const sira = r.map((x) => x.sort_order);
    assert.deepEqual(sira, [...sira].sort((a, b) => a - b));
    assert.deepEqual(sira.slice(0, 3), [1, 2, 3]);
  });

  test("boş ya da null küme hiçbir satır döndürmez; anon çağıramaz", async () => {
    const bos = await islem(db, async () => {
      await rol(db, "authenticated", SAHIP);
      return [(await db.query(`select count(*)::int n from public.operasyon_is_asamalari('{}'::uuid[])`)).rows[0].n,
        (await db.query(`select count(*)::int n from public.operasyon_is_asamalari(null)`)).rows[0].n];
    });
    assert.deepEqual(bos, [0, 0]);
    await islem(db, async () => {
      await rol(db, "anon");
      await reddedilir(db, `select public.operasyon_is_asamalari($1::uuid[])`, [TUM], /permission denied/);
    });
  });
});
