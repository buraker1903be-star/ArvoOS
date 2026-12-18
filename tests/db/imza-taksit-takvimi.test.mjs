// İmzada taksitler sözleşmenin kendi takviminden (20261218145525).
//
// CANLI HATA (SOZ-2026-000067): teklif ₺4.800 peşin, sözleşme imzadan önce
// ₺4.000'e düşürüldü. İmza planın toplamını ve cari borcu sözleşmeden
// (₺4.000), taksiti TEKLİFİN takviminden (₺4.800) yazıyordu. Müşteri ₺4.000
// ödedi; ekstre ₺0,00 kapanırken taksit açık kaldı ve alacak kalemleri ₺800
// "vadesi geçen" gösterdi.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, rol, veritabani } from "./ortam.mjs";

const SAHIP = "00000000-0000-4000-8000-000000000a12";
const KURUM = "00000000-0000-4000-8000-000000000ab1";
const TALEP = "00000000-0000-4000-8000-000000000ad1";
const TEKLIF = "00000000-0000-4000-8000-000000000ae1";
const SOZLESME = "00000000-0000-4000-8000-000000000af1";
const JETON = "imza-takvim-jetonu";

let db;
before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values ('${SAHIP}', 'takvim@example.com');
    insert into public.plans (code, name, description) values ('starter', 'Başlangıç', '') on conflict do nothing;
    insert into public.organizations (id, name, slug, status, plan_code)
      values ('${KURUM}', 'Kurum', 'kurum-takvim', 'active', 'starter');
    insert into public.organization_memberships (organization_id, user_id, role)
      values ('${KURUM}', '${SAHIP}', 'owner');
    insert into public.crm_opportunities (id, organization_id, title, customer_name, stage, created_by)
      values ('${TALEP}', '${KURUM}', 'Çeviri', 'Süleyman Deneme', 'contract', '${SAHIP}');
  `);
});

const takvim = (...tutarlar) => JSON.stringify(tutarlar.map((amount, i) => ({
  // Uzak gelecek: imza tarihine bağlı kısıtlar test gününe göre kırılmasın.
  sequence: i + 1, due_date: `2099-${String(i + 1).padStart(2, "0")}-05`, amount,
})));

/** Teklif + sözleşme kurar, imzalar; taksitleri, plan toplamını, cari borcu ve planlı geliri döndürür. */
async function imzala({ teklifTutari, teklifTakvimi, sozlesmeTutari, sozlesmeTakvimi }) {
  await db.query(
    `insert into public.crm_proposals
       (id, organization_id, opportunity_id, proposal_no, title, amount, currency,
        status, access_token_hash, payment_schedule, created_by)
     values ($1, $2, $3, 'TKL-T', 'Çeviri', $4, 'TRY', 'sent', 'x', $5::jsonb, $6)`,
    [TEKLIF, KURUM, TALEP, teklifTutari, teklifTakvimi, SAHIP],
  );
  await db.query(
    `insert into public.crm_contracts
       (id, organization_id, opportunity_id, proposal_id, contract_no, title, amount,
        currency, status, access_token_hash, due_date, payment_schedule, created_by)
     values ($1, $2, $3, $4, 'SOZ-T', 'Çeviri', $5, 'TRY', 'sent',
             encode(extensions.digest($6, 'sha256'), 'hex'), '2099-01-05', $7::jsonb, $8)`,
    [SOZLESME, KURUM, TALEP, TEKLIF, sozlesmeTutari, JETON, sozlesmeTakvimi, SAHIP],
  );
  await db.query(`select * from public.sign_crm_contract($1, 'Müşteri Adı', '1.2.3.4', 'test')`, [JETON]);
  const taksitler = (await db.query(
    `select i.installment_no, i.amount::bigint as tutar from public.payment_installments i
       join public.payment_plans p on p.id = i.payment_plan_id where p.contract_id = $1 order by 1`, [SOZLESME])).rows;
  const plan = (await db.query(`select total_amount::bigint as t from public.payment_plans where contract_id = $1`, [SOZLESME])).rows[0].t;
  const borc = (await db.query(
    `select coalesce(sum(amount), 0)::bigint as t from public.account_entries where reference_no = 'SOZ-T' and entry_type = 'debit'`)).rows[0].t;
  const gelir = (await db.query(
    `select coalesce(sum(ft.amount), 0)::bigint as t from public.finance_transactions ft
       join public.payment_installments i on i.id = ft.payment_installment_id
       join public.payment_plans p on p.id = i.payment_plan_id where p.contract_id = $1`, [SOZLESME])).rows[0].t;
  return { taksitler: taksitler.map((t) => Number(t.tutar)), plan: Number(plan), borc: Number(borc), gelir: Number(gelir) };
}

describe("imzada taksit takvimi", () => {
  test("SOZ-2026-000067: teklif ₺4.800, sözleşme ₺4.000 → taksit ₺4.000 (eskiden ₺4.800)", () =>
    islem(db, async () => {
      const r = await imzala({
        teklifTutari: 480000, teklifTakvimi: takvim(480000),
        sozlesmeTutari: 400000, sozlesmeTakvimi: takvim(400000),
      });
      assert.deepEqual(r.taksitler, [400000]);
      assert.equal(r.plan, 400000);
      assert.equal(r.borc, 400000);
      assert.equal(r.gelir, 400000, "planlı gelir taksitten üretiliyor; o da ₺4.000 olmalı");
    }));

  test("sözleşmenin üç taksitli kendi takvimi aynen kullanılır", () =>
    islem(db, async () => {
      const r = await imzala({
        teklifTutari: 300000, teklifTakvimi: takvim(300000),
        sozlesmeTutari: 300000, sozlesmeTakvimi: takvim(100000, 100000, 100000),
      });
      assert.deepEqual(r.taksitler, [100000, 100000, 100000]);
      assert.equal(r.plan, 300000);
    }));

  test("sözleşmede takvim yoksa teklifin takvimi kullanılır (eski sözleşmeler)", () =>
    islem(db, async () => {
      const r = await imzala({
        teklifTutari: 300000, teklifTakvimi: takvim(150000, 150000),
        sozlesmeTutari: 300000, sozlesmeTakvimi: null,
      });
      assert.deepEqual(r.taksitler, [150000, 150000]);
    }));

  test("takvim toplamı sözleşme tutarını tutmuyorsa ölçeklenmez: tek taksit = sözleşme tutarı", () =>
    islem(db, async () => {
      // Sözleşmede takvim yok, teklifinki eski tutardan: eskiden ₺4.800'lük taksit yazılıyordu.
      const r = await imzala({
        teklifTutari: 480000, teklifTakvimi: takvim(240000, 240000),
        sozlesmeTutari: 400000, sozlesmeTakvimi: null,
      });
      assert.deepEqual(r.taksitler, [400000]);
      assert.equal(r.plan, 400000);
      assert.equal(r.borc, 400000);
    }));
});
