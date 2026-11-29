/*
  DAĞITIM SONRASI GERİ DÖNÜŞ PROVASI (28.11.2026) — SENARYO C.

  Üç geri dönüş senaryosu var (docs/para-birimi-gecis-plani.md):

   A) Dağıtımdan ÖNCE. Dokuz eklemeli migration uygulandı, yeni sürüm
      henüz dağıtılmadı. Geri dönüş = hiçbir şey yapmamak; eski sürüm o
      dokuzla sorunsuz çalışıyor (tests/db/fiyat-eski-uygulama-uyumu).
   B) Dağıtımdan SONRA, iki geç migration UYGULANMADAN. Geri dönüş =
      yalnızca Vercel'de bir önceki dağıtıma dönmek; şemaya dokunulmaz.
   C) İki geç migration UYGULANDIKTAN sonra. Vercel'den dönmek TEK
      BAŞINA YETMEZ: hem fiyat anahtarı hem aylık tahsilat işlevi eski
      sürümü kırar. BU DOSYA C'yi prova ediyor.

  NEDEN İKİSİ BİRDEN. 20261128122145 anahtarı (kod, para_birimi) yapıyor
  ve eski sürümün `on conflict (kod)` yazması düşüyor; 20261128164703
  `platform_tahsilat_aylik`ı düşürüp ay × birim dönen yeni bir işlevle
  değiştiriyor ve eski sürümün ÜÇ çağıranı birim sütunsuz şekli
  bekliyor. Biri geri alınıp öteki bırakılırsa geri dönüş yarım kalır;
  bu yüzden iki betik birlikte prova ediliyor.

  Hazır bir geri dönüş yolu, çalıştığı ÖLÇÜLMEDİKÇE bir plan değildir:
  kriz anında ilk kez denenen betik kriz anında ilk kez hata verir.
*/
import { before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { rol, veritabani } from "./ortam.mjs";

const oku = (p) => fs.readFileSync(path.resolve(import.meta.dirname, "../..", p), "utf8");
const ANAHTAR_GERI = oku("supabase/geri-donus/20261128122145-geri-al.sql");
const AYLIK_GERI = oku("supabase/geri-donus/20261128164703-geri-al.sql");

const KURUCU = "00000000-0000-4000-8000-0000000c1001";
const ARVO = "00000000-0000-4000-8000-0000000c10a1";
const KIRACI = "00000000-0000-4000-8000-0000000c10b1";
const HESAP = "00000000-0000-4000-8000-0000000c10c1";
const KOD = "arvolab-arastirmaci";

let db;

before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values ('${KURUCU}', 'kurucu@arvo-os.com');
    insert into public.plans (code, name, description) values ('starter', 'Başlangıç', '') on conflict (code) do nothing;
    insert into public.organizations (id,name,slug,status,plan_code,kind,grup_markasi) values
      ('${ARVO}','ArvoOS','arvo-os','active','starter','internal',false),
      ('${KIRACI}','Akademi','akademi','active','starter','customer',false);
    insert into public.organization_memberships (organization_id,user_id,role,is_active)
      values ('${ARVO}','${KURUCU}','owner',true);
    insert into public.platform_bank_accounts (id,bank_name,iban,currency,updated_at)
      values ('${HESAP}','Banka','TR000000000000000000000000','TRY',now());

    /* Başlangıçta YALNIZCA TRY tahsilat: aylık geri dönüşün kapısı
       açık. USD tahsilat kaydı testin içinde ekleniyor ki kapının
       kapanması ayrıca ölçülebilsin. */
    insert into public.organization_payment_requests
      (organization_id,plan_code,amount,currency,status,submitted_by,reviewed_at,created_at,product,receipt_path,bank_account_id)
    values
      ('${KIRACI}','starter',100000,'TRY','approved','${KURUCU}', now(), now(), 'arvoos','d/1','${HESAP}');

    update public.platform_fiyat_listesi set taslak_bekliyor = false where taslak_bekliyor;
    delete from public.platform_fiyat_listesi where kod = '${KOD}';
    insert into public.platform_fiyat_listesi (kod, para_birimi, tur, aylik_kurus, taslak_kurus, taslak_bekliyor, yayimlandi_at, updated_at)
    values ('${KOD}', 'TRY', 'plan', 499000, 499000, false, now(), now());
  `);
});

test("C · geri dönüş ÖNCESİ: eski sürümün iki yolu da kırık", async () => {
  await rol(db, "postgres");

  /* 1. FİYAT KAYDETME. Eski sürüm (main @ 5ef77c8e,
     app/panel/platform/urunler/actions.ts:74) `on conflict (kod)`
     yazıyor; bileşik anahtarla eşleşmiyor. */
  await assert.rejects(
    () => db.query(
      `insert into public.platform_fiyat_listesi (kod, tur, taslak_kurus, taslak_bekliyor, updated_at)
       values ($1, 'plan', 549000, true, now())
       on conflict (kod) do update set taslak_kurus = excluded.taslak_kurus`, [KOD]),
    /no unique or exclusion constraint/i,
    "bileşik anahtarla eski yazma yolu düşmeli",
  );

  /* 2. AYLIK TAHSİLAT RAPORU. Eski sürüm üç yerden
     `rpc("platform_tahsilat_aylik", { p_ay })` çağırıp ay başına TEK
     satır bekliyor (rapor/page.tsx:87, tahsilat/page.tsx:128,
     lib/aylik-musteri-raporu.ts). Yeni işlev ay × BİRİM döndürüyor:
     aynı ay iki satır, hem de fazladan bir sütunla. */
  const yeni = await db.query("select * from public.platform_tahsilat_aylik(1)");
  assert.ok("birim" in yeni.rows[0], "yeni işlev `birim` sütunu döndürüyor");
  assert.equal(yeni.rows[0].birim, "TRY", "satır kendi birimini taşıyor");
});

test("C · iki betik birlikte: eski sürümün FİYAT KAYDETMESİ geri geliyor", async () => {
  await rol(db, "postgres");
  await db.exec(ANAHTAR_GERI);
  await db.exec(AYLIK_GERI);

  const anahtar = (await db.query(`
    select string_agg(a.attname, ',' order by k.ord) as sutunlar
      from pg_constraint c
      join lateral unnest(c.conkey) with ordinality as k(attnum, ord) on true
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
     where c.conrelid = 'public.platform_fiyat_listesi'::regclass and c.contype = 'p'`)).rows[0].sutunlar;
  assert.equal(anahtar, "kod", "anahtar tek sütuna döndü");

  /* Taslak kaydetme: eski sürümün tam sorgusu. */
  const y = await db.query(
    `insert into public.platform_fiyat_listesi (kod, tur, taslak_kurus, taslak_bekliyor, updated_at)
     values ($1, 'plan', 549000, true, now())
     on conflict (kod) do update set taslak_kurus = excluded.taslak_kurus, taslak_bekliyor = true
     returning para_birimi, taslak_kurus`, [KOD]);
  assert.equal(Number(y.rows[0].taslak_kurus), 549000);
  assert.equal(y.rows[0].para_birimi, "TRY", "sütun kalıyor, varsayılan TRY devreye giriyor");

  /* Kapsam imzası da eski biçimde: yarım bir geri dönüş, geri dönüş değil. */
  const imza = (await db.query("select public.platform_fiyat_kapsam_imzasi() as i")).rows[0].i;
  assert.equal(imza, `${KOD}:549000`, "imza birimsiz biçime döndü");
});

test("C · iki betik birlikte: eski sürümün AYLIK TAHSİLAT RAPORU geri geliyor", async () => {
  await rol(db, "postgres");

  const liste = await db.query("select * from public.platform_tahsilat_aylik(13)");
  assert.equal(liste.rows.length, 13, "ay başına tek satır (eski şekil)");
  assert.ok(!("birim" in liste.rows[0]), "`birim` sütunu yok");
  for (const ad of ["ay", "tahsilat", "tahsilat_adet", "bekleyen", "bekleyen_adet", "proforma", "proforma_adet"]) {
    assert.ok(ad in liste.rows[0], `eski sütun ${ad} yerinde`);
  }

  /* USD tahsilat yokken eski işlev doğru: tek birim, tek toplam. */
  const buAy = liste.rows.find((r) => Number(r.tahsilat) > 0);
  assert.equal(Number(buAy.tahsilat), 100000);
  assert.equal(Number(buAy.tahsilat_adet), 1);

  /* Yetki de canlıdaki gibi geri geldi: işlev yalnızca service_role'de. */
  const yetki = (await db.query(`
    select coalesce(string_agg(distinct grantee, ',' order by grantee), '(yok)') as roller
      from information_schema.role_routine_grants
     where specific_schema = 'public' and routine_name = 'platform_tahsilat_aylik'
       and grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC')`)).rows[0].roller;
  assert.equal(yetki, "service_role", "anon/authenticated kapalı");
});

test("C · geri dönüş İKİ KEZ çalıştırılabilir (kriz anında tekrar denenir)", async () => {
  await rol(db, "postgres");
  await db.exec(ANAHTAR_GERI);
  await db.exec(AYLIK_GERI);
  const liste = await db.query("select * from public.platform_tahsilat_aylik(2)");
  assert.equal(liste.rows.length, 2);
  const anahtar = (await db.query(`
    select string_agg(a.attname, ',') as s from pg_constraint c
      join lateral unnest(c.conkey) with ordinality as k(attnum, ord) on true
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
     where c.conrelid = 'public.platform_fiyat_listesi'::regclass and c.contype = 'p'`)).rows[0].s;
  assert.equal(anahtar, "kod");
});

/* ---------- C2: USD FİYATI YAYIMLANDIKTAN SONRA ---------- */

const BILESIK = oku("supabase/migrations/20261128122145_fiyat_para_birimi_anahtari.sql");
const AYLIK_MIGRATION = oku("supabase/migrations/20261128164703_tahsilat_aylik_birim_kirilimi.sql");

test("C2 · USD satırı varken anahtar geri alınamaz ama AYLIK İŞLEV alınabilir", async () => {
  /*
    İki betik BAĞIMSIZ ve bu, kriz anında işe yarayan bir ayrım:
    USD fiyatı yayımlandıktan sonra anahtar geri dönüşü bilerek
    reddediyor (hangi USD satırının gideceğine insan karar verir), ama
    aylık tahsilat işlevi yine geri alınabiliyor. Yani eski sürümün
    RAPORU kurtarılabilirken fiyat yazma yolu için ileri yönlü düzeltme
    ya da arşivleme (20261128122145-usd-arsivle.sql) gerekiyor.
  */
  await rol(db, "postgres");
  await db.exec("drop function if exists public.platform_tahsilat_aylik(integer);");
  await db.exec(BILESIK);
  await db.exec(`
    insert into public.platform_fiyat_listesi (kod, para_birimi, tur, aylik_kurus, taslak_kurus, taslak_bekliyor, yayimlandi_at, updated_at)
    values ('${KOD}', 'USD', 'plan', 11900, 11900, false, now(), now())
    on conflict (kod, para_birimi) do update set aylik_kurus = excluded.aylik_kurus;
  `);

  await assert.rejects(() => db.exec(ANAHTAR_GERI), /Geri alınamaz.*birden çok para biriminde/i,
    "anahtar geri dönüşü USD satırı varken HİÇBİR ŞEY YAPMADAN düşüyor");

  /* Satırlar yerinde: betik veri silmiyor. */
  const s = await db.query(
    "select para_birimi from public.platform_fiyat_listesi where kod = $1 order by para_birimi", [KOD]);
  assert.deepEqual(s.rows.map((r) => r.para_birimi), ["TRY", "USD"]);

  /* Aylık işlev yine de geri alınabiliyor: bağımsız. */
  await db.exec(AYLIK_GERI);
  const liste = await db.query("select * from public.platform_tahsilat_aylik(3)");
  assert.equal(liste.rows.length, 3);
  assert.ok(!("birim" in liste.rows[0]), "aylık işlev eski şekle döndü");
});

/* ---------- İKİ KAPI AYRI ŞEYE BAKIYOR ---------- */

test("C3 · USD TAHSİLAT varsa aylık işlev geri alınamaz, ama anahtar alınabilir", async () => {
  /*
    İki geri dönüşün kapısı ayrı ölçüte bakıyor ve karıştırmak
    tehlikeli:
     - anahtar  → USD FİYAT SATIRI (aynı kodun iki birimi duramaz)
     - aylık iş → USD TAHSİLAT KAYDI (eski işlev birimleri ayırmıyor)

    Rapor USD tahsilat içeriyorsa eski gövdeyi geri yüklemek
    100.000 TRY + 11.900 USD'yi 111.900 diye gösterir: PARA KÜTÜĞÜNDE
    yanlış rakam. Boş grafik kabul edilebilir, yanlış toplam edilemez.
  */
  await rol(db, "postgres");
  /* Anahtar yeniden bileşik, USD FİYAT satırı YOK (ilk kapı açık);
     aylık işlev de yeni (ay × birim) hâline geri kuruluyor. */
  await db.exec("drop function if exists public.platform_tahsilat_aylik(integer);");
  await db.exec(AYLIK_MIGRATION);
  await db.exec(BILESIK);
  await db.exec(`delete from public.platform_fiyat_listesi where kod = '${KOD}' and para_birimi = 'USD';`);
  /* Ama rapora giren bir USD TAHSİLAT var (ikinci kapı kapalı). */
  await db.exec(`
    insert into public.organization_payment_requests
      (organization_id,plan_code,amount,currency,status,submitted_by,reviewed_at,created_at,product,receipt_path,bank_account_id)
    values ('${KIRACI}','starter',11900,'USD','approved','${KURUCU}', now(), now(), 'arvolab','d/9','${HESAP}');
  `);

  await assert.rejects(() => db.exec(AYLIK_GERI), /Geri alınamaz.*USD tahsilat kaydı var/i,
    "USD tahsilat varken aylık işlev geri yüklenmiyor");

  /* İşlev dokunulmadan kaldı: yarım uygulanmış bir geri dönüş yok. */
  const hala = await db.query("select * from public.platform_tahsilat_aylik(1)");
  assert.ok("birim" in hala.rows[0], "ay × birim işlevi yerinde");

  /* Anahtar geri dönüşü ise çalışıyor: kapılar bağımsız. */
  await db.exec(ANAHTAR_GERI);
  const anahtar = (await db.query(`
    select string_agg(a.attname, ',') as s from pg_constraint c
      join lateral unnest(c.conkey) with ordinality as k(attnum, ord) on true
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
     where c.conrelid = 'public.platform_fiyat_listesi'::regclass and c.contype = 'p'`)).rows[0].s;
  assert.equal(anahtar, "kod", "fiyat anahtarı geri alındı");
});

test("C3 · USD tahsilat BEKLEYEN de kapıyı kapatıyor (rapor onu da gösteriyor)", async () => {
  await rol(db, "postgres");
  await db.exec("drop function if exists public.platform_tahsilat_aylik(integer);");
  await db.exec(AYLIK_MIGRATION);
  await db.exec(`
    delete from public.organization_payment_requests where currency = 'USD';
    insert into public.organization_payment_requests
      (organization_id,plan_code,amount,currency,status,submitted_by,reviewed_at,created_at,product,receipt_path,bank_account_id)
    values ('${KIRACI}','starter',29900,'USD','pending','${KURUCU}', null, now(), 'arvolab','d/10','${HESAP}');
  `);
  await assert.rejects(() => db.exec(AYLIK_GERI), /Geri alınamaz.*USD tahsilat kaydı var/i,
    "bekleyen USD havale de sayılıyor: rapor onu 'bekleyen' serisinde gösteriyor");

  /* USD kayıt kalmayınca kapı yeniden açılıyor. */
  await db.exec("delete from public.organization_payment_requests where currency = 'USD';");
  await db.exec(AYLIK_GERI);
  const liste = await db.query("select * from public.platform_tahsilat_aylik(2)");
  assert.ok(!("birim" in liste.rows[0]), "USD kayıt kalmayınca eski şekle dönülebiliyor");
});
