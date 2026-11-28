/*
  İLK USD SATIN ALMA — UÇTAN UCA (28.11.2026).

  "USD'yi açtık" demek yetmiyor; ilk gerçek satın almanın her adımı
  ayrı ayrı sınanıyor. Akış: müşteri USD hesabına havale eder →
  bildirim kaydedilir → kurucu onaylar → lisans açılır → bir ay sonra
  yenilenir. Her adımda sorulan tek soru: para birimi nereden geliyor
  ve uyuşmazlık nerede DURDURUYOR.

  Sınananlar:
   1. Bildirimin birimi SEÇİLEN HESABIN birimi; istemciden gelmiyor.
      (Sunucu tarafı app/panel/billing/actions.ts'te; burada kuralın
      veritabanı ayağı: birimi eksik ya da tanınmayan kayıt YAZILAMAZ.)
   2. USD bildirim + TRY hesap → reddediliyor, hiçbir şey açılmıyor.
   3. Doğru USD hesabıyla onay: lisans USD, abonelik USD, fatura USD.
   4. YENİLEME LİSANSIN BİRİMİNİ İZLİYOR: ürünün varsayılanı değişse
      bile mevcut abonelik kendi biriminde yenileniyor; başka birimde
      gelen ikinci ödeme dönemi UZATMIYOR.
   5. Tarihsel uyum AYRI dosyada (tests/db/odeme-para-birimi.test.mjs):
      mevcut TRY abonelikleri eskisi gibi çalışıyor.
*/
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUCU = "00000000-0000-4000-8000-0000000ba001";
const ARVO = "00000000-0000-4000-8000-0000000ba0a1";
const MUSTERI = "00000000-0000-4000-8000-0000000ba0a2";
const HESAP_TRY = "00000000-0000-4000-8000-0000000bab01";
const HESAP_USD = "00000000-0000-4000-8000-0000000bab02";

let db;

const lisans = async () => (await db.query(
  `select para_birimi, license_status, current_period_end from public.organization_licenses where organization_id = $1`,
  [MUSTERI])).rows[0];

/** Bildirim satırı: `currency` SUNUCUDA seçilen hesabın birimi. */
async function bildirim(tutar, hesap) {
  const birim = (await db.query(
    "select currency from public.platform_bank_accounts where id = $1", [hesap])).rows[0].currency;
  const { rows } = await db.query(
    `insert into public.organization_payment_requests
       (organization_id, bank_account_id, plan_code, product, amount, currency, payment_method, receipt_path, submitted_by, status)
     values ($1, $2, 'professional', 'arvoos', $3, $4, 'bank_transfer', 'dekont/x.pdf', $5, 'pending')
     returning id`,
    [MUSTERI, hesap, tutar, birim, KURUCU]);
  return rows[0].id;
}

/** Lisansı istenen para birimiyle ve dönemsiz kurar. */
async function lisansKur(birim) {
  await rol(db, "postgres");
  await db.exec(`
    delete from public.billing_subscriptions where organization_id = '${MUSTERI}';
    delete from public.billing_invoices where organization_id = '${MUSTERI}';
    delete from public.organization_payment_requests where organization_id = '${MUSTERI}';
    update public.organization_licenses
       set plan_code = 'professional', license_status = 'trialing', monthly_fee = 11900,
           para_birimi = '${birim}', current_period_start = null, current_period_end = null, updated_at = now()
     where organization_id = '${MUSTERI}';
  `);
}

before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id,email) values ('${KURUCU}','kurucu@arvo-os.com');
    insert into public.plans (code,name,description) values
      ('starter','Başlangıç',''), ('professional','Profesyonel','') on conflict (code) do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${ARVO}','ArvoOS','arvo-os','active','starter'),
      ('${MUSTERI}','Müşteri Kurum','musteri-kurum','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role,is_active) values
      ('${ARVO}','${KURUCU}','owner',true);
    insert into public.platform_bank_accounts (id, bank_name, account_holder, iban, currency, is_active, sort_order)
    values ('${HESAP_TRY}', 'Banka', 'Arvo', 'TR000000000000000000000011', 'TRY', true, 1),
           ('${HESAP_USD}', 'Banka', 'Arvo', 'TR000000000000000000000012', 'USD', true, 2);
  `);
});

test("1 · birimi eksik ya da tanınmayan bildirim YAZILAMIYOR", async () =>
  islem(db, async () => {
    await lisansKur("USD");
    await rol(db, "postgres");
    /* Sütun not null: birim hiç verilmezse satır açılmıyor. */
    await reddedilir(
      db,
      `insert into public.organization_payment_requests
         (organization_id, bank_account_id, plan_code, product, amount, payment_method, receipt_path, submitted_by, status)
       values ($1, $2, 'professional', 'arvoos', 11900, 'bank_transfer', 'd.pdf', $3, 'pending')`,
      [MUSTERI, HESAP_USD, KURUCU],
      /null value in column "currency"|not-null/i,
    );
    /* ISO kısıtı: sağlayıcının yazımı ("TL") ya da uydurma bir birim
       kütüğe giremiyor (20261128133418). */
    await reddedilir(
      db,
      `insert into public.organization_payment_requests
         (organization_id, bank_account_id, plan_code, product, amount, currency, payment_method, receipt_path, submitted_by, status)
       values ($1, $2, 'professional', 'arvoos', 11900, 'TL', 'bank_transfer', 'd.pdf', $3, 'pending')`,
      [MUSTERI, HESAP_USD, KURUCU],
      /currency_check/i,
    );
  }));

test("2 · USD abonelik + TRY hesaba yapılmış bildirim: onay REDDEDİLİYOR", async () =>
  islem(db, async () => {
    await lisansKur("USD");
    /* Müşteri yanlış hesabı seçti: bildirimin birimi hesaptan geldiği
       için satır TRY oluyor. (Sunucu bu bildirimi zaten hiç
       kaydetmiyor — burada veritabanı ayağı sınanıyor: kayıt başka
       bir yoldan girse bile onay açmıyor.) */
    const id = await bildirim(11900, HESAP_TRY);
    await rol(db, "authenticated", KURUCU);
    await reddedilir(
      db,
      "select public.review_bank_transfer_payment($1, 'approved', null)",
      [id],
      /Para birimi uyuşmuyor.*abonelik USD.*bildirim TRY/i,
    );
    await rol(db, "postgres");
    const l = await lisans();
    assert.equal(l.license_status, "trialing", "lisans açılmadı");
    assert.equal(l.current_period_end, null, "dönem uzamadı");
    const durum = (await db.query(
      "select status from public.organization_payment_requests where id = $1", [id])).rows[0].status;
    assert.equal(durum, "pending", "tahsilat işlenmedi");
  }));

test("3 · DOĞRU USD hesabıyla ilk satın alma: lisans, abonelik ve fatura USD", async () =>
  islem(db, async () => {
    await lisansKur("USD");
    const id = await bildirim(11900, HESAP_USD);
    await rol(db, "authenticated", KURUCU);
    await db.query("select public.review_bank_transfer_payment($1, 'approved', null)", [id]);

    await rol(db, "postgres");
    const l = await lisans();
    assert.equal(l.license_status, "active");
    assert.equal(l.para_birimi, "USD");
    assert.ok(l.current_period_end, "dönem açıldı");

    const ab = (await db.query(
      "select currency, unit_amount from public.billing_subscriptions where organization_id = $1", [MUSTERI])).rows[0];
    assert.equal(ab.currency, "USD");
    assert.equal(Number(ab.unit_amount), 11900, "tutar bildirimden, çevrilmeden");

    const f = (await db.query(
      "select currency, total from public.billing_invoices where organization_id = $1", [MUSTERI])).rows[0];
    assert.equal(f.currency, "USD");
    assert.equal(Number(f.total), 11900);
  }));

test("4 · YENİLEME ABONELİĞİN BİRİMİNİ İZLİYOR: TRY ödeme USD dönemi uzatmıyor", async () =>
  islem(db, async () => {
    await lisansKur("USD");
    const ilk = await bildirim(11900, HESAP_USD);
    await rol(db, "authenticated", KURUCU);
    await db.query("select public.review_bank_transfer_payment($1, 'approved', null)", [ilk]);
    await rol(db, "postgres");
    const birinciDonem = (await lisans()).current_period_end;

    /* İkinci ay: müşteri bu kez TRY hesabına yatırıyor. Ürünün
       varsayılanı ne olursa olsun abonelik USD; yenileme düşmeli. */
    const ikinci = await bildirim(500000, HESAP_TRY);
    await rol(db, "authenticated", KURUCU);
    await reddedilir(
      db,
      "select public.review_bank_transfer_payment($1, 'approved', null)",
      [ikinci],
      /Para birimi uyuşmuyor/i,
    );

    await rol(db, "postgres");
    assert.equal((await lisans()).current_period_end?.toISOString?.() ?? String((await lisans()).current_period_end),
      birinciDonem?.toISOString?.() ?? String(birinciDonem), "dönem uzamadı");
    const kayitlar = (await db.query(
      "select count(*)::int as n from public.billing_subscriptions where organization_id = $1", [MUSTERI])).rows[0].n;
    assert.equal(Number(kayitlar), 1, "ikinci abonelik satırı yazılmadı");
  }));

test("5 · USD yenileme USD olarak geçiyor ve dönemi UZATIYOR", async () =>
  islem(db, async () => {
    await lisansKur("USD");
    const ilk = await bildirim(11900, HESAP_USD);
    await rol(db, "authenticated", KURUCU);
    await db.query("select public.review_bank_transfer_payment($1, 'approved', null)", [ilk]);
    await rol(db, "postgres");
    const birinci = new Date((await lisans()).current_period_end);

    const ikinci = await bildirim(11900, HESAP_USD);
    await rol(db, "authenticated", KURUCU);
    await db.query("select public.review_bank_transfer_payment($1, 'approved', null)", [ikinci]);

    await rol(db, "postgres");
    const son = new Date((await lisans()).current_period_end);
    assert.ok(son > birinci, "ikinci USD ödemesi dönemi uzattı");
    const birimler = (await db.query(
      "select distinct currency from public.billing_subscriptions where organization_id = $1", [MUSTERI])).rows;
    assert.deepEqual(birimler.map((r) => r.currency), ["USD"], "iki dönem de USD");
  }));

test("6 · banka hesabının birimi de ISO: 'TL' bir hesap açılamıyor", async () =>
  islem(db, async () => {
    await rol(db, "postgres");
    await reddedilir(
      db,
      `insert into public.platform_bank_accounts (bank_name, account_holder, iban, currency, is_active, sort_order)
       values ('Banka', 'Arvo', 'TR000000000000000000000099', 'TL', true, 9)`,
      [],
      /currency_check/i,
    );
  }));
