import assert from "node:assert/strict";
import test from "node:test";
import { MASKE, alanAdi, farkCikar, maskele, rolAdi } from "@/lib/ayar-denetimi";

test("denetim: yalnızca değişen alanlar kayda girer", () => {
  assert.deepEqual(farkCikar({ primary_color: "#8e6d33", contact_email: "a@b.tt" }, { primary_color: "#1f6f5c", contact_email: "a@b.tt" }), { onceki: { primary_color: "#8e6d33" }, yeni: { primary_color: "#1f6f5c" } });
  assert.equal(farkCikar({ a: 1 }, { a: 1 }), null);
  // Renk kutusu küçük harf gönderiyor; aynı renk fark sayılmamalı.
  assert.equal(farkCikar({ primary_color: "#0B2A5B" }, { primary_color: "#0b2a5b" }), null);
  assert.deepEqual(farkCikar({ primary_color: "#0B2A5B" }, { primary_color: "#0b2a5c" }), { onceki: { primary_color: "#0B2A5B" }, yeni: { primary_color: "#0b2a5c" } });
  // Renk olmayan metinde harf büyüklüğü hâlâ farktır.
  assert.notEqual(farkCikar({ legal_name: "Arvo" }, { legal_name: "ARVO" }), null);
  assert.deepEqual(farkCikar({ a: 1, gizli: "x" }, { a: 2, gizli: "y" }, ["a"]), { onceki: { a: 1 }, yeni: { a: 2 } });
});

test("denetim: IBAN ve vergi no son dört haneyle, anahtar ve jetonlar hiç yazılmaz", () => {
  assert.equal(maskele("iban", "TR12 0006 4000 0011 2345 6789 01"), `${MASKE} 8901`);
  assert.equal(maskele("tax_number", "1234567890"), `${MASKE} 7890`);
  assert.equal(maskele("access_token", "abc"), MASKE);
  assert.equal(maskele("paytr_merchant_key", "abc"), MASKE);
  assert.equal(maskele("legal_name", "Akademik"), "Akademik");
  // Son dört hanesi aynı kalan değişiklik de kayda girer (karar ham değerle).
  const f = farkCikar({ iban: "TR000000000000000000001234" }, { iban: "TR990000000000000000001234" });
  assert.deepEqual(f, { onceki: { iban: `${MASKE} 1234` }, yeni: { iban: `${MASKE} 1234` } });
});

test("alanAdi: yetki anlıklarının anahtarları okunur etiket olur", () => {
  assert.equal(alanAdi("logo_url"), "Logo");
  assert.equal(alanAdi("member.crm"), "Satış Personeli · CRM");
  assert.equal(alanAdi("modul.crm"), "Modül · CRM");
  assert.match(alanAdi("yetki.settings.denetim.gor"), /^Yetki · Denetim kayıtları$/);
  assert.equal(alanAdi("bilinmeyen_alan"), "bilinmeyen alan");
});

test("rolAdi: personel kaydı olmayan üyenin denetimdeki adı", () => {
  assert.equal(rolAdi("admin"), "Yönetici");
  assert.equal(rolAdi("owner"), "Kurum Sahibi");
  assert.equal(rolAdi("yok"), null);
  assert.equal(rolAdi(null), null);
});
