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

/*
  OTOMATİK NOTUN GÖRÜNÜRLÜĞÜ ATAMAYI İZLİYOR (#349). Not, yazanın değil
  talebe ERİŞEBİLENİN gözünde: yöneticinin yazdığı not talebe atanan
  satışçıya okunuyor, talep devredilince eski satışçı kaybedip yenisi
  kazanıyor. Notun metni yazıldığı anda donduğu için ayrıntı taşıyamaz;
  yalnızca "Geri dönen müşteri" yazıyor (lib/geri-donen-musteri-notu.ts).
*/
describe("otomatik notun görünürlüğü", () => {
  const SATISCI2 = "00000000-0000-4000-8000-00000000f813";
  const P_SATISCI2 = "00000000-0000-4000-8000-00000000f823";
  const F_DEVIR = "00000000-0000-4000-8000-00000000f833";
  const okuyabilir = (kim) => islem(db, async () => {
    await rol(db, "authenticated", kim);
    const { rows } = await db.query(`select body from public.crm_internal_comments where opportunity_id = $1`, [F_DEVIR]);
    return rows.map((r) => r.body);
  });

  test("yöneticinin yazdığı not atanan satışçıya okunuyor; devirle yeni satışçıya geçiyor", async () => {
    await rol(db, "postgres");
    await db.exec(`
      insert into auth.users (id,email) values ('${SATISCI2}','s2@x.test') on conflict do nothing;
      insert into public.organization_memberships (organization_id,user_id,role) values ('${KURUM}','${SATISCI2}','member') on conflict do nothing;
      insert into public.hr_employees (id,organization_id,user_id,full_name,employment_type,employment_status,can_receive_sales_requests,created_at,updated_at,commission_rate,operation_commission_rate)
        values ('${P_SATISCI2}','${KURUM}','${SATISCI2}','Emre Kaya','full_time','active',true,now(),now(),0,0) on conflict do nothing;
      insert into public.crm_opportunities (id,organization_id,title,customer_name,contact_phone,stage,assigned_employee_id,created_by)
        values ('${F_DEVIR}','${KURUM}','Devir','Ayşe Kaya','0532 111 22 33','lead','${P_SATISCI}','${YONETICI}');
      insert into public.crm_internal_comments (organization_id,opportunity_id,context_type,context_id,body,created_by)
        values ('${KURUM}','${F_DEVIR}','request','${F_DEVIR}','Geri dönen müşteri','${YONETICI}');
    `);
    assert.deepEqual(await okuyabilir(SATISCI), ["Geri dönen müşteri"], "atanan satışçı yöneticinin notunu okuyor");
    assert.deepEqual(await okuyabilir(SATISCI2), [], "atanmamış satışçı okumuyor");
    await rol(db, "postgres");
    await db.exec(`update public.crm_opportunities set assigned_employee_id = '${P_SATISCI2}' where id = '${F_DEVIR}'`);
    assert.deepEqual(await okuyabilir(SATISCI), [], "devirden sonra eski satışçı okumuyor");
    assert.deepEqual(await okuyabilir(SATISCI2), ["Geri dönen müşteri"], "devirden sonra yeni satışçı okuyor");
  });
});

/*
  BİLDİRİM DE AYNI KISA METNİ TAŞIYOR (#349). Yorum eklenince
  notify_crm_internal_comment bildirim satırı açıyor ve
  private.arvo_bildirim_metni bildirim metnine yorumun ilk 300
  karakterini kopyalıyor. Eski notlarda ayrıntı bu yoldan bildirim
  kaydına da geçiyordu; sabit notla bildirim de yalnızca
  "Geri dönen müşteri" taşımalı.
*/
describe("otomatik notun bildirimi", () => {
  const F_BILDIRIM = "00000000-0000-4000-8000-00000000f834";
  test("yöneticinin notu atanan satışçıya 'Geri dönen müşteri' bildirimi olarak gidiyor; ayrıntı yok", async () => {
    await rol(db, "postgres");
    await db.exec(`
      insert into public.crm_opportunities (id,organization_id,title,customer_name,contact_phone,stage,assigned_employee_id,created_by)
        values ('${F_BILDIRIM}','${KURUM}','Bildirim','Ayşe Kaya','0532 111 22 33','lead','${P_SATISCI}','${YONETICI}');
      insert into public.crm_internal_comments (organization_id,opportunity_id,context_type,context_id,body,created_by)
        values ('${KURUM}','${F_BILDIRIM}','request','${F_BILDIRIM}','Geri dönen müşteri','${YONETICI}');
    `);
    const { rows } = await db.query(
      `select n.user_id, n.title, n.message, n.metadata->>'comment_id' as yorum, c.body
         from public.notifications n
         join public.crm_internal_comments c on c.id::text = n.metadata->>'comment_id'
        where n.category = 'internal_comment' and c.opportunity_id = $1`, [F_BILDIRIM]);
    assert.equal(rows.length, 1, "bildirim sayısı (yazar kendine bildirim almaz; atanan satışçı alır)");
    assert.equal(rows[0].user_id, SATISCI);
    assert.equal(rows[0].body, "Geri dönen müşteri", "yorum panelindeki not metni");
    assert.equal(rows[0].message, "Geri dönen müşteri", "bildirim metni notla aynı kısa metin");
    assert.doesNotMatch(rows[0].message + rows[0].title, /\d+ (teklif|sözleşme|talep)|•|₺|Son kayıtlar/);
  });
});
