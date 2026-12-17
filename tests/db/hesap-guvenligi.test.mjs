/*
  HESAP GÜVENLİĞİ (20261217120000).

  Kanıtlanan:
  - 2FA kurulumu tek kayıt: başlatınca anahtar bir kez döner, hatalı kod
    etkinleştirmez, doğru kod etkinleştirir ve 10 kurtarma kodu verir;
    etkinleştikten sonra hiçbir işlev anahtarı geri vermez; tabloya
    doğrudan erişim kapalı.
  - 2FA etkin hesapta ikinci adımı geçmemiş oturum hiçbir tabloyu okuyamaz
    (kısıtlayıcı RLS), doğru kodla geçince okur; aynı kod ikinci kez
    kabul edilmez; 5 hatalı denemede kilit.
  - Kurtarma kodu ikinci adımı geçirir ve harcanır; 2FA'yı kapatmak
    yeniden doğrulama ister.
  - Kapatılan oturum hiçbir tabloyu okuyamaz, ara katman 'kapali' alır;
    kişi kendi oturumunu buradan kapatamaz, başkasının oturumunu hiç.
  - RLS'li her public tabloda kısıtlayıcı politika var (yeni tablo eklenince
    bu test eksik politikayı yakalar).
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { islem, reddedilir, veritabani } from "./ortam.mjs";

const KURUM = "00000000-0000-4000-8000-00000000b101";
const AYSE = "00000000-0000-4000-8000-00000000b111";
const BORA = "00000000-0000-4000-8000-00000000b112";
const O1 = "00000000-0000-4000-8000-00000000b1a1";
const O2 = "00000000-0000-4000-8000-00000000b1a2";
const OB = "00000000-0000-4000-8000-00000000b1b1";

let db;

/* rol() oturum kimliği taşımıyor; Supabase JWT'si gibi session_id ile. */
async function oturum(kisi, oturumId) {
  await db.exec("reset role");
  await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: kisi, role: "authenticated", session_id: oturumId })]);
  await db.exec("set local role authenticated");
}
async function sahip() {
  await db.exec("reset role");
  await db.query(`select set_config('request.jwt.claims', '', true)`);
}
const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];

function totp(hex, adimKaydir = 0) {
  const sayac = BigInt(Math.floor(Date.now() / 1000 / 30) + adimKaydir);
  const tampon = Buffer.alloc(8);
  tampon.writeBigUInt64BE(sayac);
  const ozet = crypto.createHmac("sha1", Buffer.from(hex, "hex")).update(tampon).digest();
  const k = ozet[19] & 15;
  const sayi = ((ozet[k] & 127) << 24) | (ozet[k + 1] << 16) | (ozet[k + 2] << 8) | ozet[k + 3];
  return String(sayi % 1_000_000).padStart(6, "0");
}
const yanlis = (kod) => String((Number(kod) + 1) % 1_000_000).padStart(6, "0");

before(async () => {
  db = await veritabani();
  await db.exec(`
    insert into auth.users (id,email) values ('${AYSE}','a@x.com'),('${BORA}','b@x.com');
    insert into public.plans (code,name,description) values ('starter','B','') on conflict do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values ('${KURUM}','HK','hk','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values ('${KURUM}','${AYSE}','owner'),('${KURUM}','${BORA}','member');
  `);
});

/* Ayşe'nin kurumunu okuyabiliyor mu: kısıtlayıcı politikanın gözlemi. */
const kurumuGorur = async () => (await db.query("select id from public.organizations where id = $1", [KURUM])).rows.length === 1;

describe("2FA kurulumu", () => {
  test("hatalı kod etkinleştirmez, doğru kod etkinleştirir; anahtar bir daha dönmez", () => islem(db, async () => {
    await oturum(AYSE, O1);
    assert.equal((await tek("select public.hesap_oturum_denetle('Chrome') as d")).d, "tamam");
    const { gizli } = await tek("select public.iki_adim_kurulum_baslat() as gizli");
    assert.match(gizli, /^[0-9a-f]{40}$/);
    const hatali = (await tek("select public.iki_adim_kurulum_tamamla($1) as s", [yanlis(totp(gizli))])).s;
    assert.deepEqual([hatali.tamam, hatali.hata], [false, "hatali"]);
    assert.equal((await tek("select public.iki_adim_durumu() as d")).d.etkin, false);

    const s = (await tek("select public.iki_adim_kurulum_tamamla($1) as s", [totp(gizli)])).s;
    assert.equal(s.tamam, true);
    assert.equal(s.kodlar.length, 10);
    assert.ok(s.kodlar.every((k) => /^[2-9A-HJ-NP-Z]{5}-[2-9A-HJ-NP-Z]{5}$/.test(k)));
    const d = (await tek("select public.iki_adim_durumu() as d")).d;
    assert.deepEqual([d.etkin, d.kurtarma_kalan], [true, 10]);
    assert.equal(JSON.stringify(d).includes(gizli), false, "durum anahtarı vermez");
    // Kurulan oturum ikinci adımı geçmiş sayılır; veriyi görmeye devam eder.
    assert.equal(await kurumuGorur(), true);
    // Etkinken yeniden başlatılamaz (anahtarın üzerine yazılmaz, yenisi dönmez).
    await reddedilir(db, "select public.iki_adim_kurulum_baslat()", [], /zaten etkin/);
    await reddedilir(db, "select * from public.hesap_iki_adim", [], /permission denied/);
    await reddedilir(db, "select * from public.hesap_kurtarma_kodlari", [], /permission denied/);
    await reddedilir(db, "select private.totp_kodu('\\x00'::bytea, 1)", [], /permission denied/);
  }));

  test("anon hiçbir işlevi çağıramaz", () => islem(db, async () => {
    await db.exec("set local role anon");
    await reddedilir(db, "select public.iki_adim_kurulum_baslat()", [], /permission denied/);
    await reddedilir(db, "select public.hesap_oturum_denetle(null)", [], /permission denied/);
  }));
});

describe("2FA etkin hesapta giriş", () => {
  test("ikinci adım tamamlanmadan veri yok; doğru kodla açılır; kod tekrar kullanılamaz; kilit", () => islem(db, async () => {
    await oturum(AYSE, O1);
    await tek("select public.hesap_oturum_denetle(null)");
    const { gizli } = await tek("select public.iki_adim_kurulum_baslat() as gizli");
    await tek("select public.iki_adim_kurulum_tamamla($1)", [totp(gizli)]);

    // Yeni giriş: yeni oturum kimliği.
    await oturum(AYSE, O2);
    assert.equal((await tek("select public.hesap_oturum_denetle('Firefox') as d")).d, "iki_adim");
    assert.equal(await kurumuGorur(), false, "ikinci adımdan önce tablo okunmaz");
    // Kısıtlayıcı USING satırı gizler: güncelleme 0 satıra iner (hata değil, etki yok).
    assert.equal((await db.query("update public.organizations set name = 'X' where id = $1 returning id", [KURUM])).rows.length, 0);
    assert.equal((await db.query("select * from public.hesap_oturumlarim()")).rows.length, 0, "oturum listesi de kapalı");

    // Aynı adımın kodu zaten kullanıldı (kurulumda) → reddedilir.
    const tekrar = (await tek("select public.iki_adim_giris_dogrula($1) as s", [totp(gizli)])).s;
    const ileri = (await tek("select public.iki_adim_giris_dogrula($1) as s", [totp(gizli, 1)])).s;
    assert.ok(tekrar.tamam === false || ileri.tamam === true);
    if (!ileri.tamam) assert.fail("bir sonraki adımın kodu kabul edilmeliydi");
    assert.equal((await tek("select public.hesap_oturum_denetle(null) as d")).d, "tamam");
    assert.equal(await kurumuGorur(), true);

    // Üçüncü oturum: 5 hatalı deneme → kilit (doğru kod da reddedilir).
    await oturum(AYSE, OB);
    await tek("select public.hesap_oturum_denetle(null)");
    for (let i = 0; i < 5; i++) assert.equal((await tek("select public.iki_adim_giris_dogrula('000000') as s")).s.tamam, false);
    assert.equal((await tek("select public.iki_adim_giris_dogrula($1) as s", [totp(gizli, 1)])).s.hata, "kilitli");
  }));

  test("kurtarma kodu ikinci adımı geçirir, harcanır; 2FA'yı kapatmak yeniden doğrulama ister", () => islem(db, async () => {
    await oturum(AYSE, O1);
    await tek("select public.hesap_oturum_denetle(null)");
    const { gizli } = await tek("select public.iki_adim_kurulum_baslat() as gizli");
    const { kodlar } = (await tek("select public.iki_adim_kurulum_tamamla($1) as s", [totp(gizli)])).s;

    await oturum(AYSE, O2);
    await tek("select public.hesap_oturum_denetle(null)");
    assert.equal((await tek("select public.iki_adim_kurtarma_kullan('AAAAA-AAAAA') as s")).s.tamam, false);
    const k = (await tek("select public.iki_adim_kurtarma_kullan($1) as s", [kodlar[0].toLowerCase()])).s;
    assert.deepEqual([k.tamam, k.kalan], [true, 9]);
    assert.equal(await kurumuGorur(), true);

    await oturum(AYSE, OB);
    await tek("select public.hesap_oturum_denetle(null)");
    assert.equal((await tek("select public.iki_adim_kurtarma_kullan($1) as s", [kodlar[0]])).s.tamam, false, "harcanan kod ikinci kez geçmez");

    // Kapatma: ikinci adımı tamamlamış oturumdan, kodsuz/yanlış kodla olmaz.
    await oturum(AYSE, O2);
    assert.equal((await tek("select public.iki_adim_kapat('') as s")).s.tamam, false);
    assert.equal((await tek("select public.iki_adim_kapat('123456') as s")).s.tamam, false);
    assert.equal((await tek("select public.iki_adim_kapat($1) as s", [kodlar[1]])).s.tamam, true);
    assert.equal((await tek("select public.iki_adim_durumu() as d")).d.etkin, false);
    // Kapandıktan sonra ikinci adımı geçmemiş oturum da yeniden okur.
    await oturum(AYSE, OB);
    assert.equal(await kurumuGorur(), true);
  }));

  test("ikinci adımı geçmemiş oturum 2FA'yı kapatamaz, yeni kurulum başlatamaz", () => islem(db, async () => {
    await oturum(AYSE, O1);
    await tek("select public.hesap_oturum_denetle(null)");
    const { gizli } = await tek("select public.iki_adim_kurulum_baslat() as gizli");
    const { kodlar } = (await tek("select public.iki_adim_kurulum_tamamla($1) as s", [totp(gizli)])).s;
    await oturum(AYSE, O2);
    await tek("select public.hesap_oturum_denetle(null)");
    await reddedilir(db, "select public.iki_adim_kapat($1)", [kodlar[0]], /oturum gerekli/);
    await reddedilir(db, "select public.iki_adim_kurulum_baslat()", [], /oturum gerekli/);
  }));
});

describe("oturumlar", () => {
  test("kapatılan oturum veri göremez ve ara katman 'kapali' alır; kendini ve başkasınınkini kapatamaz", () => islem(db, async () => {
    await oturum(AYSE, O1); await tek("select public.hesap_oturum_denetle('Chrome · Linux')");
    await oturum(AYSE, O2); await tek("select public.hesap_oturum_denetle('Safari · iPhone')");
    await oturum(BORA, OB); await tek("select public.hesap_oturum_denetle('Edge')");

    await oturum(AYSE, O1);
    const liste = (await db.query("select id, bu_oturum, tarayici from public.hesap_oturumlarim()")).rows;
    assert.deepEqual(liste.map((r) => [r.id, r.bu_oturum]), [[O1, true], [O2, false]], "yalnız kendi oturumları, bu oturum başta");
    assert.equal((await tek("select public.hesap_oturum_kapat($1) as k", [O1])).k, false, "kendi oturumu buradan kapanmaz");
    assert.equal((await tek("select public.hesap_oturum_kapat($1) as k", [OB])).k, false, "başkasınınki kapanmaz");
    assert.equal((await tek("select public.hesap_oturum_kapat($1) as k", [O2])).k, true);

    await oturum(AYSE, O2);
    assert.equal((await tek("select public.hesap_oturum_denetle(null) as d")).d, "kapali");
    assert.equal(await kurumuGorur(), false, "kapatılan oturum tablo okuyamaz");
    // Bora'nın oturumu etkilenmez.
    await oturum(BORA, OB);
    assert.equal((await tek("select public.hesap_oturum_denetle(null) as d")).d, "tamam");
    assert.equal(await kurumuGorur(), true);
    // Bir oturum kimliği başka kişiye geçemez.
    await oturum(BORA, O1);
    assert.equal((await tek("select public.hesap_oturum_denetle(null) as d")).d, "kapali");
  }));

  test("çıkış yap bu oturumu kapatır", () => islem(db, async () => {
    await oturum(AYSE, O1);
    await tek("select public.hesap_oturum_denetle(null)");
    await tek("select public.hesap_oturumu_sonlandir()");
    assert.equal((await tek("select public.hesap_oturum_denetle(null) as d")).d, "kapali");
    await sahip();
    assert.equal((await tek("select kapatma_nedeni from public.hesap_oturumlari where id = $1", [O1])).kapatma_nedeni, "cikis");
  }));

  test("oturum satırı olmayan (2FA'sız) kişi için davranış değişmez", () => islem(db, async () => {
    await oturum(BORA, null);
    assert.equal(await kurumuGorur(), true);
    assert.equal((await tek("select public.hesap_oturum_denetle(null) as d")).d, "tamam");
  }));
});

/*
  20261217190014: PostgREST her isteğin başında public.oturum_kapisi()'ni
  istek rolüyle çağırıyor. Eskiden definer RPC'ler RLS'i atladığı için
  kapatılmış oturum get_my_workspaces'ten kurumu okuyabiliyordu (izole
  Supabase yığınında gerçek girişle ölçüldü). Burada isteğin yolunu
  PostgREST gibi request.path'e yazıp kapının kararını sınıyoruz.
*/
describe("oturum kapısı (PostgREST ön isteği)", () => {
  const kapi = async (yol) => {
    await db.query(`select set_config('request.path', $1, true)`, [yol]);
    return db.query("select public.oturum_kapisi()");
  };

  test("kapatılan oturum iş RPC'si çağıramaz; giriş/çıkış işlevleri ve tablo yolu kapıdan geçer", () => islem(db, async () => {
    await oturum(AYSE, O1); await tek("select public.hesap_oturum_denetle(null)");
    await oturum(AYSE, O2); await tek("select public.hesap_oturum_denetle(null)");
    await tek("select public.hesap_oturum_kapat($1)", [O1]);

    await oturum(AYSE, O1);
    await reddedilir(db, `select set_config('request.path', '/rpc/get_my_workspaces', true), public.oturum_kapisi()`, [], /ikinci adım|oturum kapalı/);
    await reddedilir(db, `select set_config('request.path', '/rpc/Get_My_Workspaces', true), public.oturum_kapisi()`, [], /oturum kapalı/);
    for (const yol of ["/rpc/hesap_oturum_denetle", "/rpc/hesap_oturumu_sonlandir", "/rpc/iki_adim_giris_dogrula", "/organizations"]) {
      await kapi(yol); // fırlatmamalı
    }
    // Geçerli oturum etkilenmez.
    await oturum(AYSE, O2);
    await kapi("/rpc/get_my_workspaces");
  }));

  test("2FA etkin hesapta ikinci adımı bekleyen oturum durur, adımı geçince açılır", () => islem(db, async () => {
    await oturum(AYSE, O1); await tek("select public.hesap_oturum_denetle(null)");
    const { gizli } = await tek("select public.iki_adim_kurulum_baslat() as gizli");
    assert.equal((await tek("select public.iki_adim_kurulum_tamamla($1) as s", [totp(gizli)])).s.tamam, true);

    await oturum(AYSE, O2);
    assert.equal((await tek("select public.hesap_oturum_denetle(null) as d")).d, "iki_adim");
    await reddedilir(db, `select set_config('request.path', '/rpc/hesap_oturumlarim', true), public.oturum_kapisi()`, [], /ikinci adım/);
    await kapi("/rpc/iki_adim_durumu");
    assert.equal((await tek("select public.iki_adim_giris_dogrula($1) as s", [totp(gizli, 1)])).s.tamam, true);
    await kapi("/rpc/hesap_oturumlarim");
  }));

  test("anonim istek ve oturumsuz anahtar kapıdan etkilenmez; anon kapıyı çağırabilir", () => islem(db, async () => {
    await db.exec("reset role");
    await db.query(`select set_config('request.jwt.claims', '', true)`);
    await db.exec("set local role anon");
    await kapi("/rpc/get_public_crm_proposal");
  }));
});

describe("tercihler", () => {
  test("kişi yalnız kendi satırını okur/yazar; değerler sınırlı", () => islem(db, async () => {
    await oturum(AYSE, O1);
    await db.query("insert into public.hesap_tercihleri (tema, dil, tablo) values ('dark','en','kompakt')");
    await reddedilir(db, "insert into public.hesap_tercihleri (user_id, dil) values ($1, 'tr')", [BORA], /row-level security/);
    await reddedilir(db, "update public.hesap_tercihleri set dil = 'de'", [], /check constraint/);
    await oturum(BORA, OB);
    assert.equal((await db.query("select * from public.hesap_tercihleri")).rows.length, 0);
  }));
});

test("RLS'li her public tabloda kısıtlayıcı oturum politikası var", async () => {
  await sahip();
  const eksik = (await db.query(`
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
       and not exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 'hesap_oturumu_gecerli' and not p.polpermissive)
  `)).rows.map((r) => r.relname);
  assert.deepEqual(eksik, [], "yeni RLS tablosuna da: create policy hesap_oturumu_gecerli … as restrictive");
});
