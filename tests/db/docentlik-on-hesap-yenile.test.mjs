/*
  DOÇENTLİK · ÖN HESAPLAMAYI YENİLE (15.12.2026, 20261215204959).

  1. Puanı oluşmamış teslim ('bekleniyor': teslim anında alanın seti yoktu)
     PDF sonradan yüklenince adaydan yeni form istenmeden 'on_hesap' olur;
     beyan ve teslim anı değişmez, CRM'e kurum içi yorum yazılır.
  2. İşlev yalnızca service_role'e açık; kurum üyesi olmayan kişi, elle
     hazırlanmış taslak, başka setle hesaplanmış ya da hesap bilgisi
     olmayan ön puan reddedilir; 'dogrulandi' sonuç geri inemez.
  3. Kural kaynakları genel kuralların hepsini, yayın şartlarını ve nitel
     şartları sayar (onayda kural kural incelemeye girerler).
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const SAHIP = "00000000-0000-4000-8000-000000000d01";
const SATIS = "00000000-0000-4000-8000-000000000d02";
const UZMAN = "00000000-0000-4000-8000-000000000d06";
const KURUM = "00000000-0000-4000-8000-000000000da1";
const SATIS_CALISAN = "00000000-0000-4000-8000-000000000db2";
const FIRSAT = "00000000-0000-4000-8000-000000000dc1";
const ANAHTAR = "y".repeat(40);
const oku = (ad) => JSON.parse(readFileSync(new URL(`../fixtures/${ad}`, import.meta.url), "utf8"));
const V1 = oku("docentlik-arvoai-egitim.json");
const SAYFALAR = oku("uak/egitim-sayfa-metinleri.json");
const DUYURU = "https://www.uak.gov.tr/duyurular/2026-ekim-donemi";
const ALAN = "Eğitim Bilimleri";
const AYDINLATMA = {
  veri_sorumlusu: "AM Danışmanlık (veri sorumlusu), örnek adres.",
  amac: "Doçentlik başvurunuzun ön değerlendirmesi ve danışmanlık hizmeti.",
  hukuki_sebep: "KVKK m.5/2-c: sözleşmenin kurulması ve ifası.",
  toplama_yontemi: "Bu çevrim içi form ve yüklediğiniz belgeler.",
  aktarim: "Yurt içinde yalnızca danışmanınız ve uzman ekip; yurt dışına aktarım yok.",
  haklar: "KVKK m.11 kapsamındaki haklarınızı veri sorumlusuna başvurarak kullanabilirsiniz.",
};

let db;
before(async () => { db = await veritabani(); });
const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values ('${SAHIP}','s@x.com'),('${SATIS}','t@x.com'),('${UZMAN}','u@x.com');
    insert into public.plans (code, name, description) values ('starter','B','');
    insert into public.organizations (id,name,slug,status,plan_code) values ('${KURUM}','AM','am-yen','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${SATIS}','member'),('${KURUM}','${UZMAN}','member');
    insert into public.hr_employees (id,organization_id,user_id,full_name,employment_status,can_receive_sales_requests) values
      ('${SATIS_CALISAN}','${KURUM}','${SATIS}','Merve Satış','active',true);
    insert into public.crm_opportunities (id,organization_id,title,customer_name,created_by,assigned_employee_id) values
      ('${FIRSAT}','${KURUM}','Doçentlik başvuru danışmanlığı','Dr. Can Öztürk','${SAHIP}','${SATIS_CALISAN}');
    insert into public.docentlik_kurum_ayarlari (organization_id, aydinlatma, aydinlatma_surum, aydinlatma_onay_at)
      values ('${KURUM}', '${JSON.stringify(AYDINLATMA).replace(/'/g, "''")}'::jsonb, 1, now());
  `);
  await rol(db, "authenticated", SAHIP);
  await db.query(`select public.docentlik_kriter_uzmani_ata($1,$2,true)`, [KURUM, UZMAN]);
}

/* Personelin PDF yüklemesi (docentlik-pdf-surum.test.mjs ile aynı). */
async function pdfTaslagi(donem, durum = "pdf") {
  await rol(db, "authenticated", SATIS);
  const b = V1.belgeler[0];
  await db.query(`select public.docentlik_kriter_belgesi_kaydet($1,$2,$3,$4,$5::jsonb)`, [KURUM, b.url, b.ad ?? "ÜAK", b.sha256, JSON.stringify(SAYFALAR[b.url])]);
  const k = structuredClone(V1.kurallar);
  k.belge = { ad: "Tablo 1 · Eğitim Bilimleri", tablo_url: b.url, hazirlanan_donem: donem };
  k.cikarim = { saglayici: "test", model: null, tarih: "2026-12-15T09:00:00Z", pdfler: [{ url: b.url, ad: "x", sha256: b.sha256, sayfa_sayisi: 5 }], tamam: 93, sorunlu: 0 };
  return (await tek(`select * from public.docentlik_kriter_pdf_taslagi($1,$2,1,$3,$4,null,'Eğitim Bilimleri · ÜAK Tablo 1',$5::jsonb,$6)`,
    [KURUM, ALAN, donem, durum, JSON.stringify(k), b.sha256])).id;
}

async function formAc(anahtar = ANAHTAR) {
  await rol(db, "authenticated", SATIS);
  const id = (await tek(`select public.docentlik_formu_olustur($1,'Dr. Can Öztürk','c@x.com',$2,'2026-10',14,$3,false) as id`, [FIRSAT, ALAN, anahtar])).id;
  await rol(db, "service_role");
  await db.query(`select public.arvo_docentlik_aydinlatma_okundu($1, 1)`, [anahtar]);
  return id;
}

const onPuan = (setId, ek = {}) => JSON.stringify({ kriter: { id: setId, ad: "EB", surum: 1 }, toplam: 82, doktoraSonrasi: 70, maddeler: [], kosullar: [], hesap: { mod: "on_hesap", durum: "inceleme_gerekli" }, ...ek });
const teslim = `select public.arvo_docentlik_teslim($1,'{"a":1}'::jsonb,$2,'2026-10',$3,$4::jsonb,'Ön hesaplama · PDF ile kontrol edin: 82') as d`;


const yenile = `select public.docentlik_on_hesabi_yenile($1,$2,$3::jsonb,$4,'Ön hesaplama yenilendi (adaydan yeni form istenmedi)') as d`;
const durumu = async (id) => { await rol(db, "postgres"); return tek(`select kriter_durumu, kriter_set_id, on_puan->>'toplam' as t, teslim::text as b, teslim_at from public.docentlik_formlari where id=$1`, [id]); };

describe("doçentlik ön hesaplamayı yenile", () => {
  test("puanı oluşmamış teslim PDF yüklenince adaydan form istenmeden 'on_hesap' olur; beyan değişmez, CRM yorumu yazılır", () => islem(db, async () => {
    await tohum();
    const id = await formAc();
    await rol(db, "service_role");
    assert.equal((await tek(teslim, [ANAHTAR, ALAN, null, null])).d, "bekleniyor");
    const once = await durumu(id);
    assert.equal(once.kriter_durumu, "bekleniyor");
    const set = await pdfTaslagi("2026-10");
    await rol(db, "service_role");
    assert.equal((await tek(yenile, [id, set, onPuan(set, { toplam: 107.5 }), SATIS])).d, "on_hesap");
    const sonra = await durumu(id);
    assert.deepEqual({ k: sonra.kriter_durumu, s: sonra.kriter_set_id, t: sonra.t }, { k: "on_hesap", s: set, t: "107.5" });
    assert.equal(sonra.b, once.b, "beyan aynı kalır");
    assert.equal(String(sonra.teslim_at), String(once.teslim_at), "teslim anı aynı kalır");
    assert.equal(Number((await tek(`select count(*) as n from public.crm_internal_comments where opportunity_id=$1 and body like '%adaydan yeni form istenmedi%'`, [FIRSAT])).n), 1);
    // Eski ön hesaplama yeni motorla yeniden yenilenebilir.
    await rol(db, "service_role");
    assert.equal((await tek(yenile, [id, set, onPuan(set, { toplam: 88 }), SATIS])).d, "on_hesap");
    assert.equal((await durumu(id)).t, "88");
  }));

  test("istemci çağıramaz; üye olmayan, elle taslak, başka setin ya da hesapsız ön puan reddedilir; 'dogrulandi' geri inmez", () => islem(db, async () => {
    await tohum();
    const id = await formAc();
    await rol(db, "service_role");
    await db.query(teslim, [ANAHTAR, ALAN, null, null]);
    const set = await pdfTaslagi("2026-10");
    await rol(db, "postgres");
    const elle = (await tek(`insert into public.docentlik_kriter_setleri (organization_id,temel_alan,donem,surum,ad,kurallar,tur,durum)
      values ($1,$2,'2026-10',9,'Elle hazırlanmış taslak',$3::jsonb,'resmi','taslak') returning id`, [KURUM, ALAN, JSON.stringify(V1.kurallar)])).id;
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, yenile, [id, set, onPuan(set), SATIS], /permission denied/);
    await rol(db, "service_role");
    await reddedilir(db, yenile, [id, set, onPuan(set), "00000000-0000-4000-8000-0000000000ff"], /yetkili personeli/);
    await reddedilir(db, yenile, [id, elle, onPuan(elle), SATIS], /kullanılabilecek kriter seti yok/);
    await reddedilir(db, yenile, [id, set, onPuan(elle), SATIS], /hesaplanmamış/);
    const hesapsiz = JSON.parse(onPuan(set)); delete hesapsiz.hesap;
    await reddedilir(db, yenile, [id, set, JSON.stringify(hesapsiz), SATIS], /hesaplanmamış/);
    assert.equal((await durumu(id)).kriter_durumu, "bekleniyor");
    // İstemci doğrudan yazamaz (koruma yalnızca işlevin geçişine izin verir).
    await rol(db, "authenticated", SATIS);
    await reddedilir(db, `update public.docentlik_formlari set kriter_durumu='on_hesap', kriter_set_id=$2, on_puan=$3::jsonb where id=$1`, [id, set, onPuan(set)], /değiştirilemez|permission denied|row-level/);
    // İşaret olmadan tablo sahibi de tutarlı görünen ön puanı yazamaz (geçiş yalnızca işlevden).
    await rol(db, "postgres");
    await reddedilir(db, `update public.docentlik_formlari set kriter_durumu='on_hesap', kriter_set_id=$2, on_puan=$3::jsonb where id=$1`, [id, set, onPuan(set)], /değiştirilemez/);
    // Doğrulanmış sonuç yenilenmez.
    await rol(db, "postgres");
    await db.query(`alter table public.docentlik_formlari disable trigger user`);
    await db.query(`update public.docentlik_formlari set kriter_durumu='dogrulandi', kriter_set_id=$2, on_puan=$3::jsonb where id=$1`, [id, set, onPuan(set)]);
    await db.query(`alter table public.docentlik_formlari enable trigger user`);
    await rol(db, "service_role");
    await reddedilir(db, yenile, [id, set, onPuan(set), SATIS], /puanı oluşmamış ya da ön hesaplanmış/);
  }));

  test("kural kaynakları genel kuralların hepsini, yayın şartlarını ve nitel şartları sayar", () => islem(db, async () => {
    await rol(db, "postgres");
    const yerler = (await db.query(`select yer from private.arvo_docentlik_kural_kaynaklari($1::jsonb)`, [JSON.stringify(V1.kurallar)])).rows.map((r) => r.yer);
    for (const y of ["genel:tez_yayinlari", "genel:es_danisman", "genel:kadro_yili", "genel:kitap_kisitlari", "genel:ayni_toplanti_tek", "genel:aday_istisnasi", "genel:patent_kisi_bolme", "nitel:bilim_alani"]) {
      assert.ok(yerler.includes(y), `${y} kaynaklarda yok`);
    }
    assert.equal(yerler.filter((y) => y.startsWith("yayin_sart:")).length, 4);
  }));
});
