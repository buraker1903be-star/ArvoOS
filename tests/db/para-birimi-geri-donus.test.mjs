/*
  HAZIRLANMIŞ GERİ DÖNÜŞ BETİĞİ (28.11.2026).

  `supabase/geri-donus/20261128122145-geri-al.sql` elle çalıştırılan bir
  betik; numaralı migration DEĞİL (olsaydı her dağıtımda geçişi geri
  alırdı). Hazır bir geri dönüş yolu, çalıştığı ÖLÇÜLMEDİKÇE bir plan
  değil — kriz anında ilk kez denenen betik kriz anında ilk kez
  hata verir. Üç şey sınanıyor:

   1. Çalıştıktan sonra ESKİ sürümün yazma yolu (`on conflict (kod)`)
      yeniden çalışıyor.
   2. Aynı kodun iki birimde satırı varsa betik HİÇBİR ŞEY YAPMADAN
      düşüyor (veri silmiyor, "USD'yi topluca kaldır" demiyor).
   3. Yayım yolu geri alınmış biçimle (kod:tutar) çalışmaya devam
      ediyor — yarım bir geri dönüş, geri dönüş değil.
*/
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const BETIK = fs.readFileSync(
  path.resolve(import.meta.dirname, "../../supabase/geri-donus/20261128122145-geri-al.sql"),
  "utf8",
);

const KURUCU = "00000000-0000-4000-8000-0000000ab001";
const ARVO = "00000000-0000-4000-8000-0000000ab0a1";
const KOD = "arvolab-arastirmaci";

async function kur(db) {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id,email) values ('${KURUCU}','kurucu@arvo-os.com');
    insert into public.plans (code,name,description) values ('starter','Başlangıç','') on conflict (code) do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values ('${ARVO}','ArvoOS','arvo-os','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role,is_active) values ('${ARVO}','${KURUCU}','owner',true);
    update public.platform_fiyat_listesi set taslak_bekliyor = false where taslak_bekliyor;
    delete from public.platform_fiyat_listesi where kod = '${KOD}';
    insert into public.platform_fiyat_listesi (kod, para_birimi, tur, aylik_kurus, taslak_kurus, taslak_bekliyor, yayimlandi_at, updated_at)
    values ('${KOD}', 'TRY', 'plan', 499000, 499000, false, now(), now());
  `);
}

test("betik çalışınca ESKİ sürümün yazma yolu geri geliyor", async () => {
  const db = await veritabani();
  await kur(db);
  await rol(db, "postgres");
  /* Önce bugünkü durum: eski yol düşüyor. */
  await assert.rejects(
    () => db.query(
      `insert into public.platform_fiyat_listesi (kod, tur, taslak_kurus, taslak_bekliyor, updated_at)
       values ($1, 'plan', 549000, true, now())
       on conflict (kod) do update set taslak_kurus = excluded.taslak_kurus`, [KOD]),
    /no unique or exclusion constraint/i,
  );

  await db.exec(BETIK);

  const y = await db.query(
    `insert into public.platform_fiyat_listesi (kod, tur, taslak_kurus, taslak_bekliyor, updated_at)
     values ($1, 'plan', 549000, true, now())
     on conflict (kod) do update set taslak_kurus = excluded.taslak_kurus, taslak_bekliyor = true
     returning para_birimi`, [KOD]);
  assert.deepEqual(y.rows.map((r) => r.para_birimi), ["TRY"], "sütun kalıyor, varsayılan TRY");

  /* Yayım da eski biçimle çalışıyor. Rol değişimi İŞLEM İÇİNDE:
     `set local role` yalnızca işlemde geçerli, dışarıda çağrılan
     `rol()` hiçbir şey yapmıyor ve sorgu veritabanı sahibiyle koşuyor
     (AGENTS.md). Bu test ilk yazılışında tam o yüzden düştü. */
  await islem(db, async () => {
    await rol(db, "authenticated", KURUCU);
    const imza = (await db.query("select public.platform_fiyat_kapsam_imzasi() as i")).rows[0].i;
    assert.equal(imza, `${KOD}:549000`, "imza geri alınmış biçimde");
    const n = (await db.query("select public.platform_fiyatlari_yayimla($1) as n", [imza])).rows[0].n;
    assert.equal(Number(n), 1);
  });
});

test("aynı kodun iki birimi varsa betik HİÇBİR ŞEY YAPMADAN düşüyor", async () => {
  const db = await veritabani();
  await kur(db);
  await rol(db, "postgres");
  await db.exec(`
    insert into public.platform_fiyat_listesi (kod, para_birimi, tur, aylik_kurus, taslak_kurus, taslak_bekliyor, yayimlandi_at, updated_at)
    values ('${KOD}', 'USD', 'plan', 11900, 11900, false, now(), now());
  `);
  await assert.rejects(() => db.exec(BETIK), /Geri alınamaz.*birden çok para biriminde/i);

  /* Satırlar yerinde: betik veri silmiyor. */
  const s = await db.query(
    "select para_birimi from public.platform_fiyat_listesi where kod = $1 order by para_birimi", [KOD]);
  assert.deepEqual(s.rows.map((r) => r.para_birimi), ["TRY", "USD"]);
  /* Anahtar da hâlâ bileşik: yarım uygulanmış bir geri dönüş yok. */
  const anahtar = (await db.query(`
    select string_agg(a.attname, ',' order by k.ord) as sutunlar
      from pg_constraint c
      join lateral unnest(c.conkey) with ordinality as k(attnum, ord) on true
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
     where c.conrelid = 'public.platform_fiyat_listesi'::regclass and c.contype = 'p'`)).rows[0].sutunlar;
  assert.equal(anahtar, "kod,para_birimi");
});

/* ---------- USD KAYITLARI OLUŞTUKTAN SONRA ---------- */

const ARSIV = fs.readFileSync(
  path.resolve(import.meta.dirname, "../../supabase/geri-donus/20261128122145-usd-arsivle.sql"),
  "utf8",
);
const BILESIK = fs.readFileSync(
  path.resolve(import.meta.dirname, "../../supabase/migrations/20261128122145_fiyat_para_birimi_anahtari.sql"),
  "utf8",
);

test("USD satırları varken: ARŞİVLE → GERİ AL, geçmiş korunuyor, ileri yönde geri yüklenebiliyor", async () => {
  const db = await veritabani();
  await kur(db);
  await rol(db, "postgres");
  /* USD satırı yayımlanmış ve geçmişi oluşmuş bir dünya. */
  await db.exec(`
    insert into public.platform_fiyat_listesi (kod, para_birimi, tur, aylik_kurus, taslak_kurus, taslak_bekliyor, yayimlandi_at, updated_at)
    values ('${KOD}', 'USD', 'plan', 11900, 11900, false, now(), now());
    update public.platform_fiyat_listesi set taslak_kurus = 12900, taslak_bekliyor = true
      where kod = '${KOD}' and para_birimi = 'USD';
  `);
  const gecmisOnce = Number((await db.query(
    "select count(*)::int as n from public.platform_fiyat_gecmisi where kod = $1 and para_birimi = 'USD'", [KOD])).rows[0].n);
  assert.ok(gecmisOnce > 0, "USD geçmişi oluştu");

  /* Arşivlemeden geri alma DÜŞÜYOR: betik veri silmiyor. */
  await assert.rejects(() => db.exec(BETIK), /Geri alınamaz/i);

  /* 1) Arşivle. */
  await db.exec(ARSIV);
  const arsiv = await db.query(
    "select kod, para_birimi, aylik_kurus, taslak_kurus from public.platform_fiyat_listesi_usd_arsivi order by kod");
  assert.equal(arsiv.rows.length, 1, "USD satırı arşive alındı");
  assert.equal(Number(arsiv.rows[0].aylik_kurus), 11900);
  assert.equal(Number(arsiv.rows[0].taslak_kurus), 12900, "taslak da korundu");
  const kalan = await db.query(
    "select para_birimi from public.platform_fiyat_listesi where kod = $1", [KOD]);
  assert.deepEqual(kalan.rows.map((r) => r.para_birimi), ["TRY"]);
  /* GEÇMİŞ ELLENMEDİ. */
  const gecmisSonra = Number((await db.query(
    "select count(*)::int as n from public.platform_fiyat_gecmisi where kod = $1 and para_birimi = 'USD'", [KOD])).rows[0].n);
  assert.equal(gecmisSonra, gecmisOnce, "USD geçmişi olduğu gibi duruyor");

  /* 2) Geri al: artık geçiyor ve eski sürümün yazma yolu dönüyor. */
  await db.exec(BETIK);
  const y = await db.query(
    `insert into public.platform_fiyat_listesi (kod, tur, taslak_kurus, taslak_bekliyor, updated_at)
     values ($1, 'plan', 549000, true, now())
     on conflict (kod) do update set taslak_kurus = excluded.taslak_kurus returning para_birimi`, [KOD]);
  assert.deepEqual(y.rows.map((r) => r.para_birimi), ["TRY"], "eski sürüm yeniden yazabiliyor");

  /* 3) İleri yönde geri yükleme: 122145 yeniden uygulanıp arşiv
        listeye dönüyor. Tek yönlü bir kayıp değil. */
  await db.exec(BILESIK);
  await db.exec(`
    insert into public.platform_fiyat_listesi
      (kod, para_birimi, tur, aylik_kurus, taslak_kurus, taslak_bekliyor, yayimlandi_at, updated_by, updated_at)
    select a.kod, a.para_birimi, a.tur, a.aylik_kurus, a.taslak_kurus, a.taslak_bekliyor,
           a.yayimlandi_at, a.updated_by, a.updated_at
      from public.platform_fiyat_listesi_usd_arsivi a
      join (select kod, para_birimi, max(arsivlendi) as son
              from public.platform_fiyat_listesi_usd_arsivi group by 1, 2) s
        on s.kod = a.kod and s.para_birimi = a.para_birimi and s.son = a.arsivlendi
    on conflict (kod, para_birimi) do nothing;
  `);
  const geri = await db.query(
    "select para_birimi, aylik_kurus from public.platform_fiyat_listesi where kod = $1 order by para_birimi", [KOD]);
  assert.deepEqual(geri.rows.map((r) => r.para_birimi), ["TRY", "USD"], "USD satırı geri geldi");
  assert.equal(Number(geri.rows.find((r) => r.para_birimi === "USD").aylik_kurus), 11900);
});

test("ARŞİV KİRACIYA KAPALI, anon hiç göremiyor", async () => {
  const db = await veritabani();
  await kur(db);
  await rol(db, "postgres");
  await db.exec(ARSIV);
  await islem(db, async () => {
    await rol(db, "anon");
    await reddedilir(db, "select kod from public.platform_fiyat_listesi_usd_arsivi", [], /permission denied|row-level/i);
  });
});
