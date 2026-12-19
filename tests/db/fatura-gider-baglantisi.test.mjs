// Alış faturası ↔ gider bağlantısı (20261219121401):
//   - faturadan açılan gider (gider_faturadan) fatura düzeltmesiyle AYNI işlemde eşitlenir;
//     ödeme varsa kalan yeniden hesaplanır, toplam ödenenin altına inemez;
//   - faturadan açılan giderin tutarı/vadesi gider ekranından değişmez;
//   - elle bağlanan gider değişmez, fark etkide gösterilir;
//   - fatura silinince faturadan açılan gider iptal edilir (ödeme varsa silme engellenir);
//   - alis_faturasi_gidere_bagla: eski faturayı aynı tedarikçinin giderine bağlar ya da yeni gider açar,
//     tekrar istek ikinci gider açmaz; yetki #358 ile aynı; her işlem denetim kaydında.
// Eşzamanlı istek (iki oturum) PGlite'ta ölçülemez: tests/pg/fatura-gider-baglama-esanzamanli.test.mjs.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const SAHIP = "00000000-0000-4000-8000-000000000001";
const YONETICI = "00000000-0000-4000-8000-000000000002";
const SEF = "00000000-0000-4000-8000-000000000003";
const YABANCI = "00000000-0000-4000-8000-000000000004";
const KURUM = "00000000-0000-4000-8000-0000000000a1";
const DIGER_KURUM = "00000000-0000-4000-8000-0000000000a2";
const TEDARIKCI = "00000000-0000-4000-8000-0000000000b1";
const OBUR_TEDARIKCI = "00000000-0000-4000-8000-0000000000b2";
const YABANCI_TEDARIKCI = "00000000-0000-4000-8000-0000000000b3";
const GEREKCE = "Tedarikçinin düzeltilmiş faturasına göre";

let db;
before(async () => {
  db = await veritabani();
});

const tek = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const denetim = (id) => db.query(`select action, entity_type, metadata from public.activity_logs where entity_id = $1 order by created_at, id`, [String(id)]).then((r) => r.rows);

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
    insert into public.account_parties (id, organization_id, party_type, name, created_by) values
      ('${TEDARIKCI}', '${KURUM}', 'supplier', 'Atlas Çeviri', '${SAHIP}'),
      ('${OBUR_TEDARIKCI}', '${KURUM}', 'supplier', 'Kırtasiye Dünyası', '${SAHIP}'),
      ('${YABANCI_TEDARIKCI}', '${DIGER_KURUM}', 'supplier', 'Başka Kurumun Tedarikçisi', '${YABANCI}');
  `);
}

/** faturaKaydet'in maliyet seçilmeden yaptığı: gider + ona bağlı fatura (gider_faturadan). */
async function faturadanGiderli(no, ara, { oran = 20, vade = "2026-12-20", kim = SAHIP, otomatik = true } = {}) {
  await rol(db, "authenticated", kim);
  const kdv = Math.round((ara * oran) / 100);
  const g = await tek(
    `insert into public.finance_transactions (organization_id, transaction_type, status, title, counterparty, category, amount, currency, due_date, tedarikci_id, party_id, created_by)
     values ($1, 'expense', 'planned', 'Alış faturası ' || $2, 'Atlas Çeviri', 'Alış faturası', $3, 'TRY', $4, $5, $5, $6) returning id`,
    [KURUM, no, ara + kdv, vade, TEDARIKCI, kim],
  );
  const f = await tek(
    `insert into public.finans_faturalari (organization_id, yon, fatura_no, party_id, gider_id, gider_faturadan, belge_tarihi, vade_tarihi, ara_toplam, kdv_orani, kdv_tutari, toplam, created_by)
     values ($1, 'alis', $2, $3, $4, $5, '2026-12-01', $6, $7, $8, $9, $10, $11) returning id`,
    [KURUM, no, TEDARIKCI, g.id, otomatik, vade, ara, oran, kdv, ara + kdv, kim],
  );
  await rol(db, "postgres");
  return { fatura: f.id, gider: g.id };
}

async function odemeYaz(gider, tutar, tarih = "2026-12-10") {
  await rol(db, "authenticated", SAHIP);
  await db.query(`insert into public.tedarikci_odemeleri (organization_id, gider_id, tutar, odeme_tarihi, odeme_yontemi, created_by) values ($1, $2, $3, $4, 'havale_eft', $5)`, [KURUM, gider, tutar, tarih, SAHIP]);
  await rol(db, "postgres");
}

const gider = (id) => tek(`select amount::bigint tutar, due_date::text vade, title, status, paid_at from public.finance_transactions where id = $1`, [id]);
const kalan = async (id) => {
  const g = await gider(id);
  const o = await tek(`select coalesce(sum(tutar), 0)::bigint t from public.tedarikci_odemeleri where gider_id = $1`, [id]);
  return Number(g.tutar) - Number(o.t);
};
const duzelt = (id, degerler, kim = YONETICI) =>
  rol(db, "authenticated", kim).then(() => db.query(`select public.finans_kayit_duzelt('fatura', $1, $2::jsonb, $3)`, [id, JSON.stringify(degerler), GEREKCE]));

describe("alış faturası ↔ gider bağlantısı", () => {
  test("MEŞRU: faturadan açılan gider fatura düzeltmesiyle aynı işlemde eşitlenir (tutar, vade, başlık); denetimde giderin sonu", () =>
    islem(db, async () => {
      await tohum();
      const { fatura, gider: g } = await faturadanGiderli("AF-100", 100000);
      await duzelt(fatura, { ara_toplam: 150000, vade: "2026-12-31", fatura_no: "AF-100-D" });
      await rol(db, "postgres");
      const s = await gider(g);
      assert.deepEqual([Number(s.tutar), s.vade, s.title, s.status], [180000, "2026-12-31", "Alış faturası AF-100-D", "planned"]);
      const [kayit] = await denetim(fatura);
      assert.equal(kayit.action, "finans.duzelt");
      assert.equal(Number(kayit.metadata.sonra.gider.tutar), 180000, "denetim kaydı giderin yeni hâlini taşımalı");
      assert.equal(Number(kayit.metadata.once.kaynak_tutari), 120000, "ve eski tutarını");
    }));

  test("MEŞRU: kısmi ödemeden sonra tutar değişince kalan yeniden hesaplanır; toplam ödenene eşitlenirse gider ödenmiş olur", () =>
    islem(db, async () => {
      await tohum();
      const { fatura, gider: g } = await faturadanGiderli("AF-200", 100000);
      await odemeYaz(g, 50000);
      assert.equal(await kalan(g), 70000);
      await duzelt(fatura, { ara_toplam: 80000 });
      await rol(db, "postgres");
      assert.equal(Number((await gider(g)).tutar), 96000);
      assert.equal(await kalan(g), 46000, "kalan = yeni toplam − ödenen");
      assert.equal((await gider(g)).status, "planned");
      await duzelt(fatura, { ara_toplam: 50000, kdv_orani: 0 });
      await rol(db, "postgres");
      const s = await gider(g);
      assert.deepEqual([Number(s.tutar), s.status], [50000, "paid"]);
      assert.ok(s.paid_at, "ödenmiş giderin ödeme anı son ödemeden");
      assert.equal(await kalan(g), 0);
    }));

  test("SALDIRI/HATA: yeni toplam ödenenin altına düşerse değişiklik reddedilir, fatura da gider de değişmez", () =>
    islem(db, async () => {
      await tohum();
      const { fatura, gider: g } = await faturadanGiderli("AF-300", 100000);
      await odemeYaz(g, 80000);
      await rol(db, "authenticated", YONETICI);
      await reddedilir(db, `select public.finans_kayit_duzelt('fatura', $1, '{"ara_toplam": 50000}'::jsonb, $2)`, [fatura, GEREKCE], /ödeme yazılmış; fatura toplamı .* altına inemez/);
      await rol(db, "postgres");
      assert.equal(Number((await tek(`select toplam from public.finans_faturalari where id = $1`, [fatura])).toplam), 120000);
      assert.equal(Number((await gider(g)).tutar), 120000);
      assert.equal((await denetim(fatura)).length, 0, "reddedilen işlem denetime yazılmaz");
    }));

  test("faturadan açılan giderin tutarı/vadesi gider ekranından değişmez; başlığı değişir", () =>
    islem(db, async () => {
      await tohum();
      const { gider: g } = await faturadanGiderli("AF-400", 100000);
      await rol(db, "authenticated", YONETICI);
      const etki = (await tek(`select public.finans_kayit_etkisi('gider', $1) as e`, [g])).e;
      assert.equal(etki.degerler.faturadan, true);
      await reddedilir(db, `select public.finans_kayit_duzelt('gider', $1, '{"tutar": 90000, "vade": "2026-12-20"}'::jsonb, $2)`, [g, GEREKCE], /faturadan düzeltilir/);
      await reddedilir(db, `select public.finans_kayit_duzelt('gider', $1, '{"tutar": 120000, "vade": "2027-01-05"}'::jsonb, $2)`, [g, GEREKCE], /faturadan düzeltilir/);
      await db.query(`select public.finans_kayit_duzelt('gider', $1, '{"aciklama": "Alış faturası AF-400 · Ekim çevirisi", "tutar": 120000, "vade": "2026-12-20"}'::jsonb, $2)`, [g, GEREKCE]);
      await rol(db, "postgres");
      assert.equal((await gider(g)).title, "Alış faturası AF-400 · Ekim çevirisi");
    }));

  test("elle bağlanan gider fatura düzeltmesiyle DEĞİŞMEZ; etki tutar farkını söyler", () =>
    islem(db, async () => {
      await tohum();
      const { fatura, gider: g } = await faturadanGiderli("AF-500", 100000, { otomatik: false });
      await duzelt(fatura, { ara_toplam: 110000 });
      assert.equal(Number((await gider(g)).tutar), 120000);
      const etki = (await tek(`select public.finans_kayit_etkisi('fatura', $1) as e`, [fatura])).e;
      const bag = etki.baglantilar.find((b) => b.tur === "gider");
      assert.match(bag.etki, /tutar farkı: fatura ₺1\.320,00, gider ₺1\.200,00/);
      assert.equal(etki.degerler.gider_otomatik, false);
    }));

  test("fatura silinince faturadan açılan gider iptal edilir; ödemesi varsa silme engellenir", () =>
    islem(db, async () => {
      await tohum();
      const a = await faturadanGiderli("AF-600", 100000);
      await rol(db, "authenticated", YONETICI);
      await db.query(`select public.finans_kayit_sil('fatura', $1, $2)`, [a.fatura, "Mükerrer fatura kaydı"]);
      await rol(db, "postgres");
      assert.equal((await gider(a.gider)).status, "canceled");

      const b = await faturadanGiderli("AF-601", 100000);
      await odemeYaz(b.gider, 10000);
      await rol(db, "authenticated", YONETICI);
      const etki = (await tek(`select public.finans_kayit_etkisi('fatura', $1) as e`, [b.fatura])).e;
      assert.match(etki.silme_engeli, /ödeme yazılmış/);
      await reddedilir(db, `select public.finans_kayit_sil('fatura', $1, $2)`, [b.fatura, "Mükerrer fatura kaydı"], /ödeme yazılmış/);
      await rol(db, "postgres");
      assert.equal((await gider(b.gider)).status, "planned");
    }));

  test("MEŞRU: eski faturayı gidere bağla — yeni gider açılır, tekrar istek ikinci gider açmaz, ödeme mevcut akışla yazılır", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "authenticated", SAHIP);
      const { id: fatura } = await tek(
        `insert into public.finans_faturalari (organization_id, yon, fatura_no, party_id, belge_tarihi, vade_tarihi, ara_toplam, kdv_orani, kdv_tutari, toplam, aciklama, created_by)
         values ($1, 'alis', 'AF-ESKI-1', $2, '2026-11-01', '2026-11-20', 300000, 20, 60000, 360000, 'Arşiv taraması', $3) returning id`,
        [KURUM, TEDARIKCI, SAHIP],
      );
      await rol(db, "authenticated", YONETICI);
      const r1 = (await tek(`select public.alis_faturasi_gidere_bagla($1, null, $2) as r`, [fatura, GEREKCE])).r;
      const r2 = (await tek(`select public.alis_faturasi_gidere_bagla($1, null, $2) as r`, [fatura, GEREKCE])).r;
      await rol(db, "postgres");
      assert.equal(r1.yeni, true);
      assert.equal(r2.zaten, true);
      assert.equal(r2.gider_id, r1.gider_id, "ikinci istek aynı gideri döndürür");
      const giderler = await db.query(`select id, amount::bigint tutar, due_date::text vade, tedarikci_id, category, title from public.finance_transactions where organization_id = $1 and transaction_type = 'expense'`, [KURUM]);
      assert.equal(giderler.rows.length, 1, "tek gider");
      const g = giderler.rows[0];
      assert.deepEqual([Number(g.tutar), g.vade, g.tedarikci_id, g.category, g.title], [360000, "2026-11-20", TEDARIKCI, "Alış faturası", "Alış faturası AF-ESKI-1 · Arşiv taraması"]);
      const f = await tek(`select gider_id, gider_faturadan from public.finans_faturalari where id = $1`, [fatura]);
      assert.deepEqual([f.gider_id, f.gider_faturadan], [g.id, true]);
      const kayitlar = await denetim(fatura);
      assert.deepEqual(kayitlar.map((k) => k.action), ["finans.gidere_bagla"], "bağlama bir kez denetime yazılır");
      assert.equal(kayitlar[0].metadata.sonra.yeni_gider, true);

      await odemeYaz(g.id, 100000);
      assert.equal(await kalan(g.id), 260000);
      await duzelt(fatura, { ara_toplam: 250000 });
      await rol(db, "postgres");
      assert.equal(await kalan(g.id), 200000, "bağlandıktan sonra fatura düzeltmesi gideri de eşitler");
    }));

  test("MEŞRU + SALDIRI: mevcut gidere bağla yalnızca aynı tedarikçi, iptal edilmemiş, aynı kurum; yönetici olmayan bağlayamaz", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "authenticated", SAHIP);
      const yeni = async (no) => (await tek(
        `insert into public.finans_faturalari (organization_id, yon, fatura_no, party_id, belge_tarihi, ara_toplam, kdv_orani, kdv_tutari, toplam, created_by)
         values ($1, 'alis', $2, $3, '2026-11-01', 100000, 20, 20000, 120000, $4) returning id`, [KURUM, no, TEDARIKCI, SAHIP])).id;
      const giderAc = async (tedarikci, durum = "planned", tutar = 110000) => (await tek(
        `insert into public.finance_transactions (organization_id, transaction_type, status, title, category, amount, currency, due_date, tedarikci_id, party_id, created_by)
         values ($1, 'expense', $2, 'Kasım çevirisi', 'Dış hizmet', $3, 'TRY', '2026-11-30', $4, $4, $5) returning id`, [KURUM, durum, tutar, tedarikci, SAHIP])).id;
      const f1 = await yeni("AF-700");
      const uygun = await giderAc(TEDARIKCI);
      const baskasi = await giderAc(OBUR_TEDARIKCI);
      const iptal = await giderAc(TEDARIKCI, "canceled");

      await rol(db, "authenticated", SEF);
      await reddedilir(db, `select public.alis_faturasi_gidere_bagla($1, $2, $3)`, [f1, uygun, GEREKCE], /yalnızca Kurum Sahibi ve Yönetici/);
      await rol(db, "authenticated", YABANCI);
      await reddedilir(db, `select public.alis_faturasi_gidere_bagla($1, null, $2)`, [f1, GEREKCE], /bulunamadı|yalnızca Kurum Sahibi/);

      await rol(db, "authenticated", YONETICI);
      await reddedilir(db, `select public.alis_faturasi_gidere_bagla($1, $2, $3)`, [f1, baskasi, GEREKCE], /tedarikçisine ait değil/);
      await reddedilir(db, `select public.alis_faturasi_gidere_bagla($1, $2, $3)`, [f1, iptal, GEREKCE], /bağlanamaz/);
      await reddedilir(db, `select public.alis_faturasi_gidere_bagla($1, null, 'kısa')`, [f1], /gerekçesi/);
      const r = (await tek(`select public.alis_faturasi_gidere_bagla($1, $2, $3) as r`, [f1, uygun, GEREKCE])).r;
      assert.deepEqual([r.yeni, Number(r.tutar_farki)], [false, 10000], "fark söylenir: fatura ₺1.200, gider ₺1.100");
      await reddedilir(db, `select public.alis_faturasi_gidere_bagla($1, $2, $3)`, [f1, baskasi, GEREKCE], /zaten başka bir gidere bağlı/);
      await rol(db, "postgres");
      const f = await tek(`select gider_id, gider_faturadan from public.finans_faturalari where id = $1`, [f1]);
      assert.deepEqual([f.gider_id, f.gider_faturadan], [uygun, false]);
      assert.equal(Number((await gider(uygun)).tutar), 110000, "elle bağlanan giderin tutarı değişmez");

      // Başka kurumun gideri: kurum kapsamı satırdan.
      await rol(db, "authenticated", YABANCI);
      const { id: yabanciGider } = await tek(
        `insert into public.finance_transactions (organization_id, transaction_type, status, title, category, amount, currency, tedarikci_id, party_id, created_by)
         values ($1, 'expense', 'planned', 'Yabancı', 'Dış hizmet', 1000, 'TRY', $2, $2, $3) returning id`, [DIGER_KURUM, YABANCI_TEDARIKCI, YABANCI]);
      await rol(db, "authenticated", YONETICI);
      const f2 = await (async () => { await rol(db, "authenticated", SAHIP); return yeni("AF-701"); })();
      await rol(db, "authenticated", YONETICI);
      await reddedilir(db, `select public.alis_faturasi_gidere_bagla($1, $2, $3)`, [f2, yabanciGider, GEREKCE], /Gider bulunamadı/);
      await rol(db, "postgres");
      assert.equal((await tek(`select gider_id from public.finans_faturalari where id = $1`, [f2])).gider_id, null);
    }));
});
