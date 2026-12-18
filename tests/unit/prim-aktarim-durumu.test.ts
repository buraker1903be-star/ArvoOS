import assert from "node:assert/strict";
import test from "node:test";
import { primAktarimDurumu } from "@/lib/prim-aktarim-durumu";

test("kapsamda onaylı satır yoksa 'Henüz onaylı prim yok' — eskiden 'Hakedişlere aktarıldı' yazıyordu", () => {
  const r = primAktarimDurumu([{ anahtar: "a", onayli: null }, { anahtar: "b", onayli: null }], []);
  assert.equal(r.durum, "bos");
  assert.equal(r.yazi, "Henüz onaylı prim yok");
  assert.equal(primAktarimDurumu([], [{ anahtar: "x", hakedisId: "h" }]).durum, "bos", "kapsam dışındaki onay sayılmaz");
});

test("bütün onaylı anahtarlar hakedişe bağlıysa 'Hakedişlere aktarıldı'", () => {
  const r = primAktarimDurumu([{ anahtar: "a", onayli: 100 }, { anahtar: "b", onayli: 50 }, { anahtar: "c", onayli: null }],
    [{ anahtar: "a", hakedisId: "h1" }, { anahtar: "a", hakedisId: "h1" }, { anahtar: "b", hakedisId: "h2" }]);
  assert.deepEqual(r, { durum: "aktarildi", yazi: "Hakedişlere aktarıldı", aktarilan: 2, onayli: 2 });
});

test("mahsup bekleyen eksi düzeltmesi olan anahtar aktarılmış sayılmaz; kısmi ve hiç durumları ayrı yazılır", () => {
  const kismen = primAktarimDurumu([{ anahtar: "a", onayli: 100 }, { anahtar: "b", onayli: 0 }],
    [{ anahtar: "a", hakedisId: "h1" }, { anahtar: "b", hakedisId: "h2" }, { anahtar: "b", hakedisId: null }]);
  assert.equal(kismen.durum, "kismen");
  assert.equal(kismen.yazi, "1/2 kayıt hakedişlere aktarıldı");
  const hic = primAktarimDurumu([{ anahtar: "b", onayli: -20 }], [{ anahtar: "b", hakedisId: null }]);
  assert.equal(hic.durum, "aktarilmadi");
  assert.doesNotMatch(hic.yazi, /aktarıldı/);
});
