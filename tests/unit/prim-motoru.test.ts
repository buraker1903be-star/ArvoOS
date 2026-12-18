import assert from "node:assert/strict";
import test from "node:test";
import { kademeHesapla, onayYuku, OPERASYON_OLAY_KURALI, operasyonOlayi, paraToplamlari, primHesapla, type MIs, type MOnayli, type MSozlesme, type MTahsilat, type PrimGirdisi, type PrimKurali } from "../../lib/prim-motoru";
import { isAtamaOlaylari, type AtamaSatiri } from "../../lib/is-atama-olaylari";

/*
  Prim motoru (lib/prim-motoru.ts). Önizleme kabulündeki senaryoların saf
  hâli: ₺20.000 + ₺30.000 + ₺50.000 → %5 = ₺5.000; yeniden atama, iptal,
  sözleşmesiz ve dövizli iş; üç ay (açılış/atama/devir) ve doğrulanamayan atama; imza anındaki temsilci, kısmi tahsilat, iade,
  kademe (eşiği aşan kısım / toplam), hedef, ilk müşteri; birlikte
  uygulanabilirlik; onay sonrası düzeltme.
*/

const kural = (ek: Partial<PrimKurali> & Pick<PrimKurali, "id" | "tur">): PrimKurali => ({
  ad: ek.id, ekip: ek.tur.startsWith("is") || ek.tur === "atama_yuzde" || ek.tur === "tamamlanan_is" || ek.tur === "operasyon_hedef" ? "operasyon" : "satis",
  olay: "atama", kapsamPersonel: [], kapsamDepartman: [], gecerliBas: "2026-01-01", gecerliBit: null, matrah: "kdv_dahil",
  oran: null, sabitTutar: null, paraBirimi: "TRY", kademeler: [], kademeYontemi: null, hedefEsigi: 100, hedefIdleri: [], birlikte: [],
  oncelik: 100, aktif: true, olusturuldu: "2026-12-01T00:00:00Z", ...ek,
});
const personel = [
  { id: "ops", ad: "Operasyoncu", departmanId: "d-ops" },
  { id: "ops2", ad: "İkinci Operasyoncu", departmanId: "d-ops" },
  { id: "sat", ad: "Satışçı", departmanId: "d-sat" },
  { id: "sat2", ad: "Yeni Temsilci", departmanId: "d-sat" },
];
const soz = (id: string, tutar: number, ek: Partial<MSozlesme> = {}): MSozlesme => ({
  id, no: id.toUpperCase(), partyId: `cari-${id}`, musteri: "Müşteri", tutar, net: Math.round(tutar / 1.2), paraBirimi: "TRY", durum: "signed",
  imzaTarihi: "2026-12-02", imzaTemsilcisi: "sat", ...ek,
});
const is = (id: string, sozlesmeId: string | null, ek: Partial<MIs> = {}): MIs => ({
  id, baslik: `İş ${id}`, sozlesmeId, durum: "in_progress", sorumlu: "ops", ilkAtama: { personelId: "ops", gun: "2026-12-03" }, ilkAtamaDogrulanamadi: false,
  tamamlanma: null, tamamlayan: null, tamamlayanDogrulanamadi: false, ...ek,
});
const girdi = (ek: Partial<PrimGirdisi>): PrimGirdisi => ({ kurallar: [], personel, sozlesmeler: [], isler: [], tahsilatlar: [], hedefler: [], onaylilar: [], ...ek });
const yuzde5 = kural({ id: "op5", tur: "atama_yuzde", oran: 5 });
const tl = (n: number) => n * 100;
const onaylandi = (satirlar: ReturnType<typeof primHesapla>["satirlar"]): MOnayli[] => satirlar.map((s) => ({
  anahtar: s.anahtar, personelId: s.personelId, donem: s.donem, ekip: s.ekip, kuralId: s.kuralId, kuralOzeti: s.kuralOzeti, kaynakTuru: s.kaynakTuru,
  kaynakId: s.kaynakId, kaynakRef: s.kaynakRef, olayTarihi: s.olayTarihi, matrah: s.matrah, oran: s.oran, sabitTutar: s.sabitTutar,
  paraBirimi: s.paraBirimi, tutar: s.tutar, surum: 0, hakedisId: "h1",
}));

const ucIs = () => girdi({
  kurallar: [yuzde5],
  sozlesmeler: [soz("s1", tl(20_000)), soz("s2", tl(30_000)), soz("s3", tl(50_000))],
  isler: [is("w1", "s1"), is("w2", "s2"), is("w3", "s3")],
});

test("Operasyon: aynı ay asıl sorumlu olunan ₺20.000 + ₺30.000 + ₺50.000 → %5 = ₺5.000", () => {
  const { satirlar, eksikler } = primHesapla(ucIs(), "2026-12");
  assert.equal(satirlar.length, 3);
  assert.deepEqual(paraToplamlari(satirlar), [["TRY", tl(5_000)]]);
  assert.ok(satirlar.every((s) => s.personelId === "ops" && s.durum === "yeni" && s.ekip === "operasyon"));
  assert.equal(eksikler.length, 0);
  assert.match(satirlar[0].bilesenler.aciklama, /%5/);
});

test("Operasyon: başka ayda atanan iş bu aya girmez (atama ayı esas)", () => {
  const g = ucIs();
  g.isler[2] = is("w3", "s3", { ilkAtama: { personelId: "ops", gun: "2026-11-28" } });
  assert.deepEqual(paraToplamlari(primHesapla(g, "2026-12").satirlar), [["TRY", tl(2_500)]]);
  assert.deepEqual(paraToplamlari(primHesapla(g, "2026-11").satirlar), [["TRY", tl(2_500)]]);
});

test("Operasyon: devir yeni atama primi doğurmaz; prim ilk atanan kişide ve atama ayında kalır (onaydan önce)", () => {
  const g = ucIs();
  g.isler[0] = is("w1", "s1", { sorumlu: "ops2" }); // ilk atama Aralık'ta ops'a; bugün ops2'de
  const { satirlar } = primHesapla(g, "2026-12");
  const w1 = satirlar.filter((s) => s.kaynakId === "w1");
  assert.equal(w1.length, 1);
  assert.equal(w1[0].personelId, "ops");
  assert.equal(w1[0].tutar, tl(1_000));
});

test("Operasyon: onaydan SONRA devir onaylı primi taşımaz, düzeltme açmaz (eskiden ilk sorumluya negatif düzeltme açılıyordu)", () => {
  const g = ucIs();
  g.onaylilar = onaylandi(primHesapla(g, "2026-12").satirlar);
  g.isler[0] = is("w1", "s1", { sorumlu: "ops2" });
  const { satirlar } = primHesapla(g, "2026-12");
  assert.deepEqual(onayYuku(satirlar), []);
  assert.ok(satirlar.every((s) => s.fark === 0 && s.personelId === "ops"));
});

test("Operasyon: iptal — onay öncesi taslaktan düşer, onay sonrası negatif düzeltme", () => {
  const g = ucIs();
  g.isler[1] = is("w2", "s2", { durum: "cancelled" });
  assert.deepEqual(paraToplamlari(primHesapla(g, "2026-12").satirlar), [["TRY", tl(3_500)]]);
  const o = ucIs();
  o.onaylilar = onaylandi(primHesapla(o, "2026-12").satirlar);
  o.isler[1] = is("w2", "s2", { durum: "cancelled" });
  // Ocak dökümünde Aralık'ın düzeltmesi görünür.
  const ocak = primHesapla(o, "2027-01").satirlar;
  assert.deepEqual(ocak.map((s) => [s.kaynakId, s.donem, s.fark]), [["w2", "2026-12-01", -tl(1_500)]]);
});

test("Operasyon: sözleşmesiz iş hesap dışı, gerekçesiyle eksik listesinde", () => {
  const g = ucIs();
  g.isler.push(is("w4", null));
  const { satirlar, eksikler } = primHesapla(g, "2026-12");
  assert.equal(satirlar.length, 3);
  assert.deepEqual(eksikler.map((e) => [e.kaynakId, e.gerekce]), [["w4", "İş bir sözleşmeye bağlı değil"]]);
});

test("Operasyon: sorumlusu olmayan iş ve dövizli iş", () => {
  const g = ucIs();
  g.sozlesmeler.push(soz("s5", 400_000, { paraBirimi: "USD" }));
  // w6 hiç atanmadı: atama olayı yok (prim de eksik kaydı da yok). w7 tamamlandı ama tamamlanma anında kimseye atanmamıştı.
  g.isler.push(is("w5", "s5"), is("w6", "s1", { sorumlu: null, ilkAtama: null }),
    is("w7", "s1", { durum: "completed", tamamlanma: "2026-12-08", tamamlayan: null }));
  g.kurallar.push(kural({ id: "bitti", tur: "tamamlanan_is", olay: "tamamlanma", sabitTutar: tl(400) }));
  const { satirlar, eksikler } = primHesapla(g, "2026-12");
  assert.deepEqual(paraToplamlari(satirlar.filter((s) => s.kuralId === "op5")), [["TRY", tl(6_000)], ["USD", 20_000]]);
  assert.ok(!eksikler.some((e) => e.kaynakId === "w6"));
  assert.ok(eksikler.some((e) => e.kaynakId === "w7" && e.gerekce === "İşin asıl sorumlusu yok"));
});

test("Operasyon: iş başına sabit, tamamlanan iş ve kademeli adet", () => {
  const g = ucIs();
  g.kurallar = [
    kural({ id: "sabit", tur: "is_sabit", sabitTutar: tl(250) }),
    kural({ id: "bitti", tur: "tamamlanan_is", olay: "tamamlanma", sabitTutar: tl(400) }),
    kural({ id: "kademe", tur: "is_kademeli", olay: "atama", kademeler: [{ esik: 0, tutar: tl(100) }, { esik: 2, tutar: tl(300) }], kademeYontemi: "asan_kisim", birlikte: ["sabit"] }),
  ];
  g.isler[0] = is("w1", "s1", { durum: "completed", tamamlanma: "2026-12-09", tamamlayan: "ops" });
  const { satirlar, dislananlar } = primHesapla(g, "2026-12");
  const top = (id: string) => satirlar.filter((s) => s.kuralId === id).reduce((a, s) => a + s.tutar, 0);
  assert.equal(top("sabit"), tl(750));
  assert.equal(top("bitti"), tl(400));
  // 3 iş: ilk 2 adet × ₺100 + 1 adet × ₺300 (eşiği aşan kısım)
  assert.equal(top("kademe"), tl(500));
  assert.equal(dislananlar.length, 0);
});

/* ─── Atama geçmişinden olaylar (lib/is-atama-olaylari.ts, 11.12.2026) ─── */

const satir = (personelId: string | null, basladi: string, bitti: string | null, kaynak: AtamaSatiri["kaynak"] = "tetikleyici"): AtamaSatiri => ({ personelId, basladi, bitti, kaynak });
/* Kasım'da açılan (atanmamış), Aralık'ta ops'a atanan, Ocak'ta ops2'ye devredilen ve Ocak'ta tamamlanan iş. */
const ucAylik = () => [
  satir(null, "2026-11-12T09:00:00Z", "2026-12-04T08:00:00Z"),
  satir("ops", "2026-12-04T08:00:00Z", "2027-01-06T10:00:00Z"),
  satir("ops2", "2027-01-06T10:00:00Z", null),
];

test("Atama geçmişi: açıldığı, atandığı ve devredildiği ay farklı → ilk atama ops/Aralık, tamamlayan ops2", () => {
  const o = isAtamaOlaylari(ucAylik(), "ops2", "2027-01-20T12:00:00Z");
  assert.deepEqual(o, { ilkAtama: { personelId: "ops", gun: "2026-12-04" }, ilkAtamaDogrulanamadi: false, tamamlayan: "ops2", tamamlayanDogrulanamadi: false });
  // Teslim devirden önce olsaydı tamamlayan ops olurdu.
  assert.equal(isAtamaOlaylari(ucAylik(), "ops2", "2027-01-05T12:00:00Z").tamamlayan, "ops");
});

test("Atama geçmişi: başlangıç satırıyla açılan eski iş doğrulanamaz; dayanaklı doğrulama kişi ve günü verir", () => {
  const baslangic = satir("ops2", "2026-12-11T09:00:00Z", null, "baslangic");
  assert.deepEqual(isAtamaOlaylari([baslangic], "ops2", null), { ilkAtama: null, ilkAtamaDogrulanamadi: true, tamamlayan: null, tamamlayanDogrulanamadi: false });
  // Kayıt başlangıcından önce tamamlanmış eski iş: tamamlayan da doğrulanamaz.
  assert.equal(isAtamaOlaylari([baslangic], "ops2", "2026-10-20T12:00:00Z").tamamlayanDogrulanamadi, true);
  const dogrulama = satir("ops", "2026-10-07T09:00:00Z", "2026-10-07T09:00:00Z", "dogrulama");
  const o = isAtamaOlaylari([baslangic, dogrulama], "ops2", "2026-10-20T12:00:00Z");
  assert.deepEqual(o.ilkAtama, { personelId: "ops", gun: "2026-10-07" });
  assert.equal(o.tamamlayan, "ops");
  // Doğrulanan an başlangıç anına eşitse doğrulama önce sayılır.
  const esit = satir("ops", baslangic.basladi, baslangic.basladi, "dogrulama");
  assert.deepEqual(isAtamaOlaylari([baslangic, esit], "ops2", null).ilkAtama, { personelId: "ops", gun: "2026-12-11" });
  // Başlangıçta kimse yoktu, sonra tetikleyiciyle atandı: atama kayıtlı.
  assert.deepEqual(isAtamaOlaylari([satir(null, "2026-12-11T09:00:00Z", "2026-12-15T09:00:00Z", "baslangic"), satir("ops", "2026-12-15T09:00:00Z", null)], "ops", null).ilkAtama, { personelId: "ops", gun: "2026-12-15" });
  // Geçmişi hiç olmayan atanmış iş doğrulanamaz; atanmamış iş "olay yok".
  assert.equal(isAtamaOlaylari([], "ops", null).ilkAtamaDogrulanamadi, true);
  assert.equal(isAtamaOlaylari([], null, null).ilkAtamaDogrulanamadi, false);
});

test("Operasyon: üç ay senaryosu — atama primi ops'a Aralık'ta, tamamlanma primi ops2'ye Ocak'ta; Kasım boş", () => {
  const w = is("w1", "s1", { sorumlu: "ops2", durum: "completed", tamamlanma: "2027-01-20", ...isAtamaOlaylari(ucAylik(), "ops2", "2027-01-20T12:00:00Z") });
  const g = girdi({
    kurallar: [yuzde5, kural({ id: "bitti", tur: "tamamlanan_is", olay: "tamamlanma", sabitTutar: tl(400) })],
    sozlesmeler: [soz("s1", tl(20_000))], isler: [w],
  });
  const ozet = (donem: string) => primHesapla(g, donem).satirlar.map((s) => [s.kuralId, s.personelId, s.donem, s.tutar]);
  assert.deepEqual(ozet("2026-11"), []);
  assert.deepEqual(ozet("2026-12"), [["op5", "ops", "2026-12-01", tl(1_000)]]);
  assert.deepEqual(ozet("2027-01"), [["bitti", "ops2", "2027-01-01", tl(400)]]);
  // Aralık onaylandıktan sonra Ocak yeniden hesaplanınca Aralık'a düzeltme gelmez; Ocak'ı iki kez onaya göndermek de aynı yükü verir.
  g.onaylilar = onaylandi(primHesapla(g, "2026-12").satirlar);
  const ocak = primHesapla(g, "2027-01").satirlar;
  assert.ok(!ocak.some((s) => s.donem === "2026-12-01"), "Aralık'a düzeltme yok");
  g.onaylilar.push(...onaylandi(ocak));
  assert.deepEqual(onayYuku(primHesapla(g, "2027-01").satirlar), [], "ikinci hesap mükerrer tahakkuk doğurmuyor");
});

test("Operasyon: atama bilgisi doğrulanamayan iş hesap dışında, her dönemde listede; doğrulanınca kendi ayına düşer", () => {
  const eski = is("w9", "s1", { sorumlu: "ops2", ilkAtama: null, ilkAtamaDogrulanamadi: true });
  const g = girdi({ kurallar: [yuzde5], sozlesmeler: [soz("s1", tl(20_000))], isler: [eski] });
  for (const d of ["2026-10", "2026-12"]) {
    const { satirlar, eksikler } = primHesapla(g, d);
    assert.equal(satirlar.length, 0);
    assert.deepEqual(eksikler.map((e) => [e.kaynakId, e.gerekce, e.personelId]), [["w9", "Atama bilgisi doğrulanamadı", null]]);
  }
  g.isler[0] = { ...eski, ilkAtama: { personelId: "ops", gun: "2026-10-07" }, ilkAtamaDogrulanamadi: false };
  assert.deepEqual(primHesapla(g, "2026-10").satirlar.map((s) => [s.personelId, s.tutar]), [["ops", tl(1_000)]]);
  assert.equal(primHesapla(g, "2026-12").eksikler.length, 0);
});

test("Kademe: eşiği aşan kısma ve toplam matraha", () => {
  const k = [{ esik: 0, oran: 2 }, { esik: tl(100_000), oran: 4 }];
  assert.equal(kademeHesapla(tl(150_000), k, "asan_kisim", "oran").tutar, tl(4_000));
  assert.equal(kademeHesapla(tl(150_000), k, "toplam", "oran").tutar, tl(6_000));
  assert.equal(kademeHesapla(tl(80_000), k, "toplam", "oran").tutar, tl(1_600));
});

test("Satış: imza anındaki temsilci esas; fırsat temsilcisi sonra değişse de prim imzalayana", () => {
  const g = girdi({ kurallar: [kural({ id: "imza", tur: "sozlesme_yuzde", olay: "imza", oran: 3 })], sozlesmeler: [soz("s1", tl(100_000))] });
  const [s] = primHesapla(g, "2026-12").satirlar;
  assert.equal(s.personelId, "sat");
  assert.equal(s.tutar, tl(3_000));
});

test("Satış: imza temsilcisi doğrulanamayan sözleşme hesap dışı", () => {
  const g = girdi({ kurallar: [kural({ id: "imza", tur: "sozlesme_yuzde", olay: "imza", oran: 3 })], sozlesmeler: [soz("s1", tl(100_000), { imzaTemsilcisi: null })] });
  const { satirlar, eksikler } = primHesapla(g, "2026-12");
  assert.equal(satirlar.length, 0);
  assert.equal(eksikler[0].gerekce, "İmza anındaki satış temsilcisi doğrulanamadı");
});

test("Satış: KDV hariç matrah teklifin net tutarından; doğrulanamıyorsa eksik", () => {
  const k = kural({ id: "imza", tur: "sozlesme_yuzde", olay: "imza", oran: 10, matrah: "kdv_haric" });
  assert.equal(primHesapla(girdi({ kurallar: [k], sozlesmeler: [soz("s1", tl(120_000))] }), "2026-12").satirlar[0].tutar, tl(10_000));
  const { eksikler } = primHesapla(girdi({ kurallar: [k], sozlesmeler: [soz("s1", tl(120_000), { net: null })] }), "2026-12");
  assert.equal(eksikler[0].gerekce, "KDV hariç sözleşme tutarı doğrulanamadı");
});

test("Satış: kısmi tahsilat gerçekleştiği dönemde kendi tutarıyla; iade kaynak tahsilatla ilişkili", () => {
  const tahsilatlar: MTahsilat[] = [
    { id: "t1", partyId: "cari-s1", sozlesmeId: "s1", tur: "odeme", tutar: tl(40_000), tarih: "2026-12-05", paraBirimi: "TRY", iadeKaynakId: null },
    { id: "t2", partyId: "cari-s1", sozlesmeId: "s1", tur: "odeme", tutar: tl(60_000), tarih: "2027-01-10", paraBirimi: "TRY", iadeKaynakId: null },
    { id: "i1", partyId: "cari-s1", sozlesmeId: null, tur: "iade", tutar: tl(10_000), tarih: "2027-01-20", paraBirimi: "TRY", iadeKaynakId: "t1" },
  ];
  const g = girdi({ kurallar: [kural({ id: "tah", tur: "tahsilat_yuzde", olay: "tahsilat", oran: 5 })], sozlesmeler: [soz("s1", tl(100_000))], tahsilatlar });
  assert.deepEqual(primHesapla(g, "2026-12").satirlar.map((s) => [s.kaynakId, s.tutar]), [["t1", tl(2_000)]]);
  const ocak = primHesapla(g, "2027-01").satirlar;
  assert.deepEqual(ocak.map((s) => [s.kaynakTuru, s.kaynakId, s.tutar]).sort(), [["iade", "i1", -tl(500)], ["tahsilat", "t2", tl(3_000)]]);
  assert.equal(ocak.find((s) => s.kaynakTuru === "iade")!.bilesenler.kaynak_tahsilat, "t1");
});

test("Satış: kademe, hedef ve ilk müşteri sözleşmesi", () => {
  const g = girdi({
    kurallar: [
      kural({ id: "kad", tur: "satis_kademeli", olay: "imza", kademeler: [{ esik: 0, oran: 2 }, { esik: tl(100_000), oran: 4 }], kademeYontemi: "asan_kisim" }),
      kural({ id: "hed", tur: "satis_hedef", olay: "donem", sabitTutar: tl(5_000) }),
      kural({ id: "yeni", tur: "yeni_musteri", olay: "imza", sabitTutar: tl(1_000), birlikte: ["kad"] }),
    ],
    sozlesmeler: [
      soz("s1", tl(90_000), { partyId: "c1", imzaTarihi: "2026-12-02" }),
      soz("s2", tl(60_000), { partyId: "c1", imzaTarihi: "2026-12-08" }),
      soz("eski", tl(10_000), { partyId: "c2", imzaTarihi: "2026-10-01" }),
      soz("s3", tl(0), { partyId: "c2", imzaTarihi: "2026-12-09", durum: "draft" }),
    ],
    hedefler: [{ id: "h-sat-12", personelId: "sat", donem: "2026-12-01", tutar: tl(120_000) }],
  });
  const { satirlar } = primHesapla(g, "2026-12");
  const top = (id: string) => satirlar.filter((s) => s.kuralId === id).reduce((a, s) => a + s.tutar, 0);
  assert.equal(top("kad"), tl(2_000 + 2_000), "₺150.000: ilk ₺100.000 × %2 + ₺50.000 × %4");
  assert.equal(top("hed"), tl(5_000), "₺150.000 ≥ ₺120.000 hedef");
  assert.equal(top("yeni"), tl(1_000), "yalnız c1'in ilk sözleşmesi (s1); c2'nin ilki Ekim'de");
  assert.equal(satirlar.find((s) => s.kuralId === "yeni")!.kaynakId, "s1");
});

test("Birlikte uygulanabilirlik: aynı olayın iki kuralı, işaretli değilse öncelikli olan", () => {
  const ikinci = kural({ id: "op-sabit", tur: "is_sabit", sabitTutar: tl(100), oncelik: 200 });
  const g = ucIs();
  g.kurallar = [yuzde5, ikinci];
  const { satirlar, dislananlar } = primHesapla(g, "2026-12");
  assert.ok(satirlar.every((s) => s.kuralId === "op5"));
  assert.deepEqual(dislananlar.map((d) => [d.kuralId, d.yerine]), [["op-sabit", "op5"]]);
  g.kurallar = [yuzde5, { ...ikinci, birlikte: ["op5"] }];
  assert.equal(primHesapla(g, "2026-12").satirlar.length, 6);
});

test("Kapsam ve geçerlilik: departman kapsamı ve bitiş tarihi", () => {
  const g = ucIs();
  g.kurallar = [{ ...yuzde5, kapsamDepartman: ["d-sat"] }];
  assert.equal(primHesapla(g, "2026-12").satirlar.length, 0);
  g.kurallar = [{ ...yuzde5, gecerliBit: "2026-11-30" }];
  assert.equal(primHesapla(g, "2026-12").satirlar.length, 0);
});

test("Aynı sözleşme hem satış hem operasyon primi doğurur: ayrı ekip satırları", () => {
  const g = ucIs();
  g.kurallar.push(kural({ id: "imza", tur: "sozlesme_yuzde", olay: "imza", oran: 3 }));
  const s1 = primHesapla(g, "2026-12").satirlar.filter((s) => s.kaynakId === "s1" || s.kaynakId === "w1");
  assert.deepEqual(s1.map((s) => s.ekip).sort(), ["operasyon", "satis"]);
});

test("Tekrar onay: onaylı satırlar yüke girmez, onaylı dönem farksızsa düzeltme yok", () => {
  const g = ucIs();
  g.onaylilar = onaylandi(primHesapla(g, "2026-12").satirlar);
  const { satirlar } = primHesapla(g, "2026-12");
  assert.ok(satirlar.every((s) => s.durum === "onayli"));
  assert.equal(onayYuku(satirlar).length, 0);
  assert.equal(primHesapla(g, "2027-01").satirlar.length, 0);
});

/*
  Ekrandaki kural metni ile motorun olay seçimi aynı işlevden (11.12.2026):
  Prim Kuralları, kural formu ve Prim Hesaplama'nın kaynak sütunu
  operasyonOlayi + OPERASYON_OLAY_* okur. Eşleme ve metnin üç şartı burada sabit.
*/
test("operasyon olayı: türden ve seçili olaydan; hedef ve satış kuralı dışında", () => {
  assert.equal(operasyonOlayi("atama_yuzde", "atama"), "atama");
  assert.equal(operasyonOlayi("tamamlanan_is", "tamamlanma"), "tamamlanma");
  assert.equal(operasyonOlayi("is_sabit", "tamamlanma"), "tamamlanma");
  assert.equal(operasyonOlayi("is_sabit", "atama"), "atama");
  assert.equal(operasyonOlayi("is_kademeli", "tamamlanma"), "tamamlanma");
  assert.equal(operasyonOlayi("operasyon_hedef", "donem"), null);
  assert.equal(operasyonOlayi("sozlesme_yuzde", "imza"), null);
  assert.match(OPERASYON_OLAY_KURALI.atama, /ilk doğrulanmış atama/);
  assert.match(OPERASYON_OLAY_KURALI.atama, /bir kez/);
  assert.match(OPERASYON_OLAY_KURALI.atama, /Devir atama primini taşımaz/);
  assert.match(OPERASYON_OLAY_KURALI.atama, /eksi düzeltme açılmaz/);
  assert.match(OPERASYON_OLAY_KURALI.tamamlanma, /teslim tarihindeki asıl sorumlu/);
});
