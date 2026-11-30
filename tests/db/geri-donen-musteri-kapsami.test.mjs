/*
  GERİ DÖNEN MÜŞTERİ UYARISI: KISITLI SATIŞÇININ KAPSAMI (30.11.2026).

  Talep formundaki uyarı (app/panel/crm/customer-history-actions.ts)
  kısıtlı satışçıda geçmişi, kullanıcının crm_opportunities'i KENDİ
  oturumuyla okuyabildiği kimliklere indiriyor
  (lib/musteri-gecmisi-kapsam.ts). Sınırın dayandığı iki veritabanı
  gerçeği burada sabitleniyor:

  1. crm_customer_history (security definer) kısıtlı satışçıya da
     başkasının kaydını döndürüyor, yalnızca can_open=false işaretliyor —
     işlevin çıktısı tek başına uyarıya verilemez. İşlev bir gün kendisi
     süzmeye başlarsa bu senaryo haber verir.
  2. crm_opportunities RLS'i kısıtlı satışçıya yalnızca kendisine atanmış
     fırsatı okutuyor; yönetici hepsini okuyor. Sunucudaki süzgecin
     "erişebildiği" kümesi tam olarak bu.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, rol, veritabani } from "./ortam.mjs";

const KURUM = "00000000-0000-4000-8000-00000000f801";
const YONETICI = "00000000-0000-4000-8000-00000000f811";
const SATISCI = "00000000-0000-4000-8000-00000000f812";
const P_YONETICI = "00000000-0000-4000-8000-00000000f821";
const P_SATISCI = "00000000-0000-4000-8000-00000000f822";
const F_BASKASI = "00000000-0000-4000-8000-00000000f831";
const F_BENIM = "00000000-0000-4000-8000-00000000f832";

let db;
before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id,email) values ('${YONETICI}','y@x.test'),('${SATISCI}','s@x.test');
    insert into public.plans (code,name,description) values ('starter','B','');
    insert into public.organizations (id,name,slug,status,plan_code,primary_color) values ('${KURUM}','AM','am','active','starter','#0B2A5B');
    insert into public.organization_memberships (organization_id,user_id,role) values ('${KURUM}','${YONETICI}','owner'),('${KURUM}','${SATISCI}','member');
    -- crm_customer_history CRM modülü açık değilse hiçbir şey döndürmüyor (private.arvo_crm_lookup_role).
    insert into public.arvo_modules (code,name,description,sort_order,is_active) values ('crm','CRM','',10,true) on conflict do nothing;
    insert into public.organization_modules (organization_id,module_code,is_enabled,configuration,enabled_at) values ('${KURUM}','crm',true,'{}'::jsonb,now());
    insert into public.hr_employees (id,organization_id,user_id,full_name,employment_type,employment_status,can_receive_sales_requests,created_at,updated_at,commission_rate,operation_commission_rate) values
      ('${P_YONETICI}','${KURUM}','${YONETICI}','Deniz Yılmaz','full_time','active',true,now(),now(),0,0),
      ('${P_SATISCI}','${KURUM}','${SATISCI}','Merve Arslan','full_time','active',true,now(),now(),0,0);
    insert into public.crm_opportunities (id,organization_id,title,customer_name,contact_phone,stage,assigned_employee_id,created_by) values
      ('${F_BASKASI}','${KURUM}','Eski tez','Ayşe Kaya','0532 111 22 33','lead','${P_YONETICI}','${YONETICI}'),
      ('${F_BENIM}','${KURUM}','Yeni makale','Ayşe Kaya','0532 111 22 33','lead','${P_SATISCI}','${YONETICI}');
  `);
});

const gecmis = () => db.query(`select record_id, can_open from public.crm_customer_history($1, null, '05321112233', null, null, 50)`, [KURUM]).then((r) => r.rows);
const okunabilen = () => db.query(`select id from public.crm_opportunities where id = any($1)`, [[F_BASKASI, F_BENIM]]).then((r) => r.rows.map((x) => x.id).sort());

describe("kısıtlı satışçı", () => {
  test("crm_customer_history başkasının kaydını da döndürüyor (yalnızca açılamaz işaretli) — süzgeç gerekli", async () => islem(db, async () => {
    await rol(db, "authenticated", SATISCI);
    const satirlar = await gecmis();
    const baskasi = satirlar.find((s) => s.record_id === F_BASKASI);
    assert.ok(baskasi, "işlev başkasının kaydını döndürmüyor — süzgeç gereksiz hâle geldiyse lib/musteri-gecmisi-kapsam.ts gözden geçirilmeli");
    assert.equal(baskasi.can_open, false);
    assert.equal(satirlar.find((s) => s.record_id === F_BENIM)?.can_open, true);
  }));

  test("RLS yalnızca kendisine atanmış fırsatı okutuyor (süzgecin erişilebilir kümesi)", async () => islem(db, async () => {
    await rol(db, "authenticated", SATISCI);
    assert.deepEqual(await okunabilen(), [F_BENIM]);
  }));
});

describe("yönetici", () => {
  test("RLS iki fırsatı da okutuyor; süzgeç yöneticide uygulanmıyor", async () => islem(db, async () => {
    await rol(db, "authenticated", YONETICI);
    assert.deepEqual(await okunabilen(), [F_BASKASI, F_BENIM].sort());
  }));
});
