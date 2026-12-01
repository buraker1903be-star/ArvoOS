import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { KIRACI_ROL_ADI, kiraciRolAdi } from "../../lib/konsol/kiraci-uyeligi";
import { PERMISSION_ROLES } from "../../lib/role-permissions";

/*
  Rol adları iki ekranda yazılıyor: müşteri kartındaki Kullanıcılar
  bölümü (istemci, erişim anahtarıyla) ve çekmecenin Kullanıcılar
  sekmesi (sunucu, salt okunur). 30.11.2026'da harita istemci
  dosyasından saf bir modüle alındı; bu test onun KAPSAMINI
  sabitliyor.
*/
describe("kiracı üyelik rolleri", () => {
  /*
    Kiracının Yetkilendirme ekranında kısıtlayabildiği her rol
    konsolda da ADIYLA görünmeli. Yeni bir rol eklenince (orada bir
    satır, burada hiç) konsol ham kodu yazardı: "operasyoncu".
  */
  test("kısıtlanabilir her rolün konsolda karşılığı var", () => {
    for (const rol of PERMISSION_ROLES) {
      assert.ok(KIRACI_ROL_ADI[rol.key], `${rol.key} için konsol adı yok`);
    }
  });

  /*
    owner ve viewer PERMISSION_ROLES'te BİLEREK yok (owner hiçbir
    zaman kısıtlanamaz, viewer yetki tablosunda satır tutmuyor) ama
    konsol ikisini de listeliyor.
  */
  test("owner ve viewer de adlandırılmış", () => {
    assert.equal(KIRACI_ROL_ADI.owner, "Kurum sahibi");
    assert.equal(KIRACI_ROL_ADI.viewer, "İzleyici");
  });

  /*
    Karşılığı olmayan kod HAM dönüyor. Uydurma bir ad ("Bilinmeyen")
    ekranı doldurur ama yanlış bir yetki izlenimi verir; kod en
    azından aranabilir.
  */
  test("tanınmayan rol ham kodla görünür", () => {
    assert.equal(kiraciRolAdi("yokboyle"), "yokboyle");
  });
});
