/*
  GİRİŞ EKRANI: ÖZEL ALAN ADI → KURUM → MARKA (30.11.2026).

  Müşteri kimlik ekranları (app/login/kurum-kimlik-yerlesimi.tsx) kurum
  markasını lib/login-branding.ts → getLoginBrand üzerinden alıyor ve bu
  iki RPC'ye dayanıyor. Giriş ekranı OTURUMSUZ açıldığı için ikisi de anon
  rolüyle çağrılıyor. Gizlilik bağlantısının kararı da buna bağlı: marka
  dönüyorsa "özel alan" sayılıyor ve ArvoOS'un gizlilik bağlantısı
  gizleniyor (lib/konsol-giris/kurum-gizlilik.ts).

  Sınananlar:
  1. Doğrulanmış alan adı kurumu verir; büyük/küçük harf ve kenar boşluğu
     fark etmez (tarayıcının Host başlığı küçük harf, kayıt elle yazılmış
     olabilir).
  2. Doğrulanmamış (pending/failed) ya da bilinmeyen alan adı kurum
     VERMEZ: aksi hâlde DNS'i henüz doğrulanmamış bir alan, başka birinin
     kurum markasıyla giriş ekranı açabilirdi.
  3. Marka RPC'si anon'a açık ve görünen adı (display_name) önceliyor.
  4. Marka RPC'si website_url DÖNDÜRMÜYOR: getLoginBrand o alanı okuyor
     ama hep null alıyor. Bu teslimde değiştirilmedi; değişirse bu test
     haber verir (kurum sitesi bağlantısı o gün görünür olur).

  Bu bir canlı şema testidir; gerçek oturum akışı (GoTrue) burada yok.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, rol, veritabani } from "./ortam.mjs";

const AM = "00000000-0000-4000-8000-00000000f701";
const BEKLEYEN = "00000000-0000-4000-8000-00000000f702";
const DUSEN = "00000000-0000-4000-8000-00000000f703";

let db;
before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  await db.exec(`
    insert into public.plans (code,name,description) values ('starter','B','');
    insert into public.organizations (id,name,display_name,slug,status,plan_code,custom_domain,custom_domain_status,logo_url,primary_color,website_url) values
      ('${AM}','akademik merkez ltd','AkademikMerkez','am','active','starter','Panel.AkademikMerkez.com.tr','verified','https://cdn.example.com/am.png','#0B2A5B','https://akademikmerkez.com.tr'),
      ('${BEKLEYEN}','Bekleyen','Bekleyen','bk','active','starter','panel.bekleyen.com','pending',null,'#F2C230',null),
      ('${DUSEN}','Düşen','Düşen','ds','active','starter','panel.dusen.com','failed',null,'#123456',null);
  `);
});

const coz = (alan) => db.query(`select public.resolve_organization_by_domain($1) as id`, [alan]).then((r) => r.rows[0].id);

describe("alan adı çözümlemesi (anon)", () => {
  test("doğrulanmış alan kurumu verir; harf ve boşluk fark etmez", async () => islem(db, async () => {
    await rol(db, "anon");
    assert.equal(await coz("panel.akademikmerkez.com.tr"), AM);
    assert.equal(await coz("PANEL.AKADEMIKMERKEZ.COM.TR"), AM);
    assert.equal(await coz("  panel.akademikmerkez.com.tr "), AM);
  }));

  test("doğrulanmamış ya da bilinmeyen alan kurum vermez", async () => islem(db, async () => {
    await rol(db, "anon");
    assert.equal(await coz("panel.bekleyen.com"), null);
    assert.equal(await coz("panel.dusen.com"), null);
    assert.equal(await coz("app.arvo-os.com"), null);
    assert.equal(await coz("akademikmerkez.com.tr"), null);
  }));
});

describe("marka (anon)", () => {
  test("görünen ad, logo ve renk dönüyor", async () => islem(db, async () => {
    await rol(db, "anon");
    const { rows } = await db.query(`select * from public.get_public_organization_branding_by_id($1)`, [AM]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].name, "AkademikMerkez");
    assert.equal(rows[0].logo_url, "https://cdn.example.com/am.png");
    assert.equal(rows[0].primary_color, "#0B2A5B");
  }));

  test("website_url dönmüyor (getLoginBrand onu hep null alıyor)", async () => islem(db, async () => {
    await rol(db, "anon");
    const { rows } = await db.query(`select * from public.get_public_organization_branding_by_id($1)`, [AM]);
    assert.equal("website_url" in rows[0], false);
  }));
});
