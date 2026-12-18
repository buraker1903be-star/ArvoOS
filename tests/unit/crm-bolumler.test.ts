import { test } from "node:test";
import assert from "node:assert/strict";
import { bolumGirdisi, bolumHatasi } from "../../lib/crm-bolumler/ortak";
import { TALEP_BOLUMLERI, talepBolumuMu } from "../../lib/crm-bolumler/talep";

/*
  Detay bölüm düzenlemesi (lib/crm-bolumler/): sunucu bölümün izinli
  alanları dışındaki her alanı REDDEDİYOR; çerçeve alanları (kayit_id,
  bolum) ve React'in eylem alanları ($ACTION_…) bölüm alanı sayılmıyor.
*/
test("izinli alanlar geçiyor, çerçeve alanları sayılmıyor", () => {
  const g = bolumGirdisi(TALEP_BOLUMLERI.kapsam, [["kayit_id", "x"], ["bolum", "kapsam"], ["$ACTION_ID_abc", ""], ["scope", "Analiz"]]);
  assert.deepEqual([...g.alanlar], [["scope", "Analiz"]]);
  assert.deepEqual(g.reddedilen, []);
});

test("bölüm dışı alan reddediliyor (kapsam çekmecesinden temsilci ya da başlık yazılamaz)", () => {
  const g = bolumGirdisi(TALEP_BOLUMLERI.kapsam, [["scope", "a"], ["assigned_employee_id", "b"], ["title", "c"], ["title", "d"]]);
  assert.deepEqual(g.reddedilen, ["assigned_employee_id", "title"]);
  assert.match(bolumHatasi(TALEP_BOLUMLERI.kapsam.baslik, g.reddedilen), /değiştirilemeyen alan.*assigned_employee_id, title/);
});

test("talep bölümleri: iletişim, not ve temsilci hiçbir bölümde yok", () => {
  const hepsi = Object.values(TALEP_BOLUMLERI).flatMap((b) => [...b.alanlar]);
  for (const yasak of ["customer_name", "contact_email", "contact_phone", "notes", "assigned_employee_id", "owner_user_id", "stage", "request_details", "current_details"]) {
    assert.ok(!hepsi.includes(yasak), `${yasak} bir bölümde olmamalı`);
  }
  assert.deepEqual([...TALEP_BOLUMLERI.kunye.alanlar], ["university", "department", "academic_level", "language"]);
  assert.ok(talepBolumuMu("bilgiler") && !talepBolumuMu("toString") && !talepBolumuMu("tutar"));
});

test("dosya alanı kabul edilmiyor", () => {
  const dosya = new Blob(["x"]) as unknown as FormDataEntryValue;
  assert.deepEqual(bolumGirdisi(TALEP_BOLUMLERI.kapsam, [["scope", dosya]]).reddedilen, ["scope"]);
});
