import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import {
  personelModeli, personelSayfalari,
  type PersonelIsi, type PersonelKaydi, type PersonelPrimi, type PersonelSozlesmesi, type PersonelTalebi,
} from "../../lib/rapor-personel";
import type { Donem } from "../../lib/rapor-donemi";
import type { HedefKaydi } from "../../lib/personel-hedefi";

const EKIM: Donem = { startKey: "2026-10-01", endKey: "2026-10-31", key: "bu_ay" };
const BUGUN = "2026-10-24";

const kisi = (o: Partial<PersonelKaydi>): PersonelKaydi => ({
  id: "e1", full_name: "Ayşe Yılmaz", job_title: "Satış Temsilcisi",
  department_id: "d1", employment_status: "active", ...o,
});
const talep = (o: Partial<PersonelTalebi>): PersonelTalebi => ({
  id: "t1", assigned_employee_id: "e1", stage: "lead",
  created_at: "2026-10-05T09:00:00Z", updated_at: "2026-10-05T09:00:00Z", ...o,
});
const sozlesme = (o: Partial<PersonelSozlesmesi>): PersonelSozlesmesi => ({
  opportunity_id: "t1", amount: 200_000, status: "signed",
  signed_at: "2026-10-10T09:00:00Z", created_at: "2026-10-10T09:00:00Z",
  imza_temsilcisi_id: "e1", ...o,
});
const is = (o: Partial<PersonelIsi>): PersonelIsi => ({
  assigned_employee_id: "e1", status: "in_progress", due_date: "2026-11-05",
  delivered_at: null, start_date: "2026-10-05",
  created_at: "2026-10-05T09:00:00Z", updated_at: "2026-10-10T09:00:00Z", ...o,
});
const prim = (o: Partial<PersonelPrimi>): PersonelPrimi => ({
  employee_id: "e1", commission_amount: 10_000, status: "accrued",
  accrued_at: "2026-10-12T09:00:00Z", paid_at: null, ...o,
});

const calistir = (girdi: {
  personel?: PersonelKaydi[];
  talepler?: PersonelTalebi[];
  sozlesmeler?: PersonelSozlesmesi[];
  isler?: PersonelIsi[];
  satisPrimleri?: PersonelPrimi[];
  operasyonPrimleri?: PersonelPrimi[];
  donem?: Donem;
  departmanlar?: [string, string][];
  hedefler?: HedefKaydi[];
  kazanimSozlesmeleri?: PersonelSozlesmesi[];
}) => personelModeli({
  donem: girdi.donem ?? EKIM,
  bugun: BUGUN,
  personel: girdi.personel ?? [kisi({})],
  talepler: girdi.talepler ?? [],
  sozlesmeler: girdi.sozlesmeler ?? [],
  isler: girdi.isler ?? [],
  satisPrimleri: girdi.satisPrimleri ?? [],
  operasyonPrimleri: girdi.operasyonPrimleri ?? [],
  departmanAdi: new Map(girdi.departmanlar ?? [["d1", "Satış"], ["d2", "Operasyon"]]),
  hedefler: girdi.hedefler ?? [],
  kazanimSozlesmeleri: girdi.kazanimSozlesmeleri,
});

/* Excel sekmesi ADIYLA (10.12.2026: sıra ekranı izliyor, "Aylara göre" ikinci). */
const sekme = (sayfalar: ReturnType<typeof personelSayfalari>, ad: string) => {
  const s = sayfalar.find((x) => x.ad === ad);
  assert.ok(s, `${ad} sekmesi yok`);
  return s;
};

describe("personel raporu — hedef", () => {
  const hedef = (o: Partial<HedefKaydi> = {}): HedefKaydi => ({ employee_id: "e1", donem: "2026-10-01", tutar: 500_000, ...o });

  it("hedef konmamışsa uydurma hedef üretmez", () => {
    const m = calistir({});
    assert.equal(m.hedefVerisiVar, false);
    assert.equal(m.hedefToplam, 0);
    const sayfalar = personelSayfalari({ model: m, donemEtiket: "Bu ay" });
    const satir = sayfalar[0].satirlar.find((r) => String(r[0]) === "Hedef gerçekleşmesi");
    assert.equal(satir?.[1], "Bu döneme hedef konmamış");
  });

  it("hedef konmuşsa gerçekleşme hesaplanıyor", () => {
    const m = calistir({
      talepler: [talep({})],
      sozlesmeler: [sozlesme({ amount: 250_000 })],
      hedefler: [hedef({ tutar: 500_000 })],
    });
    assert.equal(m.hedefVerisiVar, true);
    assert.equal(m.hedefToplam, 500_000);
    assert.equal(m.satis[0].hedef, 500_000);
    assert.equal(m.satis[0].hedefGerceklesme, 50);
  });

  /*
    Hedefi olup hiç satmayan kişi tablodan DÜŞÜYORDU: satırlar
    yalnızca talep atanmış kişilerden kuruluyor ve hareketsiz olan
    süzülüyordu. Hedef raporunda görülmesi en gereken kişi o.
  */
  it("hedefi olup hiç hareketi olmayan kişi tabloda kalıyor", () => {
    const m = calistir({ hedefler: [hedef({ employee_id: "e1", tutar: 400_000 })] });
    assert.equal(m.satis.length, 1);
    assert.equal(m.satis[0].id, "e1");
    assert.equal(m.satis[0].sozlesmeTutari, 0);
    assert.equal(m.satis[0].hedefGerceklesme, 0);
  });

  it("hedefi olmayan kişinin hedefi boş, sıfır değil", () => {
    const m = calistir({ talepler: [talep({})], sozlesmeler: [sozlesme({})], hedefler: [] });
    assert.equal(m.satis[0].hedef, null);
    assert.equal(m.satis[0].hedefGerceklesme, null);
  });

  /*
    Hedefi konmamış kişinin satışı paya girseydi "hedefin %140'ı"
    gibi bir sayı çıkardı: payda yalnızca hedefi olanların hedefi.
  */
  it("gerçekleşme payına yalnızca hedefi olanların satışı giriyor", () => {
    const m = calistir({
      personel: [kisi({}), kisi({ id: "e2", full_name: "Mehmet Kaya" })],
      talepler: [talep({ id: "t1", assigned_employee_id: "e1" }), talep({ id: "t2", assigned_employee_id: "e2" })],
      sozlesmeler: [sozlesme({ opportunity_id: "t1", amount: 100_000 }), sozlesme({ opportunity_id: "t2", amount: 900_000, imza_temsilcisi_id: "e2" })],
      hedefler: [hedef({ employee_id: "e1", tutar: 200_000 })],
    });
    assert.equal(m.hedefToplam, 200_000);
    assert.equal(m.hedefGerceklesenToplam, 100_000);
  });

  /* Aylık hedef yarım aya bölünmüyor; dönem oturmuyorsa hiç hesaplanmıyor. */
  it("dönem tam aylara oturmuyorsa hedef hesaplanmıyor", () => {
    const m = calistir({
      donem: { startKey: "2026-10-05", endKey: "2026-10-20", key: "ozel" },
      talepler: [talep({})],
      hedefler: [hedef({})],
    });
    assert.equal(m.hedefDonemUygun, false);
    assert.equal(m.hedefVerisiVar, false);
    assert.equal(m.satis[0].hedef, null);
    const sayfalar = personelSayfalari({ model: m, donemEtiket: "5–20 Ekim" });
    const satir = sayfalar[0].satirlar.find((r) => String(r[0]) === "Hedef gerçekleşmesi");
    assert.equal(satir?.[1], "Dönem tam aylara oturmuyor");
  });

  it("süren ay işaretleniyor", () => {
    assert.equal(calistir({ hedefler: [hedef({})] }).hedefSurenAy, true);
  });

  /* Excel ile ekran aynı sayıyı göstermek zorunda: hedef sütunu
     dosyada da var ve dönem uygun değilse iki taraf da çizmiyor. */
  it("Excel satış sayfasında hedef sütunları ekranla aynı koşulda", () => {
    const uygun = sekme(personelSayfalari({ model: calistir({ hedefler: [hedef({})] }), donemEtiket: "Bu ay" }), "Satış performansı");
    assert.ok(uygun.sutunlar.some((c) => c.baslik === "Hedef"));
    const uygunsuz = sekme(personelSayfalari({
      model: calistir({ donem: { startKey: "2026-10-05", endKey: "2026-10-20", key: "ozel" }, talepler: [talep({})] }),
      donemEtiket: "özel",
    }), "Satış performansı");
    assert.equal(uygunsuz.sutunlar.some((c) => c.baslik === "Hedef"), false);
  });
});

describe("personel raporu — satış tarafı", () => {
  it("kişiye atanan talepleri ve kazanımı sayar", () => {
    const m = calistir({ talepler: [
      talep({ id: "a", stage: "lead" }),
      talep({ id: "b", stage: "completed", updated_at: "2026-10-18T09:00:00Z" }),
      talep({ id: "c", assigned_employee_id: null }),
    ], sozlesmeler: [sozlesme({ opportunity_id: "b", signed_at: "2026-10-18T09:00:00Z" })] });
    assert.equal(m.satis.length, 1);
    assert.equal(m.satis[0].talep, 2, "atanmamış talep kişiye yazılmıyor");
    assert.equal(m.satis[0].kazanilan, 1);
    assert.equal(m.satis[0].donusum, 50);
  });

  it("kazanımı KARARIN (ilk imzanın) anına göre sayar", () => {
    /* Talep temmuzda açılmış olabilir, kazanıldığı ay bu dönem
       olabilir. */
    const m = calistir({ talepler: [
      talep({ stage: "won", created_at: "2026-07-01T09:00:00Z", updated_at: "2026-10-14T09:00:00Z" }),
    ], sozlesmeler: [sozlesme({ signed_at: "2026-10-14T09:00:00Z" })] });
    assert.equal(m.satis[0].talep, 0);
    assert.equal(m.satis[0].kazanilan, 1);
  });

  it("akademik aşamayı da kazanım sayar", () => {
    const m = calistir({ talepler: [talep({ stage: "work_opened", updated_at: "2026-10-14T09:00:00Z" })], sozlesmeler: [sozlesme({})] });
    assert.equal(m.satis[0].kazanilan, 1);
  });

  /* 10.12.2026: kazanım `updated_at` değil İLK İMZA (lib/rapor-personel → ESAS TARİHLER). */
  it("kazanılmış talebi sonradan düzenlemek kazanımı o aya TAŞIMAZ", () => {
    const talepler = [talep({ stage: "won", created_at: "2026-08-01T09:00:00Z", updated_at: "2026-10-20T09:00:00Z" })];
    const sozlesmeler = [sozlesme({ signed_at: "2026-09-12T09:00:00Z" })];
    const m = calistir({ talepler, sozlesmeler });
    assert.equal(m.kazanilanToplam, 0, "eylülde imzalanan talep ekimde kazanılmış sayılmaz");
    assert.equal(m.kazanimTarihsiz, 0);
    const eylul = calistir({ talepler, sozlesmeler, donem: { startKey: "2026-09-01", endKey: "2026-09-30", key: "gecen_ay" } });
    assert.equal(eylul.kazanilanToplam, 1);
    assert.equal(eylul.aylik.find((a) => a.ay === "2026-09")?.kazanilan, 1, "aylık seri de imza ayında");
    assert.equal(eylul.aylik.find((a) => a.ay === "2026-10")?.kazanilan ?? 0, 0);
  });

  it("talebin EN ERKEN imzası sayılır; sonraki dönemsel sözleşme yeniden kazandırmaz", () => {
    const m = calistir({
      talepler: [talep({ stage: "won", created_at: "2026-06-01T09:00:00Z", updated_at: "2026-10-03T09:00:00Z" })],
      sozlesmeler: [sozlesme({ signed_at: "2026-10-03T09:00:00Z" })],
      kazanimSozlesmeleri: [sozlesme({ signed_at: "2026-06-10T09:00:00Z" }), sozlesme({ signed_at: "2026-10-03T09:00:00Z" })],
    });
    assert.equal(m.kazanilanToplam, 0);
    assert.equal(m.sozlesmeAdetToplam, 1, "ekimdeki sözleşme satış tutarına yine girer");
  });

  it("imza tarihli sözleşmesi olmayan kazanılmış talebi TAHMİN ETMEZ, ayrıca sayar", () => {
    const m = calistir({ talepler: [talep({ stage: "won", updated_at: "2026-10-14T09:00:00Z" })] });
    assert.equal(m.kazanilanToplam, 0);
    assert.equal(m.kazanimTarihsiz, 1);
    const ozet = sekme(personelSayfalari({ model: m, donemEtiket: "Bu ay" }), "Özet");
    assert.ok(ozet.satirlar.some((r) => String(r[0]).startsWith("Kazanılmış · imza tarihli sözleşmesi yok")));
  });

  it("aylık seri kartlarla aynı kapsamda: atanmamış iş ve talep sayılmaz", () => {
    const m = calistir({
      talepler: [talep({ stage: "won" }), talep({ id: "t2", stage: "won", assigned_employee_id: null })],
      sozlesmeler: [sozlesme({}), sozlesme({ opportunity_id: "t2" })],
      isler: [is({ status: "completed", delivered_at: "2026-10-20T09:00:00Z" }), is({ assigned_employee_id: null, status: "completed", delivered_at: "2026-10-21T09:00:00Z" })],
    });
    const ekim = m.aylik.find((a) => a.ay === "2026-10");
    assert.equal(ekim?.kazanilan, m.kazanilanToplam);
    assert.equal(ekim?.tamamlanan, m.tamamlananToplam);
    assert.deepEqual([ekim?.kazanilan, ekim?.tamamlanan], [1, 1]);
  });

  it("döviz sözleşmeyle kazanılan talep TRY modelinde de kazanılmıştır (tutar girmez)", () => {
    const usd = sozlesme({ signed_at: "2026-10-08T09:00:00Z" });
    const m = calistir({ talepler: [talep({ stage: "won" })], sozlesmeler: [], kazanimSozlesmeleri: [usd] });
    assert.equal(m.kazanilanToplam, 1);
    assert.equal(m.sozlesmeTutarToplam, 0);
  });

  /*
    İMZA ANINDAKİ TEMSİLCİ (11.12.2026). Eskiden sözleşme talebin
    BUGÜNKÜ sorumlusuna yazılıyordu; Hedefler ve prim imza anındaki
    temsilciye yazdığı için aynı ay iki ekranda iki ayrı rakam çıkıyordu.
  */
  it("sözleşmeyi İMZA ANINDAKİ temsilciye yazar", () => {
    const m = calistir({
      talepler: [talep({ id: "t1", assigned_employee_id: "e1" }), talep({ id: "t2", assigned_employee_id: "e2" })],
      sozlesmeler: [
        sozlesme({ opportunity_id: "t1", amount: 300_000, imza_temsilcisi_id: "e1" }),
        sozlesme({ opportunity_id: "t2", amount: 100_000, imza_temsilcisi_id: "e2" }),
      ],
      personel: [kisi({ id: "e1" }), kisi({ id: "e2", full_name: "Mehmet Demir" })],
    });
    const ayse = m.satis.find((s) => s.ad === "Ayşe Yılmaz")!;
    const mehmet = m.satis.find((s) => s.ad === "Mehmet Demir")!;
    assert.equal(ayse.sozlesmeTutari, 300_000);
    assert.equal(mehmet.sozlesmeTutari, 100_000);
    assert.equal(m.satis[0].ad, "Ayşe Yılmaz", "tutara göre sıralı");
  });

  it("imzadan sonra talebi devredilen sözleşme geçmiş ayda imzalayanda kalır; talep yeni sorumluda", () => {
    /* Ekim'de e1 imzaladı; talep Kasım'da e2'ye devredildi (bugünkü sorumlu e2). */
    const m = calistir({
      personel: [kisi({ id: "e1" }), kisi({ id: "e2", full_name: "Mehmet Demir" })],
      talepler: [talep({ id: "t1", assigned_employee_id: "e2", stage: "won" })],
      sozlesmeler: [sozlesme({ opportunity_id: "t1", amount: 200_000, imza_temsilcisi_id: "e1" })],
      hedefler: [{ employee_id: "e1", donem: "2026-10-01", tutar: 150_000 }],
    });
    const e1 = m.satis.find((s) => s.id === "e1")!;
    const e2 = m.satis.find((s) => s.id === "e2")!;
    assert.deepEqual([e1.sozlesmeAdet, e1.sozlesmeTutari], [1, 200_000]);
    assert.equal(e1.hedefGerceklesme !== null && Math.round(e1.hedefGerceklesme * 10) / 10, 133.3);
    assert.deepEqual([e2.sozlesmeAdet, e2.sozlesmeTutari], [0, 0]);
    assert.deepEqual([e1.talep, e2.talep, e2.kazanilan], [0, 1, 1], "talep ve kazanım bugünkü sorumluda");
  });

  it("talebi kimseye atanmamış ama imzalayanı kayıtlı sözleşme imzalayana yazılır, satırı açılır", () => {
    const m = calistir({
      talepler: [talep({ id: "t1", assigned_employee_id: null })],
      sozlesmeler: [sozlesme({ opportunity_id: "t1", imza_temsilcisi_id: "e1" })],
    });
    assert.equal(m.satis.length, 1);
    assert.deepEqual([m.satis[0].id, m.satis[0].sozlesmeTutari, m.satis[0].talep], ["e1", 200_000, 0]);
  });

  it("imza anındaki temsilcisi doğrulanamayan eski sözleşme kimseye yazılmaz (bugünkü sorumluya da), ayrıca sayılır", () => {
    const m = calistir({
      talepler: [talep({ id: "t1", assigned_employee_id: "e1" })],
      sozlesmeler: [sozlesme({ opportunity_id: "t1", amount: 25_000, imza_temsilcisi_id: null })],
    });
    assert.equal(m.sozlesmeTutarToplam, 0);
    assert.equal(m.satis[0].sozlesmeTutari, 0, "talebin bugünkü sorumlusuna da yazılmaz");
    assert.deepEqual(m.temsilcisizSozlesme, { adet: 1, tutar: 25_000 });
    const ozet = sekme(personelSayfalari({ model: m, donemEtiket: "Ekim 2026" }), "Özet");
    assert.ok(ozet.satirlar.some((r) => String(r[0]).startsWith("İmza anındaki temsilci doğrulanamadı · tutar")));
  });

  it("imzasız, dönem dışı ve imza tarihi eksik sözleşme yazılmaz; aynı kişinin iki sözleşmesi toplanır", () => {
    const m = calistir({
      sozlesmeler: [
        sozlesme({ status: "sent" }), sozlesme({ status: "draft" }),
        sozlesme({ signed_at: "2026-09-20T09:00:00Z" }),
        sozlesme({ signed_at: null, created_at: "2026-10-09T09:00:00Z" }),
        sozlesme({ amount: 100_000 }), sozlesme({ opportunity_id: "t2", amount: 250_000 }),
      ],
    });
    assert.deepEqual([m.satis[0].sozlesmeAdet, m.satis[0].sozlesmeTutari], [2, 350_000]);
    assert.deepEqual(m.temsilcisizSozlesme, { adet: 0, tutar: 0 });
  });

  it("kimseye atanmamış talebin dönemdeki kazanımı kişiye yazılmaz, ayrıca sayılır (kart RPR-02'den sebepsiz eksik kalmasın)", () => {
    const m = calistir({
      talepler: [talep({ stage: "won" }), talep({ id: "t2", stage: "won", assigned_employee_id: null })],
      sozlesmeler: [sozlesme({}), sozlesme({ opportunity_id: "t2", imza_temsilcisi_id: null })],
    });
    assert.deepEqual([m.kazanilanToplam, m.kazanilanAtanmamis], [1, 1]);
    const ozet = sekme(personelSayfalari({ model: m, donemEtiket: "Ekim 2026" }), "Özet");
    assert.ok(ozet.satirlar.some((r) => r[0] === "Kazanılan · talebi kimseye atanmamış (kişiye yazılmadı)" && (r[1] as { deger: number }).deger === 1));
  });

  it("Excel sütun ve özet etiketleri tarih ve temsilci esasını söylüyor", () => {
    const sayfalar = personelSayfalari({ model: calistir({ sozlesmeler: [sozlesme({})] }), donemEtiket: "Ekim 2026" });
    const ozet = sekme(sayfalar, "Özet");
    assert.ok(ozet.satirlar.some((r) => r[0] === "İmzalanan sözleşme tutarı (imza tarihi · imza anındaki temsilci)"));
    const satis = sekme(sayfalar, "Satış performansı");
    assert.ok(satis.sutunlar.some((c) => c.baslik === "Sözleşme tutarı (imza tarihi · imza anındaki temsilci)"));
  });

  it("unvan ve departmanı personel kaydından okur", () => {
    const m = calistir({
      talepler: [talep({})],
      personel: [kisi({ job_title: "Kıdemli Danışman", department_id: "d2" })],
    });
    assert.equal(m.satis[0].unvan, "Kıdemli Danışman");
    assert.equal(m.satis[0].departman, "Operasyon");
  });

  it("unvanı ve departmanı olmayanda çizgi gösterir", () => {
    const m = calistir({
      talepler: [talep({})],
      personel: [kisi({ job_title: null, department_id: null })],
    });
    assert.deepEqual([m.satis[0].unvan, m.satis[0].departman], ["—", "—"]);
  });
});

describe("personel raporu — operasyon tarafı", () => {
  it("devam eden, tamamlanan ve gecikeni ayrı sayar", () => {
    const m = calistir({ isler: [
      is({ due_date: "2026-09-20" }),
      is({ status: "completed", start_date: "2026-10-01", delivered_at: "2026-10-11T09:00:00Z" }),
      is({ status: "cancelled", due_date: "2026-08-01" }),
    ] });
    assert.equal(m.operasyon[0].aktifIs, 1);
    assert.equal(m.operasyon[0].geciken, 1);
    assert.equal(m.operasyon[0].tamamlanan, 1);
    assert.equal(m.operasyon[0].ortSureGun, 10);
  });

  it("başlangıcı olmayan işi ortalama süreye katmaz", () => {
    const m = calistir({ isler: [
      is({ status: "completed", start_date: null, delivered_at: "2026-10-11T09:00:00Z" }),
    ] });
    assert.equal(m.operasyon[0].tamamlanan, 1);
    assert.equal(m.operasyon[0].ortSureGun, null);
  });

  it("satış ve operasyon tabloları AYRI — tek puanda toplanmıyor", () => {
    /* Farklı iş yapan iki insanı aynı cetvelle ölçmek olurdu;
       şartnamenin kuralı da operasyon personelini satış rakamıyla
       değerlendirmemek. */
    const m = calistir({
      talepler: [talep({ assigned_employee_id: "e1" })],
      isler: [is({ assigned_employee_id: "e2" })],
      personel: [kisi({ id: "e1" }), kisi({ id: "e2", full_name: "Mehmet Demir", department_id: "d2" })],
    });
    assert.deepEqual(m.satis.map((s) => s.ad), ["Ayşe Yılmaz"]);
    assert.deepEqual(m.operasyon.map((o) => o.ad), ["Mehmet Demir"]);
  });

  it("iki işi de yapan kişi iki tabloda da görünür", () => {
    const m = calistir({ talepler: [talep({})], isler: [is({})] });
    assert.equal(m.satis.length, 1);
    assert.equal(m.operasyon.length, 1);
    assert.equal(m.atamasizPersonel, 0);
  });
});

describe("personel raporu — primler", () => {
  it("tahakkuk ve ödeneni ayrı tutar", () => {
    /* İkisini toplamak aynı primi iki kez saymak olurdu; bir prim
       bir ayda tahakkuk edip başka ayda ödenebiliyor. */
    const m = calistir({
      talepler: [talep({})],
      satisPrimleri: [
        prim({ commission_amount: 30_000, status: "accrued" }),
        prim({ commission_amount: 20_000, status: "paid", paid_at: "2026-10-20T09:00:00Z" }),
      ],
    });
    assert.equal(m.satis[0].primTahakkuk, 50_000);
    assert.equal(m.satis[0].primOdenen, 20_000);
    assert.equal(m.primTahakkuk, 50_000);
    assert.equal(m.primOdenen, 20_000);
  });

  it("iptal edilmiş primi hiçbir toplama katmaz", () => {
    const m = calistir({
      talepler: [talep({})],
      satisPrimleri: [prim({ commission_amount: 900_000, status: "cancelled" })],
    });
    assert.equal(m.satis[0].primTahakkuk, 0);
    assert.equal(m.primTahakkuk, 0);
  });

  it("başka dönemde ödenen primi bu döneme yazmaz", () => {
    const m = calistir({
      talepler: [talep({})],
      satisPrimleri: [prim({ status: "paid", accrued_at: "2026-09-10T09:00:00Z", paid_at: "2026-09-25T09:00:00Z" })],
    });
    assert.deepEqual([m.primTahakkuk, m.primOdenen], [0, 0]);
  });

  it("operasyon primini operasyon tablosuna yazar", () => {
    const m = calistir({
      isler: [is({})],
      operasyonPrimleri: [prim({ commission_amount: 15_000 })],
    });
    assert.equal(m.operasyon[0].primTahakkuk, 15_000);
    assert.equal(m.satis.length, 0, "satış tablosuna sızmıyor");
  });

  it("yalnızca primi olan kişiyi de listeye alır", () => {
    // Kaydı olmayan ama primi tahakkuk etmiş kişi gizlenmemeli.
    const m = calistir({ talepler: [talep({ assigned_employee_id: "e1" })], satisPrimleri: [prim({})] });
    assert.equal(m.satis.length, 1);
  });
});

describe("personel raporu — kadro ve Excel", () => {
  it("aktif personeli ve ataması olmayanı sayar", () => {
    const m = calistir({
      personel: [
        kisi({ id: "e1" }),
        kisi({ id: "e2", full_name: "Mehmet", employment_status: "active" }),
        kisi({ id: "e3", full_name: "Ayrılan", employment_status: "terminated" }),
      ],
      talepler: [talep({ assigned_employee_id: "e1" })],
    });
    assert.equal(m.aktifPersonel, 2, "ayrılan kadroda sayılmıyor");
    assert.equal(m.atamasizPersonel, 1, "Mehmet'e kayıt atanmamış");
  });

  it("dört sekme üretir ve satır uzunlukları tutar", () => {
    const model = calistir({
      talepler: [talep({ stage: "won", updated_at: "2026-10-14T09:00:00Z" })],
      sozlesmeler: [sozlesme({ amount: 500_000 })],
      isler: [is({ assigned_employee_id: "e2" })],
      personel: [kisi({ id: "e1" }), kisi({ id: "e2", full_name: "Mehmet Demir" })],
      satisPrimleri: [prim({ commission_amount: 25_000 })],
    });
    const sayfalar = personelSayfalari({ model, donemEtiket: "Bu ay" });
    assert.deepEqual(sayfalar.map((s) => s.ad), [
      "Özet", "Aylara göre", "Satış performansı", "Operasyon performansı",
    ]);
    for (const sayfa of sayfalar) {
      for (const satir of sayfa.satirlar) {
        assert.equal(satir.length, sayfa.sutunlar.length, `${sayfa.ad} sayfasında satır/sütun uyuşmuyor`);
      }
    }
    assert.equal(sayfalar[2].satirlar[0][8], 5000, "sözleşme tutarı lira");
    assert.equal(sayfalar[2].satirlar[0][6], 1, "dönüşüm oran");
  });

  it("boş kurumda çökmez", () => {
    const m = calistir({ personel: [] });
    assert.deepEqual([m.aktifPersonel, m.satis.length, m.operasyon.length, m.primTahakkuk], [0, 0, 0, 0]);
    assert.equal(m.aylik.length, 6);
  });
});

/*
  SON KABUL (10.12.2026): dönüşümün payı paydayla aynı talep kümesinden.
  Önceki dönem (Eylül) açılıp bu dönem (Ekim) kazanılan talep Kazanılan
  sütununa girer, dönüşüme girmez.
*/
describe("personel raporu — dönüşüm kohortu ve teslim tarihi boş kayıt", () => {
  it("önceki dönem açılıp bu dönem kazanılan talep dönüşümün payına girmez", () => {
    const m = calistir({ talepler: [
      talep({ id: "eski", stage: "won", created_at: "2026-09-20T09:00:00Z", updated_at: "2026-10-12T09:00:00Z" }),
      talep({ id: "yeni1", stage: "lead" }),
      talep({ id: "yeni2", stage: "lead" }),
    ], sozlesmeler: [sozlesme({ opportunity_id: "eski", signed_at: "2026-10-12T09:00:00Z" })] });
    const s = m.satis[0];
    assert.equal(s.talep, 2, "payda: Ekim'de açılan 2 talep");
    assert.equal(s.kazanilan, 1, "dönem toplamı: Ekim'de ilk imza");
    assert.equal(s.talepKazanilan, 0, "pay: Ekim'de açılandan kazanılan yok");
    assert.equal(s.donusum, 0, "eskiden 1 ÷ 2 = %50 yazıyordu");
  });

  it("yalnız önceki dönem talebi kazanıldıysa dönüşüm yok (eskiden 1 ÷ 0)", () => {
    const m = calistir({ talepler: [
      talep({ stage: "won", created_at: "2026-09-20T09:00:00Z", updated_at: "2026-10-12T09:00:00Z" }),
    ], sozlesmeler: [sozlesme({ signed_at: "2026-10-12T09:00:00Z" })] });
    assert.equal(m.satis[0].kazanilan, 1);
    assert.equal(m.satis[0].donusum, null);
  });

  it("teslim tarihi boş tamamlanmış iş son güncellemeyle sayılır ve ayrıca söylenir", () => {
    const m = calistir({ isler: [
      is({ status: "completed", delivered_at: null, updated_at: "2026-10-15T09:00:00Z" }),
      is({ status: "completed", delivered_at: "2026-10-16T09:00:00Z", updated_at: "2026-10-16T09:00:00Z" }),
      is({ status: "completed", delivered_at: null, updated_at: "2026-09-15T09:00:00Z" }),
    ] });
    assert.equal(m.tamamlananToplam, 2);
    assert.equal(m.teslimTarihsiz, 1);
  });
});
