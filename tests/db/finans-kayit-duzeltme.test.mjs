// Finans kaydı düzeltme ve silme (20261218113733): yalnız Kurum Sahibi ve
// Yönetici; rol, kurum ve kayıt durumu işlevde yeniden denetlenir; bağlı
// kayıtlar (ödeme, yansıtma, fatura, sözleşme, hareket) silmeyi engeller;
// her değişiklik gerekçesiyle activity_logs'a yazılır. Taksit durumları
// account_entries tetikleyicileriyle yeniden hesaplanır.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const SAHIP = "00000000-0000-4000-8000-000000000001";
const YONETICI = "00000000-0000-4000-8000-000000000002";
const SEF = "00000000-0000-4000-8000-000000000003";
const YABANCI = "00000000-0000-4000-8000-000000000004";
const KURUM = "00000000-0000-4000-8000-0000000000a1";
const DIGER_KURUM = "00000000-0000-4000-8000-0000000000a2";
const FIRSAT = "00000000-0000-4000-8000-0000000000c1";
const IMZA = "data:image/png;base64," + "A".repeat(300);
const GEREKCE = "Yanlış tutar girilmiş, dekonta göre düzeltildi";

let db;
before(async () => {
  db = await veritabani();
});

const tek = async (sql, params = []) => (await db.query(sql, params)).rows[0];

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values ('${SAHIP}', 'sahip@example.com'), ('${YONETICI}', 'yonetici@example.com'),
      ('${SEF}', 'sef@example.com'), ('${YABANCI}', 'yabanci@example.com');
    insert into public.plans (code, name, description) values ('starter', 'Başlangıç', '');
    insert into public.organizations (id, name, slug, status, plan_code) values
      ('${KURUM}', 'Test Kurum', 'test-kurum', 'active', 'starter'),
      ('${DIGER_KURUM}', 'Diğer Kurum', 'diger-kurum', 'active', 'starter');
    insert into public.organization_memberships (organization_id, user_id, role) values
      ('${KURUM}', '${SAHIP}', 'owner'), ('${KURUM}', '${YONETICI}', 'admin'), ('${KURUM}', '${SEF}', 'manager'),
      ('${DIGER_KURUM}', '${YABANCI}', 'owner');
    insert into public.crm_opportunities (id, organization_id, title, customer_name, contact_phone, created_by)
      values ('${FIRSAT}', '${KURUM}', 'Tez', 'Esra Büyükelhan', '0544 545 23 86', '${SAHIP}');
  `);
}

/** Teklif → kabul → imza: 45.000 TL, 2 × 22.500. Sözleşme ve cari kimliği. */
async function imzalat() {
  await rol(db, "authenticated", SAHIP);
  const takvim = JSON.stringify([
    { sequence: 1, amount: 2250000, due_date: "2026-10-05" },
    { sequence: 2, amount: 2250000, due_date: "2026-11-05" },
  ]);
  const teklif = await tek(
    `select * from public.create_crm_proposal_v2($1, 'Tez', 'Kapsam', 4500000, 'included', 'custom', 'İki taksit', $2::jsonb, current_date + 30, null)`,
    [FIRSAT, takvim],
  );
  const { issue_crm_proposal_link: jeton } = await tek(`select public.issue_crm_proposal_link($1)`, [teklif.proposal_id]);
  const sonuc = await tek(`select * from public.respond_to_crm_proposal($1, 'accept')`, [jeton]);
  await rol(db, "anon");
  await db.query(`select public.mark_crm_contract_viewed($1)`, [sonuc.contract_token]);
  await tek(`select * from public.sign_crm_contract_v2($1, 'Esra Büyükelhan', $2, '10.0.0.1', 'Tarayıcı')`, [sonuc.contract_token, IMZA]);
  await rol(db, "postgres");
  const s = await tek(`select id, party_id from public.crm_contracts where id = $1`, [sonuc.contract_id]);
  return { sozlesme: s.id, cari: s.party_id };
}

async function tahsilatGir(cari, tutar, kim = SAHIP) {
  await rol(db, "authenticated", kim);
  const { id } = await tek(
    `insert into public.account_entries (organization_id, party_id, entry_type, amount, currency, source_type, reference_no, description, created_by, odeme_yontemi)
     values ($1, $2, 'credit', $3, 'TRY', 'payment', 'TAH:' || gen_random_uuid(), 'Müşteri tahsilatı', $4, 'havale_eft') returning id`,
    [KURUM, cari, tutar, kim],
  );
  await rol(db, "postgres");
  return id;
}

const durumlar = (cari) =>
  db.query(
    `select i.status from public.payment_installments i join public.payment_plans p on p.id = i.payment_plan_id
      where p.party_id = $1 order by i.installment_no`,
    [cari],
  ).then((r) => r.rows.map((x) => x.status));

const denetim = (id) => db.query(`select action, entity_type, metadata from public.activity_logs where entity_id = $1 order by id`, [String(id)]).then((r) => r.rows);

describe("finans kaydı düzeltme ve silme", () => {
  test("MEŞRU: yönetici elle tahsilatı düzeltir ve siler; taksitler yeniden hesaplanır, denetim yazılır", () =>
    islem(db, async () => {
      await tohum();
      const { cari } = await imzalat();
      const tahsilat = await tahsilatGir(cari, 4500000);
      assert.deepEqual(await durumlar(cari), ["paid", "paid"]);

      await rol(db, "authenticated", YONETICI);
      const etki = (await tek(`select public.finans_kayit_etkisi('tahsilat', $1) as e`, [tahsilat])).e;
      assert.equal(etki.duzenleme_engeli, null);
      assert.equal(etki.silme_engeli, null);
      assert.equal(etki.baglantilar.filter((b) => b.tur === "taksit").length, 2, "silinince açılacak iki taksit onayda listelenmeli");

      await db.query(`select public.finans_kayit_duzelt('tahsilat', $1, $2::jsonb, $3)`, [tahsilat, JSON.stringify({ tutar: 2250000, tarih: "2026-10-06", odeme_yontemi: "nakit", aciklama: "Düzeltildi" }), GEREKCE]);
      await rol(db, "postgres");
      assert.deepEqual(await durumlar(cari), ["paid", "pending"], "düzeltmeden sonra ikinci taksit açılmadı");
      const satir = await tek(`select amount, odeme_yontemi, transaction_date::text t from public.account_entries where id = $1`, [tahsilat]);
      assert.deepEqual([Number(satir.amount), satir.odeme_yontemi, satir.t], [2250000, "nakit", "2026-10-06"]);

      await rol(db, "authenticated", YONETICI);
      await db.query(`select public.finans_kayit_sil('tahsilat', $1, $2)`, [tahsilat, "Mükerrer kayıt, banka hareketinde yok"]);
      await rol(db, "postgres");
      assert.deepEqual(await durumlar(cari), ["pending", "pending"]);
      const kayitlar = await denetim(tahsilat);
      assert.deepEqual(kayitlar.map((k) => k.action), ["finans.duzelt", "finans.sil"]);
      assert.equal(kayitlar[0].entity_type, "finans.tahsilat");
      assert.equal(kayitlar[0].metadata.gerekce, GEREKCE);
      assert.equal(Number(kayitlar[0].metadata.once.tutar), 4500000);
      assert.equal(Number(kayitlar[0].metadata.sonra.tutar), 2250000);
    }));

  test("SALDIRI: yönetici olmayan (şef) ve başka kurum işlevi de tabloyu da kullanamaz", () =>
    islem(db, async () => {
      await tohum();
      const { cari } = await imzalat();
      const tahsilat = await tahsilatGir(cari, 1000000);

      await rol(db, "authenticated", SEF);
      await reddedilir(db, `select public.finans_kayit_etkisi('tahsilat', $1)`, [tahsilat], /yalnızca Kurum Sahibi ve Yönetici/);
      await reddedilir(db, `select public.finans_kayit_duzelt('tahsilat', $1, '{"tutar": 1}'::jsonb, $2)`, [tahsilat, GEREKCE], /yalnızca Kurum Sahibi ve Yönetici/);
      await reddedilir(db, `select public.finans_kayit_sil('tahsilat', $1, $2)`, [tahsilat, GEREKCE], /yalnızca Kurum Sahibi ve Yönetici/);
      // Tabloya doğrudan yazım da RLS'te elenir (satır değişmez).
      await db.query(`update public.account_entries set amount = 1 where id = $1`, [tahsilat]);
      await db.query(`delete from public.account_entries where id = $1`, [tahsilat]);

      await rol(db, "authenticated", YABANCI);
      await reddedilir(db, `select public.finans_kayit_sil('tahsilat', $1, $2)`, [tahsilat, GEREKCE], /Kayıt bulunamadı/);
      await rol(db, "postgres");
      assert.equal(Number((await tek(`select amount from public.account_entries where id = $1`, [tahsilat])).amount), 1000000);
      assert.equal((await denetim(tahsilat)).length, 0);

      // Yöneticinin yazdığı denetim kaydını şef okuyamaz.
      await rol(db, "authenticated", SAHIP);
      await db.query(`select public.finans_kayit_duzelt('tahsilat', $1, '{"tutar": 900000}'::jsonb, $2)`, [tahsilat, GEREKCE]);
      assert.equal((await db.query(`select 1 from public.activity_logs where entity_id = $1`, [tahsilat])).rows.length, 1);
      await rol(db, "authenticated", SEF);
      assert.equal((await db.query(`select 1 from public.activity_logs where entity_id = $1`, [tahsilat])).rows.length, 0);
      await rol(db, "postgres");
    }));

  test("kilitli kayıt, eksik gerekçe ve bağlı ödeme reddedilir", () =>
    islem(db, async () => {
      await tohum();
      const { cari, sozlesme } = await imzalat();
      await rol(db, "postgres");
      const borc = await tek(`select id from public.account_entries where party_id = $1 and source_type = 'crm_contract'`, [cari]);
      const tahsilat = await tahsilatGir(cari, 100000);

      await rol(db, "authenticated", SAHIP);
      await reddedilir(db, `select public.finans_kayit_sil('tahsilat', $1, $2)`, [borc.id, GEREKCE], /elle girilmemiş/);
      await reddedilir(db, `select public.finans_kayit_sil('tahsilat', $1, $2)`, [tahsilat, "kısa"], /gerekçesi 5–500/);

      const kalem = await tek(
        `insert into public.contract_cost_items (organization_id, contract_id, category, description, amount, cost_date, status, created_by)
         values ($1, $2, 'Dış hizmet', 'Çeviri', 300000, '2026-10-01', 'planned', $3) returning id`, [KURUM, sozlesme, SAHIP]);
      const odeme = await tek(
        `insert into public.tedarikci_odemeleri (organization_id, maliyet_kalemi_id, tutar, odeme_tarihi, odeme_yontemi, created_by)
         values ($1, $2, 100000, '2026-10-02', 'nakit', $3) returning id`, [KURUM, kalem.id, SAHIP]);
      await reddedilir(db, `select public.finans_kayit_sil('maliyet', $1, $2)`, [kalem.id, GEREKCE], /ödeme kaydı bağlı/);
      await reddedilir(db, `select public.finans_kayit_duzelt('maliyet', $1, '{"tutar": 50000}'::jsonb, $2)`, [kalem.id, GEREKCE], /ödenen tutarın/);
      await reddedilir(db, `select public.finans_kayit_duzelt('odeme', $1, '{"tutar": 400000}'::jsonb, $2)`, [odeme.id, GEREKCE], /kalan tutarı aşıyor/);

      // API'den doğrudan güncelleme de aynı sınıra takılır (işlevi atlamak açık kapı olmasın).
      await reddedilir(db, `update public.tedarikci_odemeleri set tutar = 400000 where id = $1`, [odeme.id], /kalan tutarı aşıyor/);
      await reddedilir(db, `update public.tedarikci_odemeleri set gider_id = null where id = $1`, [odeme.id], /permission denied/);
      // Ödeme tam tutara çıkarılınca maliyet "ödendi"; ödeme silinince yeniden "planlandı"; sonra maliyet silinir.
      await db.query(`select public.finans_kayit_duzelt('odeme', $1, '{"tutar": 300000}'::jsonb, $2)`, [odeme.id, GEREKCE]);
      await rol(db, "postgres");
      assert.equal((await tek(`select status from public.contract_cost_items where id = $1`, [kalem.id])).status, "paid");
      assert.equal(Number((await tek(`select service_cost from public.crm_contracts where id = $1`, [sozlesme])).service_cost), 300000);
      await rol(db, "authenticated", SAHIP);
      await db.query(`select public.finans_kayit_sil('odeme', $1, $2)`, [odeme.id, GEREKCE]);
      await rol(db, "postgres");
      assert.equal((await tek(`select status from public.contract_cost_items where id = $1`, [kalem.id])).status, "planned");
      await rol(db, "authenticated", SAHIP);
      await db.query(`select public.finans_kayit_sil('maliyet', $1, $2)`, [kalem.id, GEREKCE]);
      await rol(db, "postgres");
      assert.equal((await tek(`select count(*)::int n from public.contract_cost_items where id = $1`, [kalem.id])).n, 0);
      assert.equal(Number((await tek(`select service_cost from public.crm_contracts where id = $1`, [sozlesme])).service_cost), 0);
    }));

  test("gider silme = iptal; PDF'li faturada belge bilgisi kilitli; hareketli müşteri silinmez", () =>
    islem(db, async () => {
      await tohum();
      const { cari } = await imzalat();
      await rol(db, "authenticated", SAHIP);
      const gider = await tek(
        `insert into public.finance_transactions (organization_id, transaction_type, status, title, category, amount, currency, due_date, created_by)
         values ($1, 'expense', 'planned', 'Ofis kirası', 'Kira', 2000000, 'TRY', '2026-10-10', $2) returning id`, [KURUM, SAHIP]);
      const etki = (await tek(`select public.finans_kayit_etkisi('gider', $1) as e`, [gider.id])).e;
      assert.equal(etki.sil_etiketi, "İptal et");
      await db.query(`select public.finans_kayit_sil('gider', $1, $2)`, [gider.id, GEREKCE]);
      await rol(db, "postgres");
      assert.equal((await tek(`select status from public.finance_transactions where id = $1`, [gider.id])).status, "canceled");
      assert.equal((await denetim(gider.id))[0].action, "finans.iptal");

      await rol(db, "authenticated", SAHIP);
      const fatura = await tek(
        `insert into public.finans_faturalari (organization_id, yon, fatura_no, party_id, belge_tarihi, ara_toplam, kdv_orani, kdv_tutari, toplam, pdf_yolu, created_by)
         values ($1, 'satis', 'SF-1', $2, '2026-10-01', 100000, 20, 20000, 120000, 'kurum/sf-1.pdf', $3) returning id`, [KURUM, cari, SAHIP]);
      await reddedilir(db, `select public.finans_kayit_duzelt('fatura', $1, '{"ara_toplam": 200000}'::jsonb, $2)`, [fatura.id, GEREKCE], /PDF’li faturada/);
      await db.query(`select public.finans_kayit_duzelt('fatura', $1, '{"aciklama": "Ekim danışmanlık", "vade": "2026-10-30"}'::jsonb, $2)`, [fatura.id, GEREKCE]);
      await reddedilir(db, `select public.finans_kayit_sil('musteri', $1, $2)`, [cari, GEREKCE], /silinmez/);
      const sil = (await tek(`select public.finans_kayit_sil('fatura', $1, $2) as s`, [fatura.id, GEREKCE])).s;
      assert.equal(sil.pdf_yolu, "kurum/sf-1.pdf", "uygulama PDF'i depodan silebilsin diye yol dönmeli");

      const yeni = await tek(`insert into public.account_parties (organization_id, party_type, name, created_by) values ($1, 'customer', 'Boş Müşteri', $2) returning id`, [KURUM, SAHIP]);
      await db.query(`select public.finans_kayit_duzelt('musteri', $1, '{"ad": "Boş Müşteri A.Ş.", "musteri_tipi": "kurumsal"}'::jsonb, $2)`, [yeni.id, GEREKCE]);
      await rol(db, "postgres");
      assert.equal((await tek(`select name, musteri_tipi from public.account_parties where id = $1`, [yeni.id])).name, "Boş Müşteri A.Ş.");
      await rol(db, "authenticated", SAHIP);
      await db.query(`select public.finans_kayit_sil('musteri', $1, $2)`, [yeni.id, GEREKCE]);
      await rol(db, "postgres");
      assert.equal((await tek(`select count(*)::int n from public.account_parties where id = $1`, [yeni.id])).n, 0);
    }));
});
