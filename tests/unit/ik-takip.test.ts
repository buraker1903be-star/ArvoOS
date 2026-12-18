import assert from "node:assert/strict";
import test from "node:test";
import { eksikAdresi, eksikSuzgeciCoz, erisimEksikMi, takipSatirlari, takipSayilari, takipSuz } from "@/lib/ik-takip";

type K = { id: string; full_name: string; user_id: string | null; employment_status: string; imzali: boolean; oncelik?: number };
const kisiler: K[] = [
  { id: "1", full_name: "Emre Kaya", user_id: "u1", employment_status: "active", imzali: false },
  { id: "2", full_name: "Aylin Demir", user_id: null, employment_status: "active", imzali: false },
  { id: "3", full_name: "Bora Güler", user_id: null, employment_status: "on_leave", imzali: false },
  { id: "4", full_name: "Cem Ak", user_id: "u4", employment_status: "active", imzali: true },
  { id: "5", full_name: "Deniz Yılmaz", user_id: "u5", employment_status: "active", imzali: false },
  { id: "6", full_name: "Kapalı Kişi", user_id: "u6", employment_status: "active", imzali: true },
  { id: "7", full_name: "Ayrılan Kişi", user_id: null, employment_status: "terminated", imzali: false },
];
const uyelik = new Map([["u1", true], ["u4", true], ["u5", true], ["u6", false]]);

test("erişim eksikliği: kullanıcısı yok ya da üyeliği kapalı, yalnızca çalışan personel", () => {
  assert.deepEqual(kisiler.filter((k) => erisimEksikMi(k, uyelik)).map((k) => k.id), ["2", "3", "6"]);
  // Üyelik satırı hiç yoksa da erişim yok.
  assert.equal(erisimEksikMi({ user_id: "u9", employment_status: "active" }, uyelik), true);
});

test("iki eksiği olan personel tek satır; sayaçlar: Tümü benzersiz, ötekiler eksik sayısı", () => {
  const satirlar = takipSatirlari(kisiler, { erisim: (k) => erisimEksikMi(k, uyelik), gizlilik: (k) => k.employment_status !== "terminated" && !k.imzali });
  // İki eksikli önce (Aylin, Bora), sonra tek eksikli; her grup ada göre.
  assert.deepEqual(satirlar.map((s) => s.kisi.full_name), ["Aylin Demir", "Bora Güler", "Deniz Yılmaz", "Emre Kaya", "Kapalı Kişi"]);
  assert.equal(new Set(satirlar.map((s) => s.kisi.id)).size, satirlar.length);
  const aylin = satirlar.find((s) => s.kisi.id === "2")!;
  assert.deepEqual([aylin.erisim, aylin.gizlilik], [true, true]);
  assert.deepEqual(takipSayilari(satirlar), { tumu: 5, erisim: 3, gizlilik: 4 });
  assert.deepEqual(takipSuz(satirlar, "erisim").map((s) => s.kisi.id), ["2", "3", "6"]);
  assert.deepEqual(takipSuz(satirlar, "gizlilik").map((s) => s.kisi.id), ["2", "3", "5", "1"]);
});

test("öncelik iki eksik grubunun içinde sıralar", () => {
  const satirlar = takipSatirlari(kisiler.slice(0, 3), { erisim: (k) => !k.user_id, gizlilik: null, oncelik: (k) => (k.id === "3" ? 0 : 1) });
  assert.deepEqual(satirlar.map((s) => s.kisi.id), ["3", "2"]);
});

test("görme yetkisi olmayan ölçüt sayılmaz", () => {
  const satirlar = takipSatirlari(kisiler, { erisim: null, gizlilik: (k) => !k.imzali && k.employment_status !== "terminated" });
  assert.ok(satirlar.every((s) => !s.erisim));
  assert.deepEqual(takipSayilari(satirlar), { tumu: 4, erisim: 0, gizlilik: 4 });
});

test("adres süzgeci yetkiyle daralır; eski ?gizlilik=eksik okunur", () => {
  const ikisi = { erisim: true, gizlilik: true };
  assert.equal(eksikSuzgeciCoz({ eksik: "tumu" }, ikisi), "tumu");
  assert.equal(eksikSuzgeciCoz({ eksik: "erisim" }, ikisi), "erisim");
  assert.equal(eksikSuzgeciCoz({ gizlilik: "eksik" }, ikisi), "gizlilik");
  assert.equal(eksikSuzgeciCoz({ eksik: "bilinmeyen" }, ikisi), "");
  assert.equal(eksikSuzgeciCoz({ eksik: "erisim" }, { erisim: false, gizlilik: true }), "");
  assert.equal(eksikSuzgeciCoz({ eksik: "tumu" }, { erisim: false, gizlilik: true }), "gizlilik");
  assert.equal(eksikSuzgeciCoz({ eksik: "tumu" }, { erisim: false, gizlilik: false }), "");
  assert.equal(eksikAdresi("erisim"), "/panel/hr?eksik=erisim");
});
