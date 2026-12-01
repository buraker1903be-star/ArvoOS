// BELGE ZİNCİRİ (30.11.2026): proforma → doğrulanmış ödeme → tahsilat
// → finansın yüklediği nihai fatura.
//
// Kural kurum sahibinden: proforma ödeme ÖNCESİNDE oluşur ve cari
// ekstreye BORÇ YAZMAZ; doğrulanmış ödeme aboneliği açar ya da krediyi
// yükler ve YALNIZCA BİR tahsilat üretir; nihai fatura PDF'i ilgili
// tahsilata bağlanır; bireysel belgeye abone, kurumsal belgeye yalnızca
// kurum yöneticisi erişir.
//
// Dosyalar ve kurallar depoda zaten vardı; eksik olan BU CÜMLELERİN
// SINANMASIYDI (AGENTS.md: "Proforma cari ekstreye borç yazmaz — kural
// yazılı, ekstre tarafında test yok"). Eşzamanlı bildirim PGlite'ta
// ölçülemiyor; o senaryo tests/pg/odeme-bildirimi-esanzamanli.test.mjs.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUCU = "00000000-0000-4000-8000-00000000b001";
const SAHIP = "00000000-0000-4000-8000-00000000b002";
const YABANCI = "00000000-0000-4000-8000-00000000b003";
const ARVO = "00000000-0000-4000-8000-00000000b0a0";
const MUSTERI = "00000000-0000-4000-8000-00000000b0a1";
const OTEKI = "00000000-0000-4000-8000-00000000b0a2";
const HESAP = "00000000-0000-4000-8000-00000000b0e1";

let db;
before(async () => { db = await veritabani(); });

const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values
      ('${KURUCU}', 'kurucu.bz@example.com'),
      ('${SAHIP}', 'sahip.bz@example.com'),
      ('${YABANCI}', 'yabanci.bz@example.com');
    insert into public.plans (code, name, description) values ('starter', 'Başlangıç', '') on conflict do nothing;
    insert into public.organizations (id, name, slug, status, plan_code) values
      ('${ARVO}', 'Arvo BZ', 'arvo-os', 'active', 'starter'),
      ('${MUSTERI}', 'Müşteri BZ', 'musteri-bz', 'active', 'starter'),
      ('${OTEKI}', 'Öteki BZ', 'oteki-bz', 'active', 'starter');
    insert into public.organization_memberships (organization_id, user_id, role) values
      ('${ARVO}', '${KURUCU}', 'owner'),
      ('${MUSTERI}', '${SAHIP}', 'owner'),
      ('${OTEKI}', '${YABANCI}', 'owner');
    insert into public.platform_bank_accounts (id, bank_name, iban)
      values ('${HESAP}', 'Banka BZ', 'TR110000000000000000000011');
  `);
}

/* Proforma kurucunun Tahsilat ekranında kesiliyor; tablo yalnızca
   service_role'a açık, test onu postgres rolüyle yazıyor. */
async function proformaKes(no = "PRF-TEST-0001") {
  await rol(db, "postgres");
  return (await tek(
    `insert into public.platform_proformalari
       (organization_id, proforma_no, musteri_adi, product, kalemler, ara_toplam, kdv_orani, kdv, toplam,
        para_birimi, durum, duzenleme_tarihi, gecerlilik_tarihi, olusturan)
     values ($1, $2, 'Müşteri BZ', 'arvoos', '[{"aciklama":"ArvoOS aylık","miktar":1,"birim_fiyat":100000}]'::jsonb, 100000, 20, 20000, 120000,
             'TRY', 'bekliyor', current_date, current_date + 14, $3)
     returning id, durum, toplam`,
    [MUSTERI, no, KURUCU],
  ));
}

async function dekont(tutar = 120000) {
  await rol(db, "authenticated", SAHIP);
  return (await tek(
    `insert into public.organization_payment_requests
       (organization_id, bank_account_id, plan_code, product, amount, currency, payment_method, receipt_path, submitted_by)
     values ($1, $2, 'starter', 'arvoos', $3, 'TRY', 'bank_transfer', 'x/y/z.pdf', $4) returning id`,
    [MUSTERI, HESAP, tutar, SAHIP],
  )).id;
}

const onayla = async (id) => {
  await rol(db, "authenticated", KURUCU);
  await db.query(`select public.review_bank_transfer_payment($1, 'approved', 'Dekont görüldü')`, [id]);
  await rol(db, "postgres");
};

/* Konsolun müşteri kartı tahsilatı bu iki kaynaktan okuyor: onaylanmış
   ödeme satırları ve onların toplamı. "Borç" tarafı YOK — platform
   tahakkuk kaydı tutmuyor (musteriler/[id]/bolumler.tsx'teki not). */
const tahsilatOzeti = () => tek(
  `select count(*)::int as adet, coalesce(sum(amount), 0)::bigint as toplam
     from public.organization_payment_requests
    where organization_id = $1 and status = 'approved'`,
  [MUSTERI],
);

/* Konsolun Tahsilat ekranının okuduğu özet işlevi: ekrandaki rakam
   buradan geliyor, yani "proforma ekstreye girmedi" iddiası ancak
   BURADA da sabitlenirse bir şey söyler. */
const platformOzeti = async () => (await tek(`select public.platform_tahsilat_ozeti() as o`)).o;

describe("belge zinciri", () => {
  test("proforma ödemeden ÖNCE oluşur ve cari toplamı değiştirmez", () =>
    islem(db, async () => {
      await tohum();
      const once = await tahsilatOzeti();
      const ozetOnce = await platformOzeti();
      const p = await proformaKes();
      /* Durum kısıtı: bekliyor | odendi | iptal. Proforma ödeme
         beklerken "bekliyor"; ödeme gelince "odendi" oluyor. */
      assert.equal(p.durum, "bekliyor");
      assert.equal(Number(p.toplam), 120000);

      /*
        PROFORMA CARİ EKSTREYE BORÇ YAZMAZ. Kural yapısal: konsolun
        müşteri hesabında tahakkuk tarafı yok, hesap yalnızca
        ONAYLANMIŞ ödemelerden yürüyor. Test bunu sayıyla sabitliyor —
        ileride bir "proforma borcu" satırı eklenirse burada düşer ve
        kararın yeniden alınması gerekir.
      */
      const sonra = await tahsilatOzeti();
      assert.deepEqual(sonra, once, "proforma tahsilat toplamına girdi");
      /* Ekrandaki rakamın kaynağı da değişmemeli. */
      assert.deepEqual(await platformOzeti(), ozetOnce, "proforma Tahsilat ekranının özetini değiştirdi");

      /* Ödeme henüz yok: proforma tek başına duruyor. */
      const { adet } = await tek(
        `select count(*)::int as adet from public.organization_payment_requests where organization_id = $1`,
        [MUSTERI],
      );
      assert.equal(adet, 0, "proforma bir ödeme kaydı yarattı");
    }));

  test("doğrulanmış ödeme TEK tahsilat üretir; aynı dekont iki kez onaylanamaz", () =>
    islem(db, async () => {
      await tohum();
      await proformaKes();
      const id = await dekont();
      await onayla(id);
      const ilk = await tahsilatOzeti();
      assert.equal(ilk.adet, 1);
      assert.equal(Number(ilk.toplam), 120000);

      /*
        İKİNCİ ONAY İKİNCİ MAKBUZ ÜRETMEMELİ. Aynı dekontu yeniden
        onaylamak ya sessizce hiçbir şey yapmalı ya da reddedilmeli;
        ikisi de kabul — yasak olan İKİNCİ BİR TAHSİLAT SATIRI.
      */
      await rol(db, "authenticated", KURUCU);
      /* İkinci onay reddedilebilir; reddedilirse işlem iptal olmasın
         diye kayıt noktası (PGlite'ta başarısız sorgu işlemi komple
         düşürüyor). */
      await db.exec("savepoint ikinci_onay");
      try {
        await db.query(`select public.review_bank_transfer_payment($1, 'approved', 'tekrar')`, [id]);
        await db.exec("release savepoint ikinci_onay");
      } catch {
        await db.exec("rollback to savepoint ikinci_onay");
      }
      await rol(db, "postgres");
      const sonra = await tahsilatOzeti();
      assert.deepEqual(sonra, ilk, "ikinci onay ikinci tahsilat yazdı");
    }));

  test("nihai fatura ONAYLANMIŞ tahsilata bağlanır; ödemesiz fatura olmaz", () =>
    islem(db, async () => {
      await tohum();
      const id = await dekont();
      await onayla(id);
      await rol(db, "postgres");
      await db.query(
        `insert into public.platform_faturalari (payment_request_id, fatura_no, fatura_tarihi, dosya_yolu, yukleyen)
         values ($1, 'FTR-1', current_date, 'kurum/x/1.pdf', $2)`,
        [id, KURUCU],
      );
      const f = await tek(
        `select payment_request_id, subscriber_payment_id from public.platform_faturalari where payment_request_id = $1`,
        [id],
      );
      assert.equal(f.payment_request_id, id, "fatura tahsilata bağlı değil");
      assert.equal(f.subscriber_payment_id, null, "fatura iki ödemeye birden bağlı");

      /* Hiçbir ödemeye bağlı olmayan fatura: belge zincirinin dışında
         kalan bir kayıt, sonradan hangi tahsilata ait olduğu
         bilinemez. */
      await reddedilir(
        db,
        `insert into public.platform_faturalari (fatura_no, fatura_tarihi, dosya_yolu, yukleyen)
         values ('FTR-2', current_date, 'kurum/x/2.pdf', $1)`,
        [KURUCU],
        /* Kısıt adı değişebilir; aranan şey ÖDEMESİZ faturanın
           reddedilmesi. */
        /violates check constraint|null value|constraint/i,
      );
    }));

  test("kurumsal belgeyi başka kurumun yöneticisi okuyamaz", () =>
    islem(db, async () => {
      await tohum();
      const id = await dekont();
      await onayla(id);
      await rol(db, "postgres");
      await db.query(
        `insert into public.platform_faturalari (payment_request_id, fatura_no, fatura_tarihi, dosya_yolu, yukleyen)
         values ($1, 'FTR-3', current_date, 'kurum/x/3.pdf', $2)`,
        [id, KURUCU],
      );

      /*
        BELGE ALICISI: kurumsal belge o kurumun yöneticisinin, başka
        kurumun değil. Fatura tablosu panele tamamen kapalı (müşteri
        onu ArvoLab'ın "Faturalar ve ödemeler" ekranında köprü
        üzerinden görüyor, lib/faturalama-koprusu.ts); burada
        sabitlenen şey, YABANCI bir kurumun yöneticisinin ne faturayı
        ne de bağlı olduğu ödemeyi okuyabilmesi.
      */
      await rol(db, "authenticated", YABANCI);
      const { adet: faturaAdedi } = await tek(`select count(*)::int as adet from public.platform_faturalari`);
      assert.equal(faturaAdedi, 0, "yabancı kurum faturayı okuyabiliyor");
      const { adet: odemeAdedi } = await tek(
        `select count(*)::int as adet from public.organization_payment_requests where organization_id = $1`,
        [MUSTERI],
      );
      assert.equal(odemeAdedi, 0, "yabancı kurum başka kurumun tahsilatını okuyabiliyor");

      /* Kendi kurumunun yöneticisi ödemesini görüyor: kapı yalnızca
         kısıtlıyor, meşru yolu kapatmıyor. */
      await rol(db, "authenticated", SAHIP);
      const { adet: kendi } = await tek(
        `select count(*)::int as adet from public.organization_payment_requests where organization_id = $1`,
        [MUSTERI],
      );
      assert.equal(kendi, 1, "kurum yöneticisi kendi tahsilatını göremiyor");
    }));
});
