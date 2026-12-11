/*
  PRİM KURALLARI VE HAKEDİŞ ONAYI (migration 20261210203332, 10.12.2026).

  Sabitlenen:
   - operasyon atama geçmişi tetikleyiciyle tutulur (yeniden atama eski
     satırı kapatır, yenisini açar);
   - imza anındaki satış temsilcisi sözleşmeye yazılır ve panelden
     değiştirilemez; boşsa yalnız prim onay yetkilisi, DAYANAKLA ve kayıt
     tutan işlevle doğrular (11.12.2026);
   - talep atama geçmişi tetikleyiciyle tutulur; eski imzalı sözleşmeye
     temsilci yalnız geçmiş imza anını kapsıyorsa yazılır;
   - iadenin kaynağı aynı müşterinin bir tahsilatı olmalı;
   - onay işlevi: ilk onay satır + hakediş yazar; AYNI yük tekrar
     gönderilince hiçbir şey yazmaz; tutar değişince fark kadar düzeltme
     satırı İLK hakedişe bağlanır; 0 hedefi negatif düzeltme yazar;
     negatif toplam hakediş açmaz, sonraki pozitif onayda mahsup edilir;
     dövizli satır ayrı hakediş olur; satış ve operasyon ayrı hakediş olur;
   - yetkisiz (çalışan, şef) onaylayamaz; başka kurumun personeline satır
     yazılamaz; personel yalnızca kendi prim satırını görür; başka kurum
     hiçbirini görmez; prim kuralını yalnız kural yetkilisi yazar.
  Eşzamanlı onay PGlite'ta ölçülemez (tek bağlantı); işlev kilidi
  (pg_advisory_xact_lock) ve (kurum, anahtar, sürüm) tekilliği taşıyor —
  ikincisini burada doğrudan sınıyoruz.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const SAHIP = "00000000-0000-4000-8000-0000000b7001";
const YONETICI = "00000000-0000-4000-8000-0000000b7002";
const SEF = "00000000-0000-4000-8000-0000000b7003";
const CALISAN = "00000000-0000-4000-8000-0000000b7004";
const OTEKI_SAHIP = "00000000-0000-4000-8000-0000000b7005";
const KURUM = "00000000-0000-4000-8000-0000000b7101";
const OTEKI_KURUM = "00000000-0000-4000-8000-0000000b7102";
const SATISCI = "00000000-0000-4000-8000-0000000b7201";
const OPERASYONCU = "00000000-0000-4000-8000-0000000b7202";
const IKINCI_SATISCI = "00000000-0000-4000-8000-0000000b7203";
const DISARIDAN = "00000000-0000-4000-8000-0000000b7204";
const FIRSAT = "00000000-0000-4000-8000-0000000b7301";
const SOZLESME = "00000000-0000-4000-8000-0000000b7401";
const CARI = "00000000-0000-4000-8000-0000000b7501";
const OTEKI_CARI = "00000000-0000-4000-8000-0000000b7502";
const KURAL = "00000000-0000-4000-8000-0000000b7601";
const TEKLIF = "00000000-0000-4000-8000-0000000b7701";

let db;
before(async () => { db = await veritabani(); });

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values
      ('${SAHIP}', 'p-sahip@x.co'), ('${YONETICI}', 'p-yonetici@x.co'), ('${SEF}', 'p-sef@x.co'),
      ('${CALISAN}', 'p-calisan@x.co'), ('${OTEKI_SAHIP}', 'p-oteki@x.co');
    insert into public.plans (code, name, description) values ('starter', 'Başlangıç', '') on conflict do nothing;
    insert into public.organizations (id, name, slug, status, plan_code) values
      ('${KURUM}', 'Kurum', 'kurum-prim', 'active', 'starter'), ('${OTEKI_KURUM}', 'Öteki', 'kurum-prim2', 'active', 'starter');
    insert into public.organization_memberships (organization_id, user_id, role) values
      ('${KURUM}', '${SAHIP}', 'owner'), ('${KURUM}', '${YONETICI}', 'admin'),
      ('${KURUM}', '${SEF}', 'manager'), ('${KURUM}', '${CALISAN}', 'member'),
      ('${OTEKI_KURUM}', '${OTEKI_SAHIP}', 'owner');
    insert into public.hr_employees (id, organization_id, full_name, user_id, employment_type, employment_status) values
      ('${SATISCI}', '${KURUM}', 'Satışçı', null, 'full_time', 'active'),
      ('${OPERASYONCU}', '${KURUM}', 'Operasyoncu', '${CALISAN}', 'full_time', 'active'),
      ('${IKINCI_SATISCI}', '${KURUM}', 'İkinci Satışçı', null, 'full_time', 'active'),
      ('${DISARIDAN}', '${OTEKI_KURUM}', 'Dışarıdan', null, 'full_time', 'active');
    insert into public.crm_opportunities (id, organization_id, title, customer_name, contact_email, created_by, assigned_employee_id)
      values ('${FIRSAT}', '${KURUM}', 'Tez', 'Ayşe', 'a@x.co', '${SAHIP}', '${SATISCI}');
    insert into public.account_parties (id, organization_id, party_type, name, created_by) values
      ('${CARI}', '${KURUM}', 'customer', 'Ayşe', '${SAHIP}'), ('${OTEKI_CARI}', '${KURUM}', 'customer', 'Başka', '${SAHIP}');
    insert into public.hr_prim_kurallari (id, organization_id, ad, ekip, tur, olay, gecerli_bas, oran)
      values ('${KURAL}', '${KURUM}', 'Atama %5', 'operasyon', 'atama_yuzde', 'atama', '2026-01-01', 5);
  `);
}

/** Onay yükünün bir satırı (hesap tarafının ürettiği biçim). */
const satir = (ek = {}) => ({
  anahtar: `k:${KURAL}:is:w1:${OPERASYONCU}`, employee_id: OPERASYONCU, ekip: "operasyon", kural_id: KURAL,
  kural_ozeti: { ad: "Atama %5", tur: "atama_yuzde", oran: 5 }, kaynak_turu: "is", kaynak_id: null, kaynak_ref: "İş 1",
  olay_tarihi: "2026-12-03", donem: "2026-12-01", matrah: 2000000, oran: 5, sabit_tutar: null, tutar: 100000,
  para_birimi: "TRY", bilesenler: { aciklama: "₺20.000 × %5" }, ...ek,
});
const onayla = (satirlar, donem = "2026-12-01") =>
  db.query(`select public.prim_hesabini_onayla($1, $2, $3::jsonb, '{}'::jsonb, 'Aralık 2026') as s`, [KURUM, donem, JSON.stringify(satirlar)]).then((r) => r.rows[0].s);
const hakedisler = () => db.query(`select employee_id, tutar::int, para_birimi, prim_ekip, kaynak, aciklama from public.hr_hakedisler where organization_id=$1 order by aciklama, para_birimi`, [KURUM]).then((r) => r.rows);
const satirlar = (anahtar) => db.query(`select surum, tutar::int, hakedis_id, duzeltilen_satir_id from public.hr_prim_satirlari where anahtar=$1 order by surum`, [anahtar]).then((r) => r.rows);

describe("kaynak veri", () => {
  test("operasyon atama geçmişi: atama açar, yeniden atama kapatıp yenisini açar", () => islem(db, async () => {
    await tohum();
    const { rows: [is] } = await db.query(`insert into public.operation_workflows (organization_id, title, status, created_by, assigned_employee_id) values ($1, 'İş', 'planned', $2, $3) returning id`, [KURUM, SAHIP, OPERASYONCU]);
    await db.query(`update public.operation_workflows set assigned_employee_id=$1 where id=$2`, [SATISCI, is.id]);
    const { rows } = await db.query(`select employee_id, bitti is not null as kapali from public.operasyon_atama_gecmisi where workflow_id=$1 order by basladi, kapali desc`, [is.id]);
    assert.deepEqual(rows.map((r) => [r.employee_id, r.kapali]), [[OPERASYONCU, true], [SATISCI, false]]);
  }));

  test("imza anındaki temsilci yazılır; panelden değişmez, boşsa yalnız yetkili doğrular", () => islem(db, async () => {
    await tohum();
    await db.query(`insert into public.crm_proposals (id, organization_id, opportunity_id, proposal_no, title, access_token_hash, created_by, status, amount)
      values ($1, $2, $3, 'TKL-P-1', 'Tez', 'y', $4, 'accepted', 2000000)`, [TEKLIF, KURUM, FIRSAT, SAHIP]);
    await db.query(`insert into public.crm_contracts (id, organization_id, opportunity_id, proposal_id, contract_no, title, access_token_hash, amount, status, start_date, created_by, tracking_code)
      values ($1, $2, $3, $5, 'SOZ-P-1', 'Tez', 'x', 2000000, 'sent', current_date, $4, 'PRM001')`, [SOZLESME, KURUM, FIRSAT, SAHIP, TEKLIF]);
    await db.query(`update public.crm_contracts set status='signed', signed_at=now() where id=$1`, [SOZLESME]);
    let { rows: [s] } = await db.query(`select imza_temsilcisi_id from public.crm_contracts where id=$1`, [SOZLESME]);
    assert.equal(s.imza_temsilcisi_id, SATISCI);
    // Fırsatın temsilcisi sonradan değişti: sözleşmedeki imza temsilcisi aynı kalır.
    await db.query(`update public.crm_opportunities set assigned_employee_id=$1 where id=$2`, [IKINCI_SATISCI, FIRSAT]);
    ({ rows: [s] } = await db.query(`select imza_temsilcisi_id from public.crm_contracts where id=$1`, [SOZLESME]));
    assert.equal(s.imza_temsilcisi_id, SATISCI);
    await rol(db, "authenticated", YONETICI);
    await reddedilir(db, `update public.crm_contracts set imza_temsilcisi_id=$1 where id=$2`, [IKINCI_SATISCI, SOZLESME], /değiştirilemez/);
  }));

  /* Sözleşmeyi imzalı ama temsilcisi BOŞ hâle getirir: migration öncesi imzalanmış kaydın durumu. */
  async function eskiImzali({ imza = "2026-11-10T10:00:00Z" } = {}) {
    await db.query(`insert into public.crm_proposals (id, organization_id, opportunity_id, proposal_no, title, access_token_hash, created_by, status, amount)
      values ($1, $2, $3, 'TKL-P-1', 'Tez', 'y', $4, 'accepted', 2000000)`, [TEKLIF, KURUM, FIRSAT, SAHIP]);
    await db.query(`insert into public.crm_contracts (id, organization_id, opportunity_id, proposal_id, contract_no, title, access_token_hash, amount, status, start_date, created_by, tracking_code, signed_at)
      values ($1, $2, $3, $5, 'SOZ-P-1', 'Tez', 'x', 2000000, 'signed', current_date, $4, 'PRM001', $6)`, [SOZLESME, KURUM, FIRSAT, SAHIP, TEKLIF, imza]);
    await db.query(`alter table public.crm_contracts disable trigger arvo_imza_temsilcisi`);
    await db.query(`update public.crm_contracts set imza_temsilcisi_id=null where id=$1`, [SOZLESME]);
    await db.query(`alter table public.crm_contracts enable trigger arvo_imza_temsilcisi`);
    // İmzadan SONRA talep ikinci satışçıya devredildi.
    await db.query(`update public.crm_opportunities set assigned_employee_id=$1 where id=$2`, [IKINCI_SATISCI, FIRSAT]);
  }
  const temsilci = () => db.query(`select imza_temsilcisi_id from public.crm_contracts where id=$1`, [SOZLESME]).then((r) => r.rows[0].imza_temsilcisi_id);

  test("talep atama geçmişi tetikleyiciyle tutulur; panel yazamaz", () => islem(db, async () => {
    await tohum();
    await db.query(`update public.crm_opportunities set assigned_employee_id=$1 where id=$2`, [IKINCI_SATISCI, FIRSAT]);
    await db.query(`update public.crm_opportunities set assigned_employee_id=null where id=$1`, [FIRSAT]);
    const { rows } = await db.query(`select employee_id, bitti is not null as kapali from public.crm_talep_atama_gecmisi where opportunity_id=$1 order by basladi, kapali desc, employee_id nulls last`, [FIRSAT]);
    assert.deepEqual(rows.map((r) => [r.employee_id, r.kapali]), [[SATISCI, true], [IKINCI_SATISCI, true], [null, false]]);
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, `insert into public.crm_talep_atama_gecmisi (organization_id, opportunity_id, employee_id, basladi) values ($1, $2, $3, '2026-01-01')`, [KURUM, FIRSAT, SATISCI], /permission denied/);
    await reddedilir(db, `update public.crm_talep_atama_gecmisi set employee_id=$1`, [SATISCI], /permission denied/);
  }));

  test("migration öncesi imzalı + sonradan devredilmiş, GEÇMİŞ YOK: kimseye yazılmaz (bugünkü sorumluya da)", () => islem(db, async () => {
    await tohum();
    await eskiImzali();
    // Kapsam migration anında başlar: başlangıç satırı şimdiden, imza ondan önce.
    await db.query(`delete from public.crm_talep_atama_gecmisi where opportunity_id=$1`, [FIRSAT]);
    await db.query(`insert into public.crm_talep_atama_gecmisi (organization_id, opportunity_id, employee_id, basladi, kaynak) values ($1, $2, $3, now(), 'baslangic')`, [KURUM, FIRSAT, IKINCI_SATISCI]);
    const { rows: [{ n }] } = await db.query(`select private.imza_temsilcilerini_gecmisten_yaz() as n`);
    assert.equal(n, 0);
    assert.equal(await temsilci(), null);
  }));

  test("migration öncesi imzalı + sonradan devredilmiş, GEÇMİŞ İMZA ANINI KAPSIYOR: imzadaki temsilciye yazılır", () => islem(db, async () => {
    await tohum();
    await eskiImzali();
    await db.query(`delete from public.crm_talep_atama_gecmisi where opportunity_id=$1`, [FIRSAT]);
    await db.query(`insert into public.crm_talep_atama_gecmisi (organization_id, opportunity_id, employee_id, basladi, bitti) values
      ($1, $2, $3, '2026-11-01T09:00:00Z', '2026-11-15T09:00:00Z'), ($1, $2, $4, '2026-11-15T09:00:00Z', null)`, [KURUM, FIRSAT, SATISCI, IKINCI_SATISCI]);
    const { rows: [{ n }] } = await db.query(`select private.imza_temsilcilerini_gecmisten_yaz() as n`);
    assert.equal(n, 1);
    assert.equal(await temsilci(), SATISCI, "bugünkü sorumlu (ikinci satışçı) değil, imza anındaki");
  }));

  test("imza anında talep atanmamışsa geçmiş kapsasa da yazılmaz", () => islem(db, async () => {
    await tohum();
    await eskiImzali();
    await db.query(`delete from public.crm_talep_atama_gecmisi where opportunity_id=$1`, [FIRSAT]);
    await db.query(`insert into public.crm_talep_atama_gecmisi (organization_id, opportunity_id, employee_id, basladi, bitti) values
      ($1, $2, null, '2026-11-01T09:00:00Z', '2026-11-15T09:00:00Z'), ($1, $2, $3, '2026-11-15T09:00:00Z', null)`, [KURUM, FIRSAT, IKINCI_SATISCI]);
    await db.query(`select private.imza_temsilcilerini_gecmisten_yaz()`);
    assert.equal(await temsilci(), null);
  }));

  test("elle doğrulama: doğrudan yazma kapalı; yetki, dayanak ve kayıt zorunlu; ikinci kez yapılamaz", () => islem(db, async () => {
    await tohum();
    await eskiImzali();
    const dogrula = (personel, dayanak) => db.query(`select public.imza_temsilcisini_dogrula($1, $2, $3)`, [SOZLESME, personel, dayanak]);
    await rol(db, "authenticated", YONETICI);
    await reddedilir(db, `update public.crm_contracts set imza_temsilcisi_id=$1 where id=$2`, [SATISCI, SOZLESME], /dayanakla/);
    await rol(db, "authenticated", CALISAN);
    await reddedilir(db, `select public.imza_temsilcisini_dogrula($1, $2, $3)`, [SOZLESME, SATISCI, "İmzalı teklif e-postası 08.11"], /yetkiniz yok/);
    await rol(db, "authenticated", YONETICI);
    await reddedilir(db, `select public.imza_temsilcisini_dogrula($1, $2, $3)`, [SOZLESME, SATISCI, "kısa"], /Dayanak/);
    await reddedilir(db, `select public.imza_temsilcisini_dogrula($1, $2, $3)`, [SOZLESME, DISARIDAN, "İmzalı teklif e-postası 08.11"], /bu kuruma ait değil/);
    await dogrula(SATISCI, "  İmzalı teklif e-postası 08.11, satış müdürü onayı  ");
    await rol(db, "postgres");
    assert.equal(await temsilci(), SATISCI);
    const { rows: [k] } = await db.query(`select employee_id, employee_adi, talebin_temsilcisi_id, dayanak, dogrulayan from public.crm_imza_temsilcisi_dogrulamalari where contract_id=$1`, [SOZLESME]);
    assert.deepEqual(k, { employee_id: SATISCI, employee_adi: "Satışçı", talebin_temsilcisi_id: IKINCI_SATISCI, dayanak: "İmzalı teklif e-postası 08.11, satış müdürü onayı", dogrulayan: YONETICI });
    await rol(db, "authenticated", YONETICI);
    await reddedilir(db, `select public.imza_temsilcisini_dogrula($1, $2, $3)`, [SOZLESME, IKINCI_SATISCI, "İkinci deneme, başka kişi"], /zaten kayıtlı/);
    await reddedilir(db, `insert into public.crm_imza_temsilcisi_dogrulamalari (organization_id, contract_id, employee_adi, dayanak) values ($1, $2, 'x', 'uydurma kayıt yazılamaz')`, [KURUM, SOZLESME], /permission denied/);
    // Başka kurumun sahibi kaydı göremez.
    await rol(db, "authenticated", OTEKI_SAHIP);
    const { rows: gorunen } = await db.query(`select 1 from public.crm_imza_temsilcisi_dogrulamalari`);
    assert.equal(gorunen.length, 0);
  }));

  test("iadenin kaynağı aynı müşterinin tahsilatı olmalı", () => islem(db, async () => {
    await tohum();
    const ekle = (cari, tur, kaynak, tip = "payment") => db.query(
      `insert into public.account_entries (organization_id, party_id, entry_type, amount, source_type, reference_no, description, created_by, iade_kaynak_id)
       values ($1, $2, $3, 100000, $4, 'R:' || gen_random_uuid(), 'Müşteri hareketi', $5, $6) returning id`, [KURUM, cari, tur, tip, SAHIP, kaynak]).then((r) => r.rows[0].id);
    const tahsilat = await ekle(CARI, "credit", null);
    await ekle(CARI, "debit", tahsilat, "adjustment");
    await reddedilir(db, `insert into public.account_entries (organization_id, party_id, entry_type, amount, source_type, reference_no, description, created_by, iade_kaynak_id)
       values ($1, $2, 'debit', 100000, 'adjustment', 'R:x2', 'Müşteri hareketi', $3, $4)`, [KURUM, OTEKI_CARI, SAHIP, tahsilat], /aynı müşterinin/);
  }));
});

describe("onay işlevi", () => {
  test("ilk onay yazar, tekrar onay yazmaz, değişiklik düzeltme olarak ilk hakedişe bağlanır", () => islem(db, async () => {
    await tohum();
    await rol(db, "authenticated", YONETICI);
    const ilk = await onayla([satir()]);
    assert.deepEqual([ilk.yeni_satir, ilk.duzeltme, ilk.hakedis], [1, 0, 1]);
    const tekrar = await onayla([satir()]);
    assert.deepEqual([tekrar.yeni_satir, tekrar.duzeltme, tekrar.hakedis], [0, 0, 0], "aynı yük ikinci kez hiçbir şey yazmamalı");
    // Onay kaydı da kalmamalı (eskiden 0 satırlı bir hr_prim_hesaplari kaydı bırakıyordu).
    assert.equal(tekrar.hesap_id, null);
    assert.equal((await db.query(`select count(*)::int n from public.hr_prim_hesaplari where organization_id=$1`, [KURUM])).rows[0].n, 1);
    // Sözleşme tutarı değişti: hedef ₺1.500 → +₺500 düzeltme, ilk hakedişe bağlı.
    const degisen = await onayla([satir({ tutar: 150000 })]);
    assert.deepEqual([degisen.yeni_satir, degisen.duzeltme, degisen.hakedis], [0, 1, 0]);
    // İş iptal edildi: hedef 0 → −₺1.500 düzeltme.
    await onayla([satir({ tutar: 0 })]);
    await rol(db, "postgres");
    const s = await satirlar(satir().anahtar);
    assert.deepEqual(s.map((x) => [x.surum, x.tutar]), [[0, 100000], [1, 50000], [2, -150000]]);
    assert.ok(s.every((x) => x.hakedis_id === s[0].hakedis_id), "düzeltmeler ilk hakedişe bağlı");
    assert.equal(s[1].duzeltilen_satir_id, (await db.query(`select id from public.hr_prim_satirlari where anahtar=$1 and surum=0`, [satir().anahtar])).rows[0].id);
    assert.deepEqual((await hakedisler()).map((h) => h.tutar), [100000], "hakedişin kendisi değişmez; fark düzeltme satırında");
  }));

  test("tekillik son savunma: aynı anahtar ve sürüm ikinci kez yazılamaz", () => islem(db, async () => {
    await tohum();
    await rol(db, "authenticated", YONETICI);
    await onayla([satir()]);
    await rol(db, "postgres");
    await reddedilir(db, `insert into public.hr_prim_satirlari (organization_id, employee_id, donem, islenen_donem, ekip, kural_ozeti, kaynak_turu, tutar, anahtar, surum, hesap_id)
      select organization_id, employee_id, donem, islenen_donem, ekip, kural_ozeti, kaynak_turu, tutar, anahtar, 0, hesap_id from public.hr_prim_satirlari where anahtar=$1`, [satir().anahtar], /duplicate key|unique/);
  }));

  test("satış ve operasyon, TL ve döviz ayrı hakediş; negatif toplam beklemeye alınır, sonra mahsup edilir", () => islem(db, async () => {
    await tohum();
    await rol(db, "authenticated", SAHIP);
    await onayla([
      satir(),
      satir({ anahtar: `k:${KURAL}:is:w2:${OPERASYONCU}`, tutar: 250000, para_birimi: "USD" }),
      satir({ anahtar: `k:x:sozlesme:s1:${OPERASYONCU}`, ekip: "satis", kural_id: null, kaynak_turu: "sozlesme", tutar: 40000 }),
    ]);
    let h = await hakedisler();
    assert.deepEqual(h.map((x) => [x.prim_ekip, x.para_birimi, x.tutar]), [["operasyon", "TRY", 100000], ["operasyon", "USD", 250000], ["satis", "TRY", 40000]]);
    assert.ok(h.every((x) => x.kaynak === "prim"));
    // Ocak: yalnızca iade (−₺600) → hakediş yok; Şubat: +₺1.000 → ₺400 net hakediş.
    const iade = await onayla([satir({ anahtar: `k:x:iade:i1:${SATISCI}`, employee_id: SATISCI, ekip: "satis", kural_id: null, kaynak_turu: "iade", tutar: -60000, donem: "2027-01-01" })], "2027-01-01");
    assert.equal(iade.hakedis, 0);
    const sonraki = await onayla([satir({ anahtar: `k:x:tahsilat:t2:${SATISCI}`, employee_id: SATISCI, ekip: "satis", kural_id: null, kaynak_turu: "tahsilat", tutar: 100000, donem: "2027-02-01" })], "2027-02-01");
    assert.equal(sonraki.hakedis, 1);
    h = (await hakedisler()).filter((x) => x.employee_id === SATISCI);
    assert.deepEqual(h.map((x) => x.tutar), [40000]);
  }));

  test("yetkisiz onaylayamaz, başka kurumun personeline yazılamaz", () => islem(db, async () => {
    await tohum();
    for (const kim of [CALISAN, SEF]) {
      await rol(db, "authenticated", kim);
      await reddedilir(db, `select public.prim_hesabini_onayla($1, '2026-12-01', $2::jsonb)`, [KURUM, JSON.stringify([satir()])], /yetkiniz yok/);
    }
    await rol(db, "authenticated", OTEKI_SAHIP);
    await reddedilir(db, `select public.prim_hesabini_onayla($1, '2026-12-01', $2::jsonb)`, [KURUM, JSON.stringify([satir()])], /yetkiniz yok/);
    await rol(db, "authenticated", YONETICI);
    await reddedilir(db, `select public.prim_hesabini_onayla($1, '2026-12-01', $2::jsonb)`, [KURUM, JSON.stringify([satir({ employee_id: DISARIDAN })])], /kuruma ait değil/);
    await reddedilir(db, `select public.prim_hesabini_onayla($1, '2026-12-15', $2::jsonb)`, [KURUM, JSON.stringify([satir()])], /ilk günü/);
  }));

  test("tabloyu yalnız prim yetkilisi okur; personel kendi SONUCUNU matrahsız işlevden görür; başka kurum hiçbirini; satırı panelden yazamaz", () => islem(db, async () => {
    await tohum();
    await rol(db, "authenticated", YONETICI);
    await onayla([satir(), satir({ anahtar: `k:${KURAL}:is:w9:${SATISCI}`, employee_id: SATISCI })]);
    const say = async (kim) => { await rol(db, "authenticated", kim); return (await db.query(`select employee_id from public.hr_prim_satirlari`)).rows.map((r) => r.employee_id); };
    // Eskiden çalışan kendi satırını tablodan okuyordu: matrah (sözleşme tutarı) API'de açıktı.
    assert.deepEqual(await say(CALISAN), [], "çalışan tabloyu doğrudan okuyamamalı");
    await rol(db, "authenticated", CALISAN);
    const kendi = (await db.query(`select * from public.kendi_prim_satirlarim($1, null)`, [KURUM])).rows;
    assert.equal(kendi.length, 1, "kendi tek satırı");
    assert.equal(Number(kendi[0].tutar), 100000);
    assert.ok(!("matrah" in kendi[0]) && !("bilesenler" in kendi[0]), "sonuçta matrah ve bileşen yok");
    await rol(db, "authenticated", OTEKI_SAHIP);
    assert.equal((await db.query(`select * from public.kendi_prim_satirlarim($1, null)`, [KURUM])).rows.length, 0, "başka kurumun üyesi kendi kimliğiyle de satır alamaz");
    assert.equal((await say(SEF)).length, 2);
    assert.equal((await say(OTEKI_SAHIP)).length, 0);
    await rol(db, "authenticated", YONETICI);
    await reddedilir(db, `update public.hr_prim_satirlari set tutar = 1`, [], /permission denied/);
  }));

  test("prim kuralını yalnız kural yetkilisi yazar; şef okur, çalışan okuyamaz", () => islem(db, async () => {
    await tohum();
    const kuralYaz = () => db.query(`insert into public.hr_prim_kurallari (organization_id, ad, ekip, tur, olay, gecerli_bas, sabit_tutar) values ($1, 'Sabit', 'satis', 'satis_sabit', 'imza', '2026-01-01', 50000)`, [KURUM]);
    await rol(db, "authenticated", SEF);
    await reddedilir(db, `insert into public.hr_prim_kurallari (organization_id, ad, ekip, tur, olay, gecerli_bas, sabit_tutar) values ($1, 'Sabit', 'satis', 'satis_sabit', 'imza', '2026-01-01', 50000)`, [KURUM], /row-level security/);
    assert.equal((await db.query(`select id from public.hr_prim_kurallari`)).rows.length, 1);
    await rol(db, "authenticated", CALISAN);
    assert.equal((await db.query(`select id from public.hr_prim_kurallari`)).rows.length, 0);
    await rol(db, "authenticated", YONETICI);
    await kuralYaz();
  }));
});
