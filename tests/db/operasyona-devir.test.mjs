/*
  SATIŞTAN OPERASYONA KONTROLLÜ DEVİR (08.12.2026, 20261208123741).

  1. İmza iş açmaz; sözleşme imzalı, fırsat kazanıldı, kurumda iş yok
     ("kazanıldı" tetikleyicisi de ikinci yoldan iş açmaz).
  2. Devir formunu owner/admin yönetir; üye değiştiremez.
  3. Satış temsilcisi zorunlu alan eksikken devredemez; tamamlayınca iş,
     öncelik, sorumlu ve devir kaydı (yanıtların anlık görüntüsü) yazılır.
  4. Yeniden deneme aynı işi döndürür; ikinci iş oluşmaz.
  5. Yetkisiz üye devredemez; oturum jetonuyla sözleşmeye iş bağlanamaz.
  6. Form sonradan değişince geçmiş devrin yanıtları değişmez.
  7. Operasyon sorumlusu devir kaydını okur; işle ilgisi olmayan üye okuyamaz.
  8. Önceden işi açılmış sözleşme olduğu gibi kalır.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const SAHIP = "00000000-0000-4000-8000-000000000d01";
const SATIS = "00000000-0000-4000-8000-000000000d02";
const OPS = "00000000-0000-4000-8000-000000000d03";
const YABANCI = "00000000-0000-4000-8000-000000000d04";
const KURUM = "00000000-0000-4000-8000-000000000da1";
const SATIS_CALISAN = "00000000-0000-4000-8000-000000000db2";
const OPS_CALISAN = "00000000-0000-4000-8000-000000000db3";
const YABANCI_CALISAN = "00000000-0000-4000-8000-000000000db4";
const FIRSAT = "00000000-0000-4000-8000-000000000dc1";
const ETIK = "00000000-0000-4000-8000-000000000de1";
const SUNUM = "00000000-0000-4000-8000-000000000de2";
const IMZA = "data:image/png;base64," + "A".repeat(300);

let db;
before(async () => { db = await veritabani(); });
const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values ('${SAHIP}','s@x.com'),('${SATIS}','t@x.com'),('${OPS}','o@x.com'),('${YABANCI}','y@x.com');
    insert into public.plans (code, name, description) values ('starter','B','');
    insert into public.organizations (id,name,slug,status,plan_code) values ('${KURUM}','AM','am-devir','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${SATIS}','member'),('${KURUM}','${OPS}','member'),('${KURUM}','${YABANCI}','member');
    insert into public.hr_employees (id,organization_id,user_id,full_name,employment_status,can_receive_sales_requests) values
      ('${SATIS_CALISAN}','${KURUM}','${SATIS}','Merve Satış','active',true),
      ('${OPS_CALISAN}','${KURUM}','${OPS}','Emre Operasyon','active',false),
      ('${YABANCI_CALISAN}','${KURUM}','${YABANCI}','Selin Başka','active',false);
    insert into public.crm_opportunities (id,organization_id,title,customer_name,contact_email,created_by,assigned_employee_id)
      values ('${FIRSAT}','${KURUM}','Tez analizi','Ayşe Yılmaz','a@x.com','${SAHIP}','${SATIS_CALISAN}');
    insert into public.operasyon_devir_alanlari (id,organization_id,etiket,tur,zorunlu,sira) values
      ('${ETIK}','${KURUM}','Müşteri etik kurul sürecini kendisi yürüttü','onay',true,10),
      ('${SUNUM}','${KURUM}','Sunum tarihi ve saati','tarih_saat',false,20);
  `);
}

/** Personel teklifi sözleşmeye dönüştürür, müşteri imzalar (uygulamanın RPC'leri). */
async function imzalat() {
  await rol(db, "authenticated", SAHIP);
  const teklif = await tek(`select * from public.create_crm_proposal_v2($1,'İş','Kapsam',1200000,'included','cash','Peşin','[]'::jsonb,current_date+30,null)`, [FIRSAT]);
  const { issue_crm_proposal_link: jeton } = await tek(`select public.issue_crm_proposal_link($1)`, [teklif.proposal_id]);
  const sonuc = await tek(`select * from public.respond_to_crm_proposal($1,'accept')`, [jeton]);
  await rol(db, "anon");
  const imza = await tek(`select * from public.sign_crm_contract_v2($1,'Ayşe Yılmaz',$2,'10.0.0.1','T')`, [sonuc.contract_token, IMZA]);
  assert.equal(imza.result_status, "signed");
  return { sozlesme: sonuc.contract_id, imzaIs: imza.workflow_id };
}

const devret = (kullanici, sozlesme, yanitlar, { oncelik = "high", sorumlu = OPS_CALISAN, not = "Sunum öncesi analiz bitmeli." } = {}) =>
  rol(db, "authenticated", kullanici).then(() =>
    tek(`select public.operasyona_devret($1,$2,$3,$4,$5::jsonb) as is_id`, [sozlesme, sorumlu, oncelik, not, JSON.stringify(yanitlar)]));

const isSayisi = async () => { await rol(db, "postgres"); return (await tek(`select count(*)::int n from public.operation_workflows where organization_id=$1`, [KURUM])).n; };

describe("operasyona devir", () => {
  test("imza iş açmaz; sözleşme imzalı ve devir bekliyor, kazanıldı tetikleyicisi de iş açmaz", () => islem(db, async () => {
    await tohum();
    const { sozlesme, imzaIs } = await imzalat();
    assert.equal(imzaIs, null);
    await rol(db, "postgres");
    const s = await tek(`select status, workflow_id, payment_plan_id from public.crm_contracts where id=$1`, [sozlesme]);
    assert.deepEqual([s.status, s.workflow_id], ["signed", null]);
    assert.ok(s.payment_plan_id, "ödeme planı imzada kalmalı");
    assert.equal((await tek(`select stage from public.crm_opportunities where id=$1`, [FIRSAT])).stage, "won");
    assert.equal(await isSayisi(), 0);
    const grup = await tek(`select sozlesme_grubu from public.crm_sozlesme_liste where id=$1`, [sozlesme]);
    assert.equal(grup.sozlesme_grubu, "imzali");
  }));

  test("devir formunu yönetici düzenler, üye düzenleyemez", () => islem(db, async () => {
    await tohum();
    await rol(db, "authenticated", SATIS);
    const okunan = (await db.query(`select etiket from public.operasyon_devir_alanlari where organization_id=$1 order by sira`, [KURUM])).rows;
    assert.equal(okunan.length, 2, "üye formu okur (çekmece için)");
    await db.query(`update public.operasyon_devir_alanlari set etiket='Değişti' where id=$1`, [ETIK]);
    await rol(db, "postgres");
    assert.equal((await tek(`select etiket from public.operasyon_devir_alanlari where id=$1`, [ETIK])).etiket, "Müşteri etik kurul sürecini kendisi yürüttü");
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `insert into public.operasyon_devir_alanlari (organization_id,etiket,tur) values ($1,'Yeni alan','kisa_metin')`, [KURUM], /row-level security/);
    await rol(db, "authenticated", SAHIP);
    await db.query(`insert into public.operasyon_devir_alanlari (organization_id,etiket,tur,zorunlu,sira) values ($1,'Danışman adı','kisa_metin',false,30)`, [KURUM]);
    await db.query(`update public.operasyon_devir_alanlari set zorunlu=true, sira=5 where id=$1`, [SUNUM]);
    const sira = (await db.query(`select etiket, zorunlu from public.operasyon_devir_alanlari where organization_id=$1 order by sira`, [KURUM])).rows;
    assert.deepEqual(sira.map((x) => x.etiket), ["Sunum tarihi ve saati", "Müşteri etik kurul sürecini kendisi yürüttü", "Danışman adı"]);
  }));

  test("zorunlu alan eksikse reddedilir; tamamlanınca iş, öncelik, sorumlu ve devir kaydı tek işlemde yazılır", () => islem(db, async () => {
    await tohum();
    const { sozlesme } = await imzalat();
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `select public.operasyona_devret($1,$2,'high',null,'{}'::jsonb)`, [sozlesme, OPS_CALISAN], /Zorunlu alanlar eksik: Müşteri etik kurul/);
    const { is_id } = await devret(SATIS, sozlesme, { [ETIK]: "on", [SUNUM]: "2026-12-20T14:30" });
    assert.ok(is_id);
    await rol(db, "postgres");
    const is = await tek(`select priority, assigned_employee_id, contract_id, status from public.operation_workflows where id=$1`, [is_id]);
    assert.deepEqual([is.priority, is.assigned_employee_id, is.contract_id, is.status], ["high", OPS_CALISAN, sozlesme, "planned"]);
    assert.equal((await tek(`select workflow_id from public.crm_contracts where id=$1`, [sozlesme])).workflow_id, is_id);
    assert.ok((await tek(`select count(*)::int n from public.operation_steps where workflow_id=$1`, [is_id])).n > 0, "görevler açılmalı");
    const d = await tek(`select * from public.operasyon_devirleri where workflow_id=$1`, [is_id]);
    assert.equal(d.devreden_user_id, SATIS);
    assert.equal(d.devreden_ad, "Merve Satış");
    assert.equal(d.oncelik, "high");
    assert.equal(d.devir_notu, "Sunum öncesi analiz bitmeli.");
    assert.deepEqual(d.yanitlar.map((y) => [y.etiket, y.tur, y.deger]), [
      ["Müşteri etik kurul sürecini kendisi yürüttü", "onay", true],
      ["Sunum tarihi ve saati", "tarih_saat", "2026-12-20T14:30"],
    ]);
    const grup = await tek(`select sozlesme_grubu from public.crm_sozlesme_liste where id=$1`, [sozlesme]);
    assert.equal(grup.sozlesme_grubu, "operasyonda");
  }));

  test("yeniden deneme aynı işi döndürür; ikinci iş ve ikinci devir kaydı oluşmaz", () => islem(db, async () => {
    await tohum();
    const { sozlesme } = await imzalat();
    const ilk = await devret(SATIS, sozlesme, { [ETIK]: "on" });
    const ikinci = await devret(SAHIP, sozlesme, { [ETIK]: "on" }, { oncelik: "low" });
    assert.equal(ikinci.is_id, ilk.is_id);
    assert.equal(await isSayisi(), 1);
    assert.equal((await tek(`select count(*)::int n from public.operasyon_devirleri where contract_id=$1`, [sozlesme])).n, 1);
    assert.equal((await tek(`select priority from public.operation_workflows where id=$1`, [ilk.is_id])).priority, "high", "ikinci çağrı ilk devri ezmez");
  }));

  test("yetkisiz üye devredemez; sözleşmeye oturum jetonuyla iş bağlanamaz", () => islem(db, async () => {
    await tohum();
    const { sozlesme } = await imzalat();
    await rol(db, "authenticated", YABANCI);
    await reddedilir(db, `select public.operasyona_devret($1,null,'normal',null,$2::jsonb)`, [sozlesme, JSON.stringify({ [ETIK]: "on" })], /yetkiniz yok/);
    await rol(db, "anon");
    await reddedilir(db, `select public.operasyona_devret($1,null,'normal',null,'{}'::jsonb)`, [sozlesme], /permission denied/);
    // Kurum içinden meşru başka bir iş açılır; sözleşmeye doğrudan bağlanamaz.
    await rol(db, "postgres");
    const { id: isId } = await tek(`insert into public.operation_workflows (organization_id,title,created_by) values ($1,'Elle iş',$2) returning id`, [KURUM, SAHIP]);
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, `update public.crm_contracts set workflow_id=$1 where id=$2`, [isId, sozlesme], /yalnızca operasyona devirle/);
  }));

  test("form sonradan değişince geçmiş devrin yanıtları değişmez", () => islem(db, async () => {
    await tohum();
    const { sozlesme } = await imzalat();
    const { is_id } = await devret(SATIS, sozlesme, { [ETIK]: "on", [SUNUM]: "2026-12-20T14:30" });
    await rol(db, "authenticated", SAHIP);
    await db.query(`update public.operasyon_devir_alanlari set etiket='Etik kurul (yeni ad)', tur='kisa_metin' where id=$1`, [ETIK]);
    await db.query(`delete from public.operasyon_devir_alanlari where id=$1`, [SUNUM]);
    await rol(db, "postgres");
    const d = await tek(`select yanitlar from public.operasyon_devirleri where workflow_id=$1`, [is_id]);
    assert.deepEqual(d.yanitlar.map((y) => [y.etiket, y.tur, y.deger]), [
      ["Müşteri etik kurul sürecini kendisi yürüttü", "onay", true],
      ["Sunum tarihi ve saati", "tarih_saat", "2026-12-20T14:30"],
    ]);
  }));

  test("operasyon sorumlusu devir kaydını okur, işle ilgisi olmayan üye okuyamaz, kimse değiştiremez", () => islem(db, async () => {
    await tohum();
    const { sozlesme } = await imzalat();
    const { is_id } = await devret(SATIS, sozlesme, { [ETIK]: "on" });
    await rol(db, "authenticated", OPS);
    const okunan = (await db.query(`select oncelik, devir_notu from public.operasyon_devirleri where workflow_id=$1`, [is_id])).rows;
    assert.equal(okunan.length, 1);
    await rol(db, "authenticated", YABANCI);
    assert.equal((await db.query(`select 1 from public.operasyon_devirleri where workflow_id=$1`, [is_id])).rows.length, 0);
    /* Kurum sahibi bile değiştiremez: tabloda istemciye yalnızca SELECT hakkı var (42501). */
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, `update public.operasyon_devirleri set devir_notu='değişti' where workflow_id=$1`, [is_id], /permission denied/);
    await reddedilir(db, `delete from public.operasyon_devirleri where workflow_id=$1`, [is_id], /permission denied/);
    await rol(db, "postgres");
    assert.equal((await tek(`select devir_notu from public.operasyon_devirleri where workflow_id=$1`, [is_id])).devir_notu, "Sunum öncesi analiz bitmeli.");
  }));

  test("önceden işi açılmış sözleşme olduğu gibi kalır (devir kaydı yok, aynı iş döner)", () => islem(db, async () => {
    await tohum();
    const { sozlesme } = await imzalat();
    // Eski imza işlevinin bıraktığı durum: işi açık sözleşme (tetikleyicisiz, geçmiş bir işlemmiş gibi).
    await rol(db, "postgres");
    const { id: eskiIs } = await tek(`insert into public.operation_workflows (organization_id,title,contract_id,status,created_by) values ($1,'Eski iş',$2,'in_progress',$3) returning id`, [KURUM, sozlesme, SAHIP]);
    await db.query(`update public.crm_contracts set workflow_id=$1 where id=$2`, [eskiIs, sozlesme]);
    const { is_id } = await devret(SATIS, sozlesme, { [ETIK]: "on" });
    assert.equal(is_id, eskiIs);
    await rol(db, "postgres");
    assert.equal((await tek(`select count(*)::int n from public.operasyon_devirleri where contract_id=$1`, [sozlesme])).n, 0);
    assert.equal((await tek(`select status from public.operation_workflows where id=$1`, [eskiIs])).status, "in_progress");
  }));
});
