/*
  DOÇENTLİK · OTOMATİK ÖN HESAPLAMA (15.12.2026, 20261215103927).

  1. Teslim, aynı temel alanın PDF'ten çıkarılmış TASLAK setiyle 'on_hesap'
     sonucuna yazılır (dönem farklı olabilir; uygulama "İnceleme gerekli"
     der). Elle girilmiş taslak (PDF yok), başka alanın seti, ön puanı bu
     setle hesaplanmamış ya da hesap bilgisi (on_puan.hesap) olmayan sonuç
     reddedilir. CRM yorumu ve bildirim yazılır.
  2. Ön hesaplama teslimden sonra istemciden değiştirilemez.
  3. Uzman seti onaylayınca form onaylı setle yeniden puanlanır →
     'dogrulandi' (kullanılan set kayıtta). Bunu atanmış kriter onay
     uzmanı (rolü 'member' olsa da) yapabilir; uzman olmayan üye yapamaz;
     başka dönemin onaylı setiyle yapılamaz.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const SAHIP = "00000000-0000-4000-8000-000000000d01";
const SATIS = "00000000-0000-4000-8000-000000000d02";
const UZMAN = "00000000-0000-4000-8000-000000000d06";
const KURUM = "00000000-0000-4000-8000-000000000da1";
const SATIS_CALISAN = "00000000-0000-4000-8000-000000000db2";
const FIRSAT = "00000000-0000-4000-8000-000000000dc1";
const ANAHTAR = "h".repeat(40);
const oku = (ad) => JSON.parse(readFileSync(new URL(`../fixtures/${ad}`, import.meta.url), "utf8"));
const V1 = oku("docentlik-arvoai-egitim.json");
const SAYFALAR = oku("uak/egitim-sayfa-metinleri.json");
const DUYURU = "https://www.uak.gov.tr/duyurular/2026-ekim-donemi";
const ALAN = "Eğitim Bilimleri";
const AYDINLATMA = {
  veri_sorumlusu: "AM Danışmanlık (veri sorumlusu), örnek adres.",
  amac: "Doçentlik başvurunuzun ön değerlendirmesi ve danışmanlık hizmeti.",
  hukuki_sebep: "KVKK m.5/2-c: sözleşmenin kurulması ve ifası.",
  toplama_yontemi: "Bu çevrim içi form ve yüklediğiniz belgeler.",
  aktarim: "Yurt içinde yalnızca danışmanınız ve uzman ekip; yurt dışına aktarım yok.",
  haklar: "KVKK m.11 kapsamındaki haklarınızı veri sorumlusuna başvurarak kullanabilirsiniz.",
};

let db;
before(async () => { db = await veritabani(); });
const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values ('${SAHIP}','s@x.com'),('${SATIS}','t@x.com'),('${UZMAN}','u@x.com');
    insert into public.plans (code, name, description) values ('starter','B','');
    insert into public.organizations (id,name,slug,status,plan_code) values ('${KURUM}','AM','am-onh','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${SATIS}','member'),('${KURUM}','${UZMAN}','member');
    insert into public.hr_employees (id,organization_id,user_id,full_name,employment_status,can_receive_sales_requests) values
      ('${SATIS_CALISAN}','${KURUM}','${SATIS}','Merve Satış','active',true);
    insert into public.crm_opportunities (id,organization_id,title,customer_name,created_by,assigned_employee_id) values
      ('${FIRSAT}','${KURUM}','Doçentlik başvuru danışmanlığı','Dr. Can Öztürk','${SAHIP}','${SATIS_CALISAN}');
    insert into public.docentlik_kurum_ayarlari (organization_id, aydinlatma, aydinlatma_surum, aydinlatma_onay_at)
      values ('${KURUM}', '${JSON.stringify(AYDINLATMA).replace(/'/g, "''")}'::jsonb, 1, now());
  `);
  await rol(db, "authenticated", SAHIP);
  await db.query(`select public.docentlik_kriter_uzmani_ata($1,$2,true)`, [KURUM, UZMAN]);
}

/* Personelin PDF yüklemesi (docentlik-pdf-surum.test.mjs ile aynı). */
async function pdfTaslagi(donem, durum = "pdf") {
  await rol(db, "authenticated", SATIS);
  const b = V1.belgeler[0];
  await db.query(`select public.docentlik_kriter_belgesi_kaydet($1,$2,$3,$4,$5::jsonb)`, [KURUM, b.url, b.ad ?? "ÜAK", b.sha256, JSON.stringify(SAYFALAR[b.url])]);
  const k = structuredClone(V1.kurallar);
  k.belge = { ad: "Tablo 1 · Eğitim Bilimleri", tablo_url: b.url, hazirlanan_donem: donem };
  k.cikarim = { saglayici: "test", model: null, tarih: "2026-12-15T09:00:00Z", pdfler: [{ url: b.url, ad: "x", sha256: b.sha256, sayfa_sayisi: 5 }], tamam: 93, sorunlu: 0 };
  return (await tek(`select * from public.docentlik_kriter_pdf_taslagi($1,$2,1,$3,$4,null,'Eğitim Bilimleri · ÜAK Tablo 1',$5::jsonb,$6)`,
    [KURUM, ALAN, donem, durum, JSON.stringify(k), b.sha256])).id;
}

async function formAc(anahtar = ANAHTAR) {
  await rol(db, "authenticated", SATIS);
  const id = (await tek(`select public.docentlik_formu_olustur($1,'Dr. Can Öztürk','c@x.com',$2,'2026-10',14,$3,false) as id`, [FIRSAT, ALAN, anahtar])).id;
  await rol(db, "service_role");
  await db.query(`select public.arvo_docentlik_aydinlatma_okundu($1, 1)`, [anahtar]);
  return id;
}

const onPuan = (setId, ek = {}) => JSON.stringify({ kriter: { id: setId, ad: "EB", surum: 1 }, toplam: 82, doktoraSonrasi: 70, maddeler: [], kosullar: [], hesap: { mod: "on_hesap", durum: "inceleme_gerekli" }, ...ek });
const teslim = `select public.arvo_docentlik_teslim($1,'{"a":1}'::jsonb,$2,'2026-10',$3,$4::jsonb,'Ön hesaplama · PDF ile kontrol edin: 82') as d`;

/* Seti uzman onayına kadar götürür (dönem, gönderim, desteklenmeyen çözümü, kural kural uygun, onay). */
async function onayaKadar(id) {
  await rol(db, "authenticated", SATIS);
  await db.query(`select public.docentlik_kriter_incelemeye_gonder($1)`, [id]);
  await rol(db, "postgres");
  const s = await tek(`select kurallar from public.docentlik_kriter_setleri where id=$1`, [id]);
  const c = structuredClone(s.kurallar);
  for (const d of c.desteklenmeyen) d.cozum = { karar: "elle", notu: "Uzman belgelerden elle değerlendirir", at: "2026-12-15T10:00:00Z" };
  await rol(db, "authenticated", UZMAN);
  await db.query(`select public.docentlik_kriter_kurali_duzelt($1,$2::jsonb,$3::text[],$4::jsonb)`, [id, JSON.stringify(c), [], JSON.stringify({ yer: "destek:*", notu: "elle" })]);
  await rol(db, "postgres");
  const ys = (await tek(`select array_agg(r.yer) as y from public.docentlik_kriter_setleri s, private.arvo_docentlik_kural_kaynaklari(s.kurallar) r where s.id=$1`, [id])).y;
  await rol(db, "authenticated", UZMAN);
  await db.query(`select public.docentlik_kriter_kurali_incele($1,$2::text[],'uygun',null)`, [id, ys]);
  await db.query(`select public.docentlik_kriter_setini_dogrula($1,'ÜAK Tablo 1 · Eğitim Bilimleri',$2,current_date,'Kural kural karşılaştırıldı')`, [id, DUYURU]);
}

describe("doçentlik otomatik ön hesaplama", () => {
  test("PDF taslağıyla teslim 'on_hesap'; elle taslak, başka alan, set uyuşmayan ya da hesapsız ön puan reddedilir; CRM yorumu ve bildirim yazılır", () => islem(db, async () => {
    await tohum();
    const pdfSet = await pdfTaslagi("2026-10");
    await rol(db, "postgres");
    const elle = (await tek(`insert into public.docentlik_kriter_setleri (organization_id,temel_alan,donem,surum,ad,kurallar,tur,durum)
      values ($1,$2,'2026-10',9,'Elle hazırlanmış taslak',$3::jsonb,'resmi','taslak') returning id`, [KURUM, ALAN, JSON.stringify(V1.kurallar)])).id;
    const baskaAlan = (await tek(`insert into public.docentlik_kriter_setleri (organization_id,temel_alan,donem,surum,ad,kurallar,tur,durum,kaynak_sha256)
      values ($1,'Sosyal Bilimler','2026-10',1,'Sosyal Bilimler seti',$2::jsonb,'resmi','taslak',repeat('b',64)) returning id`, [KURUM, JSON.stringify(V1.kurallar)])).id;
    await formAc();
    await rol(db, "service_role");
    await reddedilir(db, teslim, [ANAHTAR, ALAN, elle, onPuan(elle)], /doğrulanmış değil/);
    await reddedilir(db, teslim, [ANAHTAR, ALAN, baskaAlan, onPuan(baskaAlan)], /doğrulanmış değil/);
    await reddedilir(db, teslim, [ANAHTAR, ALAN, pdfSet, onPuan(baskaAlan)], /hesaplanamadı/);
    await reddedilir(db, teslim, [ANAHTAR, ALAN, pdfSet, onPuan(pdfSet, { hesap: null })], /hesaplanamadı/);
    // Eskiden anahtar hiç yoksa jsonb_typeof(NULL) <> 'object' NULL veriyor ve denetim geçiyordu.
    const hesapsiz = JSON.parse(onPuan(pdfSet)); delete hesapsiz.hesap;
    await reddedilir(db, teslim, [ANAHTAR, ALAN, pdfSet, JSON.stringify(hesapsiz)], /hesaplanamadı/);
    assert.equal((await tek(teslim, [ANAHTAR, ALAN, pdfSet, onPuan(pdfSet)])).d, "on_hesap");
    await rol(db, "postgres");
    const f = await tek(`select kriter_durumu, kriter_set_id, on_puan->>'toplam' as t from public.docentlik_formlari where opportunity_id=$1`, [FIRSAT]);
    assert.deepEqual(f, { kriter_durumu: "on_hesap", kriter_set_id: pdfSet, t: "82" });
    assert.match((await tek(`select body from public.crm_internal_comments where opportunity_id=$1`, [FIRSAT])).body, /Ön hesaplama · PDF ile kontrol edin/);
    assert.match((await tek(`select message from public.notifications where category='docentlik_formu' order by created_at desc limit 1`)).message, /ön hesaplama hazır, PDF ile kontrol edin/);
  }));

  test("başka dönemin PDF taslağıyla da ön hesaplanır; ön hesaplama istemciden değiştirilemez", () => islem(db, async () => {
    await tohum();
    const mart = await pdfTaslagi("2026-03");
    await formAc();
    await rol(db, "service_role");
    assert.equal((await tek(teslim, [ANAHTAR, ALAN, mart, onPuan(mart)])).d, "on_hesap");
    await rol(db, "postgres");
    await reddedilir(db, `update public.docentlik_formlari set on_puan = on_puan || '{"toplam":200}'::jsonb where opportunity_id=$1`, [FIRSAT], /ön puanı ve beyanı değiştirilemez/);
    await reddedilir(db, `update public.docentlik_formlari set kriter_durumu='dogrulandi' where opportunity_id=$1`, [FIRSAT], /ön puanı ve beyanı değiştirilemez/);
  }));

  test("set onaylanınca: atanmış uzman (member rolünde) onaylı setle yeniden puanlar → 'dogrulandi'; uzman olmayan üye ve başka dönemin seti reddedilir", () => islem(db, async () => {
    await tohum();
    const set = await pdfTaslagi("2026-10");
    const id = await formAc();
    await rol(db, "service_role");
    await db.query(teslim, [ANAHTAR, ALAN, set, onPuan(set)]);
    const puanla = `select public.docentlik_onayli_setle_puanla($1,$2,$3::jsonb,$4)`;
    // Onaydan önce: set taslak.
    await reddedilir(db, puanla, [id, set, onPuan(set, { hesap: { mod: "onayli", durum: "dogrulandi" } }), UZMAN], /onayladığı kriter seti yok/);
    await onayaKadar(set);
    await rol(db, "service_role");
    await reddedilir(db, puanla, [id, set, onPuan(set), SATIS], /yalnızca yetkili uzman/);
    await db.query(puanla, [id, set, onPuan(set, { toplam: 85, kriter: { id: set, ad: "EB", surum: 1 }, hesap: { mod: "onayli", durum: "dogrulandi", onceki: { toplam: 82 } } }), UZMAN]);
    await rol(db, "postgres");
    const f = await tek(`select kriter_durumu, kriter_set_id, on_puan->>'toplam' as t, on_puan->'hesap'->'onceki'->>'toplam' as o, puanlama_at is not null as p from public.docentlik_formlari where id=$1`, [id]);
    assert.deepEqual(f, { kriter_durumu: "dogrulandi", kriter_set_id: set, t: "85", o: "82", p: true });
    // Doğrulandıktan sonra ikinci kez puanlanmaz.
    await rol(db, "service_role");
    await reddedilir(db, puanla, [id, set, onPuan(set), UZMAN], /bekleyen ya da ön hesaplanmış/);
  }));

  test("başka dönemin onaylı setiyle ön hesaplanan form o setle 'Doğrulandı' olamaz", () => islem(db, async () => {
    await tohum();
    const mart = await pdfTaslagi("2026-03");
    await rol(db, "authenticated", SATIS);
    await onayaKadar(mart);
    const id = await formAc();
    await rol(db, "service_role");
    assert.equal((await tek(teslim, [ANAHTAR, ALAN, mart, onPuan(mart)])).d, "on_hesap", "başka dönemin onaylı seti ön hesaplamaya girer");
    await reddedilir(db, `select public.docentlik_onayli_setle_puanla($1,$2,$3::jsonb,$4)`, [id, mart, onPuan(mart), UZMAN], /onayladığı kriter seti yok/);
  }));
});
