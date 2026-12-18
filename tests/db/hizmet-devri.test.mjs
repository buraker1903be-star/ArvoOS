/*
  HİZMET DEVRİ VE TEK AKIŞ SEÇME KURALI (20261213102346).

  Sınananlar:
  1. Ortak örnek tablosu (tests/fixtures/akis-secimi.json): veritabanı
     kuralı (public.is_akisi_secimi) TypeScript ikiziyle (akisSec) aynı
     sonucu verir.
  2. CRM yolu: talepte seçilen hizmet ve özel alan yanıtları operasyona
     devirle işe taşınır; iş hizmetin akışıyla (talepte başka tür seçilmiş
     olsa da) ve o akışın YAYIMLANMIŞ sürümüyle açılır — görev sırası,
     rol, zorunluluk ve sürüm bağı.
  3. Yeni iş yolu aynı kuralla açılır.
  4. 2. sürüm yayımlanınca iki yoldan açılmış mevcut işlerin görevleri ve
     sürümü değişmez; iki yoldan açılan yeni işler 2. sürümle açılır.
  5. Hizmete bağlı akış hiç yayımlanmamışsa iki yol da reddedilir ve
     taslaktan görev üretilmez; sözleşme devir bekler.
  6. Akış bağlanmamış hizmette eski davranış: talebin/formun türü, taslak
     liste, sürüm bağı yok; hizmet yine işe yazılır.
  7. Talebin hizmeti değişince eski hizmetin yanıtları boşalır.
  8. Kural başka kurumun akışını sızdırmaz.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUM = "00000000-0000-4000-8000-00000000e901";
const YABANCI_KURUM = "00000000-0000-4000-8000-00000000e902";
const SAHIP = "00000000-0000-4000-8000-00000000e911";
const SATIS = "00000000-0000-4000-8000-00000000e912";
const YABANCI = "00000000-0000-4000-8000-00000000e913";
const SATIS_CALISAN = "00000000-0000-4000-8000-00000000e921";
const IMZA = "data:image/png;base64," + "A".repeat(300);
const YANITLAR = [
  { alan_id: "00000000-0000-4000-8000-00000000e931", etiket: "Sayfa sayısı", tur: "sayi", zorunlu: true, deger: 12 },
  { alan_id: "00000000-0000-4000-8000-00000000e932", etiket: "Paket", tur: "secim", zorunlu: false, deger: "Kurumsal" },
];

let db;
before(async () => { db = await veritabani(); });
const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];
const gorevler = async (is) => (await db.query(
  `select title, sorumlu_rol, zorunlu from public.operation_steps where workflow_id = $1 order by sort_order`, [is])).rows
  .map((g) => `${g.title}·${g.sorumlu_rol ?? "-"}${g.zorunlu ? "·zorunlu" : ""}`);

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values ('${SAHIP}','s@x.com'),('${SATIS}','t@x.com'),('${YABANCI}','y@x.com');
    insert into public.plans (code, name, description) values ('starter','B','');
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${KURUM}','AM','am-hizmet','active','starter'),('${YABANCI_KURUM}','BK','bk-hizmet','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${SATIS}','member'),('${YABANCI_KURUM}','${YABANCI}','owner');
    insert into public.hr_employees (id,organization_id,user_id,full_name,employment_status,can_receive_sales_requests) values
      ('${SATIS_CALISAN}','${KURUM}','${SATIS}','Merve Satış','active',true);
    insert into public.organization_step_template_sets (organization_id, code, name, sort_order, is_default, is_active, hizmet_turleri) values
      ('${KURUM}','genel','Genel',10,true,true,'{}'),
      ('${KURUM}','web','Web Sitesi',20,false,true,'{"Web Tasarım"}'),
      ('${KURUM}','logo','Logo Akışı',30,false,true,'{"Logo Tasarım"}');
    insert into public.organization_step_templates (organization_id, set_code, code, title, sort_order, sorumlu_rol, zorunlu, is_active) values
      ('${KURUM}','genel','g1','Genel görev',10,null,false,true),
      ('${KURUM}','web','kesif','Keşif görüşmesi',10,'member',true,true),
      ('${KURUM}','web','tasarim','Tasarım',20,'operasyoncu',false,true),
      ('${KURUM}','web','kontrol','Kalite kontrol',30,'manager',true,true),
      ('${KURUM}','logo','l1','Logo taslağı',10,'operasyoncu',false,true);
  `);
}

/** Talep (hizmet + yanıtlar) → teklif → kabul → imza; sözleşme devir bekler. */
async function imzaliSozlesme(baslik, hizmet, { tur = null, yanitlar = YANITLAR } = {}) {
  await rol(db, "postgres");
  const { id: firsat } = await tek(
    `insert into public.crm_opportunities (organization_id,title,customer_name,contact_email,created_by,assigned_employee_id,step_template_set,request_details,hizmet_alanlari)
     values ($1,$2,'Ayşe Yılmaz','a@x.com',$3,$4,$5,$6::jsonb,$7::jsonb) returning id`,
    [KURUM, baslik, SAHIP, SATIS_CALISAN, tur, JSON.stringify({ service_type: hizmet }), JSON.stringify(yanitlar)]);
  await rol(db, "authenticated", SAHIP);
  const teklif = await tek(`select * from public.create_crm_proposal_v2($1,'İş','Kapsam',1200000,'included','cash','Peşin','[]'::jsonb,current_date+30,null)`, [firsat]);
  const { issue_crm_proposal_link: jeton } = await tek(`select public.issue_crm_proposal_link($1)`, [teklif.proposal_id]);
  const sonuc = await tek(`select * from public.respond_to_crm_proposal($1,'accept')`, [jeton]);
  await rol(db, "anon");
  const imza = await tek(`select * from public.sign_crm_contract_v2($1,'Ayşe Yılmaz',$2,'10.0.0.1','T')`, [sonuc.contract_token, IMZA]);
  assert.equal(imza.result_status, "signed");
  return { firsat, sozlesme: sonuc.contract_id };
}

const devret = async (sozlesme) => {
  await rol(db, "authenticated", SATIS);
  return (await tek(`select public.operasyona_devret($1,null,'normal',null,'{}'::jsonb) as id`, [sozlesme])).id;
};
/** Yeni iş formunun yazdığı satır (createWorkflow): hizmet + seçilen tür + yanıtlar. */
const yeniIs = async (baslik, hizmet, tur) => {
  await rol(db, "authenticated", SAHIP);
  // returning yok: yeni satır aynı ifadede SELECT politikasından (arvo_can_access_workflow) geçemiyor; uygulama da böyle yazıyor.
  await db.query(
    `insert into public.operation_workflows (organization_id,title,status,created_by,step_template_set,hizmet_turu,hizmet_alanlari)
     values ($1,$2,'planned',$3,$4,$5,$6::jsonb)`,
    [KURUM, baslik, SAHIP, tur, hizmet, JSON.stringify(hizmet ? YANITLAR : [])]);
  await rol(db, "postgres");
  return (await tek(`select id from public.operation_workflows where organization_id=$1 and title=$2`, [KURUM, baslik])).id;
};
const yayimla = async (set, not) => {
  await rol(db, "authenticated", SAHIP);
  return (await tek(`select public.akis_surumu_yayinla($1,$2) as s`, [set, not])).s;
};
const isBilgisi = async (is) => {
  await rol(db, "postgres");
  return tek(`select w.hizmet_turu, w.hizmet_alanlari, w.step_template_set, v.surum
              from public.operation_workflows w left join public.organization_akis_surumleri v on v.id = w.akis_surum_id
              where w.id = $1`, [is]);
};

const V1 = ["Keşif görüşmesi·member·zorunlu", "Tasarım·operasyoncu", "Kalite kontrol·manager·zorunlu"];
const V2 = ["Keşif görüşmesi·member·zorunlu", "Tasarım ve onay·admin", "Kalite kontrol·manager·zorunlu", "Canlıya alma·operasyoncu·zorunlu"];

describe("tek akış seçme kuralı", () => {
  test("ortak örnek tablosu: veritabanı TypeScript ikiziyle aynı sonucu verir", () => islem(db, async () => {
    const tablo = JSON.parse(readFileSync(new URL("../fixtures/akis-secimi.json", import.meta.url), "utf8"));
    await rol(db, "postgres");
    await db.exec(`
      insert into public.plans (code, name, description) values ('starter','B','');
      insert into public.organizations (id,name,slug,status,plan_code) values ('${KURUM}','AM','am-tablo','active','starter');`);
    for (const t of tablo.turler) {
      await db.query(`insert into public.organization_step_template_sets (organization_id,code,name,sort_order,is_default,is_active,hizmet_turleri) values ($1,$2,$3,10,false,$4,$5)`,
        [KURUM, t.code, t.name, t.is_active, t.hizmet_turleri]);
    }
    for (const kod of tablo.yayimlananlar) {
      await db.query(`insert into public.organization_akis_surumleri (organization_id,set_code,surum,adimlar,adim_sayisi) values ($1,$2,1,'[{"title":"x","sort_order":10}]'::jsonb,1)`, [KURUM, kod]);
    }
    for (const o of tablo.ornekler) {
      const s = await tek(`select * from public.is_akisi_secimi($1,$2,$3)`, [KURUM, o.hizmet, o.secilen]);
      assert.deepEqual({ tur: s.set_code, hizmetAkisi: s.hizmet_akisi, yayinda: s.yayinda }, o.beklenen, o.ad);
    }
  }));

  test("başka kurumun üyesine boş döner (akış adı sızmaz)", () => islem(db, async () => {
    await tohum();
    await rol(db, "authenticated", YABANCI);
    assert.equal((await db.query(`select * from public.is_akisi_secimi($1,'Web Tasarım',null)`, [KURUM])).rows.length, 0);
  }));
});

describe("CRM devri ve Yeni iş: hizmet, yanıtlar, yayımlanan sürüm", () => {
  test("iki yol aynı kuralla açılır; 2. sürüm mevcut işlere dokunmaz, yenilere iner", () => islem(db, async () => {
    await tohum();
    assert.equal((await yayimla("web", "İlk yayın")).surum, 1);

    // CRM: satışçı talepte "Genel" türünü seçmiş olsa da hizmetin akışı geçerli.
    const a = await imzaliSozlesme("Kurumsal site", "Web Tasarım", { tur: "genel" });
    const crm1 = await devret(a.sozlesme);
    const b1 = await isBilgisi(crm1);
    assert.equal(b1.hizmet_turu, "Web Tasarım");
    assert.deepEqual(b1.hizmet_alanlari, YANITLAR);
    assert.equal(b1.step_template_set, "web");
    assert.equal(b1.surum, 1);
    assert.deepEqual(await gorevler(crm1), V1);

    // Yeni iş: formda başka tür seçilse de hizmetin akışı (büyük/küçük harf duyarsız).
    const yeni1 = await yeniIs("Yeni iş 1", "web tasarım", "genel");
    const y1 = await isBilgisi(yeni1);
    assert.deepEqual([y1.step_template_set, y1.surum], ["web", 1]);
    assert.deepEqual(await gorevler(yeni1), V1);

    // Taslak değişir ve 2. sürüm yayımlanır.
    await rol(db, "authenticated", SAHIP);
    await db.query(`update public.organization_step_templates set title='Tasarım ve onay', sorumlu_rol='admin' where organization_id=$1 and set_code='web' and code='tasarim'`, [KURUM]);
    await db.query(`insert into public.organization_step_templates (organization_id,set_code,code,title,sort_order,sorumlu_rol,zorunlu,is_active) values ($1,'web','canli','Canlıya alma',40,'operasyoncu',true,true)`, [KURUM]);
    assert.equal((await yayimla("web", "Canlıya alma eklendi")).surum, 2);

    // Mevcut işler (iki yoldan) aynen kalır.
    assert.deepEqual(await gorevler(crm1), V1);
    assert.equal((await isBilgisi(crm1)).surum, 1);
    assert.deepEqual(await gorevler(yeni1), V1);
    assert.equal((await isBilgisi(yeni1)).surum, 1);

    // Yeni işler (iki yoldan) 2. sürümle.
    const c = await imzaliSozlesme("İkinci site", "Web Tasarım");
    const crm2 = await devret(c.sozlesme);
    assert.deepEqual(await gorevler(crm2), V2);
    assert.equal((await isBilgisi(crm2)).surum, 2);
    const yeni2 = await yeniIs("Yeni iş 2", "Web Tasarım", null);
    assert.deepEqual(await gorevler(yeni2), V2);
    assert.equal((await isBilgisi(yeni2)).surum, 2);
  }));

  test("hizmete bağlı akış yayımlanmamışsa iki yol da reddedilir, taslaktan görev üretilmez", () => islem(db, async () => {
    await tohum();
    const a = await imzaliSozlesme("Logo işi", "Logo Tasarım");
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `select public.operasyona_devret($1,null,'normal',null,'{}'::jsonb)`, [a.sozlesme], /“Logo Tasarım” hizmetinin iş akışı \(“Logo Akışı”\) henüz yayımlanmadı/);
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db,
      `insert into public.operation_workflows (organization_id,title,status,created_by,hizmet_turu) values ($1,'Logo yeni iş','planned',$2,'Logo Tasarım')`,
      [KURUM, SAHIP], /henüz yayımlanmadı/);
    await rol(db, "postgres");
    assert.equal((await tek(`select workflow_id, status from public.crm_contracts where id=$1`, [a.sozlesme])).workflow_id, null, "sözleşme devir bekler");
    assert.equal((await tek(`select count(*)::int n from public.operation_workflows where organization_id=$1`, [KURUM])).n, 0);
    assert.equal((await tek(`select count(*)::int n from public.operation_steps where organization_id=$1 and title='Logo taslağı'`, [KURUM])).n, 0);

    // Yayımlanınca aynı sözleşme devredilir.
    await yayimla("logo", null);
    const is = await devret(a.sozlesme);
    assert.deepEqual(await gorevler(is), ["Logo taslağı·operasyoncu"]);
    assert.equal((await isBilgisi(is)).surum, 1);
  }));

  test("akış bağlanmamış hizmette eski davranış: talebin türü, taslak liste, sürüm bağı yok; hizmet yine işe yazılır", () => islem(db, async () => {
    await tohum();
    const a = await imzaliSozlesme("Tez işi", "Tez Danışmanlığı", { tur: "web" });
    const crm = await devret(a.sozlesme);
    const b = await isBilgisi(crm);
    assert.deepEqual([b.hizmet_turu, b.step_template_set, b.surum], ["Tez Danışmanlığı", "web", null]);
    assert.deepEqual(b.hizmet_alanlari, YANITLAR);
    assert.deepEqual(await gorevler(crm), ["Keşif görüşmesi·member·zorunlu", "Tasarım·operasyoncu", "Kalite kontrol·manager·zorunlu"], "yayımlanmamış türde taslak (eski davranış)");

    const yeni = await yeniIs("Hizmetsiz tür", "Tez Danışmanlığı", null);
    const y = await isBilgisi(yeni);
    assert.deepEqual([y.step_template_set, y.surum], [null, null]);
    assert.deepEqual(await gorevler(yeni), ["Genel görev·-"], "öntanımlı türün taslağı");
  }));

  test("talebin hizmeti değişince eski hizmetin yanıtları boşalır; aynı güncellemede yenisi yazılırsa kalır", () => islem(db, async () => {
    await tohum();
    await rol(db, "postgres");
    const { id } = await tek(`insert into public.crm_opportunities (organization_id,title,customer_name,created_by,assigned_employee_id,request_details,hizmet_alanlari)
      values ($1,'Talep','Müşteri',$2,$3,'{"service_type":"Web Tasarım","scope":"x"}'::jsonb,$4::jsonb) returning id`, [KURUM, SAHIP, SATIS_CALISAN, JSON.stringify(YANITLAR)]);
    await rol(db, "authenticated", SATIS);
    await db.query(`update public.crm_opportunities set request_details = request_details || '{"scope":"y"}'::jsonb where id=$1`, [id]);
    assert.deepEqual((await tek(`select hizmet_alanlari from public.crm_opportunities where id=$1`, [id])).hizmet_alanlari, YANITLAR, "hizmet aynı: yanıtlar kalır");
    await db.query(`update public.crm_opportunities set request_details = request_details || '{"service_type":"Logo Tasarım"}'::jsonb where id=$1`, [id]);
    assert.deepEqual((await tek(`select hizmet_alanlari from public.crm_opportunities where id=$1`, [id])).hizmet_alanlari, []);
    const yeni = [{ ...YANITLAR[1], deger: "Temel" }];
    await db.query(`update public.crm_opportunities set request_details = request_details || '{"service_type":"Web Tasarım"}'::jsonb, hizmet_alanlari=$2::jsonb where id=$1`, [id, JSON.stringify(yeni)]);
    assert.deepEqual((await tek(`select hizmet_alanlari from public.crm_opportunities where id=$1`, [id])).hizmet_alanlari, yeni);
  }));
});
