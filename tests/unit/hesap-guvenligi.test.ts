import assert from "node:assert/strict";
import test from "node:test";
import { base32Coz, base32Kodla, gizliGrupla, hexBayt, kodSadelestir, otpauthAdresi, tarayiciAdi, totpKodu } from "@/lib/hesap-guvenligi/totp";
import { guvenliDevam, oturumKapisi, oturumSorulurMu } from "@/lib/hesap-guvenligi/oturum-kapisi";

test("TOTP: RFC 6238 SHA1 test vektörleri (8 hanenin son 6'sı)", () => {
  const anahtar = new TextEncoder().encode("12345678901234567890");
  // RFC 6238 Ek B: 59 sn → 94287082, 1111111109 → 07081804, 1234567890 → 89005924
  assert.equal(totpKodu(anahtar, 59_000), "287082");
  assert.equal(totpKodu(anahtar, 1_111_111_109_000), "081804");
  assert.equal(totpKodu(anahtar, 1_234_567_890_000), "005924");
});

test("base32: RFC 4648 örnekleri, gidiş-dönüş, hex", () => {
  const enc = (s: string) => base32Kodla(new TextEncoder().encode(s));
  assert.equal(enc("foobar"), "MZXW6YTBOI");
  assert.equal(enc("f"), "MY");
  const b = hexBayt("00ff10a0b1c2d3e4f5061728394a5b6c7d8e9fa0")!;
  assert.deepEqual([...base32Coz(base32Kodla(b))], [...b]);
  assert.equal(base32Kodla(b).length, 32, "20 bayt → 32 karakter");
  assert.equal(hexBayt("xyz"), null);
  assert.equal(gizliGrupla("ABCDEFGHIJ"), "ABCD EFGH IJ");
  assert.deepEqual([...base32Coz("mzxw 6ytb-oi")], [...new TextEncoder().encode("foobar")]);
});

test("otpauth adresi: etiket ve yayıncı kodlanır, anahtar parametrede", () => {
  const a = otpauthAdresi({ gizli: "MZXW6YTBOI", hesap: "deniz@ornek.com" });
  assert.equal(a, "otpauth://totp/ArvoOS%3Adeniz%40ornek.com?secret=MZXW6YTBOI&issuer=ArvoOS&algorithm=SHA1&digits=6&period=30");
});

test("kod sadeleştirme: 6 rakam uygulama kodu, gerisi kurtarma kodu", () => {
  assert.deepEqual(kodSadelestir(" 123 456 "), { tur: "uygulama", kod: "123456" });
  assert.deepEqual(kodSadelestir("abcde-23456"), { tur: "kurtarma", kod: "ABCDE23456" });
  assert.deepEqual(kodSadelestir(""), { tur: "bos", kod: "" });
});

test("tarayıcı adı", () => {
  assert.equal(tarayiciAdi("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"), "Safari · macOS");
  assert.equal(tarayiciAdi("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"), "Chrome · Linux");
  assert.equal(tarayiciAdi("Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537 Edg/120"), "Edge · Windows");
  assert.equal(tarayiciAdi(null), "Bilinmeyen tarayıcı");
});

test("oturum kapısı: hangi isteklerde sorulur", () => {
  const s = (yol: string, sunucuIslemi = false) => oturumSorulurMu({ yol, sunucuIslemi });
  assert.equal(s("/panel"), true);
  assert.equal(s("/panel/crm"), true);
  assert.equal(s("/api/varlik"), true);
  assert.equal(s("/login/iki-adim"), true);
  assert.equal(s("/"), false);
  assert.equal(s("/teklif/abc"), false);
  assert.equal(s("/panelx"), false);
  assert.equal(s("/login", true), true, "sunucu işlemi her yerde");
});

test("oturum kapısı: kapatılan oturum sayfada girişe (çerez silinir), API'de ve işlemde 401", () => {
  assert.deepEqual(oturumKapisi({ yol: "/panel/crm", sunucuIslemi: false }, "kapali"), { tur: "yonlendir", adres: "/login?oturum=kapatildi", cikis: true });
  assert.deepEqual(oturumKapisi({ yol: "/api/varlik", sunucuIslemi: false }, "kapali"), { tur: "reddet", durum: 401, govde: { hata: "oturum_kapatildi" } });
  assert.deepEqual(oturumKapisi({ yol: "/panel/crm", sunucuIslemi: true }, "kapali"), { tur: "reddet", durum: 401, govde: { hata: "oturum_kapatildi" } });
});

test("oturum kapısı: ikinci adım bekleyen yalnız ikinci adım ekranına geçer", () => {
  assert.deepEqual(oturumKapisi({ yol: "/panel/crm", sorgu: "?durum=acik", sunucuIslemi: false }, "iki_adim"),
    { tur: "yonlendir", adres: "/login/iki-adim?devam=%2Fpanel%2Fcrm%3Fdurum%3Dacik", cikis: false });
  assert.deepEqual(oturumKapisi({ yol: "/panel", sunucuIslemi: false }, "iki_adim"), { tur: "yonlendir", adres: "/login/iki-adim", cikis: false });
  assert.deepEqual(oturumKapisi({ yol: "/api/documents/x", sunucuIslemi: false }, "iki_adim"), { tur: "reddet", durum: 401, govde: { hata: "iki_adim_gerekli" } });
  assert.deepEqual(oturumKapisi({ yol: "/panel/settings", sunucuIslemi: true }, "iki_adim"), { tur: "reddet", durum: 401, govde: { hata: "iki_adim_gerekli" } });
  assert.deepEqual(oturumKapisi({ yol: "/login/iki-adim", sunucuIslemi: false }, "iki_adim"), { tur: "gec" });
  assert.deepEqual(oturumKapisi({ yol: "/login/iki-adim", sunucuIslemi: true }, "iki_adim"), { tur: "gec" }, "kodu gönderen işlem geçer");
});

test("oturum kapısı: tamamlanan oturum ikinci adım ekranından panele; diğerleri geçer", () => {
  assert.deepEqual(oturumKapisi({ yol: "/login/iki-adim", sunucuIslemi: false }, "tamam"), { tur: "yonlendir", adres: "/panel", cikis: false });
  assert.deepEqual(oturumKapisi({ yol: "/panel/crm", sunucuIslemi: false }, "tamam"), { tur: "gec" });
  assert.deepEqual(oturumKapisi({ yol: "/panel/crm", sunucuIslemi: false }, "oturumsuz"), { tur: "gec" });
});

test("dönüş adresi yalnız panel içi", () => {
  assert.equal(guvenliDevam("/panel/crm?x=1"), "/panel/crm?x=1");
  assert.equal(guvenliDevam("https://kotu.example"), "/panel");
  assert.equal(guvenliDevam("//kotu.example/panel"), "/panel");
  assert.equal(guvenliDevam("/panel/../login"), "/panel");
  assert.equal(guvenliDevam(null), "/panel");
});
