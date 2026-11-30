/*
  TARİHSEL "GERİ DÖNEN MÜŞTERİ" NOTLARI: AYIKLAMA VE DÜZELTME PLANI (#349).

  scripts/bakim/otomatik-not/*.sql dosyaları canlı şemada, test verisiyle
  koşturuluyor. Canlıda HİÇBİRİ çalıştırılmadı; her biri kurum sahibinin
  ayrı onayını bekliyor (docs/otomatik-not-temizligi.md).

  Test verisi üç tarihsel biçimin her birinden notlar (gövdeler eski kodun
  ürettiği biçimde: B1 ec568150, B2 d471bd3b, B3 54f23bf9) ve otomatik
  nota BENZEYEN elle yazılmış ya da elle değiştirilmiş notlar içeriyor.

  Sınananlar:
  1. Sınıflandırma: her not doğru sınıfta; elle yazılan hiçbir not
     'otomatik' sayılmıyor.
  2. Düzeltme yalnızca 'otomatik' notları değiştiriyor, özgünlerini
     yedekliyor; yazar, tarih ve edited_at değişmiyor; öteki notlar
     birebir aynı kalıyor.
  3. İkinci çalıştırma hiçbir şey değiştirmiyor.
  4. Geri alma özgün gövdeleri birebir döndürüyor.
  5. Yedek tabloyu uygulama rolleri okuyamıyor.
  7. Bildirimler: yorum eklenince tetikleyici (arvo_bildirim_metni) bildirim
     metnine yorumun ilk 300 karakterini kopyalıyor — tarihsel ayrıntı
     orada da duruyor. Düzeltme yalnızca 'otomatik' notların bildirimlerini
     değiştiriyor ve geri alma onları da döndürüyor.
  6. Sınıflandırma bloğu dört dosyada birebir aynı.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const DIZIN = path.resolve(import.meta.dirname, "../../scripts/bakim/otomatik-not");
const oku = (ad) => fs.readFileSync(path.join(DIZIN, ad), "utf8");
const blok = (metin) => metin.slice(metin.indexOf("-- SINIF:BAŞLA"), metin.indexOf("-- SINIF:BİT") + "-- SINIF:BİT".length);

const KURUM = "00000000-0000-4000-8000-00000000fa01";
const SAHIP = "00000000-0000-4000-8000-00000000fa11";
const SATISCI = "00000000-0000-4000-8000-00000000fa12";
const P_SATISCI = "00000000-0000-4000-8000-00000000fa22";
const IMZA = "Bu not talep girişinde otomatik eklendi.";

/* Eski kodun ürettiği gövdeler (bkz. docs/otomatik-not-temizligi.md → biçimler). */
const B1 = [
  "Geri dönen müşteri: bu telefon numarasıyla geçmişte 1 teklif (toplam ₺60.000,00), 1 sözleşme bulundu.",
  "Son temas: 21 Eyl 2026.",
  "Son kayıtlar:",
  "• Teklif · Tez Danışmanlığı · ₺60.000,00 · Kabul edildi · 21 Eyl 2026 · Meral Aydaç",
  "• Sözleşme · Tez Danışmanlığı · ₺60.000,00 · İmzalandı · 21 Eyl 2026 · Meral Aydaç",
  IMZA,
].join("\n");
const B2 = [
  "Geri dönen müşteri: bu telefon numarasıyla geçmişte 1 teklif (toplam ₺35.000,00), 1 sözleşme (toplam ₺35.000,00), 2 iş (1 tanesi arşivde) bulundu.",
  "Son temas: 28 Eyl 2026.",
  "Son kayıtlar:",
  "• Teklif · Makale · ₺35.000,00 · Kabul edildi · 28 Eyl 2026 · Meral Aydaç",
  "• Sözleşme · Makale · ₺35.000,00 · İmzalandı · 28 Eyl 2026 · Meral Aydaç",
  "• İş · Makale · Tamamlandı · 30 Eyl 2026 · Ali Demir",
  "• İş · Makale · Arşivlendi · 2 Eki 2026 · Ali Demir",
  "• Talep · Makale · Kazanıldı · 20 Eyl 2026 · Meral Aydaç",
  "…ve 2 kayıt daha.",
  IMZA,
].join("\n");
const B3 = [
  "Geri dönen müşteri: bu telefon numarasıyla geçmişte 1 teklif, 1 önceki talep bulundu.",
  "Son temas: 28 Kas 2026.",
  "Son kayıtlar:",
  "• Talep · Yüksek lisans tezi analiz desteği · Akademik değerlendirme · 28 Kas 2026 · Merve Arslan",
  "• Teklif · Gizli eski makale teklifi · Kabul edildi · 6 Eyl 2026 · Deniz Yılmaz",
  IMZA,
].join("\n");
/* B3, "Son temas" satırı olmadan (lastContactLabel boşken kod satırı atlıyordu). */
const B3_SON_TEMASSIZ = [
  "Geri dönen müşteri: bu telefon numarasıyla geçmişte 2 önceki talep bulundu.",
  "Son kayıtlar:",
  "• Talep · A · Yeni Talep · 1 Kas 2026 · Merve Arslan",
  "• Talep · B · Arşivlendi · 2 Kas 2026",
  IMZA,
].join("\n");

/* [kimlik, gövde, yazan, talepten sonra (dakika), bağlam, edited_at, beklenen sınıf] */
const NOTLAR = [
  ["fb01", B1, "olusturan", 0, "request", null, "otomatik"],
  ["fb02", B2, "olusturan", 1, "request", null, "otomatik"],
  ["fb03", B3, "olusturan", 0, "request", null, "otomatik"],
  ["fb04", B3_SON_TEMASSIZ, "olusturan", 0, "request", null, "otomatik"],
  // Elle yazılmış ya da elle değiştirilmiş — HİÇBİRİ düzeltilmemeli:
  ["fb11", "Geri dönen müşteri, geçen ay da aradı; indirim istiyor.", "olusturan", 0, "request", null, "elle"],
  ["fb12", B3, "baskasi", 0, "request", null, "inceleme"],                // başka biri yapıştırmış
  ["fb13", B3, "olusturan", 0, "request", "2026-11-29T10:00:00Z", "inceleme"], // sonradan düzenlenmiş
  ["fb14", B3, "olusturan", 3 * 24 * 60, "request", null, "inceleme"],    // talepten 3 gün sonra
  ["fb15", B3, "olusturan", 0, "operation", null, "inceleme"],            // farklı bağlam
  ["fb16", B3.replace("Son kayıtlar:", "Ek: müşteri indirim istedi.\nSon kayıtlar:"), "olusturan", 0, "request", null, "inceleme"], // ara satır eklenmiş
  ["fb17", B3.replace(`\n${IMZA}`, ""), "olusturan", 0, "request", null, "inceleme"], // imza satırı silinmiş
  ["fb18", `Toplantı notu.\n${IMZA}`, "olusturan", 0, "request", null, "inceleme"],  // imzayı alıntılamış
  ["fb19", "Geri dönen müşteri", "olusturan", 0, "request", null, "yeni"],            // #349 sonrası sabit not
  ["fb20", "Müşteri yarın dönecek.", "olusturan", 0, "request", null, null],          // aday bile değil
];
const kimlik = (k) => `00000000-0000-4000-8000-0000000${k}00`.slice(0, 36);
const talep = (k) => `00000000-0000-4000-8000-0000000${k}99`.slice(0, 36);

let db;
before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id,email) values ('${SAHIP}','s@x.test'),('${SATISCI}','m@x.test');
    insert into public.plans (code,name,description) values ('starter','B','');
    insert into public.organizations (id,name,slug,status,plan_code,primary_color) values ('${KURUM}','AM','am','active','starter','#0B2A5B');
    insert into public.organization_memberships (organization_id,user_id,role) values ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${SATISCI}','member');
    -- Talepler kısıtlı satışçıya atanmış: canlıdaki sızıntı durumu (yöneticinin
    -- yazdığı not ve onun bildirimi satışçıya gidiyor).
    insert into public.hr_employees (id,organization_id,user_id,full_name,employment_type,employment_status,can_receive_sales_requests,created_at,updated_at,commission_rate,operation_commission_rate)
      values ('${P_SATISCI}','${KURUM}','${SATISCI}','Merve Arslan','full_time','active',true,now(),now(),0,0);
  `);
  for (const [k, govde, yazan, dakika, baglam, duzenlendi] of NOTLAR) {
    await db.query(`insert into public.crm_opportunities (id,organization_id,title,customer_name,stage,assigned_employee_id,created_by,created_at) values ($1,$2,'Talep '||$3,'Ayşe Kaya','lead',$5,$4,'2026-11-01T09:00:00Z')`, [talep(k), KURUM, k, SAHIP, P_SATISCI]);
    await db.query(
      `insert into public.crm_internal_comments (id,organization_id,opportunity_id,context_type,context_id,body,created_by,created_at,edited_at)
       values ($1,$2,$3,$4,$5,$6,$7,'2026-11-01T09:00:00Z'::timestamptz + make_interval(mins => $8),$9)`,
      [kimlik(k), KURUM, talep(k), baglam, baglam === "request" ? talep(k) : kimlik(k), govde, yazan === "olusturan" ? SAHIP : SATISCI, dakika, duzenlendi],
    );
  }
});

const bildirimler = async () => Object.fromEntries((await db.query(`select id, message, metadata->>'comment_id' as yorum from public.notifications where category = 'internal_comment'`)).rows.map((r) => [r.id, r]));
const govdeler = async () => Object.fromEntries((await db.query(`select id, body, created_by, created_at, edited_at from public.crm_internal_comments`)).rows.map((r) => [r.id, r]));
const sinifSorgusu = () => `with ${blok(oku("_siniflandirma.sql"))}\nselect id, sinif, bicim from siniflandirma`;

describe("sınıflandırma", () => {
  test("her not beklenen sınıfta; elle yazılan hiçbir not 'otomatik' değil", async () => {
    const { rows } = await db.query(sinifSorgusu());
    const sinif = Object.fromEntries(rows.map((r) => [r.id, r.sinif]));
    for (const [k, , , , , , beklenen] of NOTLAR) assert.equal(sinif[kimlik(k)] ?? null, beklenen, `${k}: ${sinif[kimlik(k)]} ≠ ${beklenen}`);
  });

  test("biçim ayrımı: B1/B2 tutarlı, B3 tutarsız", async () => {
    const { rows } = await db.query(sinifSorgusu());
    const bicim = Object.fromEntries(rows.map((r) => [r.id, r.bicim]));
    assert.equal(bicim[kimlik("fb01")], "B1/B2 (tutarlı)");
    assert.equal(bicim[kimlik("fb02")], "B1/B2 (tutarlı)");
    assert.equal(bicim[kimlik("fb03")], "B3 (tutarsız)");
  });

  test("sayım içerik döndürmüyor ve doğru sayıyor", async () => {
    const { rows } = await db.query(oku("sayim.sql"));
    assert.equal(rows.length, 1);
    assert.equal("body" in rows[0], false);
    assert.equal(Number(rows[0].otomatik), 4);
    assert.equal(Number(rows[0].otomatik_tutarli), 2);
    assert.equal(Number(rows[0].inceleme), 7);
    assert.equal(Number(rows[0].yeni), 1);
    assert.equal(Number(rows[0].elle), 1);
    assert.equal(Number(rows[0].otomatik_bildirim), 4);
  });

  test("tetikleyici bildirime yorumun ilk 300 karakterini kopyalamış (tarihsel sızıntının ikinci yeri)", async () => {
    const b = Object.values(await bildirimler()).find((x) => x.yorum === kimlik("fb03"));
    assert.ok(b, "fb03 için bildirim oluşmamış");
    assert.equal(b.message, B3.slice(0, 300));
    assert.match(b.message, /Gizli eski makale teklifi|Deniz Yılmaz|Merve Arslan/);
  });

  test("veri değiştiren dosyalar işlemi kendisi bitirmiyor; sayım hiçbir şey yazmıyor", () => {
    const kod = (ad) => oku(ad).replace(/--.*$/gm, "");
    for (const ad of ["duzeltme.sql", "geri-alma.sql"]) {
      assert.match(kod(ad), /^\s*begin;/m, `${ad} işlem açmıyor`);
      assert.doesNotMatch(kod(ad), /\b(commit|rollback)\s*;/i, `${ad} commit/rollback'i operatöre bırakmalı`);
    }
    for (const ad of ["sayim.sql", "inceleme-listesi.sql"]) {
      assert.doesNotMatch(kod(ad), /\b(insert|update|delete|create|alter|drop|truncate|grant|revoke)\b/i, `${ad} salt okunur olmalı`);
    }
  });

  test("sınıflandırma bloğu dört dosyada birebir aynı", () => {
    const kaynak = blok(oku("_siniflandirma.sql"));
    for (const ad of ["sayim.sql", "duzeltme.sql", "inceleme-listesi.sql"]) assert.equal(blok(oku(ad)), kaynak, ad);
  });
});

describe("düzeltme ve geri alma", () => {
  test("yalnızca 'otomatik' notlar değişiyor; özgünleri yedekte; geri alma birebir döndürüyor", async () => {
    const once = await govdeler();
    const bildirimOnce = await bildirimler();
    await db.exec(oku("duzeltme.sql"));
    const dogrulama = (await db.query(`select (select count(*) from private.otomatik_not_yedegi)::int as yedekte`)).rows[0];
    await db.exec("commit");
    assert.equal(dogrulama.yedekte, 4);
    const sonra = await govdeler();
    const otomatik = NOTLAR.filter((n) => n[6] === "otomatik").map((n) => kimlik(n[0]));
    for (const [id, satir] of Object.entries(sonra)) {
      if (otomatik.includes(id)) {
        assert.equal(satir.body, "Geri dönen müşteri", id);
        assert.equal(String(satir.created_at), String(once[id].created_at), `${id} tarihi değişti`);
        assert.equal(satir.created_by, once[id].created_by);
        assert.equal(satir.edited_at, null, `${id} düzenlenmiş görünüyor`);
      } else {
        assert.equal(satir.body, once[id].body, `${id} değişmemeliydi`);
      }
    }
    const yedek = Object.fromEntries((await db.query(`select comment_id, eski_govde from private.otomatik_not_yedegi`)).rows.map((r) => [r.comment_id, r.eski_govde]));
    for (const id of otomatik) assert.equal(yedek[id], once[id].body);

    const bildirimSonra = await bildirimler();
    for (const [id, b] of Object.entries(bildirimSonra)) {
      if (otomatik.includes(b.yorum)) assert.equal(b.message, "Geri dönen müşteri", `bildirim ${id}`);
      else assert.equal(b.message, bildirimOnce[id].message, `bildirim ${id} değişmemeliydi`);
    }
    assert.equal(Object.values(bildirimSonra).filter((b) => otomatik.includes(b.yorum)).length, 4);

    // İkinci çalıştırma: hiçbir şey değişmiyor.
    await db.exec(oku("duzeltme.sql"));
    await db.exec("commit");
    assert.deepEqual(await govdeler(), sonra);

    // Geri alma.
    await db.exec(oku("geri-alma.sql"));
    await db.exec("commit");
    const geri = await govdeler();
    for (const [id, satir] of Object.entries(geri)) assert.equal(satir.body, once[id].body, `${id} özgün hâline dönmedi`);
    for (const [id, b] of Object.entries(await bildirimler())) assert.equal(b.message, bildirimOnce[id].message, `bildirim ${id} özgün hâline dönmedi`);
  });

  test("yedek tabloyu uygulama rolleri okuyamıyor", async () => islem(db, async () => {
    await rol(db, "authenticated", SAHIP);
    await reddedilir(db, `select * from private.otomatik_not_yedegi`, [], /permission denied/);
    await reddedilir(db, `select * from private.otomatik_not_bildirim_yedegi`, [], /permission denied/);
  }));
});
