/*
  TAKİP PORTALINDA ARVOLAB ARA SÜRÜMÜ (14.12.2026, 20261214083638).

  1. Takip kodu işe ancak iş açıldıktan sonra çözülür; imzasız (takibi
     kapalı) sözleşmenin ve yanlış kodun işi yoktur. İş kimliği istemciden
     alınmaz, buradan türetilir.
  2. Müşterinin yorumu işin operasyon sorumlusuna bildirim düşürür; satış
     sorumlusuna değil (metin operasyonun işi).
  3. İki işlev de yalnızca service_role'e açık.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const SAHIP = "00000000-0000-4000-8000-000000000e01";
const SATIS = "00000000-0000-4000-8000-000000000e02";
const OPS = "00000000-0000-4000-8000-000000000e03";
const ILGISIZ = "00000000-0000-4000-8000-000000000e04";
const DIS = "00000000-0000-4000-8000-000000000e05";
const KURUM = "00000000-0000-4000-8000-000000000ea1";
const DIS_KURUM = "00000000-0000-4000-8000-000000000ea2";
const SATIS_CALISAN = "00000000-0000-4000-8000-000000000eb2";
const OPS_CALISAN = "00000000-0000-4000-8000-000000000eb3";
const FIRSAT = "00000000-0000-4000-8000-000000000ec1";
const SABLON = "00000000-0000-4000-8000-000000000ed1";
const IMZA = "data:image/png;base64," + "A".repeat(300);

let db;
before(async () => { db = await veritabani(); });
const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values ('${SAHIP}','s@x.com'),('${SATIS}','t@x.com'),('${OPS}','o@x.com'),('${ILGISIZ}','i@x.com'),('${DIS}','d@x.com');
    insert into public.plans (code, name, description) values ('starter','B','');
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${KURUM}','AM','am-soru','active','starter'), ('${DIS_KURUM}','Dış','dis-soru','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${SATIS}','member'),('${KURUM}','${OPS}','member'),('${KURUM}','${ILGISIZ}','member'),
      ('${DIS_KURUM}','${DIS}','owner');
    insert into public.hr_employees (id,organization_id,user_id,full_name,employment_status,can_receive_sales_requests) values
      ('${SATIS_CALISAN}','${KURUM}','${SATIS}','Merve Satış','active',true),
      ('${OPS_CALISAN}','${KURUM}','${OPS}','Emre Operasyon','active',false);
    insert into public.crm_opportunities (id,organization_id,title,customer_name,contact_email,created_by,assigned_employee_id)
      values ('${FIRSAT}','${KURUM}','Tez analizi','Ayşe Yılmaz','a@x.com','${SAHIP}','${SATIS_CALISAN}');
    insert into public.musteri_soru_sablonlari (id,organization_id,soru,tur,secenekler,sira) values
      ('${SABLON}','${KURUM}','Verileriniz hazır mı?','secenek','{"Evet, hazır","Kısmen","Hayır"}',10);
  `);
}

/** Teklif → kabul → imza (uygulamanın RPC'leri); sözleşme ve takip kodu döner. */
async function imzalat({ imzala = true } = {}) {
  await rol(db, "authenticated", SAHIP);
  const teklif = await tek(`select * from public.create_crm_proposal_v2($1,'İş','Kapsam',1200000,'included','cash','Peşin','[]'::jsonb,current_date+30,null)`, [FIRSAT]);
  const { issue_crm_proposal_link: jeton } = await tek(`select public.issue_crm_proposal_link($1)`, [teklif.proposal_id]);
  const sonuc = await tek(`select * from public.respond_to_crm_proposal($1,'accept')`, [jeton]);
  if (imzala) {
    await rol(db, "anon");
    const imza = await tek(`select * from public.sign_crm_contract_v2($1,'Ayşe Yılmaz',$2,'10.0.0.1','T')`, [sonuc.contract_token, IMZA]);
    assert.equal(imza.result_status, "signed");
  }
  await rol(db, "postgres");
  const { tracking_code: kod } = await tek(`select tracking_code from public.crm_contracts where id=$1`, [sonuc.contract_id]);
  return { sozlesme: sonuc.contract_id, kod };
}


const isKodla = async (kod) => { await rol(db, "service_role"); return (await db.query(`select * from public.arvo_tracking_is($1)`, [kod])).rows; };
const bildirimler = async (uid) => { await rol(db, "postgres"); return (await db.query(`select category, action_url, message from public.notifications where user_id=$1 and category='musteri_ara_surum_yorumu'`, [uid])).rows; };

describe("takip kodundan iş", () => {
  test("iş açılmadan kod işe çözülmez; devirden sonra çözülür ve yorum operasyon sorumlusuna bildirilir", () => islem(db, async () => {
    await tohum();
    const { sozlesme, kod } = await imzalat();
    assert.deepEqual(await isKodla(kod), [], "devirden önce iş yok");
    await rol(db, "service_role");
    await reddedilir(db, `select public.arvo_tracking_ara_surum_yorumu_bildir($1,'x')`, [kod], /Takip kodu geçersiz/);

    await rol(db, "authenticated", SATIS);
    const { is_id: isId } = await tek(`select public.operasyona_devret($1,$2,'normal',null,'{}'::jsonb) as is_id`, [sozlesme, OPS_CALISAN]);
    const satirlar = await isKodla(` ${kod.toLowerCase().slice(0, 3)}-${kod.toLowerCase().slice(3)} `);
    assert.deepEqual(satirlar, [{ workflow_id: isId, organization_id: KURUM }], "biçim temizliği öteki portal işlevleriyle aynı");

    await rol(db, "service_role");
    await db.query(`select public.arvo_tracking_ara_surum_yorumu_bildir($1,'Örneklem büyüklüğü 120 kişidir')`, [kod]);
    const ops = await bildirimler(OPS);
    assert.equal(ops.length, 1);
    assert.equal(ops[0].action_url, `/panel/operations/${isId}`);
    assert.match(ops[0].message, /Ayşe Yılmaz · “Örneklem büyüklüğü 120 kişidir”/);
    assert.equal((await bildirimler(SATIS)).length, 0, "satış sorumlusuna gitmez");
  }));

  test("imzasız sözleşme ve yanlış kod çözülmez; işlevler anon/authenticated'a kapalı", () => islem(db, async () => {
    await tohum();
    const { kod } = await imzalat({ imzala: false });
    assert.deepEqual(await isKodla(kod), []);
    assert.deepEqual(await isKodla("ZZZ"), []);
    for (const [r, kim] of [["anon", null], ["authenticated", SAHIP]]) {
      await rol(db, r, kim);
      await reddedilir(db, `select * from public.arvo_tracking_is($1)`, [kod], /permission denied/);
      await reddedilir(db, `select public.arvo_tracking_ara_surum_yorumu_bildir($1,'x')`, [kod], /permission denied/);
    }
  }));
});
