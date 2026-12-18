/*
  TCMB KUR ÖNBELLEĞİ (17.12.2026, 20261217175757).

  Gün bazında bülten önbelleği herkese açık referans verisi: oturum açmış
  herkes okur, YALNIZCA sunucu (service_role) yazar — istemciden
  yazılabilseydi bir kullanıcı bütün kurumların TL/USD karşılığını
  değiştirebilirdi. "Bülten var" satırı USD kurunu taşımak, "bülten yok"
  satırı kur taşımamak zorunda (yarım satır karşılığı sessizce bozar).
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KULLANICI = "00000000-0000-4000-8000-00000000c0b1";
let db;
before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values ('${KULLANICI}','k@kur.test');
    insert into public.tcmb_kur_gunleri (gun, yayimlandi, kurlar) values
      ('2026-12-12', true, '{"USD": 42.61, "EUR": 50.02}'), ('2026-12-13', false, null);
  `);
});

describe("tcmb_kur_gunleri", () => {
  test("oturum açmış kullanıcı okur, yazamaz", async () => {
    await islem(db, async () => {
      await rol(db, "authenticated", KULLANICI);
      const { rows } = await db.query("select gun::text, yayimlandi, (kurlar->>'USD')::numeric usd from public.tcmb_kur_gunleri order by gun");
      assert.deepEqual(rows.map((r) => [r.gun, r.yayimlandi, r.usd === null ? null : Number(r.usd)]), [["2026-12-12", true, 42.61], ["2026-12-13", false, null]]);
      await reddedilir(db, "insert into public.tcmb_kur_gunleri (gun, yayimlandi, kurlar) values ('2026-12-14', true, '{\"USD\": 1}')", [], /permission denied/);
      await reddedilir(db, "update public.tcmb_kur_gunleri set kurlar = '{\"USD\": 1}' where gun = '2026-12-12'", [], /permission denied/);
    });
  });
  test("anon okuyamaz", async () => {
    await islem(db, async () => {
      await rol(db, "anon");
      await reddedilir(db, "select 1 from public.tcmb_kur_gunleri", [], /permission denied/);
    });
  });
  test("service_role yazar; yarım satır reddedilir", async () => {
    await islem(db, async () => {
      await rol(db, "service_role");
      await db.query("insert into public.tcmb_kur_gunleri (gun, yayimlandi, kurlar) values ('2026-12-15', true, '{\"USD\": 42.7}') on conflict (gun) do update set kurlar = excluded.kurlar");
      await reddedilir(db, "insert into public.tcmb_kur_gunleri (gun, yayimlandi, kurlar) values ('2026-12-16', true, null)", [], /tcmb_kur_gunleri_kurlar_yayimlanan/);
      await reddedilir(db, "insert into public.tcmb_kur_gunleri (gun, yayimlandi, kurlar) values ('2026-12-16', true, '{\"EUR\": 50}')", [], /tcmb_kur_gunleri_kurlar_yayimlanan/);
      await reddedilir(db, "insert into public.tcmb_kur_gunleri (gun, yayimlandi, kurlar) values ('2026-12-20', false, '{\"USD\": 1}')", [], /tcmb_kur_gunleri_kurlar_yayimlanan/);
    });
  });
});
