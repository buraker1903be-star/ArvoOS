/*
  DOÇENTLİK ÖN DEĞERLENDİRME (13.12.2026, 20261213200910).

  1. Hesaplayıcı kapalı kurumda bağlantı oluşturulamaz; talebi göremeyen
     üye ve operasyoncu oluşturamaz; temsilci oluşturur.
  2. Aday kapısı (service_role) anahtarla formu okur; uzman/ön puan
     alanları dönmez. Taslak kaydedilir. Süresi dolmuş ve iptal edilmiş
     bağlantıda taslak/teslim reddedilir.
  3. Teslim: doğrulanmamış (taslak) setle teslim reddedilir; set
     verilmezse "bekleniyor" olarak teslim alınır. Doğrulanmış setle ön
     puan yazılır, talebin yorumlarına özet ve oluşturana + temsilciye
     bildirim düşer; ikinci teslim reddedilir.
  4. Uzman puanı ön puanı DEĞİŞTİRMEZ; ön puanı doğrudan değiştirmek
     tetikleyiciyle reddedilir; satış üyesi uzman puanı giremez.
  5. Doğrulanmış kriter seti değiştirilemez; doğrulama kaynaksız olmaz;
     yeni sürüm doğrulanınca eskisi geri çekilir.
  6. Başka kurum ve ilgisiz üye formu göremez; istemci anahtar tablosunu
     okuyamaz, tablolara yazamaz; anon/authenticated aday işlevlerini
     çağıramaz.
  7. (20261213213533) Demo set onaylanamaz ve yalnızca DENEME formunu
     puanlar ('demo'); gerçek form demo setle teslim edilemez. Resmî set
     dönem belgesi ve madde kaynağı olmadan onaylanamaz; onayı yetkili
     uzman (manager dahil) verir, satış üyesi veremez. Deneme işareti
     sonradan değişmez.
  8. (20261214060010) Onay rolden gelmez: atanmamış Kurum Sahibi ve şef
     onaylayamaz; atamayı yalnızca owner/admin yapar, operasyoncu ve dış
     kişi atanamaz; istemci tabloya kendini yazamaz; atama kaldırılınca
     onay yeniden kapanır.
  9. (20261214095849) Onay için her kural yüklenen ÜAK PDF'inin
     gösterilen SAYFASINDA geçen bir alıntıya bağlı: PDF yüklenmemişse,
     alıntı başka sayfadaysa ya da bent yoksa onay reddedilir. Belgeyi
     yalnızca yönetici yükler.
 10. (20261214095849) Bekleyen teslim, aynı alan + dönemin onaylı setiyle
     yalnızca service_role üzerinden puanlanır (istemci kendi puanını
     yazamaz); uzman madde madde hesap girer, fark AÇIKKEN değerlendirme
     kapanmaz, kapandıktan sonra hesap değişmez; deneme formu kapanmaz.
 11. (20261214201205) Onaydan önce atanmış uzman her kuralı "uygun" ya da
     gerekçeli "uyuşmuyor" inceler; rol yetmez, dönemle eşleşmeyen belgeli
     set incelenmez, kurallar değişince inceleme sıfırlanır, onaylı setin
     incelemesi değişmez.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const SAHIP = "00000000-0000-4000-8000-000000000f01";
const SATIS = "00000000-0000-4000-8000-000000000f02";
const OPS = "00000000-0000-4000-8000-000000000f03";
const ILGISIZ = "00000000-0000-4000-8000-000000000f04";
const DIS = "00000000-0000-4000-8000-000000000f05";
const SEF = "00000000-0000-4000-8000-000000000f06";
const KURUM = "00000000-0000-4000-8000-000000000fa1";
const DIS_KURUM = "00000000-0000-4000-8000-000000000fa2";
const SATIS_CALISAN = "00000000-0000-4000-8000-000000000fb2";
const FIRSAT = "00000000-0000-4000-8000-000000000fc1";
const DIS_FIRSAT = "00000000-0000-4000-8000-000000000fc2";
const ANAHTAR = "a".repeat(40);
// Onaylanacak set: ÜAK tablosundan, her kural sayfa + bent + alıntıyla (ArvoAI kaydı). Örnek (demo) set kaynaksız.
const KAYIT = JSON.parse(readFileSync(new URL("../fixtures/docentlik-arvoai-kaydi.json", import.meta.url), "utf8"));
const KURALLAR = JSON.stringify(KAYIT.kurallar);
const SAYFALAR = JSON.parse(readFileSync(new URL("../fixtures/uak/sayfa-metinleri.json", import.meta.url), "utf8"));
const DEMO_KURALLAR = readFileSync(new URL("../fixtures/docentlik-saglik-kurallari.json", import.meta.url), "utf8");
const BELGE = "https://www.uak.gov.tr/documents/documents/6acce41f4f9a0.pdf";

let db;
before(async () => { db = await veritabani(); });
const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];

async function tohum({ acik = true } = {}) {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values ('${SAHIP}','s@x.com'),('${SATIS}','t@x.com'),('${OPS}','o@x.com'),('${ILGISIZ}','i@x.com'),('${DIS}','d@x.com'),('${SEF}','f@x.com');
    insert into public.plans (code, name, description) values ('starter','B','');
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${KURUM}','AM','am-doc','active','starter'), ('${DIS_KURUM}','Dış','dis-doc','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${SATIS}','member'),('${KURUM}','${OPS}','operasyoncu'),('${KURUM}','${ILGISIZ}','member'),
      ('${KURUM}','${SEF}','manager'),('${DIS_KURUM}','${DIS}','owner');
    insert into public.hr_employees (id,organization_id,user_id,full_name,employment_status,can_receive_sales_requests) values
      ('${SATIS_CALISAN}','${KURUM}','${SATIS}','Merve Satış','active',true);
    insert into public.crm_opportunities (id,organization_id,title,customer_name,created_by,assigned_employee_id) values
      ('${FIRSAT}','${KURUM}','Doçentlik başvuru danışmanlığı','Dr. Ayşe Demir','${SAHIP}','${SATIS_CALISAN}'),
      ('${DIS_FIRSAT}','${DIS_KURUM}','Dış talep','Dış Müşteri','${DIS}',null);
  `);
  if (acik) await db.exec(`insert into public.docentlik_kurum_ayarlari (organization_id) values ('${KURUM}'), ('${DIS_KURUM}')`);
}

const AYDINLATMA = {
  veri_sorumlusu: "AM Danışmanlık (veri sorumlusu), örnek adres.",
  amac: "Doçentlik başvurunuzun ön değerlendirmesi ve danışmanlık hizmeti.",
  hukuki_sebep: "KVKK m.5/2-c: sözleşmenin kurulması ve ifası.",
  toplama_yontemi: "Bu çevrim içi form ve yüklediğiniz belgeler.",
  aktarim: "Yurt içinde yalnızca danışmanınız ve uzman ekip; yurt dışına aktarım yok.",
  haklar: "KVKK m.11 kapsamındaki haklarınızı veri sorumlusuna başvurarak kullanabilirsiniz.",
};

/*
  14.12.2026 (20261214175317): aday formu kurumun ONAYLI aydınlatma metni
  okunmadan veri toplamıyor. Eski senaryolar aday akışını sınıyor; kurumun
  metni onaylanmış ve aday metni okumuş olarak başlarlar. Kilidin kendisi
  aşağıdaki "KVKK" senaryolarında.
*/
async function aydinlatmaHazir(kurum = KURUM) {
  await rol(db, "postgres");
  await db.query(`update public.docentlik_kurum_ayarlari set aydinlatma = $2::jsonb, aydinlatma_surum = 1, aydinlatma_onay_at = now()
                  where organization_id = $1 and aydinlatma is null`, [kurum, JSON.stringify(AYDINLATMA)]);
}

const olustur = async (kullanici, { gun = 14, anahtar = ANAHTAR, firsat = FIRSAT, deneme = false, okundu = true } = {}) => {
  await rol(db, "authenticated", kullanici);
  const id = (await tek(`select public.docentlik_formu_olustur($1,'Dr. Ayşe Demir','a@x.com','Sağlık Bilimleri','2027-03',$2,$3,$4) as id`, [firsat, gun, anahtar, deneme])).id;
  if (okundu) {
    await aydinlatmaHazir();
    await rol(db, "service_role");
    await db.query(`select public.arvo_docentlik_aydinlatma_okundu($1, 1)`, [anahtar]);
    await rol(db, "authenticated", kullanici);
  }
  return id;
};

/** Sahip, kaydın iki ÜAK belgesinin sayfa metnini yükler (PDF'ten çıkarılmış hâli). */
async function belgeleriYukle() {
  await rol(db, "authenticated", SAHIP);
  for (const b of KAYIT.belgeler) {
    await db.query(`select public.docentlik_kriter_belgesi_kaydet($1,$2,$3,$4,$5::jsonb)`, [KURUM, b.url, b.ad, b.sha256, JSON.stringify(SAYFALAR[b.url])]);
  }
}

/** Sahip taslak set açar, isteğe bağlı doğrular; set kimliği döner. */
/* tabloDonemi: setin hazırlandığı ÜAK tablosunun dönemi; varsayılan setin kendi dönemi (başka dönemse Deneme seti). */
async function kriterSeti({ dogrula = true, donem = "2027-03", belge = BELGE, kurallar = KURALLAR, pdf = true, tabloDonemi = donem } = {}) {
  if (pdf) await belgeleriYukle();
  const k = JSON.parse(kurallar);
  if (k.belge) { k.belge.hazirlanan_donem = tabloDonemi; kurallar = JSON.stringify(k); }
  await rol(db, "authenticated", SAHIP);
  const { id } = await tek(`select public.docentlik_kriter_taslagi_kaydet($1,null,'Sağlık Bilimleri',$2,'Sağlık Bilimleri · ÜAK',$3::jsonb,$4) as id`, [KURUM, donem, kurallar, belge]);
  if (dogrula) await db.query(`select public.docentlik_kriter_uzmani_ata($1,$2,true)`, [KURUM, SAHIP]);
  if (dogrula) await hepsiUygun(id, SAHIP);
  if (dogrula) await db.query(`select public.docentlik_kriter_setini_dogrula($1,'ÜAK Doçentlik Başvuru Şartları — Sağlık Bilimleri','https://www.uak.gov.tr/ornek',$2::date,'Madde madde karşılaştırıldı')`, [id, "2026-11-01"]);
  return id;
}

/** Setin bütün kural yerleri (veritabanının sayımıyla). */
async function yerler(id) {
  await rol(db, "postgres");
  const { y } = await tek(`select array_agg(r.yer order by r.yer) as y from public.docentlik_kriter_setleri s, private.arvo_docentlik_kural_kaynaklari(s.kurallar) r where s.id=$1`, [id]);
  return y;
}

/* 20261214201205: onaydan önce atanmış uzman her kuralı "uygun" inceler. Çağıran uzman atanmış olmalı. */
async function hepsiUygun(id, uzman) {
  const y = await yerler(id);
  await rol(db, "authenticated", uzman);
  await db.query(`select public.docentlik_kriter_kurali_incele($1,$2::text[],'uygun',null)`, [id, y]);
}

/* 20261215103927: ön puan hangi setle hesaplandığını taşımalı (kriter.id = teslim edilen set). */
const onPuan = (set) => JSON.stringify({ kriter: { id: set }, toplam: 72, doktoraSonrasi: 60, eksikler: ["Toplam puan: 28 puan"] });

describe("doçentlik ön değerlendirme", () => {
  test("kapalı kurumda bağlantı yok; operasyoncu ve talebi göremeyen üye oluşturamaz; temsilci oluşturur", () => islem(db, async () => {
    await tohum({ acik: false });
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `select public.docentlik_formu_olustur($1,'Aday',null,null,null,7,$2,false)`, [FIRSAT, ANAHTAR], /açık değil/);
    await rol(db, "postgres");
    await db.exec(`insert into public.docentlik_kurum_ayarlari (organization_id) values ('${KURUM}')`);
    await rol(db, "authenticated", ILGISIZ);
    await reddedilir(db, `select public.docentlik_formu_olustur($1,'Aday',null,null,null,7,$2,false)`, [FIRSAT, ANAHTAR], /yetkiniz yok/);
    await rol(db, "authenticated", OPS);
    await reddedilir(db, `select public.docentlik_formu_olustur($1,'Aday',null,null,null,7,$2,false)`, [FIRSAT, ANAHTAR], /yetkiniz yok/);
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `select public.docentlik_formu_olustur($1,'Aday',null,null,null,90,$2,false)`, [FIRSAT, ANAHTAR], /1 ile 60 gün/);
    await reddedilir(db, `select public.docentlik_formu_olustur($1,'Aday',null,null,null,7,'kisa',false)`, [FIRSAT], /anahtar_check/);
    const id = await olustur(SATIS);
    await rol(db, "postgres");
    const f = await tek(`select olusturan_ad, son_gecerlilik > now() + interval '13 days' as sure from public.docentlik_formlari where id=$1`, [id]);
    assert.equal(f.olusturan_ad, "Merve Satış");
    assert.equal(f.sure, true);
  }));

  test("aday kapısı okur (uzman ve ön puan dönmez), taslak kaydeder; süresi dolan ve iptal edilen bağlantı reddedilir", () => islem(db, async () => {
    await tohum();
    const id = await olustur(SATIS);
    await rol(db, "service_role");
    const form = (await tek(`select public.arvo_docentlik_aday_formu($1) as f`, [ANAHTAR])).f;
    assert.equal(form.durum, "acik");
    assert.equal(form.kurum, "AM");
    assert.equal("on_puan" in form || "uzman_puan" in form || "olusturan_ad" in form, false);
    assert.equal((await tek(`select public.arvo_docentlik_aday_formu('yok') as f`)).f, null);
    await db.query(`select public.arvo_docentlik_taslak_kaydet($1,'{"kisisel":{"ad":"Ayşe"}}'::jsonb)`, [ANAHTAR]);
    assert.equal((await tek(`select public.arvo_docentlik_aday_formu($1) as f`, [ANAHTAR])).f.taslak.kisisel.ad, "Ayşe");

    await rol(db, "postgres");
    await db.query(`update public.docentlik_formlari set son_gecerlilik = now() - interval '1 minute' where id=$1`, [id]);
    await rol(db, "service_role");
    assert.equal((await tek(`select public.arvo_docentlik_aday_formu($1) as f`, [ANAHTAR])).f.durum, "suresi_doldu");
    await reddedilir(db, `select public.arvo_docentlik_taslak_kaydet($1,'{}'::jsonb)`, [ANAHTAR], /süresi doldu/);
    await reddedilir(db, `select public.arvo_docentlik_teslim($1,'{}'::jsonb,'Sağlık Bilimleri','2027-03',null,null,'x')`, [ANAHTAR], /süresi doldu/);

    const ikinci = "b".repeat(40);
    const id2 = await olustur(SATIS, { anahtar: ikinci });
    await rol(db, "authenticated", ILGISIZ);
    await reddedilir(db, `select public.docentlik_formu_iptal($1)`, [id2], /iptal yetkiniz yok/);
    await rol(db, "authenticated", SATIS);
    await db.query(`select public.docentlik_formu_iptal($1)`, [id2]);
    await rol(db, "service_role");
    assert.equal((await tek(`select public.arvo_docentlik_aday_formu($1) as f`, [ikinci])).f.durum, "iptal");
    await reddedilir(db, `select public.arvo_docentlik_taslak_kaydet($1,'{}'::jsonb)`, [ikinci], /iptal edildi/);
  }));

  test("teslim: taslak setle reddedilir, setsiz 'bekleniyor'; doğrulanmış setle ön puan + CRM yorumu + bildirim; ikinci teslim yok", () => islem(db, async () => {
    await tohum();
    const taslakSet = await kriterSeti({ dogrula: false });
    const id = await olustur(SATIS);
    await rol(db, "service_role");
    await reddedilir(db, `select public.arvo_docentlik_teslim($1,'{}'::jsonb,'Sağlık Bilimleri','2027-03',$2,$3::jsonb,'x')`, [ANAHTAR, taslakSet, onPuan(taslakSet)], /doğrulanmış değil/);

    const ikinci = "c".repeat(40);
    const id2 = await olustur(SATIS, { anahtar: ikinci });
    await rol(db, "service_role");
    assert.equal((await tek(`select public.arvo_docentlik_teslim($1,'{"a":1}'::jsonb,'Sağlık Bilimleri','2027-10',null,null,'Bekleniyor özeti') as d`, [ikinci])).d, "bekleniyor");

    const set = await kriterSeti({ dogrula: true });
    // Başka dönemin doğrulanmış seti bu teslimi "doğrulandı" yapmaz; 20261215103927'den beri yalnızca
    // ön hesaplama olarak (on_puan.hesap ile) kabul edilir — hesap bilgisi olmayan sonuç reddedilir.
    await rol(db, "service_role");
    await reddedilir(db, `select public.arvo_docentlik_teslim($1,'{}'::jsonb,'Sağlık Bilimleri','2027-10',$2,$3::jsonb,'x')`, [ANAHTAR, set, onPuan(set)], /hesaplanamadı/);
    assert.equal((await tek(`select public.arvo_docentlik_teslim($1,'{"a":1}'::jsonb,'Sağlık Bilimleri','2027-03',$2,$3::jsonb,'Ön puan 72') as d`, [ANAHTAR, set, onPuan(set)])).d, "dogrulandi");
    await reddedilir(db, `select public.arvo_docentlik_teslim($1,'{}'::jsonb,'Sağlık Bilimleri','2027-03',null,null,'x')`, [ANAHTAR], /zaten teslim/);

    await rol(db, "postgres");
    const f = await tek(`select kriter_durumu, (on_puan->>'toplam')::int as toplam, taslak from public.docentlik_formlari where id=$1`, [id]);
    assert.deepEqual(f, { kriter_durumu: "dogrulandi", toplam: 72, taslak: null });
    assert.equal((await tek(`select kriter_durumu, on_puan from public.docentlik_formlari where id=$1`, [id2])).kriter_durumu, "bekleniyor");
    const yorumlar = (await db.query(`select body, created_by from public.crm_internal_comments where opportunity_id=$1 order by created_at, body`, [FIRSAT])).rows;
    assert.deepEqual(yorumlar.map((y) => y.body).sort(), ["Bekleniyor özeti", "Ön puan 72"]);
    assert.ok(yorumlar.every((y) => y.created_by === SATIS));
    const bildirim = (await db.query(`select user_id, action_url from public.notifications where category='docentlik_formu' and metadata->>'form_id'=$1`, [id])).rows;
    assert.deepEqual(bildirim, [{ user_id: SATIS, action_url: `/panel/docentlik/${id}` }], "oluşturan ve temsilci aynı kişi: tek bildirim");
  }));

  test("uzman puanı ön puanı değiştirmez; ön puan doğrudan değiştirilemez; satış üyesi uzman puanı giremez", () => islem(db, async () => {
    await tohum();
    const set = await kriterSeti();
    const id = await olustur(SATIS);
    await rol(db, "authenticated", SEF);
    await reddedilir(db, `select public.docentlik_uzman_puani_kaydet($1,80,'not')`, [id], /henüz teslim/);
    await rol(db, "service_role");
    await db.query(`select public.arvo_docentlik_teslim($1,'{}'::jsonb,'Sağlık Bilimleri','2027-03',$2,$3::jsonb,'x')`, [ANAHTAR, set, onPuan(set)]);
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `select public.docentlik_uzman_puani_kaydet($1,80,'not')`, [id], /yetkili uzman/);
    await rol(db, "authenticated", SEF);
    await db.query(`select public.docentlik_uzman_puani_kaydet($1,84.5,'Q dilimleri teyit edildi')`, [id]);
    await rol(db, "postgres");
    const f = await tek(`select (on_puan->>'toplam')::int as on_toplam, uzman_puan::text, uzman_notu from public.docentlik_formlari where id=$1`, [id]);
    assert.deepEqual(f, { on_toplam: 72, uzman_puan: "84.50", uzman_notu: "Q dilimleri teyit edildi" });
    await reddedilir(db, `update public.docentlik_formlari set on_puan='{"toplam":99}'::jsonb where id=$1`, [id], /değiştirilemez/);
  }));

  test("doğrulanmış set değişmez, kaynaksız doğrulanmaz, yeni sürüm eskisini geri çeker; satış üyesi set yazamaz", () => islem(db, async () => {
    await tohum();
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `select public.docentlik_kriter_taslagi_kaydet($1,null,'Sağlık Bilimleri','2027-03','x set',$2::jsonb,null)`, [KURUM, KURALLAR], /yalnızca yönetici/);
    const ilk = await kriterSeti();
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, `select public.docentlik_kriter_taslagi_kaydet($1,$2,'Sağlık Bilimleri','2027-03','Değişti',$3::jsonb,null)`, [KURUM, ilk, KURALLAR], /Yalnızca taslak/);
    await rol(db, "postgres");
    await reddedilir(db, `update public.docentlik_kriter_setleri set kurallar='{}'::jsonb where id=$1`, [ilk], /değiştirilemez/);
    const yeni = await kriterSeti({ dogrula: false });
    await rol(db, "authenticated", SAHIP);
    await hepsiUygun(yeni, SAHIP);
    await reddedilir(db, `select public.docentlik_kriter_setini_dogrula($1,'Ad','http://duz.example',current_date,null)`, [yeni], /dogrulama_check/);
    await db.query(`select public.docentlik_kriter_setini_dogrula($1,'ÜAK yeni metin','https://www.uak.gov.tr/yeni',current_date,null)`, [yeni]);
    await rol(db, "postgres");
    const durumlar = (await db.query(`select surum, durum, dogrulayan_user_id from public.docentlik_kriter_setleri where organization_id=$1 order by surum`, [KURUM])).rows;
    assert.deepEqual(durumlar.map((d) => [d.surum, d.durum]), [[1, "geri_cekildi"], [2, "dogrulandi"]]);
    assert.equal(durumlar[1].dogrulayan_user_id, SAHIP);
  }));

  test("başka kurum ve ilgisiz üye göremez; anahtar tablosu ve yazma kapalı; aday işlevleri istemciye kapalı", () => islem(db, async () => {
    await tohum();
    const id = await olustur(SATIS);
    await rol(db, "authenticated", SAHIP);
    assert.equal((await db.query(`select id from public.docentlik_formlari`)).rows.length, 1);
    await rol(db, "authenticated", ILGISIZ);
    assert.equal((await db.query(`select id from public.docentlik_formlari`)).rows.length, 0);
    await rol(db, "authenticated", DIS);
    assert.equal((await db.query(`select id from public.docentlik_formlari`)).rows.length, 0);
    await reddedilir(db, `select public.docentlik_formu_olustur($1,'Aday',null,null,null,7,$2,false)`, [FIRSAT, "d".repeat(40)], /yetkiniz yok/);
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `select * from public.docentlik_form_baglantilari`, [], /permission denied/);
    await reddedilir(db, `update public.docentlik_formlari set aday_ad='x' where id=$1`, [id], /permission denied/);
    await reddedilir(db, `select public.arvo_docentlik_aday_formu($1)`, [ANAHTAR], /permission denied/);
    await rol(db, "anon");
    await reddedilir(db, `select public.arvo_docentlik_teslim($1,'{}'::jsonb,'a','2027-03',null,null,'x')`, [ANAHTAR], /permission denied/);
    await reddedilir(db, `select * from public.docentlik_formlari`, [], /permission denied/);
  }));

  test("demo set onaylanamaz, yalnızca deneme formunu puanlar; resmî set dönem belgesi ve madde kaynağı olmadan onaylanamaz; onay atanmış uzmanda", () => islem(db, async () => {
    await tohum();
    await rol(db, "postgres");
    const { id: demo } = await tek(`insert into public.docentlik_kriter_setleri (organization_id,temel_alan,donem,surum,ad,kurallar,tur)
      values ($1,'Sağlık Bilimleri','2027-03',1,'Örnek tablo',$2::jsonb,'demo') returning id`, [KURUM, DEMO_KURALLAR]);
    await reddedilir(db, `update public.docentlik_kriter_setleri set durum='dogrulandi', kaynak_adi='x x', kaynak_url='https://a.b', kaynak_tarihi=current_date, dogrulama_at=now(), donem_belgesi_url='https://a.b' where id=$1`, [demo], /demo_check/);
    await reddedilir(db, `update public.docentlik_kriter_setleri set tur='resmi' where id=$1`, [demo], /türü değiştirilemez/);
    await rol(db, "authenticated", SAHIP);
    // Sahip kendini kriter onay uzmanı atar: aşağıdaki retler atamadan değil, setin kendisinden.
    await db.query(`select public.docentlik_kriter_uzmani_ata($1,$2,true)`, [KURUM, SAHIP]);
    await reddedilir(db, `select public.docentlik_kriter_setini_dogrula($1,'ÜAK','https://www.uak.gov.tr/x',current_date,null)`, [demo], /Demo kriter seti onaylanamaz/);

    // Dönem belgesi yayımlanmadı: resmî set taslakta kalır.
    const belgesiz = await kriterSeti({ dogrula: false, belge: null });
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, `select public.docentlik_kriter_setini_dogrula($1,'ÜAK','https://www.uak.gov.tr/x',current_date,null)`, [belgesiz], /henüz yayımlanmadı/);
    // Belge var ama maddelerin kaynağı yok (örnek tablo resmî diye girilmiş).
    const kaynaksiz = await kriterSeti({ dogrula: false, kurallar: DEMO_KURALLAR });
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, `select public.docentlik_kriter_setini_dogrula($1,'ÜAK','https://www.uak.gov.tr/x',current_date,null)`, [kaynaksiz], /kaynak bağlantısı ve sayfası/);

    // Onaylı resmî set yokken: gerçek form demo setle teslim EDİLEMEZ, deneme formu edilir.
    const gercek = await olustur(SATIS);
    const denemeAnahtar = "e".repeat(40);
    const deneme = await olustur(SATIS, { anahtar: denemeAnahtar, deneme: true });
    await rol(db, "service_role");
    await reddedilir(db, `select public.arvo_docentlik_teslim($1,'{}'::jsonb,'Sağlık Bilimleri','2027-03',$2,$3::jsonb,'x')`, [ANAHTAR, demo, onPuan(demo)], /doğrulanmış değil/);
    assert.equal((await tek(`select public.arvo_docentlik_teslim($1,'{"a":1}'::jsonb,'Sağlık Bilimleri','2027-03',$2,$3::jsonb,'Demo') as d`, [denemeAnahtar, demo, onPuan(demo)])).d, "demo");
    assert.equal((await tek(`select public.arvo_docentlik_teslim($1,'{"a":1}'::jsonb,'Sağlık Bilimleri','2027-03',null,null,'Bekleniyor') as d`, [ANAHTAR])).d, "bekleniyor");
    await rol(db, "postgres");
    assert.deepEqual(await tek(`select kriter_durumu, (on_puan->>'toplam')::int as toplam from public.docentlik_formlari where id=$1`, [deneme]), { kriter_durumu: "demo", toplam: 72 });
    assert.equal((await tek(`select kriter_durumu from public.docentlik_formlari where id=$1`, [gercek])).kriter_durumu, "bekleniyor");
    await reddedilir(db, `update public.docentlik_formlari set deneme=true where id=$1`, [gercek], /deneme işareti/);
    const bildirim = await tek(`select message from public.notifications where metadata->>'form_id'=$1`, [deneme]);
    assert.match(bildirim.message, /deneme formu, demo puan/);

    // Onay: satış üyesi ve ATANMAMIŞ şef veremez; sahip şefi atayınca şef verir.
    const resmi = await kriterSeti({ dogrula: false });
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `select public.docentlik_kriter_setini_dogrula($1,'ÜAK','https://www.uak.gov.tr/x',current_date,null)`, [resmi], /kriter onay uzmanı/);
    await rol(db, "authenticated", SEF);
    await reddedilir(db, `select public.docentlik_kriter_setini_dogrula($1,'ÜAK','https://www.uak.gov.tr/x',current_date,null)`, [resmi], /kriter onay uzmanı/);
    await rol(db, "authenticated", SAHIP);
    await db.query(`select public.docentlik_kriter_uzmani_ata($1,$2,true)`, [KURUM, SEF]);
    await hepsiUygun(resmi, SEF);
    await db.query(`select public.docentlik_kriter_setini_dogrula($1,'ÜAK Sağlık Bilimleri',$2,current_date,'Madde madde karşılaştırıldı')`, [resmi, BELGE]);
    await rol(db, "postgres");
    assert.deepEqual(await tek(`select durum, dogrulayan_user_id from public.docentlik_kriter_setleri where id=$1`, [resmi]), { durum: "dogrulandi", dogrulayan_user_id: SEF });
    await reddedilir(db, `update public.docentlik_kriter_setleri set donem_belgesi_url=null where id=$1`, [resmi], /değiştirilemez/);
  }));

  test("onay rolden gelmez: atanmamış sahip onaylayamaz; atamayı yalnızca yönetici yapar; kaldırılınca onay kapanır", () => islem(db, async () => {
    await tohum();
    const set = await kriterSeti({ dogrula: false });
    const onayla = `select public.docentlik_kriter_setini_dogrula($1,'ÜAK Sağlık Bilimleri','${BELGE}',current_date,null)`;
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, onayla, [set], /kriter onay uzmanı/);
    // Atama: satış ve şef yapamaz; operasyoncu ve başka kurumun kişisi atanamaz.
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `select public.docentlik_kriter_uzmani_ata($1,$2,true)`, [KURUM, SATIS], /yalnızca yönetici/);
    await rol(db, "authenticated", SEF);
    await reddedilir(db, `select public.docentlik_kriter_uzmani_ata($1,$2,true)`, [KURUM, SEF], /yalnızca yönetici/);
    await reddedilir(db, `insert into public.docentlik_kriter_uzmanlari (organization_id,user_id) values ($1,$2)`, [KURUM, SEF], /permission denied/);
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, `select public.docentlik_kriter_uzmani_ata($1,$2,true)`, [KURUM, OPS], /Operasyon rolündeki/);
    await reddedilir(db, `select public.docentlik_kriter_uzmani_ata($1,$2,true)`, [KURUM, DIS], /etkin üyesi değil/);
    // Sahip KENDİNİ atayabilir (kilitlenme yok), sonra onaylar.
    await db.query(`select public.docentlik_kriter_uzmani_ata($1,$2,true)`, [KURUM, SAHIP]);
    await rol(db, "authenticated", SATIS);
    assert.deepEqual((await db.query(`select user_id, atayan_user_id from public.docentlik_kriter_uzmanlari`)).rows, [{ user_id: SAHIP, atayan_user_id: SAHIP }], "üye kimin onaylayabildiğini görür");
    // Atama kaldırılınca onay yeniden kapanır.
    await rol(db, "authenticated", SAHIP);
    await db.query(`select public.docentlik_kriter_uzmani_ata($1,$2,false)`, [KURUM, SAHIP]);
    await reddedilir(db, onayla, [set], /kriter onay uzmanı/);
    await db.query(`select public.docentlik_kriter_uzmani_ata($1,$2,true)`, [KURUM, SAHIP]);
    await hepsiUygun(set, SAHIP);
    await db.query(onayla, [set]);
    await rol(db, "postgres");
    assert.equal((await tek(`select durum from public.docentlik_kriter_setleri where id=$1`, [set])).durum, "dogrulandi");
  }));
  test("onay için her kural PDF sayfasında geçen alıntıya bağlı; belgeyi personel yükler, operasyoncu yükleyemez", () => islem(db, async () => {
    await tohum();
    // 15.12.2026 (20261215090859): PDF'i personel yükler (eskiden yalnızca yönetici); operasyoncu yükleyemez.
    await rol(db, "authenticated", OPS);
    await reddedilir(db, `select public.docentlik_kriter_belgesi_kaydet($1,$2,'ÜAK','${"a".repeat(64)}','["x"]'::jsonb)`, [KURUM, BELGE], /yalnızca kurum personeli/);
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, `select public.docentlik_kriter_belgesi_kaydet($1,$2,'ÜAK','${"a".repeat(64)}','[1]'::jsonb)`, [KURUM, BELGE], /metin listesi/);
    await db.query(`select public.docentlik_kriter_uzmani_ata($1,$2,true)`, [KURUM, SAHIP]);
    const onayla = `select public.docentlik_kriter_setini_dogrula($1,'ÜAK Sağlık Bilimleri','${BELGE}',current_date,null)`;

    // PDF yüklenmeden: alıntı denetlenemez.
    const yuklenmeden = await kriterSeti({ dogrula: false, pdf: false });
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, onayla, [yuklenmeden], /PDF yüklenmedi/);

    // Alıntı başka sayfada (Madde 1 a'nın Q1 satırı s. 2 diye gösterilmiş) ve bent eksik.
    const bozuk = structuredClone(KAYIT.kurallar);
    bozuk.yayin_puanlari[10].kaynak.sayfa = 2;
    delete bozuk.atif.kaynak.bent;
    const yanlis = await kriterSeti({ dogrula: false, kurallar: JSON.stringify(bozuk) });
    await rol(db, "authenticated", SAHIP);
    const hata = await reddedilir(db, onayla, [yanlis], /alıntıya bağlı/);
    assert.match(String(hata?.message ?? hata), /yayin:11 \(alıntı s\. 2 metninde yok\)/);
    assert.match(String(hata?.message ?? hata), /atif \(bent yok\)/);

    // Doğru kayıt: 74 kuralın hepsi sayfasında; onaylanır. İstemci belge tablosuna yazamaz.
    const dogru = await kriterSeti({ dogrula: false });
    await hepsiUygun(dogru, SAHIP);
    await db.query(onayla, [dogru]);
    await rol(db, "postgres");
    assert.equal((await tek(`select count(*)::int as n from private.arvo_docentlik_kural_kaynaklari($1::jsonb)`, [KURALLAR])).n, 74);
    assert.equal((await tek(`select durum from public.docentlik_kriter_setleri where id=$1`, [dogru])).durum, "dogrulandi");
    // Aynı belge ikinci kez yüklenince tek satır kalır.
    assert.equal((await tek(`select count(*)::int as n from public.docentlik_kriter_belgeleri where organization_id=$1`, [KURUM])).n, 2);
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, `insert into public.docentlik_kriter_belgeleri (organization_id,url,ad,sha256,sayfalar) values ($1,$2,'x x','${"b".repeat(64)}','["x"]')`, [KURUM, BELGE], /permission denied/);
    await rol(db, "authenticated", SATIS);
    assert.equal((await db.query(`select url from public.docentlik_kriter_belgeleri`)).rows.length, 2, "kurum üyesi kaynağı okur");
  }));

  /* 14.12.2026: Ekim 2026 tablosundan hazırlanan Mart 2027 seti Deneme'dir; onaylanamaz, gerçek adayı puanlayamaz. */
  test("başka dönemin tablosundan hazırlanan resmî set (Deneme) onaylanamaz ve gerçek adayı puanlayamaz", () => islem(db, async () => {
    await tohum();
    const id = await olustur(SATIS);
    await rol(db, "service_role");
    await db.query(`select public.arvo_docentlik_teslim($1,'{"a":1}'::jsonb,'Sağlık Bilimleri','2027-03',null,null,'x')`, [ANAHTAR]);
    const deneme = await kriterSeti({ dogrula: false, tabloDonemi: "2026-10" });
    await rol(db, "authenticated", SAHIP);
    await db.query(`select public.docentlik_kriter_uzmani_ata($1,$2,true)`, [KURUM, SAHIP]);
    await reddedilir(db, `select public.docentlik_kriter_setini_dogrula($1,'ÜAK','${BELGE}',current_date,null)`, [deneme], /2026-10 döneminin tablosundan hazırlandı; Deneme setidir/);
    await rol(db, "postgres");
    assert.equal((await tek(`select private.arvo_docentlik_deneme_seti_mi(tur,donem,kurallar) as d from public.docentlik_kriter_setleri where id=$1`, [deneme])).d, true);
    // Veritabanına elle "onaylı" yazılmış olsa bile puanlama reddeder.
    // (İnceleme de elle "hepsi uygun" yazılır: 20261214201205 tetikleyicisi onaysız geçişi zaten durdururdu.)
    await db.query(`update public.docentlik_kriter_setleri set durum='dogrulandi', dogrulayan_user_id=$2, dogrulama_at=now(), kaynak_adi='ÜAK x', kaynak_url='${BELGE}', kaynak_tarihi=current_date,
      kural_incelemeleri=(select jsonb_object_agg(r.yer, jsonb_build_object('karar','uygun')) from private.arvo_docentlik_kural_kaynaklari(kurallar) r) where id=$1`, [deneme, SAHIP]);
    await rol(db, "service_role");
    const puan = JSON.stringify({ kriter: { id: deneme }, toplam: 40, doktoraSonrasi: 30, maddeler: [{ kod: "m1", ad: "1. Uluslararası makale", sayilan: 30 }, { kod: "m5", ad: "5. Atıf", sayilan: 10 }] });
    await reddedilir(db, `select public.docentlik_onayli_setle_puanla($1,$2,$3::jsonb,$4)`, [id, deneme, puan, SEF], /onayladığı kriter seti yok/);
  }));

  test("bekleyen teslim onaylı setle yalnızca sunucuda puanlanır; uzman madde hesabı; fark açıkken kabul kapanmaz", () => islem(db, async () => {
    await tohum();
    const id = await olustur(SATIS);
    await rol(db, "service_role");
    assert.equal((await tek(`select public.arvo_docentlik_teslim($1,'{"a":1}'::jsonb,'Sağlık Bilimleri','2027-03',null,null,'x') as d`, [ANAHTAR])).d, "bekleniyor");
    const set = await kriterSeti();
    const baskaDonem = await kriterSeti({ donem: "2026-10" });
    const puan = (setId, m1 = 30) => JSON.stringify({ kriter: { id: setId }, toplam: m1 + 10, doktoraSonrasi: m1, maddeler: [{ kod: "m1", ad: "1. Uluslararası makale", sayilan: m1 }, { kod: "m5", ad: "5. Atıf", sayilan: 10 }] });
    const puanla = `select public.docentlik_onayli_setle_puanla($1,$2,$3::jsonb,$4)`;

    await rol(db, "authenticated", SEF);
    await reddedilir(db, puanla, [id, set, puan(set), SEF], /permission denied/);
    await rol(db, "service_role");
    await reddedilir(db, puanla, [id, set, puan(set), SATIS], /yetkili uzman/);
    await reddedilir(db, puanla, [id, baskaDonem, puan(baskaDonem), SEF], /onayladığı kriter seti yok/);
    await reddedilir(db, puanla, [id, set, puan(baskaDonem), SEF], /bu kriter setiyle hesaplanmamış/);
    await db.query(puanla, [id, set, puan(set), SEF]);
    await reddedilir(db, puanla, [id, set, puan(set), SEF], /bekleyen ya da ön hesaplanmış teslim/);
    await rol(db, "postgres");
    assert.deepEqual(await tek(`select kriter_durumu, kriter_set_id, puanlama_at is not null as zaman from public.docentlik_formlari where id=$1`, [id]), { kriter_durumu: "dogrulandi", kriter_set_id: set, zaman: true });
    await reddedilir(db, `update public.docentlik_formlari set on_puan=$2::jsonb where id=$1`, [id, puan(set, 99)], /değiştirilemez/);

    const kaydet = `select public.docentlik_uzman_hesabi_kaydet($1,$2::jsonb,$3::jsonb,'not')`;
    const kapat = `select public.docentlik_degerlendirmeyi_kapat($1)`;
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, kaydet, [id, '{"m1":30,"m5":10}', "{}"], /yetkili uzman/);
    await rol(db, "authenticated", SEF);
    await reddedilir(db, kapat, [id], /Uzman hesabı girilmeden/);
    await reddedilir(db, kaydet, [id, '{"m1":30}', "{}"], /bütün maddelerini/);
    await reddedilir(db, kaydet, [id, '{"m1":30,"m5":"on"}', "{}"], /0 ile 1000/);
    // Uzman Q dilimini farklı görüyor: m1 30 → 20. Fark açık, kabul kapanmaz.
    await db.query(kaydet, [id, '{"m1":20,"m5":10}', "{}"]);
    await reddedilir(db, kapat, [id], /eşleşmiyor: 1\. Uluslararası makale/);
    // 14.12.2026: gerekçe farkı KAYDA ALIR ama kabulü açmaz (eskiden ≥ 10 karakterlik gerekçe kapatıyordu).
    await db.query(kaydet, [id, '{"m1":20,"m5":10}', '{"m1":"2. yayın JIF Q2, belge ekte; birim 20"}']);
    await reddedilir(db, kapat, [id], /gerekçe farkı kayda alır, kabulü açmaz/);
    await rol(db, "postgres");
    assert.equal((await tek(`select uzman_gerekceler->>'m1' as g from public.docentlik_formlari where id=$1`, [id])).g, "2. yayın JIF Q2, belge ekte; birim 20");
    await rol(db, "authenticated", SEF);
    await rol(db, "postgres");
    assert.equal((await tek(`select uzman_puan::text from public.docentlik_formlari where id=$1`, [id])).uzman_puan, "30.00", "uzman toplamı madde puanlarının toplamı");
    await reddedilir(db, `update public.docentlik_formlari set uzman_puan=40 where id=$1`, [id], /madde hesabından gelir/);
    await rol(db, "authenticated", SEF);
    await reddedilir(db, `select public.docentlik_uzman_puani_kaydet($1,40,'tek toplam')`, [id], /madde hesabından gelir/);
    // Her madde ve toplam birebir eşleşince kabul kapanır; sonra hesap değişmez.
    await reddedilir(db, kapat, [id], /eşleşmiyor/);
    await db.query(kaydet, [id, '{"m1":30.001,"m5":10}', '{"m1":"Belgeler yeniden incelendi; sistemle aynı"}']);
    await db.query(kapat, [id]);
    await reddedilir(db, kapat, [id], /zaten kabul/);
    await reddedilir(db, kaydet, [id, '{"m1":30,"m5":10}', "{}"], /kabul edilip kapatıldı/);
    await rol(db, "postgres");
    assert.deepEqual(await tek(`select kabul_user_id, uzman_puan::text from public.docentlik_formlari where id=$1`, [id]), { kabul_user_id: SEF, uzman_puan: "40.00" });
    await reddedilir(db, `update public.docentlik_formlari set uzman_gerekceler='{}'::jsonb where id=$1`, [id], /Kabul edilen/);

    // Deneme (demo) formu: uzman hesabı girilir ama kabul kapanmaz.
    const { id: demo } = await tek(`insert into public.docentlik_kriter_setleri (organization_id,temel_alan,donem,surum,ad,kurallar,tur)
      values ($1,'Sağlık Bilimleri','2027-03',9,'Örnek tablo',$2::jsonb,'demo') returning id`, [KURUM, DEMO_KURALLAR]);
    const denemeAnahtar = "f".repeat(40);
    const deneme = await olustur(SATIS, { anahtar: denemeAnahtar, deneme: true });
    await rol(db, "service_role");
    await db.query(`select public.arvo_docentlik_teslim($1,'{"a":1}'::jsonb,'Sağlık Bilimleri','2027-03',$2,$3::jsonb,'Demo')`, [denemeAnahtar, demo, puan(demo)]);
    await rol(db, "authenticated", SEF);
    await db.query(kaydet, [deneme, '{"m1":30,"m5":10}', "{}"]);
    await reddedilir(db, kapat, [deneme], /Deneme formunun/);
  }));

  test("KVKK: onaysız metinle form veri toplamaz; metni yalnızca sahip/yönetici kaydeder ve GÖRDÜĞÜ sürümü onaylar", () => islem(db, async () => {
    await tohum();
    await olustur(SATIS, { okundu: false });
    await rol(db, "service_role");
    assert.equal((await tek(`select public.arvo_docentlik_aday_formu($1) as f`, [ANAHTAR])).f.durum, "yayimlanmadi");
    assert.equal((await tek(`select public.arvo_docentlik_aday_formu($1) as f`, [ANAHTAR])).f.aydinlatma, null);
    await reddedilir(db, `select public.arvo_docentlik_taslak_kaydet($1,'{}'::jsonb)`, [ANAHTAR], /aydınlatma metni onay bekliyor/);
    await reddedilir(db, `select public.arvo_docentlik_aydinlatma_okundu($1,1)`, [ANAHTAR], /onay bekliyor/);

    const kaydet = `select public.docentlik_aydinlatma_kaydet($1,$2::jsonb,$3) as s`;
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, kaydet, [KURUM, JSON.stringify(AYDINLATMA), null], /yalnızca Kurum Sahibi/);
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, kaydet, [KURUM, JSON.stringify({ ...AYDINLATMA, haklar: "" }), null], /"haklar" bölümü/);
    assert.equal((await tek(kaydet, [KURUM, JSON.stringify(AYDINLATMA), "Belgelerimin yurt dışındaki yedekleme hizmetinde saklanmasına açık rıza veriyorum."])).s, 1);
    assert.equal((await tek(kaydet, [KURUM, JSON.stringify({ ...AYDINLATMA, amac: AYDINLATMA.amac + " Güncellendi." }), "Belgelerimin yurt dışındaki yedekleme hizmetinde saklanmasına açık rıza veriyorum."])).s, 2);
    await reddedilir(db, `select public.docentlik_aydinlatma_onayla($1,1)`, [KURUM], /siz incelerken değişti/);
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `select public.docentlik_aydinlatma_onayla($1,2)`, [KURUM], /yalnızca Kurum Sahibi/);
    await rol(db, "authenticated", SAHIP);
    await db.query(`select public.docentlik_aydinlatma_onayla($1,2)`, [KURUM]);

    await rol(db, "service_role");
    const f = (await tek(`select public.arvo_docentlik_aday_formu($1) as f`, [ANAHTAR])).f;
    assert.equal(f.durum, "acik");
    assert.equal(f.aydinlatma_surum, 2);
    assert.match(f.aydinlatma.amac, /Güncellendi/);
    // Okumadan veri yok; eski sürümü "okudum" diyemez.
    await reddedilir(db, `select public.arvo_docentlik_taslak_kaydet($1,'{}'::jsonb)`, [ANAHTAR], /aydınlatma metnini okuyup/);
    await reddedilir(db, `select public.arvo_docentlik_aydinlatma_okundu($1,1)`, [ANAHTAR], /güncellendi/);
    await db.query(`select public.arvo_docentlik_aydinlatma_okundu($1,2)`, [ANAHTAR]);
    await db.query(`select public.arvo_docentlik_taslak_kaydet($1,'{}'::jsonb)`, [ANAHTAR]);

    // Kurum metni sonradan değişse de adayın okuduğu anlık görüntü formda kalır ve değiştirilemez.
    await rol(db, "authenticated", SAHIP);
    await db.query(kaydet, [KURUM, JSON.stringify({ ...AYDINLATMA, amac: "Üçüncü sürüm amaç metni." }), null]);
    await rol(db, "postgres");
    const kayit = await tek(`select aydinlatma_surum, aydinlatma_metni->>'amac' as amac, acik_riza_metni from public.docentlik_formlari where opportunity_id=$1`, [FIRSAT]);
    assert.equal(kayit.aydinlatma_surum, 2);
    assert.match(kayit.amac, /Güncellendi/);
    assert.match(kayit.acik_riza_metni, /yurt dışındaki/);
    await reddedilir(db, `update public.docentlik_formlari set aydinlatma_metni = '{}'::jsonb where opportunity_id=$1`, [FIRSAT], /aydınlatma metninin kaydı/);
  }));

  test("KVKK: açık rıza ayrı eylem; verilir, geri alınır (an silinmez), bu bağlantıyla yeniden verilemez; gönderimin şartı değil", () => islem(db, async () => {
    await tohum();
    await rol(db, "postgres");
    await db.query(`update public.docentlik_kurum_ayarlari set aydinlatma=$2::jsonb, acik_riza_metni='Yurt dışı yedeklemeye rıza.', aydinlatma_surum=1, aydinlatma_onay_at=now() where organization_id=$1`, [KURUM, JSON.stringify(AYDINLATMA)]);
    await olustur(SATIS);
    await rol(db, "service_role");
    const ilk = (await tek(`select public.arvo_docentlik_aday_formu($1) as f`, [ANAHTAR])).f;
    assert.deepEqual([ilk.acik_riza, ilk.acik_riza_geri], [false, false]);
    assert.equal((await tek(`select public.arvo_docentlik_acik_riza($1,true) as r`, [ANAHTAR])).r, true);
    assert.equal((await tek(`select public.arvo_docentlik_aday_formu($1) as f`, [ANAHTAR])).f.acik_riza, true);
    assert.equal((await tek(`select public.arvo_docentlik_acik_riza($1,false) as r`, [ANAHTAR])).r, false);
    await reddedilir(db, `select public.arvo_docentlik_acik_riza($1,true)`, [ANAHTAR], /yeniden verilemez/);
    // Ekran "geri alındı"yı bu bayraktan çizer; olmazsa yeniden ver düğmesini gösterip ret alıyordu.
    const geriAlinmis = (await tek(`select public.arvo_docentlik_aday_formu($1) as f`, [ANAHTAR])).f;
    assert.deepEqual([geriAlinmis.acik_riza, geriAlinmis.acik_riza_geri], [false, true]);
    await rol(db, "postgres");
    const r = await tek(`select acik_riza_at is not null as verildi, acik_riza_geri_at is not null as geri from public.docentlik_formlari where opportunity_id=$1`, [FIRSAT]);
    assert.deepEqual([r.verildi, r.geri], [true, true]);
    await rol(db, "service_role");
    assert.equal(await tek(`select public.arvo_docentlik_teslim($1,'{}'::jsonb,'Sağlık Bilimleri','2027-03',null,null,'x') as d`, [ANAHTAR]).then((x) => x.d), "bekleniyor");
  }));

  test("rapor numarası teslimde verilir, kurum + yıl içinde sıralı ve değiştirilemez", () => islem(db, async () => {
    await tohum();
    await olustur(SATIS);
    await olustur(SATIS, { anahtar: "b".repeat(40) });
    await rol(db, "service_role");
    await db.query(`select public.arvo_docentlik_teslim($1,'{}'::jsonb,'Sağlık Bilimleri','2027-03',null,null,'x')`, [ANAHTAR]);
    await db.query(`select public.arvo_docentlik_teslim($1,'{}'::jsonb,'Sağlık Bilimleri','2027-03',null,null,'x')`, ["b".repeat(40)]);
    await rol(db, "postgres");
    const nolar = (await db.query(`select rapor_no from public.docentlik_formlari where organization_id=$1 order by rapor_no`, [KURUM])).rows.map((x) => x.rapor_no);
    const yil = (await tek(`select to_char(now() at time zone 'Europe/Istanbul','YYYY') as y`)).y;
    assert.deepEqual(nolar, [`DR-${yil}-0001`, `DR-${yil}-0002`]);
    await reddedilir(db, `update public.docentlik_formlari set rapor_no='DR-1999-0001' where rapor_no=$1`, [`DR-${yil}-0001`], /Rapor numarası değiştirilemez/);
  }));

  /*
    20261214201205: kural kural uzman incelemesi. Onay ve inceleme yetkisi
    rol değil açık atama; dönemle eşleşmeyen belgeli set incelenmez; bütün
    kurallar "uygun" olmadan onay yok; kurallar değişince inceleme sıfırlanır;
    onaylı setin incelemesi değişmez; yeni sürüm incelemesiz başlar.
  */
  test("kural incelemesi: yalnızca atanmış uzman; dönem eşleşmesi; hepsi uygun olmadan onay yok; kural değişince sıfırlanır", () => islem(db, async () => {
    await tohum();
    const id = await kriterSeti({ dogrula: false });
    const y = await yerler(id);
    assert.ok(y.length > 20, `kural sayısı ${y.length}`);
    // Sahip şefi atar (kendisi atanmaz): onay ve inceleme yetkisi rolden değil atamadan.
    await rol(db, "authenticated", SAHIP);
    await db.query(`select public.docentlik_kriter_uzmani_ata($1,$2,true)`, [KURUM, SEF]);

    // Atanmamış Kurum Sahibi rolüyle inceleyemez (42501), satış üyesi de.
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, `select public.docentlik_kriter_kurali_incele($1,$2::text[],'uygun',null)`, [id, y.slice(0, 1)], /atadığı kriter onay uzmanı/);
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `select public.docentlik_kriter_kurali_incele($1,$2::text[],'uygun',null)`, [id, y.slice(0, 1)], /atadığı kriter onay uzmanı/);

    // Atanmış uzman: bilinmeyen yer, gerekçesiz uyuşmazlık reddedilir.
    await rol(db, "authenticated", SEF);
    await reddedilir(db, `select public.docentlik_kriter_kurali_incele($1,array['madde:uydurma'],'uygun',null)`, [id], /Bu sette olmayan kural/);
    await reddedilir(db, `select public.docentlik_kriter_kurali_incele($1,$2::text[],'uyusmaz','')`, [id, y.slice(0, 1)], /nedenini yazın/);

    // Yarısı uygun, biri uyuşmaz: onay reddedilir (tetikleyici, onay işlevinin kendi kontrollerinden sonra).
    const yari = y.slice(0, Math.floor(y.length / 2));
    await db.query(`select public.docentlik_kriter_kurali_incele($1,$2::text[],'uygun',null)`, [id, yari]);
    await db.query(`select public.docentlik_kriter_kurali_incele($1,$2::text[],'uyusmaz','Belgede 90 değil 100 yazıyor')`, [id, [y[y.length - 1]]]);
    const inc = (await tek(`select kural_incelemeleri as k from public.docentlik_kriter_setleri where id=$1`, [id])).k;
    assert.equal(inc[y[0]].karar, "uygun");
    assert.equal(inc[y[0]].ad, "f@x.com");
    assert.equal(inc[y[y.length - 1]].karar, "uyusmaz");
    await reddedilir(db, `select public.docentlik_kriter_setini_dogrula($1,'ÜAK','https://www.uak.gov.tr/x',current_date,null)`, [id], /"uygun" incelenmeden set onaylanamaz/);

    // Kararı geri al + hepsini uygun → onaylanır.
    await db.query(`select public.docentlik_kriter_kurali_incele($1,$2::text[],'sil',null)`, [id, [y[y.length - 1]]]);
    assert.equal((await tek(`select kural_incelemeleri ? $2 as var from public.docentlik_kriter_setleri where id=$1`, [id, y[y.length - 1]])).var, false);
    await hepsiUygun(id, SEF);

    // Kurallar değişince (taslak yeniden kaydedilir) inceleme sıfırlanır; onay yine kapalı.
    await rol(db, "authenticated", SAHIP);
    const k = JSON.parse(KURALLAR); k.belge.hazirlanan_donem = "2027-03"; k.maddeler[0].not = "düzeltme";
    await db.query(`select public.docentlik_kriter_taslagi_kaydet($1,$2,'Sağlık Bilimleri','2027-03','Sağlık Bilimleri · ÜAK',$3::jsonb,$4)`, [KURUM, id, JSON.stringify(k), BELGE]);
    assert.equal((await tek(`select kural_incelemeleri::text as k from public.docentlik_kriter_setleri where id=$1`, [id])).k, "{}");
    await rol(db, "authenticated", SEF);
    await reddedilir(db, `select public.docentlik_kriter_setini_dogrula($1,'ÜAK','https://www.uak.gov.tr/x',current_date,null)`, [id], /"uygun" incelenmeden/);
    await hepsiUygun(id, SEF);
    await db.query(`select public.docentlik_kriter_setini_dogrula($1,'ÜAK','https://www.uak.gov.tr/x',current_date,null)`, [id]);
    assert.equal((await tek(`select durum from public.docentlik_kriter_setleri where id=$1`, [id])).durum, "dogrulandi");

    // Onaylı setin incelemesi değişmez.
    await reddedilir(db, `select public.docentlik_kriter_kurali_incele($1,$2::text[],'sil',null)`, [id, y.slice(0, 1)], /yeni sürüm oluşturun/);

    // Yeni sürüm incelemesiz başlar; onaylı sürüm kullanımda kalır.
    const yeni = await kriterSeti({ dogrula: false });
    assert.equal((await tek(`select kural_incelemeleri::text as k, surum from public.docentlik_kriter_setleri where id=$1`, [yeni])).k, "{}");
    assert.equal((await tek(`select count(*)::int as n from public.docentlik_kriter_setleri where organization_id=$1 and durum='dogrulandi'`, [KURUM])).n, 1);

    // Başka dönemin belgesinden hazırlanan set (Mart 2027 hedef, Ekim 2026 kaynak) incelenmez.
    const baska = await kriterSeti({ dogrula: false, tabloDonemi: "2026-10" });
    await rol(db, "authenticated", SEF);
    await reddedilir(db, `select public.docentlik_kriter_kurali_incele($1,$2::text[],'uygun',null)`, [baska, y.slice(0, 1)], /Dönem belgesi bekleniyor/);

    // Tabloya doğrudan yazma yok (yalnızca SELECT).
    await reddedilir(db, `update public.docentlik_kriter_setleri set kural_incelemeleri='{}' where id=$1`, [yeni], /permission denied/);
  }));
});
