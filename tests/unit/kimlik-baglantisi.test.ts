import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { dogrudanBaglanti, kurumAlanAdinaYonelt } from "../../lib/kimlik-baglantisi.ts";

const ORNEKLER: [string | null, string | null, string, string | null][] = [
  // Davet: doğrudan uygulamaya, next korunuyor.
  ["https://app.arvo-os.com/auth/callback?next=/panel", "abc123", "invite",
    "https://app.arvo-os.com/auth/callback?next=%2Fpanel&token_hash=abc123&type=invite"],
  // Yenileme: tur=yenile korunuyor.
  ["https://app.akademikmerkez.com/auth/callback?next=/panel&tur=yenile", "pkce_x", "recovery",
    "https://app.akademikmerkez.com/auth/callback?next=%2Fpanel&tur=yenile&token_hash=pkce_x&type=recovery"],
  // E-posta değişikliği iki jeton istiyor: Supabase'in adresine geri düşer.
  ["https://app.arvo-os.com/auth/callback?next=/panel", "abc", "email_change", null],
  // Başka bir yol ya da http: doğrudan bağlantı kurulmaz.
  ["https://app.arvo-os.com/panel", "abc", "invite", null],
  ["http://app.arvo-os.com/auth/callback", "abc", "invite", null],
  [null, "abc", "invite", null],
  ["https://app.arvo-os.com/auth/callback", null, "invite", null],
];

test("e-postadaki bağlantı doğrudan uygulamanın callback'ine gider", () => {
  for (const [redirectTo, hash, tur, beklenen] of ORNEKLER) {
    assert.equal(dogrudanBaglanti(redirectTo, hash, tur), beklenen, `${tur} ${redirectTo}`);
  }
});

test("kancadaki kopya aynı kuralı taşıyor (Deno ile kod paylaşılmıyor)", () => {
  const kanca = fs.readFileSync(new URL("../../supabase/functions/send-auth-email/index.ts", import.meta.url), "utf8");
  for (const parca of ['"invite", "recovery", "magiclink", "signup", "email"', 'hedef.pathname !== "/auth/callback"', 'hedef.protocol !== "https:"']) {
    assert.ok(kanca.includes(parca), `kancada yok: ${parca}`);
  }
});

const YONELTME: [string | null, string | null, string | null][] = [
  // Supabase izin listesinde olmayan kurum adresini site_url'e düşürdü: kurumun alan adına döner.
  ["https://app.arvo-os.com/auth/callback?next=/panel&tur=yenile", "app.akademikmerkez.com",
    "https://app.akademikmerkez.com/auth/callback?next=/panel&tur=yenile"],
  // İstek zaten kurumun adresinden: dokunulmaz (başka kurumun adresine bile çevrilmez).
  ["https://app.akademikmerkez.com/auth/callback?next=/panel", "panel.baskakurum.com",
    "https://app.akademikmerkez.com/auth/callback?next=/panel"],
  // Kurumun doğrulanmış alan adı yok: paylaşılan adreste kalır.
  ["https://app.arvo-os.com/auth/callback?next=/panel", null, "https://app.arvo-os.com/auth/callback?next=/panel"],
  // Bozuk alan adı yazılmaz.
  ["https://app.arvo-os.com/auth/callback", "evil.com/x", "https://app.arvo-os.com/auth/callback"],
  ["https://app.arvo-os.com/auth/callback", "localhost", "https://app.arvo-os.com/auth/callback"],
  [null, "app.akademikmerkez.com", null],
];

test("platform adresine düşen bağlantı kişinin kurumunun alan adına döner", () => {
  for (const [adres, alan, beklenen] of YONELTME) {
    assert.equal(kurumAlanAdinaYonelt(adres, alan), beklenen, `${adres} ${alan}`);
  }
  // Yönlendirilen adres doğrudan bağlantının kuralından da geçiyor.
  assert.equal(
    dogrudanBaglanti(kurumAlanAdinaYonelt("https://app.arvo-os.com/auth/callback?next=/panel&tur=yenile", "app.akademikmerkez.com"), "h1", "recovery"),
    "https://app.akademikmerkez.com/auth/callback?next=%2Fpanel&tur=yenile&token_hash=h1&type=recovery",
  );
});

test("kancadaki yönlendirme kopyası aynı kuralı taşıyor", () => {
  const kanca = fs.readFileSync(new URL("../../supabase/functions/send-auth-email/index.ts", import.meta.url), "utf8");
  for (const parca of ['const PLATFORM_KIMLIK_KONAKLARI = ["app.arvo-os.com"]', "function kurumAlanAdinaYonelt(", 'custom_domain_status === "verified"', "kurumAlanAdinaYonelt(payload.email_data.redirect_to"]) {
    assert.ok(kanca.includes(parca), `kancada yok: ${parca}`);
  }
});
