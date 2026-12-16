import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  ACIK_ESIGI_MS, acikOturumBilgisi, aralikCoz, birlesikSure, cihazAdi, kapanis, personelOzeti, sureYazisi, type OturumSatiri,
} from "../../lib/personel-oturumlari.ts";

/*
  Personel Oturumları (16.12.2026): beş önizleme senaryosunun saf karşılığı
  — giriş yapmamış, açık oturum, normal çıkış, bağlantı kesilmesi,
  eşzamanlı iki oturum — ve örtüşmenin bir kez sayılması.
*/
const SIMDI = new Date("2026-12-16T12:00:00+03:00");
const BUGUN = new Date("2026-12-16T00:00:00+03:00");
const GUN = { alt: BUGUN, ust: new Date("2026-12-17T00:00:00+03:00") };
const t = (saat: string, gun = "2026-12-16") => `${gun}T${saat}:00+03:00`;
const satir = (id: string, giris: string, sonGorulme: string, cikis: string | null = null, neden: string | null = null): OturumSatiri =>
  ({ id, user_id: "u", login_at: t(giris), last_seen_at: t(sonGorulme), logout_at: cikis ? t(cikis) : null, logout_reason: neden });
const DK = 60_000;

describe("kapanış türü", () => {
  test("Çıkış yap: kesin saat", () => {
    const k = kapanis(satir("a", "09:00", "10:30", "10:30", "manual"), SIMDI);
    assert.equal(k.tur, "cikis");
    assert.equal(k.tur === "cikis" && k.zaman.toISOString(), new Date(t("10:30")).toISOString());
  });
  test("son sinyal eşik içinde ve çıkış yok: açık", () => {
    assert.equal(kapanis(satir("a", "09:00", "11:58"), SIMDI).tur, "acik");
  });
  test("sinyal kesildi: son görülme ve bir sinyal sonrası tahmini kapanış ayrı", () => {
    const k = kapanis(satir("a", "09:00", "10:15"), SIMDI);
    assert.equal(k.tur, "kesildi");
    if (k.tur !== "kesildi") return;
    assert.equal(k.sonGorulme.toISOString(), new Date(t("10:15")).toISOString());
    assert.equal(k.tahminiKapanis.getTime() - k.sonGorulme.getTime(), 60_000);
  });
  test("eşik sınırı: tam 3 dk açık, bir saniye fazlası kesildi", () => {
    const s = (ms: number) => ({ id: "a", user_id: "u", login_at: t("09:00"), last_seen_at: new Date(SIMDI.getTime() - ms).toISOString(), logout_at: null, logout_reason: null });
    assert.equal(kapanis(s(ACIK_ESIGI_MS), SIMDI).tur, "acik");
    assert.equal(kapanis(s(ACIK_ESIGI_MS + 1000), SIMDI).tur, "kesildi");
  });
  test("çalışma alanı değişimi son sinyale yakınsa kesin, saatler sonraysa kesildi sayılır", () => {
    assert.equal(kapanis(satir("a", "09:00", "10:00", "10:01", "workspace_switch"), SIMDI).tur, "alan_degisti");
    // Eskiden olsa bu oturum 10:00–11:30 sayılırdı; tarayıcı 10:00'da kapanmıştı.
    assert.equal(kapanis(satir("a", "09:00", "10:00", "11:30", "workspace_switch"), SIMDI).tur, "kesildi");
  });
});

describe("açık oturum süresi", () => {
  test("örtüşen iki oturum (iki cihaz) bir kez sayılır", () => {
    const o = personelOzeti([satir("a", "09:00", "11:00", "11:00", "manual"), satir("b", "10:00", "12:00")], GUN, BUGUN, SIMDI);
    assert.equal(o.durum, "acik");
    assert.equal(o.acikOturumSuresiMs, 180 * DK); // 09:00–12:00
    assert.equal(o.hamToplamMs, 240 * DK);       // 120 + 120
  });
  test("kopuk aralıklar toplanır; iç içe oturum eklemez", () => {
    assert.equal(birlesikSure([
      { bas: new Date(t("09:00")), son: new Date(t("10:00")) },
      { bas: new Date(t("09:15")), son: new Date(t("09:30")) },
      { bas: new Date(t("11:00")), son: new Date(t("11:20")) },
    ], GUN.alt, GUN.ust), 80 * DK);
  });
  test("aralık ve şimdi ile kırpılır: dünden açık kalan oturum bugünden sayılır", () => {
    const s = { ...satir("a", "23:00", "11:59"), login_at: t("23:00", "2026-12-15") };
    const o = personelOzeti([s], GUN, BUGUN, SIMDI);
    assert.equal(o.acikOturumSuresiMs, 12 * 60 * DK);
  });
  test("bağlantı kesilen oturum son görülmeye kadar sayılır", () => {
    const o = personelOzeti([satir("a", "09:00", "09:40")], GUN, BUGUN, SIMDI);
    assert.equal(o.durum, "kapali");
    assert.equal(o.acikOturumSuresiMs, 40 * DK);
    assert.equal(o.sonKapanis?.tur, "kesildi");
  });
  test("normal çıkış: kapalı, son etkinlik çıkış saati", () => {
    const o = personelOzeti([satir("a", "08:00", "08:50", "08:50", "manual")], GUN, BUGUN, SIMDI);
    assert.equal(o.durum, "kapali");
    assert.equal(o.sonEtkinlik?.toISOString(), new Date(t("08:50")).toISOString());
    assert.equal(o.oturumlar.length, 1);
  });
  test("hiç oturum yok ya da yalnız dünkü: bugün giriş yapmadı, süre 0", () => {
    assert.equal(personelOzeti([], GUN, BUGUN, SIMDI).durum, "girmedi");
    const dun = { ...satir("a", "09:00", "10:00", "10:00", "manual"), login_at: t("09:00", "2026-12-15"), last_seen_at: t("10:00", "2026-12-15"), logout_at: t("10:00", "2026-12-15") };
    const o = personelOzeti([dun], GUN, BUGUN, SIMDI);
    assert.equal(o.durum, "girmedi");
    assert.equal(o.acikOturumSuresiMs, 0);
    assert.equal(o.sonGiris?.toISOString(), new Date(t("09:00", "2026-12-15")).toISOString());
  });
});

describe("aralık ve yazılar", () => {
  test("Bugün / Son 7 gün / Son 30 gün Türkiye günleriyle, bugün dahil", () => {
    assert.equal(aralikCoz({}, "2026-12-16").alt.toISOString(), "2026-12-15T21:00:00.000Z");
    const yedi = aralikCoz({ aralik: "7" }, "2026-12-16");
    assert.equal(yedi.bas, "2026-12-10");
    assert.equal(yedi.ust.toISOString(), "2026-12-16T21:00:00.000Z");
    assert.equal(aralikCoz({ aralik: "30" }, "2026-12-16").bas, "2026-11-17");
  });
  test("özel aralık: ters girilirse çevrilir, gelecek bugüne iner, bozuksa Bugün", () => {
    const o = aralikCoz({ aralik: "ozel", bas: "2026-12-20", bit: "2026-12-01" }, "2026-12-16");
    assert.deepEqual([o.kod, o.bas, o.bit, o.ad], ["ozel", "2026-12-01", "2026-12-16", "01.12.2026 – 16.12.2026"]);
    assert.equal(aralikCoz({ aralik: "ozel", bas: "x", bit: "2026-12-01" }, "2026-12-16").kod, "bugun");
  });
  test("süre ve cihaz yazısı", () => {
    assert.equal(sureYazisi(125 * DK), "2 sa 05 dk");
    assert.equal(sureYazisi(12 * DK), "12 dk");
    assert.equal(sureYazisi(45_000), "45 sn");
    assert.equal(cihazAdi("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"), "Chrome · Windows");
    assert.equal(cihazAdi("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1"), "Safari · iOS");
    assert.equal(cihazAdi(null), "Bilinmeyen tarayıcı");
  });
});

describe("üst çubuk: açık oturum bilgisi", () => {
  test("iki cihazda açık: cihaz sayısı 2, en erken girişten beri; kapanan oturum sayılmaz", () => {
    const o = personelOzeti([
      satir("a", "08:00", "09:00", "09:00", "manual"),
      satir("b", "10:00", "11:59"),
      satir("c", "11:10", "11:58"),
    ], GUN, BUGUN, SIMDI);
    const b = acikOturumBilgisi(o);
    assert.equal(b.cihazSayisi, 2);
    assert.equal(b.beri?.toISOString(), new Date(t("10:00")).toISOString());
  });
  test("bağlantısı kesilen kişi açık değil: cihaz 0, beri yok", () => {
    const b = acikOturumBilgisi(personelOzeti([satir("a", "09:00", "09:40")], GUN, BUGUN, SIMDI));
    assert.deepEqual(b, { cihazSayisi: 0, beri: null });
  });
});
