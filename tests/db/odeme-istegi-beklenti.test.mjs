/*
  ÖDEME İSTEĞİNİN BEKLENTİSİ — VERİTABANI AYAĞI (28.11.2026,
  migration 20261128150343).

  Kural: beklenen tutar ve para birimi isteğin açıldığı anda donuyor
  ve BİR DAHA DEĞİŞMİYOR. Fiyat sonradan yayımlansa da, kurucu
  dokunsa da, dekont gelse de o isteğin karşılığı aynı kalıyor.

  RLS "kim yazabilir"i söyler, "neyi"yi söylemez (AGENTS.md): oturum
  jetonu tarayıcıda ve bu tabloya UPDATE yetkisi olan bir kullanıcı
  her sütunu API'den doğrudan yazabilir. Bu yüzden koruma
  tetikleyicide ve çağıranın rolüne BAKMIYOR.
*/
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUCU = "00000000-0000-4000-8000-0000000bb001";
const UYE = "00000000-0000-4000-8000-0000000bb002";
const ARVO = "00000000-0000-4000-8000-0000000bb0a1";
const MUSTERI = "00000000-0000-4000-8000-0000000bb0a2";
const HESAP_TRY = "00000000-0000-4000-8000-0000000bbb01";
const HESAP_USD = "00000000-0000-4000-8000-0000000bbb02";

let db;

/** Dekont beklemeyen bir istek açar (sunucunun yaptığı gibi). */
async function istekAc({ birim = "USD", tutar = 11_900, adet = 1, basamak = "arvolab-arastirmaci" } = {}) {
  const { rows } = await db.query(
    `insert into public.organization_payment_requests
       (organization_id, product, plan_code, fiyat_basamagi, amount, currency,
        beklenen_tutar, beklenen_para_birimi, beklenen_adet, beklenti_sabitlendi,
        payment_method, status, submitted_by)
     values ($1, 'arvolab', 'enterprise', $2, $3, $4, $3, $4, $5, now(), 'bank_transfer', 'awaiting_receipt', $6)
     returning id`,
    [MUSTERI, basamak, tutar, birim, adet, UYE]);
  return rows[0].id;
}

before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id,email) values ('${KURUCU}','kurucu@arvo-os.com'),('${UYE}','uye@musteri.com');
    insert into public.plans (code,name,description) values
      ('starter','Başlangıç',''), ('enterprise','Özel kurum','') on conflict (code) do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${ARVO}','ArvoOS','arvo-os','active','starter'),
      ('${MUSTERI}','Müşteri Kurum','musteri-kurum','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role,is_active) values
      ('${ARVO}','${KURUCU}','owner',true),
      ('${MUSTERI}','${UYE}','owner',true);
    insert into public.platform_bank_accounts (id, bank_name, account_holder, iban, currency, is_active, sort_order)
    values ('${HESAP_TRY}', 'Banka', 'Arvo', 'TR000000000000000000000021', 'TRY', true, 1),
           ('${HESAP_USD}', 'Banka', 'Arvo', 'TR000000000000000000000022', 'USD', true, 2);
  `);
});

test("dekont gelmeden istek açılabiliyor: banka hesabı ve dekont henüz yok", async () =>
  islem(db, async () => {
    await rol(db, "postgres");
    const id = await istekAc();
    const r = (await db.query(
      `select status, receipt_path, bank_account_id, beklenen_tutar, beklenen_para_birimi, fiyat_basamagi
         from public.organization_payment_requests where id = $1`, [id])).rows[0];
    assert.equal(r.status, "awaiting_receipt");
    assert.equal(r.receipt_path, null);
    assert.equal(r.bank_account_id, null);
    assert.equal(Number(r.beklenen_tutar), 11_900);
    assert.equal(r.beklenen_para_birimi, "USD");
    assert.equal(r.fiyat_basamagi, "arvolab-arastirmaci");
  }));

test("BEKLENTİ KİLİTLİ: tutar da birim de değiştirilemiyor", async () =>
  islem(db, async () => {
    await rol(db, "postgres");
    const id = await istekAc();
    /* Fiyat sonradan değişti diye isteğin beklentisi güncellenemez. */
    await reddedilir(
      db,
      "update public.organization_payment_requests set beklenen_tutar = 16900 where id = $1",
      [id],
      /beklenen tutarı ve para birimi değiştirilemez/i,
    );
    await reddedilir(
      db,
      "update public.organization_payment_requests set beklenen_para_birimi = 'TRY' where id = $1",
      [id],
      /beklenen tutarı ve para birimi değiştirilemez/i,
    );
    await reddedilir(
      db,
      "update public.organization_payment_requests set beklenen_adet = 5 where id = $1",
      [id],
      /beklenen tutarı ve para birimi değiştirilemez/i,
    );
    /* Silinemiyor da: NULL'a çekmek beklentiyi yok etmek olurdu. */
    await reddedilir(
      db,
      "update public.organization_payment_requests set beklenen_tutar = null, beklenen_para_birimi = null where id = $1",
      [id],
      /beklenen tutarı ve para birimi değiştirilemez/i,
    );
  }));

test("KURUCU DA DEĞİŞTİREMİYOR: koruma role bakmıyor", async () =>
  islem(db, async () => {
    await rol(db, "postgres");
    const id = await istekAc();
    await rol(db, "authenticated", KURUCU);
    await reddedilir(
      db,
      "update public.organization_payment_requests set beklenen_tutar = 1 where id = $1",
      [id],
      /beklenen tutarı ve para birimi değiştirilemez/i,
    );
  }));

test("dekont beklentiyi değiştirmeden isteğe bağlanıyor", async () =>
  islem(db, async () => {
    await rol(db, "postgres");
    const id = await istekAc();
    /* Müşteri eksik yatırdı: bildirilen tutar beklentiden farklı
       olabilir ve bu fark kurucuya gösterilen şey. */
    await db.query(
      `update public.organization_payment_requests
          set bank_account_id = $2, receipt_path = 'dekont/x.pdf', amount = 11000,
              currency = 'USD', status = 'pending', updated_at = now()
        where id = $1`, [id, HESAP_USD]);
    const r = (await db.query(
      `select status, amount, currency, beklenen_tutar, beklenen_para_birimi
         from public.organization_payment_requests where id = $1`, [id])).rows[0];
    assert.equal(r.status, "pending");
    assert.equal(Number(r.amount), 11_000, "bildirilen tutar");
    assert.equal(Number(r.beklenen_tutar), 11_900, "beklenti değişmedi");
    assert.equal(r.beklenen_para_birimi, "USD");
  }));

test("beklenti YARIM yazılamıyor: tutar varsa birim de olmalı", async () =>
  islem(db, async () => {
    await rol(db, "postgres");
    await reddedilir(
      db,
      `insert into public.organization_payment_requests
         (organization_id, product, plan_code, amount, currency, beklenen_tutar,
          payment_method, status, submitted_by)
       values ($1, 'arvolab', 'enterprise', 11900, 'USD', 11900, 'bank_transfer', 'awaiting_receipt', $2)`,
      [MUSTERI, UYE],
      /beklenti_butun/i,
    );
  }));

test("beklentisi olmayan ESKİ satıra sonradan beklenti yazılabiliyor (bir kez)", async () =>
  islem(db, async () => {
    await rol(db, "postgres");
    /* Tarihsel kayıtlar elle tamamlanabilsin; ondan sonra kilitlenir. */
    const { rows } = await db.query(
      `insert into public.organization_payment_requests
         (organization_id, product, plan_code, amount, currency, payment_method, status, submitted_by,
          bank_account_id, receipt_path)
       values ($1, 'arvolab', 'enterprise', 199000, 'TRY', 'bank_transfer', 'pending', $2, $3, 'eski/dekont.pdf')
       returning id`, [MUSTERI, UYE, HESAP_TRY]);
    const id = rows[0].id;
    await db.query(
      `update public.organization_payment_requests
          set beklenen_tutar = 199000, beklenen_para_birimi = 'TRY' where id = $1`, [id]);
    await reddedilir(
      db,
      "update public.organization_payment_requests set beklenen_tutar = 1 where id = $1",
      [id],
      /değiştirilemez/i,
    );
  }));

test("dekont gelmiş satırda banka hesabı ve dekont ZORUNLU kalıyor", async () =>
  islem(db, async () => {
    await rol(db, "postgres");
    await reddedilir(
      db,
      `insert into public.organization_payment_requests
         (organization_id, product, plan_code, amount, currency, payment_method, status, submitted_by)
       values ($1, 'arvolab', 'enterprise', 11900, 'USD', 'bank_transfer', 'pending', $2)`,
      [MUSTERI, UYE],
      /transfer_fields/i,
    );
  }));

/* ---------- KİRACI YOLU (migration 20261128153345) ---------- */

test("kurum sahibi kendi açık isteğini dekonta BAĞLAYABİLİYOR", async () =>
  islem(db, async () => {
    await rol(db, "postgres");
    const id = await istekAc();
    await rol(db, "authenticated", UYE);
    const g = await db.query(
      `update public.organization_payment_requests
          set bank_account_id = $2, receipt_path = 'dekont/x.pdf', amount = 11900,
              currency = 'USD', status = 'pending', updated_at = now()
        where id = $1 returning status`, [id, HESAP_USD]);
    assert.equal(g.rows.length, 1, "güncelleme bir satıra vurdu");
    assert.equal(g.rows[0].status, "pending");
  }));

test("kurum sahibi kendi isteğini ONAYLAYAMIYOR", async () =>
  islem(db, async () => {
    await rol(db, "postgres");
    const id = await istekAc();
    await rol(db, "authenticated", UYE);
    /* Politika UPDATE'e izin verdiği an bu kapı açılıyordu: kurum
       sahibi kendi isteğini 'approved' yapıp lisansı kendisi
       açabilirdi. Tetikleyici kapatıyor. */
    await reddedilir(
      db,
      "update public.organization_payment_requests set status = 'approved' where id = $1",
      [id],
      /kurucu yetkisi gerekiyor/i,
    );
  }));

test("kurum sahibi BAŞKA kurumun isteğine dokunamıyor", async () =>
  islem(db, async () => {
    await rol(db, "postgres");
    const id = await istekAc();
    await db.exec(`
      insert into auth.users (id,email) values ('00000000-0000-4000-8000-0000000bb003','yabanci@baska.com');
      insert into public.organizations (id,name,slug,status,plan_code)
        values ('00000000-0000-4000-8000-0000000bb0a3','Başka','baska-kurum-2','active','starter');
      insert into public.organization_memberships (organization_id,user_id,role,is_active)
        values ('00000000-0000-4000-8000-0000000bb0a3','00000000-0000-4000-8000-0000000bb003','owner',true);
    `);
    await rol(db, "authenticated", "00000000-0000-4000-8000-0000000bb003");
    const g = await db.query(
      "update public.organization_payment_requests set reference_no = 'HACK' where id = $1 returning id", [id]);
    assert.equal(g.rows.length, 0, "yabancı kurumun satırı güncellenmedi");
  }));

test("kurum sahibi KAPANMIŞ bir isteği güncelleyemiyor", async () =>
  islem(db, async () => {
    await rol(db, "postgres");
    const id = await istekAc();
    await db.query(
      `update public.organization_payment_requests
          set bank_account_id = $2, receipt_path = 'd.pdf', status = 'pending' where id = $1`, [id, HESAP_USD]);
    await rol(db, "authenticated", UYE);
    const g = await db.query(
      "update public.organization_payment_requests set reference_no = 'SONRADAN' where id = $1 returning id", [id]);
    assert.equal(g.rows.length, 0, "dekont gelmiş isteğe kiracı dokunamıyor");
  }));

test("kurum ve ürün değiştirilemiyor", async () =>
  islem(db, async () => {
    await rol(db, "postgres");
    const id = await istekAc();
    await reddedilir(
      db,
      "update public.organization_payment_requests set product = 'arvoos' where id = $1",
      [id],
      /kurumu ve ürünü değiştirilemez/i,
    );
  }));
