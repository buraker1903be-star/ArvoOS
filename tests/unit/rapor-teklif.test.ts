import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { teklifModeli, teklifSayfalari, type TeklifSatiri, type TeklifSozlesmesi } from "../../lib/rapor-teklif";
import type { Donem } from "../../lib/rapor-donemi";

const EKIM: Donem = { startKey: "2026-10-01", endKey: "2026-10-31", key: "bu_ay" };
const BUGUN = "2026-10-24";

const teklif = (o: Partial<TeklifSatiri>): TeklifSatiri => ({
  id: "p1", proposal_no: "TKL-1", title: "Tez", root_proposal_id: null, revision_no: 1,
  amount: 100_000, status: "sent", archive_reason: null,
  sent_at: "2026-10-05T09:00:00Z", responded_at: null, customer_responded_at: null,
  opportunity_id: "t1", ...o,
});
/* Kabul edilmiş teklif canlıda BÖYLE duruyor: tetikleyici status'ü
   'archived' yapıp gerçek durumu archive_reason'a yazıyor. */
const kabul = (o: Partial<TeklifSatiri> = {}) =>
  teklif({ status: "archived", archive_reason: "accepted", responded_at: "2026-10-09T09:00:00Z", ...o });

const sozlesme = (o: Partial<TeklifSozlesmesi>): TeklifSozlesmesi => ({
  id: "s1", contract_no: "SOZ-1", title: "İş", amount: 200_000, status: "sent",
  sent_at: "2026-10-10T09:00:00Z", signed_at: null, created_at: "2026-10-10T09:00:00Z",
  first_viewed_at: null, view_count: 0, opportunity_id: "t1", ...o,
});

const calistir = (girdi: {
  teklifler?: TeklifSatiri[];
  sozlesmeler?: TeklifSozlesmesi[];
  donem?: Donem;
  bugun?: string;
  musteriler?: [string, string][];
}) => teklifModeli({
  donem: girdi.donem ?? EKIM,
  bugun: girdi.bugun ?? BUGUN,
  teklifler: girdi.teklifler ?? [],
  sozlesmeler: girdi.sozlesmeler ?? [],
  musteriAdi: new Map(girdi.musteriler ?? [["t1", "Akademik Merkez"]]),
});

describe("teklif ve sözleşme — süreçler", () => {
  it("revizyonları tek süreç sayar", () => {
    const m = calistir({ teklifler: [
      teklif({ id: "p1", revision_no: 1, amount: 80_000, sent_at: "2026-10-02T09:00:00Z" }),
      teklif({ id: "p2", root_proposal_id: "p1", revision_no: 2, amount: 95_000, sent_at: "2026-10-06T09:00:00Z" }),
      kabul({ id: "p3", root_proposal_id: "p1", revision_no: 3, amount: 110_000, sent_at: "2026-10-09T09:00:00Z" }),
    ] });
    assert.equal(m.surecAdet, 1);
    assert.equal(m.kabul, 1);
    assert.equal(m.donusum, 100);
    // Sürecin tutarı son GÖNDERİLEN revizyondan.
    assert.equal(m.surecTutar, 110_000);
    assert.equal(m.kabulTutar, 110_000);
    assert.equal(m.revizeSurec, 1);
    assert.equal(m.ortRevizyon, 3);
  });

  it("kabulü archive_reason'dan okur", () => {
    /* `status === "accepted"` arayan kod hiçbir kabul bulamaz:
       tetikleyici o durumu 'archived' yapıyor. */
    const m = calistir({ teklifler: [kabul()] });
    assert.equal(m.kabul, 1);
    assert.equal(m.dagilim[0].durum, "accepted");
    assert.equal(m.dagilim[0].ad, "Kabul edildi");
  });

  it("zincirin ortasındaki kabulü süreç kabulü sayar", () => {
    /* Kabul edilen revizyon sonradan bir düzeltmeyle "superseded"
       olabiliyor; yalnızca son revizyona bakmak kabul edilmiş bir
       satışı "yanıt bekliyor" göstermek olurdu. */
    const m = calistir({ teklifler: [
      kabul({ id: "p1", revision_no: 1, sent_at: "2026-10-02T09:00:00Z" }),
      teklif({ id: "p2", root_proposal_id: "p1", revision_no: 2, status: "sent", sent_at: "2026-10-10T09:00:00Z" }),
    ] });
    assert.equal(m.kabul, 1);
    assert.equal(m.yanitBekleyen, 0);
  });

  it("revizyonlar ters sırada gelse de son revizyonu bulur", () => {
    const m = calistir({ teklifler: [
      teklif({ id: "p2", root_proposal_id: "p1", revision_no: 2, status: "archived", archive_reason: "rejected", sent_at: "2026-10-10T09:00:00Z" }),
      teklif({ id: "p1", revision_no: 1, sent_at: "2026-10-02T09:00:00Z" }),
    ] });
    assert.equal(m.red, 1);
    assert.equal(m.yanitBekleyen, 0);
  });

  it("gönderilmemiş teklifi süreç saymaz", () => {
    const m = calistir({ teklifler: [teklif({ status: "draft", sent_at: null })] });
    assert.equal(m.surecAdet, 0);
    assert.equal(m.donusum, null);
  });

  it("dönem dışında gönderilen süreci saymaz", () => {
    const m = calistir({ teklifler: [teklif({ sent_at: "2026-09-20T09:00:00Z" })] });
    assert.equal(m.surecAdet, 0);
  });

  it("durum dağılımının toplamı süreç sayısına eşit", () => {
    const m = calistir({ teklifler: [
      kabul({ id: "a", opportunity_id: "t1" }),
      teklif({ id: "b", status: "archived", archive_reason: "rejected" }),
      teklif({ id: "c", status: "archived", archive_reason: "expired" }),
      teklif({ id: "d", status: "sent" }),
    ] });
    assert.equal(m.surecAdet, 4);
    assert.equal(m.dagilim.reduce((t, d) => t + d.adet, 0), 4);
    assert.deepEqual([m.kabul, m.red, m.sureGecti, m.yanitBekleyen], [1, 1, 1, 1]);
    assert.equal(m.donusum, 25);
  });

  it("yanıt süresini yanıtı ALAN revizyonun gönderiminden ölçer", () => {
    /* İlk gönderimden ölçmek, araya giren revizyonların süresini de
       müşterinin yanıt süresine yazmak olurdu. */
    const m = calistir({ teklifler: [
      teklif({ id: "p1", revision_no: 1, sent_at: "2026-10-01T09:00:00Z" }),
      kabul({ id: "p2", root_proposal_id: "p1", revision_no: 2, sent_at: "2026-10-20T09:00:00Z", responded_at: "2026-10-22T09:00:00Z" }),
    ] });
    assert.equal(m.ortYanitGun, 2);
  });

  it("yanıt yoksa ortalama null — sıfır değil", () => {
    const m = calistir({ teklifler: [teklif({})] });
    assert.equal(m.ortYanitGun, null);
  });

  it("kararı müşterinin verdiği süreci ayırır", () => {
    const m = calistir({ teklifler: [
      kabul({ id: "a", customer_responded_at: "2026-10-09T10:00:00Z" }),
      kabul({ id: "b" }),
    ] });
    assert.equal(m.kabul, 2);
    assert.equal(m.musteriKarari, 1);
  });

  it("yanıt süresi eksiye düşmez", () => {
    // Bozuk veri (yanıt gönderimden önce) negatif gün üretirdi.
    const m = calistir({ teklifler: [kabul({ sent_at: "2026-10-20T09:00:00Z", responded_at: "2026-10-18T09:00:00Z" })] });
    assert.equal(m.ortYanitGun, 0);
  });
});

describe("teklif ve sözleşme — sözleşme tarafı", () => {
  it("dönemde gönderilen ve imzalananı ayrı sayar", () => {
    const m = calistir({ sozlesmeler: [
      sozlesme({ id: "a", status: "sent", sent_at: "2026-10-10T09:00:00Z" }),
      sozlesme({ id: "b", status: "signed", sent_at: "2026-10-12T09:00:00Z", signed_at: "2026-10-15T09:00:00Z", amount: 300_000 }),
    ] });
    assert.equal(m.gonderilenSozlesme, 2);
    assert.equal(m.imzalananSozlesme, 1);
    assert.equal(m.imzalananTutar, 300_000);
    assert.equal(m.ortImzaGun, 3);
  });

  it("imza bekleyen DÖNEMDEN BAĞIMSIZ", () => {
    /* İki ay önce gönderilip hâlâ imzalanmamış sözleşme bu ayın
       raporunda da görünmeli; dönem süzgecinin arkasına saklamak
       raporun en çok işe yarayan satırını gizlemek olurdu. */
    const m = calistir({ sozlesmeler: [sozlesme({ sent_at: "2026-08-01T09:00:00Z", amount: 500_000 })] });
    assert.equal(m.gonderilenSozlesme, 0, "dönem akışına girmiyor");
    assert.equal(m.bekleyenler.length, 1);
    assert.equal(m.bekleyenTutar, 500_000);
    assert.equal(m.bekleyenler[0].beklemeGun, 84);
  });

  it("en uzun bekleyeni üste alır", () => {
    const m = calistir({ sozlesmeler: [
      sozlesme({ id: "a", contract_no: "SOZ-A", sent_at: "2026-10-20T09:00:00Z" }),
      sozlesme({ id: "b", contract_no: "SOZ-B", sent_at: "2026-09-01T09:00:00Z" }),
    ] });
    assert.equal(m.bekleyenler[0].no, "SOZ-B");
  });

  it("müşteri açtı mı bilgisini taşır", () => {
    const m = calistir({ sozlesmeler: [
      sozlesme({ id: "a", first_viewed_at: "2026-10-11T09:00:00Z", view_count: 3 }),
      sozlesme({ id: "b", contract_no: "SOZ-2", first_viewed_at: null, view_count: 0, sent_at: "2026-10-01T09:00:00Z" }),
    ] });
    const acilan = m.bekleyenler.find((b) => b.no === "SOZ-1");
    const acilmayan = m.bekleyenler.find((b) => b.no === "SOZ-2");
    assert.equal(acilan?.goruldu, true);
    assert.equal(acilan?.goruntuleme, 3);
    assert.equal(acilmayan?.goruldu, false);
  });

  it("imzalı ve tamamlanmışı ayırır — devam eden yalnızca imzalı", () => {
    const m = calistir({ sozlesmeler: [
      sozlesme({ id: "a", status: "signed", signed_at: "2026-10-15T09:00:00Z", amount: 100_000 }),
      sozlesme({ id: "b", status: "completed", signed_at: "2026-10-16T09:00:00Z", amount: 200_000 }),
    ] });
    assert.equal(m.imzalananSozlesme, 2, "ikisi de dönemde imzalandı");
    assert.equal(m.aktifAdet, 1, "devam eden yalnızca tamamlanmamış");
    assert.equal(m.aktifTutar, 100_000);
  });

  it("gönderimi olmayan imzayı ortalama imza süresine katmaz", () => {
    const m = calistir({ sozlesmeler: [
      sozlesme({ id: "a", status: "signed", sent_at: null, signed_at: "2026-10-15T09:00:00Z" }),
    ] });
    assert.equal(m.ortImzaGun, null);
  });

  it("müşterisi okunamayan bekleyende çizgi gösterir", () => {
    const m = calistir({ sozlesmeler: [sozlesme({ opportunity_id: null })] });
    assert.equal(m.bekleyenler[0].musteri, "—");
  });

  it("boş kurumda sıfır döner, çökmez", () => {
    const m = calistir({});
    assert.deepEqual([m.surecAdet, m.kabul, m.bekleyenTutar, m.aktifAdet], [0, 0, 0, 0]);
    assert.equal(m.donusum, null);
    assert.equal(m.ortRevizyon, null);
    assert.deepEqual(m.dagilim, []);
  });
});

describe("teklif Excel sayfaları", () => {
  const model = calistir({
    teklifler: [kabul({ amount: 150_000 })],
    sozlesmeler: [sozlesme({ amount: 200_000, first_viewed_at: "2026-10-11T09:00:00Z", view_count: 2 })],
  });
  const sayfalar = teklifSayfalari({ model, donemEtiket: "Bu ay" });
  const oku = (ad: string) => sayfalar[0].satirlar.find((r) => String(r[0]).startsWith(ad))?.[1];
  const sekme = (ad: string) => sayfalar.find((s) => s.ad === ad)!;

  it("dört sekme, ekran sırasıyla", () => {
    assert.deepEqual(sayfalar.map((s) => s.ad), ["Özet", "Teklif durumları", "Sözleşme akışı", "İmza bekleyenler"]);
  });

  it("tutarı liraya, oranı orana çevirir", () => {
    assert.deepEqual(oku("Gönderilen teklif tutarı"), { deger: 1500, bicim: "para" });
    assert.deepEqual(oku("Teklif kabul oranı"), { deger: 1, bicim: "yuzde" });
  });

  it("ölçülemeyen ortalamayı boş bırakır", () => {
    const bos = teklifSayfalari({ model: calistir({}), donemEtiket: "Bu ay" });
    const bosOku = (ad: string) => bos[0].satirlar.find((r) => String(r[0]).startsWith(ad))?.[1];
    assert.equal(bosOku("Ortalama teklif yanıt süresi"), null);
    assert.equal(bosOku("Ortalama imza süresi"), null);
    assert.deepEqual(bosOku("Teklif kabul oranı"), { deger: null, bicim: "yuzde" });
  });

  it("imza bekleyenler sekmesinde gönderim tarihi tarih biçiminde", () => {
    const imza = sekme("İmza bekleyenler");
    assert.equal(imza.sutunlar[4].bicim, "tarih");
    assert.equal(imza.satirlar[0][4], "2026-10-10");
    assert.equal(imza.satirlar[0][6], "Evet (2 görüntüleme)");
  });

  it("her sayfada satır uzunluğu sütun sayısına eşit", () => {
    for (const sayfa of sayfalar) {
      for (const satir of sayfa.satirlar) {
        assert.equal(satir.length, sayfa.sutunlar.length, `${sayfa.ad} sayfasında satır/sütun uyuşmuyor`);
      }
    }
  });
});

describe("teklif — ilk 20 sınırı", () => {
  it("bekleme ve tutar eşitse listeye giren sözleşme girdi sırasına bağlı değil (ekran = Excel)", () => {
    const kayitlar = Array.from({ length: 24 }, (_, i) => sozlesme({ id: `s${String(i).padStart(2, "0")}`, contract_no: `SOZ-${i}` }));
    const duz = calistir({ sozlesmeler: kayitlar }).bekleyenler.map((b) => b.id);
    const ters = calistir({ sozlesmeler: [...kayitlar].reverse() }).bekleyenler.map((b) => b.id);
    assert.equal(duz.length, 20);
    assert.deepEqual(ters, duz);
    assert.equal(duz[19], "s19");
  });
});

describe("RPR-07 kapsam ve esas tarihler (10.12.2026)", () => {
  const KASIM: Donem = { startKey: "2026-11-01", endKey: "2026-11-30", key: "ozel" };

  it("revizyon sayımı: dönemde gönderilen revizyonlar tek süreç, tutar dönemde en son gönderilenden", () => {
    const m = calistir({ teklifler: [
      teklif({ id: "p1", revision_no: 1, amount: 80_000, sent_at: "2026-10-02T09:00:00Z", status: "archived", archive_reason: "superseded" }),
      teklif({ id: "p2", root_proposal_id: "p1", revision_no: 2, amount: 95_000, sent_at: "2026-10-06T09:00:00Z" }),
      teklif({ id: "x", revision_no: 1, amount: 10_000, sent_at: "2026-10-07T09:00:00Z" }),
    ] });
    assert.equal(m.gonderilenRevizyon, 3);
    assert.equal(m.surecAdet, 2);
    assert.equal(m.surecTutar, 105_000);
  });

  it("dönem sınırını aşan revizyon: Ekim gönderimi Ekim'de sayılır, Kasım revizyonu Kasım'da (RPR-01 ile aynı)", () => {
    const zincir = [
      teklif({ id: "p1", revision_no: 1, amount: 80_000, sent_at: "2026-10-20T09:00:00Z", status: "archived", archive_reason: "superseded" }),
      kabul({ id: "p2", root_proposal_id: "p1", revision_no: 2, amount: 90_000, sent_at: "2026-11-03T09:00:00Z", responded_at: "2026-11-05T09:00:00Z" }),
    ];
    const ekim = calistir({ teklifler: zincir });
    assert.equal(ekim.surecAdet, 1);
    assert.equal(ekim.surecTutar, 80_000, "Ekim'de gönderilen revizyonun tutarı");
    assert.equal(ekim.kabul, 0, "kabul Kasım'da gönderilen revizyonda");
    assert.equal(ekim.dagilim[0].durum, "revised");
    assert.equal(ekim.dagilim[0].ad, "Revize edildi");
    const kasim = calistir({ teklifler: zincir, donem: KASIM, bugun: "2026-11-20" });
    assert.deepEqual([kasim.surecAdet, kasim.kabul, kasim.surecTutar, kasim.ortYanitGun], [1, 1, 90_000, 2]);
  });

  it("önceki dönemde gönderilip bu dönemde kabul edilen: gönderim dönemine sayılır, bu dönemde ayrıca belirtilir", () => {
    const t = [kabul({ id: "e", sent_at: "2026-10-28T09:00:00Z", responded_at: "2026-11-02T09:00:00Z" })];
    const ekim = calistir({ teklifler: t });
    assert.deepEqual([ekim.surecAdet, ekim.kabul, ekim.donusum, ekim.oncekiGonderimKabul], [1, 1, 100, 0]);
    const kasim = calistir({ teklifler: t, donem: KASIM, bugun: "2026-11-20" });
    assert.deepEqual([kasim.surecAdet, kasim.kabul, kasim.donusum, kasim.oncekiGonderimKabul], [0, 0, null, 1]);
  });

  it("gönderim var kabul yok → %0; gönderim yok → null (Gönderilen teklif yok)", () => {
    assert.equal(calistir({ teklifler: [teklif({})] }).donusum, 0);
    assert.equal(calistir({ teklifler: [] }).donusum, null);
  });

  it("gönderilmemiş kabul orana girmez, ayrıca sayılır", () => {
    const m = calistir({ teklifler: [kabul({ id: "g", sent_at: null, responded_at: null, created_at: "2026-10-12T09:00:00Z" }), teklif({ id: "s" })] });
    assert.deepEqual([m.surecAdet, m.kabul, m.donusum, m.gonderimsizKabul], [1, 0, 0, 1]);
  });

  it("yanıt süresi: yalnız kabul ve ret; süresi dolan, arşiv ve bekleyen girmez; tarihsiz kabul sayılır", () => {
    const m = calistir({ teklifler: [
      kabul({ id: "a", sent_at: "2026-10-01T09:00:00Z", responded_at: "2026-10-05T09:00:00Z" }),
      teklif({ id: "r", status: "archived", archive_reason: "rejected", sent_at: "2026-10-01T09:00:00Z", customer_responded_at: "2026-10-03T09:00:00Z" }),
      teklif({ id: "x", status: "archived", archive_reason: "expired", sent_at: "2026-10-01T09:00:00Z", responded_at: "2026-10-30T09:00:00Z" }),
      teklif({ id: "m", status: "archived", archive_reason: "manual", sent_at: "2026-10-01T09:00:00Z", responded_at: "2026-10-20T09:00:00Z" }),
      teklif({ id: "s", sent_at: "2026-10-01T09:00:00Z" }),
      kabul({ id: "t", sent_at: "2026-10-02T09:00:00Z", responded_at: null }),
    ] });
    assert.equal(m.ortYanitGun, 3, "(4 + 2) / 2");
    assert.equal(m.yanitOlculen, 2);
    assert.equal(m.yanitTarihsiz, 1);
    assert.deepEqual([m.kabul, m.red, m.sureGecti, m.yanitBekleyen], [2, 1, 1, 1]);
  });

  it("kabul/ret var ama hiçbirinde yanıt tarihi yok: ortalama null, örnek 0", () => {
    const m = calistir({ teklifler: [kabul({ responded_at: null })] });
    assert.deepEqual([m.ortYanitGun, m.yanitOlculen, m.yanitTarihsiz], [null, 0, 1]);
  });

  it("imza bekleyen: adet listenin 20 sınırından bağımsız; gönderim tarihi eksiği ayrı", () => {
    const kayitlar = Array.from({ length: 23 }, (_, i) => sozlesme({ id: `s${i}`, contract_no: `SOZ-${i}`, amount: 1_000 }));
    kayitlar.push(sozlesme({ id: "z", contract_no: "SOZ-Z", sent_at: null, amount: 5_000 }));
    const m = calistir({ sozlesmeler: kayitlar });
    assert.equal(m.bekleyenler.length, 20);
    assert.equal(m.bekleyenAdet, 24);
    assert.equal(m.bekleyenTutar, 28_000);
    assert.equal(m.bekleyenGonderimsiz, 1);
  });

  it("gönderim tarihi olmayan bekleyende bekleme null, Excel'de 'Gönderim tarihi yok'", () => {
    const m = calistir({ sozlesmeler: [sozlesme({ sent_at: null })] });
    assert.equal(m.bekleyenler[0].beklemeGun, null);
    const imza = teklifSayfalari({ model: m, donemEtiket: "Bu ay" }).find((s) => s.ad === "İmza bekleyenler")!;
    assert.equal(imza.satirlar[0][4], "Gönderim tarihi yok");
    assert.equal(imza.satirlar[0][5], null);
  });

  it("dönemler arası imza: Ekim'de gönderilen, Kasım'da imzalanan Kasım'da imzalanan, Ekim'de gönderilen", () => {
    const s = [sozlesme({ status: "signed", sent_at: "2026-10-25T09:00:00Z", created_at: "2026-10-25T09:00:00Z", signed_at: "2026-11-04T09:00:00Z", amount: 300_000 })];
    const ekim = calistir({ sozlesmeler: s });
    assert.deepEqual([ekim.gonderilenSozlesme, ekim.imzalananSozlesme], [1, 0]);
    const kasim = calistir({ sozlesmeler: s, donem: KASIM, bugun: "2026-11-20" });
    assert.deepEqual([kasim.gonderilenSozlesme, kasim.imzalananSozlesme, kasim.imzalananTutar, kasim.ortImzaGun, kasim.imzaOlculen], [0, 1, 300_000, 10, 1]);
  });

  it("imza tarihi eksik imzalı sözleşme dönemde imzalanana girmez (10.12.2026)", () => {
    const m = calistir({ sozlesmeler: [sozlesme({ status: "completed", signed_at: null, created_at: "2026-10-03T09:00:00Z" })] });
    assert.deepEqual([m.imzalananSozlesme, m.imzalananTutar, m.imzaOlculen], [0, 0, 0]);
  });
});

describe("RPR-07 ↔ RPR-01 aynı kural (10.12.2026)", () => {
  it("teklif süreci, tutar, kabul ve imzalanan sözleşme Satış Analitiği ile aynı", async () => {
    const { satisModeli } = await import("../../lib/rapor-satis");
    const teklifler = [
      teklif({ id: "p1", revision_no: 1, amount: 80_000, sent_at: "2026-10-02T09:00:00Z", status: "archived", archive_reason: "superseded" }),
      kabul({ id: "p2", root_proposal_id: "p1", revision_no: 2, amount: 95_000, sent_at: "2026-10-06T09:00:00Z" }),
      teklif({ id: "q1", revision_no: 1, amount: 50_000, sent_at: "2026-10-30T09:00:00Z", status: "archived", archive_reason: "superseded" }),
      teklif({ id: "q2", root_proposal_id: "q1", revision_no: 2, amount: 55_000, sent_at: "2026-11-02T09:00:00Z" }),
      teklif({ id: "r", amount: 20_000, sent_at: "2026-10-12T09:00:00Z", status: "archived", archive_reason: "rejected" }),
      kabul({ id: "g", sent_at: null, amount: 70_000 }),
    ];
    const sozlesmeler = [
      sozlesme({ id: "a", status: "signed", signed_at: "2026-10-15T09:00:00Z", amount: 100_000 }),
      sozlesme({ id: "b", status: "completed", signed_at: null, created_at: "2026-10-03T09:00:00Z", amount: 40_000 }),
      sozlesme({ id: "c", status: "signed", signed_at: "2026-11-02T09:00:00Z", amount: 999_000 }),
    ];
    const t = calistir({ teklifler, sozlesmeler });
    const s = satisModeli({
      donem: EKIM,
      teklifler: teklifler.map((x) => ({ ...x, assigned_employee_id: null })) as never,
      sozlesmeler: sozlesmeler.map((x) => ({ ...x, service_type: null })) as never,
      talepler: new Map(),
      personelAdi: new Map(),
    } as never);
    assert.deepEqual([t.surecAdet, t.surecTutar, t.kabul, t.donusum], [s.teklifAdet, s.teklifTutari, s.kabulAdet, s.donusum]);
    assert.deepEqual([t.imzalananSozlesme, t.imzalananTutar], [s.adet, s.toplam]);
    /* b (imza tarihi eksik) iki raporda da dışarıda (10.12.2026). */
    assert.deepEqual([t.surecAdet, t.kabul, t.imzalananSozlesme], [3, 1, 1]);
  });
});
