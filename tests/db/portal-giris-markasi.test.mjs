/*
  TAKİP PORTALI GİRİŞİNİN MARKASI (20261215071440).

  get_public_portal_branding markayı kurumun ÖZEL ALAN ADI durumundan
  veriyor: alan adı tanımlı ve doğrulanmışsa ozel_alan_adi = true; alan
  adı yoksa, bekliyorsa ya da düşmüşse false. Eskiden /durum/<kurum>
  adresindeki kurum adı tek başına markayı açıyordu. İşlev anon'a açık
  (giriş ekranı oturumsuz) ama alan adının kendisini ve DNS kayıtlarını
  döndürmüyor.

  Meşru yol: kurum sahibi koyu zemin için açık renk logoyu
  (logo_acik_url) kaydeder — kurum sahibi sınırının izin listesine
  eklenmeseydi kayıt 42501 ile düşerdi.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, rol, veritabani } from "./ortam.mjs";

const DOGRULU = "00000000-0000-4000-8000-000000000c01";
const BEKLEYEN = "00000000-0000-4000-8000-000000000c02";
const ALANSIZ = "00000000-0000-4000-8000-000000000c03";
const DUSEN = "00000000-0000-4000-8000-000000000c04";
const SAHIP = "00000000-0000-4000-8000-000000000c11";

let db;
before(async () => { db = await veritabani(); });

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id,email) values ('${SAHIP}','s@pm.tt');
    insert into public.plans (code,name,description) values ('enterprise','Özel kurum','') on conflict do nothing;
    insert into public.organizations (id,name,slug,status,plan_code,custom_domain,custom_domain_status,logo_url) values
      ('${DOGRULU}','Doğrulu Kurum','pm-dogrulu','active','enterprise','takip.dogrulu.tt','verified','https://ornek.tt/logo.png'),
      ('${BEKLEYEN}','Bekleyen Kurum','pm-bekleyen','active','enterprise','takip.bekleyen.tt','pending','https://ornek.tt/logo.png'),
      ('${ALANSIZ}','Alansız Kurum','pm-alansiz','active','enterprise',null,null,null),
      ('${DUSEN}','Düşen Kurum','pm-dusen','active','enterprise','takip.dusen.tt','failed',null);
    insert into public.organization_memberships (organization_id,user_id,role) values ('${DOGRULU}','${SAHIP}','owner');
  `);
}

const marka = async (arg) => {
  const r = await db.query(
    arg.slug ? `select * from public.get_public_portal_branding(p_slug => $1)` : `select * from public.get_public_portal_branding(p_org_id => $1)`,
    [arg.slug ?? arg.id],
  );
  return r.rows[0];
};

describe("takip portalı giriş markası", () => {
  test("yalnızca doğrulanmış alan adı markayı açar; kurum adresi tek başına açmaz (anon)", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "anon");
      assert.equal((await marka({ slug: "pm-dogrulu" })).ozel_alan_adi, true);
      assert.equal((await marka({ slug: "PM-Dogrulu " })).ozel_alan_adi, true, "slug büyük/küçük harf ve boşluktan bağımsız");
      assert.equal((await marka({ id: DOGRULU })).ozel_alan_adi, true, "kurum kimliğiyle de aynı karar (/is-durumu)");
      assert.equal((await marka({ slug: "pm-bekleyen" })).ozel_alan_adi, false, "bekleyen alan adı");
      assert.equal((await marka({ slug: "pm-alansiz" })).ozel_alan_adi, false, "alan adı yok");
      assert.equal((await marka({ slug: "pm-dusen" })).ozel_alan_adi, false, "doğrulaması düşmüş alan adı");
      assert.equal(await marka({ slug: "yok-boyle" }), undefined);
      const satir = await marka({ slug: "pm-dogrulu" });
      assert.deepEqual(Object.keys(satir).sort(), ["logo_acik_url", "logo_url", "name", "ozel_alan_adi", "slug"], "alan adı ve DNS kayıtları dönmez");
    }));

  test("kurum sahibi açık renk logoyu kaydeder (meşru yol)", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "authenticated", SAHIP);
      const r = await db.query(`update public.organizations set logo_acik_url='https://ornek.tt/logo-beyaz.png', updated_at=now() where id=$1 returning id`, [DOGRULU]);
      assert.equal(r.rows.length, 1);
      await rol(db, "anon");
      assert.equal((await marka({ id: DOGRULU })).logo_acik_url, "https://ornek.tt/logo-beyaz.png");
    }));
});
