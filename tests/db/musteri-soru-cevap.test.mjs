/*
  SATIŞTAN OPERASYONA SORU-CEVAP DEVRİ (13.12.2026, 20261213191828).

  1. İmzasız sözleşmeye soru gönderilmez; imzalıya satış temsilcisi
     gönderir, yetkisiz üye gönderemez; aynı bekleyen soru ikinci kez eklenmez.
  2. Müşteri takip koduyla soruları okur ve türüne göre cevaplar (tarih,
     seçenek, kısa metin); "henüz belli değil" ayrı durumdur ve sonra gerçek
     cevapla değiştirilebilir; yanıtlanmış soru yeniden yazılamaz.
  3. Cevap satış sorumlusuna bildirim düşürür.
  4. Devirden sonra satışçı soru gönderemez, operasyon sorumlusu gönderir;
     geç gelen cevap operasyon sorumlusuna da bildirim düşürür; operasyon
     sorumlusu satış dönemindeki soruları da görür.
  5. İşle ilgisi olmayan üye ve başka kurumun kullanıcısı soruları göremez;
     istemci tabloya doğrudan yazamaz; anon ve authenticated takip
     işlevlerini çağıramaz.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const SAHIP = "00000000-0000-4000-8000-000000000e01";
const SATIS = "00000000-0000-4000-8000-000000000e02";
const OPS = "00000000-0000-4000-8000-000000000e03";
const ILGISIZ = "00000000-0000-4000-8000-000000000e04";
const DIS = "00000000-0000-4000-8000-000000000e05";
const KURUM = "00000000-0000-4000-8000-000000000ea1";
const DIS_KURUM = "00000000-0000-4000-8000-000000000ea2";
const SATIS_CALISAN = "00000000-0000-4000-8000-000000000eb2";
const OPS_CALISAN = "00000000-0000-4000-8000-000000000eb3";
const FIRSAT = "00000000-0000-4000-8000-000000000ec1";
const SABLON = "00000000-0000-4000-8000-000000000ed1";
const IMZA = "data:image/png;base64," + "A".repeat(300);

let db;
before(async () => { db = await veritabani(); });
const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values ('${SAHIP}','s@x.com'),('${SATIS}','t@x.com'),('${OPS}','o@x.com'),('${ILGISIZ}','i@x.com'),('${DIS}','d@x.com');
    insert into public.plans (code, name, description) values ('starter','B','');
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${KURUM}','AM','am-soru','active','starter'), ('${DIS_KURUM}','Dış','dis-soru','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${SATIS}','member'),('${KURUM}','${OPS}','member'),('${KURUM}','${ILGISIZ}','member'),
      ('${DIS_KURUM}','${DIS}','owner');
    insert into public.hr_employees (id,organization_id,user_id,full_name,employment_status,can_receive_sales_requests) values
      ('${SATIS_CALISAN}','${KURUM}','${SATIS}','Merve Satış','active',true),
      ('${OPS_CALISAN}','${KURUM}','${OPS}','Emre Operasyon','active',false);
    insert into public.crm_opportunities (id,organization_id,title,customer_name,contact_email,created_by,assigned_employee_id)
      values ('${FIRSAT}','${KURUM}','Tez analizi','Ayşe Yılmaz','a@x.com','${SAHIP}','${SATIS_CALISAN}');
    insert into public.musteri_soru_sablonlari (id,organization_id,soru,tur,secenekler,sira) values
      ('${SABLON}','${KURUM}','Verileriniz hazır mı?','secenek','{"Evet, hazır","Kısmen","Hayır"}',10);
  `);
}

/** Teklif → kabul → imza (uygulamanın RPC'leri); sözleşme ve takip kodu döner. */
async function imzalat({ imzala = true } = {}) {
  await rol(db, "authenticated", SAHIP);
  const teklif = await tek(`select * from public.create_crm_proposal_v2($1,'İş','Kapsam',1200000,'included','cash','Peşin','[]'::jsonb,current_date+30,null)`, [FIRSAT]);
  const { issue_crm_proposal_link: jeton } = await tek(`select public.issue_crm_proposal_link($1)`, [teklif.proposal_id]);
  const sonuc = await tek(`select * from public.respond_to_crm_proposal($1,'accept')`, [jeton]);
  if (imzala) {
    await rol(db, "anon");
    const imza = await tek(`select * from public.sign_crm_contract_v2($1,'Ayşe Yılmaz',$2,'10.0.0.1','T')`, [sonuc.contract_token, IMZA]);
    assert.equal(imza.result_status, "signed");
  }
  await rol(db, "postgres");
  const { tracking_code: kod } = await tek(`select tracking_code from public.crm_contracts where id=$1`, [sonuc.contract_id]);
  return { sozlesme: sonuc.contract_id, kod };
}

const SORULAR = [
  { soru: "Verileriniz hazır mı?", tur: "secenek", secenekler: ["Evet, hazır", "Kısmen", "Hayır"], sablon_id: SABLON },
  { soru: "Sunum tarihiniz ne zaman?", tur: "tarih" },
  { soru: "Analiz yönteminiz belli mi?", tur: "kisa_metin" },
];

const gonder = (kullanici, sozlesme, sorular = SORULAR) =>
  rol(db, "authenticated", kullanici).then(() => tek(`select public.musteri_sorusu_gonder($1,$2::jsonb) as n`, [sozlesme, JSON.stringify(sorular)]));

async function sorularKodla(kod) {
  await rol(db, "service_role");
  return (await db.query(`select * from public.arvo_tracking_sorular($1)`, [kod])).rows;
}
async function yanitla(kod, soru, cevap, belliDegil = false) {
  await rol(db, "service_role");
  return (await tek(`select public.arvo_tracking_soru_yanitla($1,$2,$3,$4) as d`, [kod, soru, cevap, belliDegil])).d;
}
async function bildirimler(kullanici) {
  await rol(db, "postgres");
  return (await db.query(`select title, message, action_url from public.notifications where user_id=$1 and category='musteri_soru_yaniti' order by created_at, id`, [kullanici])).rows;
}

describe("müşteri soru-cevap devri", () => {
  test("imzasız sözleşmeye soru gitmez; satışçı imzalıya gönderir, yetkisiz üye gönderemez, tekrar eklenmez", () => islem(db, async () => {
    await tohum();
    const imzasiz = await imzalat({ imzala: false });
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `select public.musteri_sorusu_gonder($1,$2::jsonb)`, [imzasiz.sozlesme, JSON.stringify(SORULAR)], /yalnızca imzalı sözleşmeden/);
  }));

  test("satışçı gönderir; ilgisiz üye ve dış kurum reddedilir; çift gönderim tek kayıt", () => islem(db, async () => {
    await tohum();
    const { sozlesme } = await imzalat();
    await rol(db, "authenticated", ILGISIZ);
    await reddedilir(db, `select public.musteri_sorusu_gonder($1,$2::jsonb)`, [sozlesme, JSON.stringify(SORULAR)], /yetkiniz yok/);
    await rol(db, "authenticated", DIS);
    await reddedilir(db, `select public.musteri_sorusu_gonder($1,$2::jsonb)`, [sozlesme, JSON.stringify(SORULAR)], /Sözleşme bulunamadı/);
    assert.equal((await gonder(SATIS, sozlesme)).n, 3);
    assert.equal((await gonder(SATIS, sozlesme)).n, 0, "yeniden deneme ikinci kopya üretmez");
    await rol(db, "postgres");
    const satirlar = (await db.query(`select kaynak, soran_ad, durum, sablon_id from public.musteri_sorulari where contract_id=$1 order by created_at, soru`, [sozlesme])).rows;
    assert.equal(satirlar.length, 3);
    assert.ok(satirlar.every((s) => s.kaynak === "satis" && s.soran_ad === "Merve Satış" && s.durum === "bekliyor"));
    // Seçenekli soruda iki seçenekten az olamaz.
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `select public.musteri_sorusu_gonder($1,$2::jsonb)`, [sozlesme, JSON.stringify([{ soru: "Tek seçenek?", tur: "secenek", secenekler: ["A"] }])], /2–12 seçenek/);
  }));

  test("müşteri türüne göre cevaplar; belli değil ayrı durum; yanıtlanan yeniden yazılamaz; satışçıya bildirim", () => islem(db, async () => {
    await tohum();
    const { sozlesme, kod } = await imzalat();
    await gonder(SATIS, sozlesme);
    const sorular = await sorularKodla(kod.toLowerCase());
    assert.equal(sorular.length, 3, "küçük harfli kodla da okunur");
    const [veri, sunum, yontem] = ["Verileriniz hazır mı?", "Sunum tarihiniz ne zaman?", "Analiz yönteminiz belli mi?"].map((m) => sorular.find((s) => s.soru === m));

    await reddedilir(db, `select public.arvo_tracking_soru_yanitla($1,$2,'Belki',false)`, [kod, veri.id], /Seçeneklerden birini/);
    await reddedilir(db, `select public.arvo_tracking_soru_yanitla($1,$2,'yarın',false)`, [kod, sunum.id], /Geçerli bir tarih/);
    await reddedilir(db, `select public.arvo_tracking_soru_yanitla($1,$2,'',false)`, [kod, yontem.id], /Cevap boş olamaz/);
    await reddedilir(db, `select public.arvo_tracking_soru_yanitla('ZZZZZZ',$1,'Kısmen',false)`, [veri.id], /Takip kodu geçersiz/);

    assert.equal(await yanitla(kod, veri.id, "Kısmen"), "yanitlandi");
    assert.equal(await yanitla(kod, sunum.id, null, true), "belli_degil");
    await rol(db, "service_role");
    await reddedilir(db, `select public.arvo_tracking_soru_yanitla($1,$2,'Evet, hazır',false)`, [kod, veri.id], /zaten yanıtlandı/);

    const sonra = await sorularKodla(kod);
    const durum = Object.fromEntries(sonra.map((s) => [s.soru, [s.durum, s.cevap]]));
    assert.deepEqual(durum["Verileriniz hazır mı?"], ["yanitlandi", "Kısmen"]);
    assert.deepEqual(durum["Sunum tarihiniz ne zaman?"], ["belli_degil", null]);
    assert.deepEqual(durum["Analiz yönteminiz belli mi?"], ["bekliyor", null], "boş yanıt belli değil'den ayrı");

    // Belli değil → sonradan gerçek cevap.
    assert.equal(await yanitla(kod, sunum.id, "2027-01-15"), "yanitlandi");

    const b = await bildirimler(SATIS);
    assert.equal(b.length, 3);
    // Aynı işlemde now() sabit: sıra değil küme karşılaştırılır.
    assert.ok(b.every((x) => x.action_url === `/panel/crm/contracts/${sozlesme}`));
    assert.ok(b.some((x) => x.message === "Ayşe Yılmaz · Verileriniz hazır mı?" && x.title === "Müşteri soruyu yanıtladı"));
    assert.ok(b.some((x) => x.message === "Ayşe Yılmaz · Sunum tarihiniz ne zaman?" && x.title === "Müşteri: henüz belli değil"));
    assert.equal((await bildirimler(OPS)).length, 0, "iş yokken operasyona bildirim gitmez");
  }));

  test("devirden sonra: satışçı soramaz, operasyon sorar ve eski soruları görür; geç cevap operasyona bildirim", () => islem(db, async () => {
    await tohum();
    const { sozlesme, kod } = await imzalat();
    await gonder(SATIS, sozlesme);
    await rol(db, "authenticated", OPS);
    assert.equal((await db.query(`select id from public.musteri_sorulari where contract_id=$1`, [sozlesme])).rows.length, 0, "devirden önce operasyoncu görmez");

    await rol(db, "authenticated", SATIS);
    const { is_id: isId } = await tek(`select public.operasyona_devret($1,$2,'normal',null,'{}'::jsonb) as is_id`, [sozlesme, OPS_CALISAN]);
    assert.ok(isId);

    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `select public.musteri_sorusu_gonder($1,$2::jsonb)`, [sozlesme, JSON.stringify([{ soru: "Ek soru?", tur: "kisa_metin" }])], /işten müşteriye soru gönderme yetkiniz yok/);
    assert.equal((await gonder(OPS, sozlesme, [{ soru: "Anket ölçeğinin son hâlini gönderebilir misiniz?", tur: "kisa_metin" }])).n, 1);

    await rol(db, "authenticated", OPS);
    const gorunen = (await db.query(`select soru, kaynak from public.musteri_sorulari where contract_id=$1 order by created_at, soru`, [sozlesme])).rows;
    assert.equal(gorunen.length, 4, "satış dönemindeki üç soru + takip sorusu");
    assert.equal(gorunen.filter((s) => s.kaynak === "operasyon").length, 1);

    const veri = (await sorularKodla(kod)).find((s) => s.soru === "Verileriniz hazır mı?");
    assert.equal(await yanitla(kod, veri.id, "Evet, hazır"), "yanitlandi");
    const ops = await bildirimler(OPS);
    assert.equal(ops.length, 1);
    assert.equal(ops[0].action_url, `/panel/operations/${isId}`);
    assert.equal((await bildirimler(SATIS)).length, 1, "satış sorumlusu da haberdar");

    // Satışçı (takipçi) devirden sonra da soruları okur.
    await rol(db, "authenticated", SATIS);
    assert.equal((await db.query(`select id from public.musteri_sorulari where contract_id=$1`, [sozlesme])).rows.length, 4);
  }));

  test("ilgisiz üye ve dış kurum göremez; istemci doğrudan yazamaz; takip işlevleri anon/authenticated'a kapalı", () => islem(db, async () => {
    await tohum();
    const { sozlesme, kod } = await imzalat();
    await gonder(SATIS, sozlesme);
    for (const kim of [ILGISIZ, DIS]) {
      await rol(db, "authenticated", kim);
      assert.equal((await db.query(`select id from public.musteri_sorulari where contract_id=$1`, [sozlesme])).rows.length, 0);
    }
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `update public.musteri_sorulari set durum='yanitlandi', cevap='x', yanit_at=now() where contract_id=$1`, [sozlesme], /permission denied/);
    await reddedilir(db, `insert into public.musteri_sorulari (organization_id,contract_id,opportunity_id,kaynak,soru,tur) values ($1,$2,$3,'satis','Sahte?','kisa_metin')`, [KURUM, sozlesme, FIRSAT], /permission denied/);
    await reddedilir(db, `select * from public.arvo_tracking_sorular($1)`, [kod], /permission denied/);
    await rol(db, "anon");
    await reddedilir(db, `select public.arvo_tracking_soru_yanitla($1,gen_random_uuid(),'x',false)`, [kod], /permission denied/);
    // Şablonları üye okur, yalnızca owner/admin yazar.
    await rol(db, "authenticated", SATIS);
    assert.equal((await db.query(`select id from public.musteri_soru_sablonlari where organization_id=$1`, [KURUM])).rows.length, 1);
    await reddedilir(db, `insert into public.musteri_soru_sablonlari (organization_id,soru,tur) values ($1,'Yeni soru?','kisa_metin')`, [KURUM], /row-level security/);
    await rol(db, "authenticated", DIS);
    assert.equal((await db.query(`select id from public.musteri_soru_sablonlari where organization_id=$1`, [KURUM])).rows.length, 0);
  }));
});
