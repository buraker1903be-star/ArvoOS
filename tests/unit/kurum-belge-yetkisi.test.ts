import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { KURUM_BELGE_YETKISI, belgeKarari } from "../../lib/kurum-belge-yetkisi";

/*
  Kurumsal finans belgesine kim erişir. Karar 30.11.2026'ya kadar
  TAMAMEN ÜRÜN TARAFINDAYDI: köprü gövdede gelen kurum kimliğini
  sorgulamadan o kurumun faturalarını veriyordu.
*/
describe("kurumsal belge yetkisi", () => {
  test("Kurum Sahibi her koşulda görür", () => {
    assert.deepEqual(belgeKarari({ uyelik: { role: "owner", is_active: true } }), { acik: true });
    /* Kurala "kapalı" yazılsa bile: Kurum Sahibi kısıtlanamaz. */
    assert.deepEqual(
      belgeKarari({ uyelik: { role: "owner", is_active: true }, rolKurallari: [{ capability_key: KURUM_BELGE_YETKISI, allowed: false }] }),
      { acik: true },
    );
  });

  test("üye olmayan ve pasif üye göremez", () => {
    assert.deepEqual(belgeKarari({ uyelik: null }), { acik: false, neden: "uye_degil" });
    assert.deepEqual(belgeKarari({ uyelik: { role: "admin", is_active: false } }), { acik: false, neden: "uye_degil" });
  });

  test("yetkisi açılmış rol görür, açılmamış göremez", () => {
    const uyelik = { role: "employee", is_active: true };
    assert.deepEqual(belgeKarari({ uyelik }), { acik: false, neden: "yetki_yok" });
    assert.deepEqual(
      belgeKarari({ uyelik, rolKurallari: [{ capability_key: KURUM_BELGE_YETKISI, allowed: true }] }),
      { acik: true },
    );
    /* Kişi istisnası rolün üstünde: kuruma özel kapatma da çalışmalı. */
    assert.deepEqual(
      belgeKarari({
        uyelik,
        rolKurallari: [{ capability_key: KURUM_BELGE_YETKISI, allowed: true }],
        kisiKurallari: [{ capability_key: KURUM_BELGE_YETKISI, allowed: false }],
      }),
      { acik: false, neden: "yetki_yok" },
    );
  });

  test("OKUNAMAMAK 'yetkisi var' demek değil", () => {
    /* Geçici bir veritabanı arızasında açık geçmek, başka kurumun
       faturalarını göndermek olurdu; belge erişiminde kapalı kalmak
       doğru taraf. */
    assert.deepEqual(belgeKarari({ okunamadi: true, uyelik: { role: "owner", is_active: true } }), { acik: false, neden: "okunamadi" });
  });
});
