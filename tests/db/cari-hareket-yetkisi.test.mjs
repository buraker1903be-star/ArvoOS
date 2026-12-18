// Cari hareketlerin okunması finans yetkisine bağlı (20261209035723).
// Eskiden kurumun her etkin üyesi account_entries'i API'den tümüyle okuyabiliyordu.
// Erişim senaryoları islem() içinde (AGENTS.md: rol() işlem dışında sessizce sahip olarak koşar).
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const SAHIP = "00000000-0000-4000-8000-0000000003a1";
const YONETICI = "00000000-0000-4000-8000-0000000003a2";
const SEF = "00000000-0000-4000-8000-0000000003a3";
const UYE = "00000000-0000-4000-8000-0000000003a4";
const YABANCI = "00000000-0000-4000-8000-0000000003a5";
const KURUM = "00000000-0000-4000-8000-0000000003b1";
const OTEKI_KURUM = "00000000-0000-4000-8000-0000000003b2";
const FIRSAT = "00000000-0000-4000-8000-0000000003c1";
const IMZA = "data:image/png;base64," + "A".repeat(300);

let db;
before(async () => {
  db = await veritabani();
});

const tek = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const sayi = async (sql, params = []) => Number((await tek(sql, params)).n);

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values
      ('${SAHIP}', 'sahip@example.com'), ('${YONETICI}', 'yonetici@example.com'), ('${SEF}', 'sef@example.com'),
      ('${UYE}', 'uye@example.com'), ('${YABANCI}', 'yabanci@example.com');
    insert into public.plans (code, name, description) values ('starter', 'Başlangıç', '') on conflict do nothing;
    insert into public.organizations (id, name, slug, status, plan_code) values
      ('${KURUM}', 'Test Kurum', 'cari-yetki-kurum', 'active', 'starter'),
      ('${OTEKI_KURUM}', 'Öteki Kurum', 'cari-yetki-oteki', 'active', 'starter');
    insert into public.organization_memberships (organization_id, user_id, role) values
      ('${KURUM}', '${SAHIP}', 'owner'), ('${KURUM}', '${YONETICI}', 'admin'),
      ('${KURUM}', '${SEF}', 'manager'), ('${KURUM}', '${UYE}', 'member'),
      ('${OTEKI_KURUM}', '${YABANCI}', 'owner');
    insert into public.crm_opportunities (id, organization_id, title, customer_name, contact_phone, created_by)
      values ('${FIRSAT}', '${KURUM}', 'Tez', 'Esra Büyükelhan', '0544 545 23 86', '${SAHIP}');
  `);
}

/** Teklif → kabul → imza (45.000 TL, 2 taksit); sözleşme ve cari kimliği. */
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
  const { party_id } = await tek(`select party_id from public.crm_contracts where id = $1`, [sonuc.contract_id]);
  return { sozlesme: sonuc.contract_id, cari: party_id };
}

/** Meşru yol: kurum sahibi (ya da yönetici) tahsilat girer — insert … returning SELECT politikasından da geçer. */
async function tahsilatGir(kim, cari, tutar) {
  await rol(db, "authenticated", kim);
  const satir = await tek(
    `insert into public.account_entries (organization_id, party_id, entry_type, amount, source_type, reference_no, description, created_by)
     values ($1, $2, 'credit', $3, 'payment', 'TAH:' || gen_random_uuid(), 'Müşteri tahsilatı', $4) returning id, amount`,
    [KURUM, cari, tutar, kim],
  );
  await rol(db, "postgres");
  return satir;
}

const gorunen = async (kim) => {
  await rol(db, "authenticated", kim);
  const n = await sayi(`select count(*) n from public.account_entries`);
  await rol(db, "postgres");
  return n;
};

const yetenek = (kim, anahtar, acik) =>
  db.query(
    `insert into public.member_capability_permissions (organization_id, user_id, capability_key, allowed, updated_at) values ($1, $2, $3, $4, now())
     on conflict (organization_id, user_id, capability_key) do update set allowed = excluded.allowed`,
    [KURUM, kim, anahtar, acik],
  );

describe("cari hareket okuma yetkisi", () => {
  test("finans yetkisi olmayan üye ve şef tabloyu doğrudan okuyamaz; sahip ve yönetici okur", () =>
    islem(db, async () => {
      await tohum();
      const { cari } = await imzalat();
      const s = await tahsilatGir(SAHIP, cari, 1000000);
      assert.equal(Number(s.amount), 1000000, "sahip tahsilatı yazıp geri okuyabilmeli");
      const y = await tahsilatGir(YONETICI, cari, 250000);
      assert.equal(Number(y.amount), 250000, "yönetici (finance.gor varsayılan) tahsilatı yazıp geri okuyabilmeli");
      const toplam = await sayi(`select count(*) n from public.account_entries where organization_id = $1`, [KURUM]);
      assert.ok(toplam >= 3, "sözleşme borcu + iki tahsilat");

      assert.equal(await gorunen(SAHIP), toplam);
      assert.equal(await gorunen(YONETICI), toplam);
      assert.equal(await gorunen(UYE), 0, "member: finans yetkisi yok");
      assert.equal(await gorunen(SEF), 0, "manager: finance.gor/rapor varsayılan kapalı");
      assert.equal(await gorunen(YABANCI), 0, "başka kurum");
    }));

  test("yetenek kuralları: kişiye açılan finance.gor okutur, modül kapısı ve kapatılan yetenek kapatır", () =>
    islem(db, async () => {
      await tohum();
      const { cari } = await imzalat();
      await tahsilatGir(SAHIP, cari, 500000);
      const toplam = await sayi(`select count(*) n from public.account_entries where organization_id = $1`, [KURUM]);

      await yetenek(UYE, "finance.gor", true);
      assert.equal(await gorunen(UYE), toplam, "kişiye açılan finance.gor");
      await db.query(
        `insert into public.member_module_permissions (organization_id, user_id, module_key, can_access, updated_at) values ($1, $2, 'finance', false, now())`,
        [KURUM, UYE],
      );
      assert.equal(await gorunen(UYE), 0, "finans modülü kişiye kapalıysa yetenek de kapalı");

      await yetenek(SEF, "finance.rapor.gor", true);
      assert.equal(await gorunen(SEF), toplam, "rapor yetkisi açılan şef raporların tahsilatını okur");

      await yetenek(YONETICI, "finance.gor", false);
      await yetenek(YONETICI, "finance.rapor.gor", false);
      assert.equal(await gorunen(YONETICI), 0, "iki yeteneği de kapatılan yönetici okuyamaz");
      assert.equal(await gorunen(SAHIP), toplam, "Kurum Sahibi kısıtlanamaz");

      await db.query(
        `insert into public.role_capability_permissions (organization_id, role, capability_key, allowed, updated_at) values ($1, 'member', 'finance.rapor.gor', true, now())`,
        [KURUM],
      );
      assert.equal(await gorunen(UYE), toplam, "rol kuralıyla rapor yetkisi (reports modülü açık)");
    }));

  test("CRM taksit durumu: sözleşmeyi gören kişi carinin yalnız tür toplamlarını alır, göremeyen hiçbir şey almaz", () =>
    islem(db, async () => {
      await tohum();
      const { sozlesme, cari } = await imzalat();
      await tahsilatGir(SAHIP, cari, 1000000);
      await tahsilatGir(SAHIP, cari, 200000);

      await rol(db, "authenticated", SAHIP);
      const sahipOzet = (await db.query(`select * from public.sozlesme_cari_hareket_ozeti($1)`, [sozlesme])).rows;
      const tahsil = sahipOzet.find((r) => r.entry_type === "credit" && r.source_type === "payment");
      assert.equal(Number(tahsil?.amount), 1200000, "iki tahsilat tek tür toplamı");

      // Şef sözleşmeyi görür ama finans yetkisi yok: özet dolu, ham hareketler kapalı.
      await rol(db, "authenticated", SEF);
      assert.equal(await sayi(`select count(*) n from public.crm_contracts where id = $1`, [sozlesme]), 1, "şef sözleşmeyi görür");
      const sefOzet = (await db.query(`select * from public.sozlesme_cari_hareket_ozeti($1)`, [sozlesme])).rows;
      assert.equal(Number(sefOzet.find((r) => r.entry_type === "credit" && r.source_type === "payment")?.amount), 1200000, "taksit durumu şefte de doğru");
      assert.equal(await sayi(`select count(*) n from public.account_entries`), 0, "ham hareketler şefe kapalı");

      // Kendisine atanmamış sözleşmeyi görmeyen satış üyesi özet de alamaz.
      await rol(db, "authenticated", UYE);
      assert.equal(await sayi(`select count(*) n from public.crm_contracts where id = $1`, [sozlesme]), 0);
      assert.equal((await db.query(`select * from public.sozlesme_cari_hareket_ozeti($1)`, [sozlesme])).rows.length, 0, "görmediği sözleşmenin özeti boş");
      assert.equal(await sayi(`select count(*) n from public.account_entries`), 0, "ham hareketler üyeye kapalı");

      await rol(db, "authenticated", YABANCI);
      assert.equal((await db.query(`select * from public.sozlesme_cari_hareket_ozeti($1)`, [sozlesme])).rows.length, 0, "başka kurum");

      await rol(db, "anon");
      await reddedilir(db, `select * from public.sozlesme_cari_hareket_ozeti($1)`, [sozlesme], /permission denied/);
      await rol(db, "postgres");
    }));

  test("İK prim matrahı: prim yetkilisi ödeme/iade satırlarını alır, yetkisize HATA (boş liste değil)", () =>
    islem(db, async () => {
      await tohum();
      const { cari } = await imzalat();
      await tahsilatGir(SAHIP, cari, 700000);

      await rol(db, "authenticated", SEF);
      const satirlar = (await db.query(`select * from public.prim_tahsilat_hareketleri($1)`, [KURUM])).rows;
      assert.equal(satirlar.length, 1, "yalnızca ödeme satırı (sözleşme borcu değil)");
      assert.equal(Number(satirlar[0].amount), 700000);
      assert.equal(satirlar[0].entry_type, "credit");

      await rol(db, "authenticated", UYE);
      await reddedilir(db, `select * from public.prim_tahsilat_hareketleri($1)`, [KURUM], /Prim hesaplarını görme yetkiniz yok/);
      await rol(db, "authenticated", YABANCI);
      await reddedilir(db, `select * from public.prim_tahsilat_hareketleri($1)`, [KURUM], /Prim hesaplarını görme yetkiniz yok/);
      await rol(db, "postgres");
    }));
});
