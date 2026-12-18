/*
  AYARLAR YÖNETİM MERKEZİ (20261212190724).

  1) Panelim tercihi: her çalışan yalnızca KENDİ satırını görür, yazar ve
     siler ("Varsayılana dön"); başka birinin adına ya da üyesi olmadığı
     bir kuruma satır yazamaz.
  2) Ayar denetim kaydı: tarayıcıdaki oturum (authenticated) kayıt YAZAMAZ,
     DEĞİŞTİREMEZ, SİLEMEZ; yalnızca kendi kurumunun Kurum Sahibi ve
     Yöneticisi okur (başka kurumun yöneticisi ve satış personeli okumaz).
     Kayıt service_role için de değiştirilemez.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const RLS = /row-level security/;
const YETKI_YOK = /permission denied/;
const DEGISMEZ = /değiştirilemez/;

const KURUM = "00000000-0000-4000-8000-000000000a01";
const BASKA = "00000000-0000-4000-8000-000000000a02";
const SAHIP = "00000000-0000-4000-8000-000000000a03";
const YONETICI = "00000000-0000-4000-8000-000000000a04";
const SATISCI = "00000000-0000-4000-8000-000000000a05";
const YABANCI = "00000000-0000-4000-8000-000000000a06";

let db;
before(async () => { db = await veritabani(); });
const satirlar = async (sql, p = []) => (await db.query(sql, p)).rows;

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id,email) values
      ('${SAHIP}','sahip@am.tt'),('${YONETICI}','yonetici@am.tt'),('${SATISCI}','satis@am.tt'),('${YABANCI}','yabanci@bk.tt');
    insert into public.plans (code,name,description) values ('starter','Başlangıç','') on conflict do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${KURUM}','Akademik Merkez','am-ayar-tt','active','starter'),
      ('${BASKA}','Başka Kurum','bk-ayar-tt','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${YONETICI}','admin'),('${KURUM}','${SATISCI}','member'),
      ('${BASKA}','${YABANCI}','admin');
    insert into public.ayar_denetim_kayitlari (organization_id,aktor_user_id,aktor_adi,modul,islem,hedef,onceki,yeni) values
      ('${KURUM}','${SAHIP}','Deniz Yılmaz','kurum','kurumsal_kimlik','Kurumsal kimlik','{"primary_color":"#8e6d33"}','{"primary_color":"#1f6f5c"}'),
      ('${BASKA}','${YABANCI}','Yabancı','yetki','rol_yetkileri','Satış Personeli','{}','{}');
  `);
}

describe("Panelim kullanıcı tercihi", () => {
  test("kendi satırını yazar, okur ve siler; başkasınınkini görmez", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "authenticated", SATISCI);
      await db.query(`insert into public.panel_kullanici_tercihleri (organization_id,user_id,tercihler) values ($1,$2,'{"tema":"dark"}')`, [KURUM, SATISCI]);
      await db.query(`update public.panel_kullanici_tercihleri set tercihler='{"tema":"light"}' where user_id=$1`, [SATISCI]);
      await rol(db, "authenticated", YONETICI);
      await db.query(`insert into public.panel_kullanici_tercihleri (organization_id,user_id,tercihler) values ($1,$2,'{"yogunluk":"siki"}')`, [KURUM, YONETICI]);
      const yoneticiGorur = await satirlar(`select user_id from public.panel_kullanici_tercihleri`);
      assert.deepEqual(yoneticiGorur.map((s) => s.user_id), [YONETICI], "yönetici satış personelinin tercihini görmemeli");
      await rol(db, "authenticated", SATISCI);
      const kendi = await satirlar(`select tercihler from public.panel_kullanici_tercihleri`);
      assert.deepEqual(kendi.map((s) => s.tercihler), [{ tema: "light" }]);
      await db.query(`delete from public.panel_kullanici_tercihleri`);
      await rol(db, "postgres");
      const kalan = await satirlar(`select user_id from public.panel_kullanici_tercihleri order by user_id`);
      assert.deepEqual(kalan.map((s) => s.user_id), [YONETICI], "silme yalnızca kendi satırını götürmeli");
    }));

  test("başkası adına ya da üyesi olmadığı kuruma yazamaz", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "authenticated", SATISCI);
      await reddedilir(db, `insert into public.panel_kullanici_tercihleri (organization_id,user_id,tercihler) values ('${KURUM}','${YONETICI}','{}')`, [], RLS);
      await reddedilir(db, `insert into public.panel_kullanici_tercihleri (organization_id,user_id,tercihler) values ('${BASKA}','${SATISCI}','{}')`, [], RLS);
    }));
});

describe("ayar denetim kaydı", () => {
  test("yalnızca kendi kurumunun sahibi ve yöneticisi okur", () =>
    islem(db, async () => {
      await tohum();
      for (const kisi of [SAHIP, YONETICI]) {
        await rol(db, "authenticated", kisi);
        const r = await satirlar(`select organization_id, islem from public.ayar_denetim_kayitlari`);
        assert.deepEqual(r.map((s) => [s.organization_id, s.islem]), [[KURUM, "kurumsal_kimlik"]]);
      }
      await rol(db, "authenticated", SATISCI);
      assert.equal((await satirlar(`select id from public.ayar_denetim_kayitlari`)).length, 0, "satış personeli okumamalı");
      await rol(db, "authenticated", YABANCI);
      const yabanci = await satirlar(`select organization_id from public.ayar_denetim_kayitlari`);
      assert.deepEqual(yabanci.map((s) => s.organization_id), [BASKA], "başka kurumun yöneticisi bu kurumun kaydını görmemeli");
    }));

  test("tarayıcı oturumu yazamaz, değiştiremez, silemez", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "authenticated", SAHIP);
      await reddedilir(db, `insert into public.ayar_denetim_kayitlari (organization_id,modul,islem) values ('${KURUM}','kurum','uydurma')`, [], YETKI_YOK);
      await reddedilir(db, `update public.ayar_denetim_kayitlari set sonuc='basarisiz'`, [], YETKI_YOK);
      await reddedilir(db, `delete from public.ayar_denetim_kayitlari`, [], YETKI_YOK);
      await rol(db, "postgres");
      assert.equal((await satirlar(`select id from public.ayar_denetim_kayitlari where organization_id=$1`, [KURUM])).length, 1);
    }));

  test("service_role da kaydı değiştiremez; tablo sahibini de tetikleyici durdurur", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "service_role");
      await reddedilir(db, `update public.ayar_denetim_kayitlari set aciklama='değişti'`, [], YETKI_YOK);
      await rol(db, "postgres");
      await reddedilir(db, `update public.ayar_denetim_kayitlari set aciklama='değişti'`, [], DEGISMEZ);
    }));
});
