/*
  DOÇENTLİK · ÜAK PDF'İNDEN TASLAK, DÖNEM VE SÜRÜM (15.12.2026, 20261215090859).

  1. PDF'i personel yükler (satış üyesi dahil), operasyoncu yükleyemez.
     Aynı PDF (sha256) ikinci kez yüklenince yeni taslak açılmaz, var
     olan döner.
  2. PDF'te dönem yoksa taslak "dogrulanacak": uzmana gönderilemez ve
     onaylanamaz; personel ÜAK duyurusuyla doğrular. PDF'te yazan dönem
     değiştirilemez; gönderilmiş taslağın dönemi değişmez.
  3. Onay kilidi: gönderilmemiş taslak ve motorun hesaplamadığı çözülmemiş
     kural onayı kapatır.
  4. Kural düzeltme: yalnızca atanmış uzman ya da owner/admin; yalnızca
     düzeltilen kuralın incelemesi sıfırlanır, diğerleri kalır; düzeltme
     kayda geçer (kim, ne zaman).
  5. Aynı alan + tablonun yeni dönem PDF'i önceki sete bağlanır; iki
     dönemin onaylı seti yan yana kullanımda kalır (her biri kendi dönemi).
  Kurallar elle hazırlanmış örnek (tests/fixtures/docentlik-arvoai-egitim*.json).
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const SAHIP = "00000000-0000-4000-8000-000000000e01";
const SATIS = "00000000-0000-4000-8000-000000000e02";
const OPS = "00000000-0000-4000-8000-000000000e03";
const SEF = "00000000-0000-4000-8000-000000000e06";
const KURUM = "00000000-0000-4000-8000-000000000ea1";
const oku = (ad) => JSON.parse(readFileSync(new URL(`../fixtures/${ad}`, import.meta.url), "utf8"));
const V1 = oku("docentlik-arvoai-egitim.json");
const V2 = oku("docentlik-arvoai-egitim-test-kopya.json");
const SAYFALAR = oku("uak/egitim-sayfa-metinleri.json");
const DUYURU = "https://www.uak.gov.tr/duyurular/2026-ekim-donemi";

let db;
before(async () => { db = await veritabani(); });
const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values ('${SAHIP}','s@x.com'),('${SATIS}','t@x.com'),('${OPS}','o@x.com'),('${SEF}','f@x.com');
    insert into public.plans (code, name, description) values ('starter','B','');
    insert into public.organizations (id,name,slug,status,plan_code) values ('${KURUM}','AM','am-pdf','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${SATIS}','member'),('${KURUM}','${OPS}','operasyoncu'),('${KURUM}','${SEF}','manager');
    insert into public.docentlik_kurum_ayarlari (organization_id) values ('${KURUM}');
  `);
  await rol(db, "authenticated", SAHIP);
  await db.query(`select public.docentlik_kriter_uzmani_ata($1,$2,true)`, [KURUM, SEF]);
}

/* Personelin PDF yüklemesi: sayfa metni + taslak (sunucu işleminin veritabanı yarısı). */
async function yukle(kim, kayit, { donem, durum, kanit = null }) {
  await rol(db, "authenticated", kim);
  const b = kayit.belgeler[0];
  await db.query(`select public.docentlik_kriter_belgesi_kaydet($1,$2,$3,$4,$5::jsonb)`, [KURUM, b.url, b.ad ?? "ÜAK", b.sha256, JSON.stringify(SAYFALAR[b.url])]);
  const k = structuredClone(kayit.kurallar);
  k.belge = { ad: "Tablo 1 · Eğitim Bilimleri", tablo_url: b.url, hazirlanan_donem: donem };
  k.cikarim = { saglayici: "test", model: null, tarih: "2026-12-15T09:00:00Z", pdfler: [{ url: b.url, ad: "x", sha256: b.sha256, sayfa_sayisi: 5 }], tamam: 94, sorunlu: 0 };
  return tek(`select * from public.docentlik_kriter_pdf_taslagi($1,'Eğitim Bilimleri',1,$2,$3,$4::jsonb,'Eğitim Bilimleri · ÜAK Tablo 1',$5::jsonb,$6)`,
    [KURUM, donem, durum, kanit ? JSON.stringify(kanit) : null, JSON.stringify(k), b.sha256]);
}

const satir = (id) => tek(`select * from public.docentlik_kriter_setleri where id=$1`, [id]);
async function yerler(id) {
  await rol(db, "postgres");
  return (await tek(`select array_agg(r.yer order by r.yer) as y from public.docentlik_kriter_setleri s, private.arvo_docentlik_kural_kaynaklari(s.kurallar) r where s.id=$1`, [id])).y;
}
async function uygun(id, ys) {
  await rol(db, "authenticated", SEF);
  await db.query(`select public.docentlik_kriter_kurali_incele($1,$2::text[],'uygun',null)`, [id, ys]);
}
const onayla = `select public.docentlik_kriter_setini_dogrula($1,'ÜAK Tablo 1 · Eğitim Bilimleri',$2,current_date,'Kural kural karşılaştırıldı')`;

/* Bütün desteklenmeyen kurallar "elle" çözülmüş kurallar (uzmanın formdan yaptığı). */
function cozulmus(k) {
  const c = structuredClone(k);
  for (const d of c.desteklenmeyen) d.cozum = { karar: "elle", notu: "Uzman belgelerden elle değerlendirir", at: "2026-12-15T10:00:00Z" };
  return c;
}

/* Örnek setin desteklenmeyen kuralı kalmadı (15.12.2026, ansiklopedi motor kuralı oldu); onay kilidini sınayan test kendi kuralını ekler. Kaynak gerçek PDF cümlesi. */
function ornekDestekli(kayit) {
  const c = structuredClone(kayit);
  c.kurallar.desteklenmeyen = [...(c.kurallar.desteklenmeyen ?? []), { kod: "m4_ornek", ad: "Madde 4 · örnek kural", aciklama: "Puan motorunun tanımadığı bir hüküm.", kaynak: { url: c.belgeler[0].url, sayfa: 2, bent: "Madde 4 · ansiklopedi", alinti: "ansiklopedi maddelerinin üç veya daha çok maddesi bir kitap bölümü kabul edilir." } }];
  return c;
}

describe("doçentlik ÜAK PDF taslağı", () => {
  test("personel yükler, operasyoncu yükleyemez; aynı PDF ikinci kez yeni taslak açmaz", () => islem(db, async () => {
    await tohum();
    await rol(db, "authenticated", OPS);
    await reddedilir(db, `select public.docentlik_kriter_belgesi_kaydet($1,'https://www.uak.gov.tr/x.pdf','x','${"c".repeat(64)}','["x"]'::jsonb)`, [KURUM], /yalnızca kurum personeli/);
    const ilk = await yukle(SATIS, V1, { donem: "2026-10", durum: "dogrulanacak" });
    assert.equal(ilk.yeni, true);
    const ikinci = await yukle(SATIS, V1, { donem: "2026-10", durum: "dogrulanacak" });
    assert.deepEqual([ikinci.id, ikinci.yeni], [ilk.id, false]);
    await rol(db, "postgres");
    assert.equal((await tek(`select count(*)::int n from public.docentlik_kriter_setleri where organization_id=$1`, [KURUM])).n, 1);
    const s = await satir(ilk.id);
    assert.deepEqual([s.durum, s.tur, s.tablo_no, s.donem_durumu, s.donem_belgesi_url, s.surum], ["taslak", "resmi", 1, "dogrulanacak", null, 1]);
    assert.equal((await yerler(ilk.id)).length, 94, "kural kaynakları lib/docentlik/kaynak-denetimi.ts ile aynı sayıda (genel.*, yayın şartları, nitel şartlar dahil)");
  }));

  test("dönem PDF'te yoksa: gönderilemez ve onaylanamaz; personel doğrular; sonra dönem değişmez", () => islem(db, async () => {
    await tohum();
    const { id } = await yukle(SATIS, V1, { donem: "2026-10", durum: "dogrulanacak" });
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `select public.docentlik_kriter_incelemeye_gonder($1)`, [id], /Önce başvuru dönemini doğrulayın/);
    await reddedilir(db, `select public.docentlik_kriter_donemi_dogrula($1,'2026-10','http://uak.gov.tr/x')`, [id], /https adresini/);
    await rol(db, "authenticated", OPS);
    await reddedilir(db, `select public.docentlik_kriter_donemi_dogrula($1,'2026-10',$2)`, [id, DUYURU], /bulunamadı|personel/);
    await rol(db, "authenticated", SATIS);
    await db.query(`select public.docentlik_kriter_donemi_dogrula($1,'2026-10',$2)`, [id, DUYURU]);
    const s = await satir(id);
    assert.deepEqual([s.donem, s.donem_durumu, s.donem_belgesi_url, s.kurallar.belge.hazirlanan_donem], ["2026-10", "dogrulandi", DUYURU, "2026-10"]);
    await rol(db, "authenticated", SATIS);
    await db.query(`select public.docentlik_kriter_incelemeye_gonder($1)`, [id]);
    assert.ok((await satir(id)).incelemeye_gonderildi_at);
    await reddedilir(db, `select public.docentlik_kriter_donemi_dogrula($1,'2027-03',$2)`, [id, DUYURU], /gönderilmiş taslağın dönemi değişmez/);
  }));

  test("onay kilidi: gönderilmemiş taslak ve çözülmemiş desteklenmeyen kural; düzeltme yalnızca o kuralın incelemesini sıfırlar", () => islem(db, async () => {
    await tohum();
    const { id } = await yukle(SATIS, ornekDestekli(V1), { donem: "2026-10", durum: "dogrulanacak" });
    await rol(db, "authenticated", SATIS);
    await db.query(`select public.docentlik_kriter_donemi_dogrula($1,'2026-10',$2)`, [id, DUYURU]);
    const ys = await yerler(id);
    await uygun(id, ys);
    await reddedilir(db, onayla, [id, DUYURU], /gönderilmeden onaylanamaz/);
    await rol(db, "authenticated", SATIS);
    await db.query(`select public.docentlik_kriter_incelemeye_gonder($1)`, [id]);
    await rol(db, "authenticated", SEF);
    await reddedilir(db, onayla, [id, DUYURU], /hesaplamadığı kurallar çözülmeden/);

    // Satış üyesi (uzman değil, yönetici değil) düzeltemez.
    const k = (await satir(id)).kurallar;
    const duzelt = `select public.docentlik_kriter_kurali_duzelt($1,$2::jsonb,$3::text[],$4::jsonb)`;
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, duzelt, [id, JSON.stringify(k), ["yayin:1"], JSON.stringify({ yer: "yayin:1", notu: "x" })], /atanmış kriter onay uzmanı ya da yönetici/);

    // Uzman Q1 puanını düzeltir: yalnızca yayin:1 incelemesi düşer.
    const d = structuredClone(k); d.yayin_puanlari[0].puan = 30; d.yayin_puanlari[0].kaynak.bent = "Madde 1 a) Q1";
    await rol(db, "authenticated", SEF);
    await db.query(duzelt, [id, JSON.stringify(d), ["yayin:1"], JSON.stringify({ yer: "yayin:1", etiket: "Q1", degisiklikler: [{ alan: "bent", eski: "Madde 1 a)", yeni: "Madde 1 a) Q1" }], notu: "Bent Q1 satırını gösteriyor" })]);
    let s = await satir(id);
    assert.equal(s.kural_incelemeleri["yayin:1"], undefined);
    assert.equal(Object.keys(s.kural_incelemeleri).length, ys.length - 1);
    assert.equal(s.duzeltmeler.length, 1);
    assert.equal(s.duzeltmeler[0].ad, "f@x.com");
    assert.equal(s.duzeltmeler[0].notu, "Bent Q1 satırını gösteriyor");

    // Desteklenmeyenler çözülür (incelemeye dokunmaz); yayin:1 yeniden uygun → onay.
    await db.query(duzelt, [id, JSON.stringify(cozulmus(s.kurallar)), [], JSON.stringify({ yer: "destek:*", notu: "elle" })]);
    s = await satir(id);
    assert.equal(Object.keys(s.kural_incelemeleri).length, ys.length - 1);
    await reddedilir(db, onayla, [id, DUYURU], /"uygun" incelenmeden/);
    await uygun(id, ["yayin:1"]);
    await db.query(onayla, [id, DUYURU]);
    s = await satir(id);
    assert.equal(s.durum, "dogrulandi");
    // Onaylı set düzeltilmez.
    await reddedilir(db, duzelt, [id, JSON.stringify(s.kurallar), ["yayin:1"], JSON.stringify({ yer: "yayin:1", notu: "x" })], /Yalnızca taslak/);
  }));

  test("yeni dönem PDF'i önceki sete bağlanır; PDF'teki dönem değiştirilemez; iki dönemin onaylı seti yan yana", () => islem(db, async () => {
    await tohum();
    // v1: Ekim 2026, onaylı.
    const { id: v1 } = await yukle(SATIS, { ...V1, kurallar: cozulmus(V1.kurallar) }, { donem: "2026-10", durum: "dogrulanacak" });
    await rol(db, "authenticated", SATIS);
    await db.query(`select public.docentlik_kriter_donemi_dogrula($1,'2026-10',$2)`, [v1, DUYURU]);
    await db.query(`select public.docentlik_kriter_incelemeye_gonder($1)`, [v1]);
    await uygun(v1, await yerler(v1));
    await rol(db, "authenticated", SEF);
    await db.query(onayla, [v1, DUYURU]);

    // v2: 2027 Mart, dönem PDF'te yazıyor → kanıtıyla, belge adresi dönem belgesi.
    const r = await yukle(SATIS, { ...V2, kurallar: cozulmus(V2.kurallar) }, { donem: "2027-03", durum: "pdf", kanit: { kaynak: "pdf", sayfa: 1, metin: "2027 Mart Dönemi" } });
    assert.equal(r.yeni, true);
    const s2 = await satir(r.id);
    assert.deepEqual([s2.onceki_set_id, s2.donem, s2.donem_durumu, s2.donem_belgesi_url, s2.surum], [v1, "2027-03", "pdf", V2.belgeler[0].url, 1]);
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `select public.docentlik_kriter_donemi_dogrula($1,'2026-10',$2)`, [r.id, DUYURU], /PDF'ten okundu/);
    await db.query(`select public.docentlik_kriter_incelemeye_gonder($1)`, [r.id]);
    await uygun(r.id, await yerler(r.id));
    await rol(db, "authenticated", SEF);
    await db.query(onayla, [r.id, V2.belgeler[0].url]);

    await rol(db, "postgres");
    const onayli = (await db.query(`select donem, surum from public.docentlik_kriter_setleri where organization_id=$1 and durum='dogrulandi' order by donem`, [KURUM])).rows;
    assert.deepEqual(onayli.map((x) => x.donem), ["2026-10", "2027-03"], "her dönem kendi onaylı setiyle; yenisi eskisini geri çekmez");
    // Aynı dönem için ikinci PDF yüklemesi (aynı dosya) yeni taslak açmaz.
    const tekrar = await yukle(SATIS, V2, { donem: "2027-03", durum: "pdf", kanit: { kaynak: "pdf", sayfa: 1, metin: "2027 Mart Dönemi" } });
    assert.deepEqual([tekrar.id, tekrar.yeni], [r.id, false]);
  }));
});
