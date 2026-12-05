import { test } from "node:test";
import assert from "node:assert/strict";
import { basaridaKapanir } from "../../lib/cekmece-basari";

/* İşler listesi, peş peşe iki kayıt (05.12.2026): A'nın geç gelen başarısı B'nin çekmecesini kapatıyordu. */
test("başkasının bekleyen gönderimi varken, kendisi göndermemiş çekmece açık kalır", () => {
  assert.equal(basaridaKapanir({ oncekiBekliyor: true, buAcilista: false }), false);
});

test("kendi gönderiminin başarısında kapanır; bekleyen yoksa eskisi gibi kapanır", () => {
  assert.equal(basaridaKapanir({ oncekiBekliyor: true, buAcilista: true }), true);
  assert.equal(basaridaKapanir({ oncekiBekliyor: false, buAcilista: true }), true);
  assert.equal(basaridaKapanir({ oncekiBekliyor: false, buAcilista: false }), true);
});
