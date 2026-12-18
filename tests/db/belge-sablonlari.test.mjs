/*
  TEKLİF VE SÖZLEŞME TASARIMCISI (20261213131748).

  Sınananlar:
  1. MEŞRU yol: Kurum Sahibi şablonu kurar, önizler, yayımlar (1. sürüm),
     hizmete bağlar; o hizmetin yeni teklifi ve sözleşmesi kendi türünün
     sürümünü alır.
  2. 2. sürüm yayımlanınca gönderilmiş teklif ve imzalı sözleşme 1. sürümde
     kalır (blokları değişmez), yeni belge 2. sürümü alır.
  3. Şablon atanmamış hizmet ve hiç yayımlanmamış şablon: NULL (eski düzen).
  4. Yayın kuralları: önizlemeden yayın yok, taslak değişince önizleme
     eskir, zorunlu blok eksikse yayın yok, aynı taslak ikinci kez
     yayımlanmaz; personel, anon ve başka kurum yayımlayamaz/önizleyemez.
  5. İstemci: önizleme damgasını yazamaz, sürüm tablosuna yazamaz, belgenin
     sürümünü (başka kurumun sürümü dahil) ne oluştururken ne sonradan
     belirleyebilir; başka kurumun şablonunu hizmetine bağlayamaz; teklif
     şablonu sözleşmeye bağlanamaz.
  6. Herkese açık okuma jetona bağlı: doğru jetonda sürümün blokları,
     yanlış jetonda hiçbir şey.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUM = "00000000-0000-4000-8000-00000000d501";
const OTEKI = "00000000-0000-4000-8000-00000000d502";
const SAHIP = "00000000-0000-4000-8000-00000000d511";
const YONETICI = "00000000-0000-4000-8000-00000000d512";
const PERSONEL = "00000000-0000-4000-8000-00000000d513";
const YABANCI = "00000000-0000-4000-8000-00000000d514";
const FIRSAT = "00000000-0000-4000-8000-00000000d521";
const FIRSAT_SABLONSUZ = "00000000-0000-4000-8000-00000000d522";
const ozet = (deger) => crypto.createHash("sha256").update(deger).digest("hex");

const TEKLIF_BLOKLARI = [
  { id: "b1", tur: "logo", hizalama: "sol" },
  { id: "b2", tur: "baslik", metin: "{belge_basligi}" },
  { id: "b3", tur: "metin", metin: "Sayın {musteri_adi}, {belge_no} numaralı teklifimiz." },
  { id: "b4", tur: "kalemler" },
  { id: "b5", tur: "odeme_plani" },
  { id: "b6", tur: "kosullar" },
  { id: "b7", tur: "imza" },
];
const SOZLESME_BLOKLARI = [
  { id: "c1", tur: "baslik", metin: "Hizmet Sözleşmesi" },
  { id: "c2", tur: "kosullar" },
  { id: "c3", tur: "imza" },
];

let db;
let teklifSablonu;
let sozlesmeSablonu;
let otekiSablonu;

/* Sonraki senaryoların üstüne kurduğu yayınlar kalıcı olmalı: işlem geri alınmaz. */
async function kalici(kullanici, isle) {
  await db.exec("begin");
  try {
    await rol(db, "authenticated", kullanici);
    const sonuc = await isle();
    await db.exec("commit");
    return sonuc;
  } catch (hata) {
    await db.exec("rollback");
    throw hata;
  } finally {
    await db.exec("reset role");
  }
}
const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];
const sablonKur = (kullanici, kurum, tur, ad, bloklar) => kalici(kullanici, async () => (await tek(
  `insert into public.organization_belge_sablonlari (organization_id, tur, ad, taslak) values ($1, $2, $3, $4::jsonb) returning id`,
  [kurum, tur, ad, JSON.stringify(bloklar)])).id);
const onizle = (kullanici, sablon) => kalici(kullanici, () => db.query(`select public.belge_sablonu_onizlendi($1)`, [sablon]));
const yayinla = (kullanici, sablon, not = null) => kalici(kullanici, async () => (await tek(`select public.belge_sablonu_yayinla($1, $2) as s`, [sablon, not])).s);

let sayac = 0;
/* Teklif PANEL yolu gibi oturumla açılır (RLS + tetikleyici). */
const teklifAc = (firsat, ekstra = {}) => kalici(SAHIP, async () => {
  sayac += 1;
  const r = await tek(
    `insert into public.crm_proposals (organization_id, opportunity_id, proposal_no, title, access_token_hash, amount, status, created_by${ekstra.surum ? ", belge_sablon_surum_id" : ""})
     values ($1, $2, $3, 'Web sitesi', $4, 100000, 'draft', $5${ekstra.surum ? ", $6" : ""}) returning id, belge_sablon_surum_id`,
    [KURUM, firsat, `TKF-${sayac}`, ozet(`teklif-${sayac}`), SAHIP, ...(ekstra.surum ? [ekstra.surum] : [])]);
  return { ...r, jeton: `teklif-${sayac}` };
});
/* Sözleşme müşteri kararından (definer) doğar; burada sahip bağlamında. */
const sozlesmeAc = async (firsat, teklif) => {
  sayac += 1;
  await rol(db, "postgres");
  const r = await tek(
    `insert into public.crm_contracts (organization_id, opportunity_id, proposal_id, contract_no, title, access_token_hash, amount, status, created_by)
     values ($1, $2, $3, $4, 'Web sitesi', $5, 100000, 'sent', $6) returning id, belge_sablon_surum_id`,
    [KURUM, firsat, teklif, `SOZ-${sayac}`, ozet(`sozlesme-${sayac}`), SAHIP]);
  return { ...r, jeton: `sozlesme-${sayac}` };
};
const surumNo = async (id) => id ? (await tek(`select surum from public.organization_belge_sablon_surumleri where id = $1`, [id])).surum : null;

before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id,email) values ('${SAHIP}','s@x.com'),('${YONETICI}','y@x.com'),('${PERSONEL}','p@x.com'),('${YABANCI}','z@y.com');
    insert into public.plans (code,name,description) values ('starter','B','');
    insert into public.organizations (id,name,slug,status,plan_code) values ('${KURUM}','AM','am','active','starter'),('${OTEKI}','Öteki','oteki','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${YONETICI}','admin'),('${KURUM}','${PERSONEL}','member'),('${OTEKI}','${YABANCI}','owner');
    insert into public.crm_opportunities (id,organization_id,title,customer_name,stage,created_by,request_details) values
      ('${FIRSAT}','${KURUM}','Web','Ayşe Yılmaz','proposal','${SAHIP}','{"service_type":"Web Sitesi"}'),
      ('${FIRSAT_SABLONSUZ}','${KURUM}','Tez','Can','proposal','${SAHIP}','{"service_type":"Tez Danışmanlığı"}');
  `);
  teklifSablonu = await sablonKur(SAHIP, KURUM, "proposal", "Kurumsal teklif", TEKLIF_BLOKLARI);
  sozlesmeSablonu = await sablonKur(YONETICI, KURUM, "contract", "Standart sözleşme", SOZLESME_BLOKLARI);
  otekiSablonu = await sablonKur(YABANCI, OTEKI, "proposal", "Öteki teklif", TEKLIF_BLOKLARI);
});

describe("yayın kuralları", () => {
  test("önizlemeden yayın yok; önizleyince 1. sürüm, aynı taslak ikinci kez yayımlanmaz", async () => {
    await assert.rejects(yayinla(SAHIP, teklifSablonu), /önizlenmedi/);
    await onizle(SAHIP, teklifSablonu);
    const s = await yayinla(SAHIP, teklifSablonu, "İlk yayın");
    assert.equal(s.surum, 1);
    await assert.rejects(yayinla(SAHIP, teklifSablonu), /aynı; yayımlanacak değişiklik yok/);
    await onizle(YONETICI, sozlesmeSablonu);
    assert.equal((await yayinla(YONETICI, sozlesmeSablonu)).surum, 1);
  });

  test("taslak değişince önizleme eskir", async () => islem(db, async () => {
    await rol(db, "authenticated", SAHIP);
    await db.query(`update public.organization_belge_sablonlari set taslak = $2::jsonb where id = $1`,
      [teklifSablonu, JSON.stringify([...TEKLIF_BLOKLARI, { id: "b8", tur: "metin", metin: "Ek not" }])]);
    await reddedilir(db, `select public.belge_sablonu_yayinla($1)`, [teklifSablonu], /önizlenmedi/);
  }));

  test("zorunlu blok eksikse yayın yok (teklifte hizmet kalemleri, sözleşmede imza)", async () => islem(db, async () => {
    await rol(db, "authenticated", SAHIP);
    await db.query(`update public.organization_belge_sablonlari set taslak = $2::jsonb where id = $1`,
      [teklifSablonu, JSON.stringify(TEKLIF_BLOKLARI.filter((b) => b.tur !== "kalemler"))]);
    await db.query(`select public.belge_sablonu_onizlendi($1)`, [teklifSablonu]);
    await reddedilir(db, `select public.belge_sablonu_yayinla($1)`, [teklifSablonu], /Zorunlu blok eksik: Hizmet kalemleri/);
    await db.query(`update public.organization_belge_sablonlari set taslak = $2::jsonb where id = $1`,
      [sozlesmeSablonu, JSON.stringify(SOZLESME_BLOKLARI.filter((b) => b.tur !== "imza"))]);
    await db.query(`select public.belge_sablonu_onizlendi($1)`, [sozlesmeSablonu]);
    await reddedilir(db, `select public.belge_sablonu_yayinla($1)`, [sozlesmeSablonu], /Zorunlu blok eksik: İmza/);
  }));

  test("taslak yapısı sunucuda denetlenir: bilinmeyen blok ve iki imza bloğu kaydedilmez", async () => islem(db, async () => {
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, `update public.organization_belge_sablonlari set taslak = '[{"id":"x","tur":"script"}]'::jsonb where id = $1`, [teklifSablonu], /Bilinmeyen blok türü/);
    await reddedilir(db, `update public.organization_belge_sablonlari set taslak = '[{"id":"x","tur":"imza"},{"id":"y","tur":"imza"}]'::jsonb where id = $1`, [teklifSablonu], /bir kez/);
  }));

  test("personel, anon ve başka kurum yayımlayamaz ve önizleyemez", async () => {
    await islem(db, async () => {
      await rol(db, "authenticated", PERSONEL);
      await reddedilir(db, `select public.belge_sablonu_onizlendi($1)`, [teklifSablonu], /yetkiniz yok/);
      await reddedilir(db, `select public.belge_sablonu_yayinla($1)`, [teklifSablonu], /yetkiniz yok/);
    });
    await islem(db, async () => {
      await rol(db, "authenticated", YABANCI);
      await reddedilir(db, `select public.belge_sablonu_onizlendi($1)`, [teklifSablonu], /yetkiniz yok/);
      await reddedilir(db, `select public.belge_sablonu_yayinla($1)`, [teklifSablonu], /yetkiniz yok/);
      // Başka kurumun şablonunu göremez de.
      assert.equal((await db.query(`select 1 from public.organization_belge_sablonlari where id = $1`, [teklifSablonu])).rows.length, 0);
    });
    await islem(db, async () => {
      await rol(db, "anon");
      await reddedilir(db, `select public.belge_sablonu_yayinla($1)`, [teklifSablonu], /permission denied/);
    });
  });

  test("istemci önizleme damgasını yazamaz, sürüm tablosuna yazamaz; personel taslağı değiştiremez", async () => islem(db, async () => {
    await rol(db, "authenticated", SAHIP);
    // Önce taslak değişir (önizleme eskir), sonra damga AYRI bir yazmayla ileri alınmaya çalışılır.
    await db.query(`update public.organization_belge_sablonlari set taslak = '[{"id":"a","tur":"kosullar"},{"id":"b","tur":"imza"}]'::jsonb where id = $1`, [sozlesmeSablonu]);
    await db.query(`update public.organization_belge_sablonlari set onizlendi_at = now() + interval '1 day' where id = $1`, [sozlesmeSablonu]);
    await reddedilir(db, `select public.belge_sablonu_yayinla($1)`, [sozlesmeSablonu], /önizlenmedi/);
    await reddedilir(db, `insert into public.organization_belge_sablon_surumleri (organization_id, sablon_id, tur, surum, ad, bloklar) values ($1, $2, 'contract', 9, 'x', '[{"id":"a","tur":"imza"}]')`, [KURUM, sozlesmeSablonu], /permission denied/);
    await rol(db, "authenticated", PERSONEL);
    const r = await db.query(`update public.organization_belge_sablonlari set ad = 'Personel' where id = $1 returning id`, [teklifSablonu]);
    assert.equal(r.rows.length, 0, "RLS personelin yazmasını elemeli");
  }));

  test("yayımlanmış şablon silinmez", async () => islem(db, async () => {
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, `delete from public.organization_belge_sablonlari where id = $1`, [teklifSablonu], /Yayımlanmış şablon silinemez/);
  }));
});

describe("hizmet bağı", () => {
  test("başka kurumun şablonu bağlanamaz, teklif şablonu sözleşmeye bağlanamaz, personel bağlayamaz", async () => islem(db, async () => {
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, `insert into public.organization_hizmet_belge_sablonlari (organization_id, hizmet_adi, tur, sablon_id) values ($1, 'Web Sitesi', 'proposal', $2)`, [KURUM, otekiSablonu], /foreign key|bu belge türüne ait değil/);
    await reddedilir(db, `insert into public.organization_hizmet_belge_sablonlari (organization_id, hizmet_adi, tur, sablon_id) values ($1, 'Web Sitesi', 'contract', $2)`, [KURUM, teklifSablonu], /bu belge türüne ait değil/);
    await rol(db, "authenticated", PERSONEL);
    await reddedilir(db, `insert into public.organization_hizmet_belge_sablonlari (organization_id, hizmet_adi, tur, sablon_id) values ($1, 'Web Sitesi', 'proposal', $2)`, [KURUM, teklifSablonu], /row-level security/);
  }));

  test("Kurum Sahibi teklif ve sözleşme şablonunu ayrı bağlar", async () => {
    await kalici(SAHIP, () => db.query(
      `insert into public.organization_hizmet_belge_sablonlari (organization_id, hizmet_adi, tur, sablon_id) values ($1, 'Web Sitesi', 'proposal', $2), ($1, 'web sitesi', 'contract', $3)`,
      [KURUM, teklifSablonu, sozlesmeSablonu]));
    const bag = (await db.query(`select tur from public.organization_hizmet_belge_sablonlari where organization_id = $1 order by tur`, [KURUM])).rows.map((r) => r.tur);
    assert.deepEqual(bag, ["contract", "proposal"]);
  });
});

describe("belgenin sürümü", () => {
  let ilkTeklif;
  let ilkSozlesme;

  test("şablonlu hizmetin teklifi ve sözleşmesi kendi türünün yayımlanan sürümünü alır", async () => {
    ilkTeklif = await teklifAc(FIRSAT);
    assert.equal(await surumNo(ilkTeklif.belge_sablon_surum_id), 1);
    const v = await tek(`select sablon_id from public.organization_belge_sablon_surumleri where id = $1`, [ilkTeklif.belge_sablon_surum_id]);
    assert.equal(v.sablon_id, teklifSablonu);
    ilkSozlesme = await sozlesmeAc(FIRSAT, ilkTeklif.id);
    const s = await tek(`select sablon_id, surum from public.organization_belge_sablon_surumleri where id = $1`, [ilkSozlesme.belge_sablon_surum_id]);
    assert.deepEqual(s, { sablon_id: sozlesmeSablonu, surum: 1 });
  });

  test("şablonsuz hizmet ve istemcinin gönderdiği (başka kurumun) sürüm: NULL, eski düzen", async () => {
    const sablonsuz = await teklifAc(FIRSAT_SABLONSUZ);
    assert.equal(sablonsuz.belge_sablon_surum_id, null);
    await onizle(YABANCI, otekiSablonu);
    const oteki = await yayinla(YABANCI, otekiSablonu);
    const sahte = await teklifAc(FIRSAT_SABLONSUZ, { surum: oteki.id });
    assert.equal(sahte.belge_sablon_surum_id, null, "istemcinin değeri yok sayılmalı");
  });

  test("belgenin sürümü sonradan değiştirilemez", async () => islem(db, async () => {
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, `update public.crm_proposals set belge_sablon_surum_id = null where id = $1`, [ilkTeklif.id], /sonradan değiştirilemez/);
  }));

  test("2. sürüm: gönderilmiş teklif ve imzalı sözleşme 1. sürümde ve blokları aynı kalır, yeni belge 2. sürümü alır", async () => {
    // Teklif gönderilir, sözleşme imzalanır (imza işlevi definer: sahip bağlamında aynı yol).
    await kalici(SAHIP, () => db.query(`update public.crm_proposals set status = 'sent' where id = $1`, [ilkTeklif.id]));
    await rol(db, "postgres");
    await db.query(`update public.crm_contracts set status = 'signed', signed_at = now(), signed_name = 'Ayşe Yılmaz' where id = $1`, [ilkSozlesme.id]);
    const eskiBloklar = await tek(`select bloklar from public.organization_belge_sablon_surumleri where id = $1`, [ilkTeklif.belge_sablon_surum_id]);

    const yeniTeklif = [{ id: "n1", tur: "baslik", metin: "YENİ DÜZEN {belge_no}" }, ...TEKLIF_BLOKLARI.filter((b) => b.tur !== "logo")];
    await kalici(SAHIP, () => db.query(`update public.organization_belge_sablonlari set taslak = $2::jsonb where id = $1`, [teklifSablonu, JSON.stringify(yeniTeklif)]));
    await onizle(SAHIP, teklifSablonu);
    assert.equal((await yayinla(SAHIP, teklifSablonu, "Yeni başlık")).surum, 2);
    const yeniSozlesme = [...SOZLESME_BLOKLARI, { id: "c4", tur: "odeme_plani" }];
    await kalici(SAHIP, () => db.query(`update public.organization_belge_sablonlari set taslak = $2::jsonb where id = $1`, [sozlesmeSablonu, JSON.stringify(yeniSozlesme)]));
    await onizle(SAHIP, sozlesmeSablonu);
    assert.equal((await yayinla(SAHIP, sozlesmeSablonu)).surum, 2);

    const eski = await tek(`select p.belge_sablon_surum_id as t, c.belge_sablon_surum_id as s, c.status from public.crm_proposals p, public.crm_contracts c where p.id = $1 and c.id = $2`, [ilkTeklif.id, ilkSozlesme.id]);
    assert.equal(await surumNo(eski.t), 1);
    assert.equal(await surumNo(eski.s), 1);
    assert.equal(eski.status, "signed");
    assert.deepEqual((await tek(`select bloklar from public.organization_belge_sablon_surumleri where id = $1`, [eski.t])).bloklar, eskiBloklar.bloklar);

    const ikinciTeklif = await teklifAc(FIRSAT);
    assert.equal(await surumNo(ikinciTeklif.belge_sablon_surum_id), 2);
    const ikinciSozlesme = await sozlesmeAc(FIRSAT, ikinciTeklif.id);
    assert.equal(await surumNo(ikinciSozlesme.belge_sablon_surum_id), 2);

    // Müşteri sayfası: her belge KENDİ sürümünün bloklarını alır.
    await islem(db, async () => {
      await rol(db, "anon");
      const eskiAcik = (await tek(`select public.arvo_public_belge_sablonu($1, 'proposal') as b`, [ilkTeklif.jeton])).b;
      const yeniAcik = (await tek(`select public.arvo_public_belge_sablonu($1, 'proposal') as b`, [ikinciTeklif.jeton])).b;
      assert.equal(eskiAcik[0].tur, "logo");
      assert.equal(yeniAcik[0].metin, "YENİ DÜZEN {belge_no}");
      const imzali = (await tek(`select public.arvo_public_belge_sablonu($1, 'contract') as b`, [ilkSozlesme.jeton])).b;
      assert.equal(imzali.length, 3);
      assert.equal((await tek(`select public.arvo_public_belge_sablonu('yanlis-jeton', 'proposal') as b`)).b, null);
      assert.equal((await tek(`select public.arvo_public_belge_sablonu($1, 'contract') as b`, [ilkTeklif.jeton])).b, null, "teklif jetonu sözleşme olarak okunmamalı");
    });
  });
});
