import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { crmModeli, crmSayfalari, kayipTarihleri, kazanimTarihleri, musteriAnahtari, type CrmSozlesmesi, type CrmTalebi, type CrmTeklifKarari } from "../../lib/rapor-crm";
import type { Donem } from "../../lib/rapor-donemi";

const EKIM: Donem = { startKey: "2026-10-01", endKey: "2026-10-31", key: "bu_ay" };

const talep = (o: Partial<CrmTalebi>): CrmTalebi => ({
  id: "t1", stage: "lead", source: "Google", lost_reason: null, estimated_value: 100_000,
  created_at: "2026-10-05T09:00:00Z", updated_at: "2026-10-05T09:00:00Z", ...o,
});
const sozlesme = (o: Partial<CrmSozlesmesi>): CrmSozlesmesi => ({
  id: "s1", opportunity_id: "t1", party_id: "c1", amount: 200_000, status: "signed",
  signed_at: "2026-10-10T09:00:00Z", created_at: "2026-10-10T09:00:00Z", ...o,
});

const calistir = (girdi: {
  talepler?: CrmTalebi[];
  sozlesmeler?: CrmSozlesmesi[];
  donem?: Donem;
  musteriler?: [string, string][];
  cariler?: [string, string][];
  kayipTarihi?: [string, string][];
}) => crmModeli({
  donem: girdi.donem ?? EKIM,
  talepler: girdi.talepler ?? [],
  sozlesmeler: girdi.sozlesmeler ?? [],
  musteriAdi: new Map(girdi.musteriler ?? [["t1", "Akademik Merkez"]]),
  cariAdi: new Map(girdi.cariler ?? [["c1", "Akademik Merkez"]]),
  kayipTarihi: new Map(girdi.kayipTarihi ?? []),
});

describe("CRM analitiği — huni", () => {
  it("akademik aşamaları da huniye katar", () => {
    /*
      Elle sayılan aşama listesi akademik kurumların aşamalarını
      tanımıyordu; ilerlemiş talepler "ulaşılamamış" sayılıyor ve
      dönüşüm olduğundan küçük çıkıyordu (24.10.2026).
    */
    const m = calistir({ talepler: [
      talep({ id: "a", stage: "academic_review" }),
      talep({ id: "b", stage: "proposal_ready" }),
      talep({ id: "c", stage: "work_opened" }),
      talep({ id: "d", stage: "lead" }),
    ] });
    assert.equal(m.yeniTalep, 4);
    assert.equal(m.temas, 3);
    assert.equal(m.nitelikli, 3);
    assert.equal(m.teklifli, 2, "proposal_ready ve work_opened");
    assert.equal(m.kazanilan, 1, "yalnızca work_opened son adımda");
    assert.equal(m.donusum, 25);
  });

  it("teklif KAYDI olan nitelikli talebi ayrıca sayar (kokpit kapsamı), huniye dokunmaz", () => {
    /*
      10.12.2026: CRM hunisinde "Teklife geçen 2", kokpitte "Teklif 4"
      görünüyordu. Huni talebin aşamasına bakıyor; kokpit teklif kaydına.
      Önizleme verisindeki durum: iki talep "İnceleme"de ama teklifi var.
    */
    const talepler = [
      talep({ id: "a", stage: "won" }),
      talep({ id: "b", stage: "pre_review" }),
      talep({ id: "c", stage: "proposal" }),
      talep({ id: "d", stage: "academic_review" }),
      talep({ id: "e", stage: "lead" }),
      talep({ id: "f", stage: "lost" }),
    ];
    const m = crmModeli({
      donem: EKIM, talepler, sozlesmeler: [sozlesme({ opportunity_id: "a" })],
      musteriAdi: new Map(), cariAdi: new Map(), kayipTarihi: new Map(),
      /* "e" nitelikli değil, "f" arşivde: teklifleri olsa da kokpit saymaz. */
      teklifKayitli: new Set(["b", "c", "d", "e", "f"]),
    });
    assert.equal(m.teklifli, 2, "aşamaya göre: won + proposal");
    assert.equal(m.teklifKaydiOlan, 4, "kayda göre: a (imzalı) + b + c + d");
    assert.equal(calistir({ talepler }).teklifKaydiOlan, null, "teklif kayıtları verilmediyse bilinmiyor");
  });

  it("dönem dışındaki talebi saymaz", () => {
    const m = calistir({ talepler: [talep({ created_at: "2026-09-25T09:00:00Z" })] });
    assert.equal(m.yeniTalep, 0);
    assert.equal(m.donusum, null);
  });

  it("kaybı doğrulanmış RET anına göre sayar", () => {
    /* Talep eski olabilir, kayıp kararı bu dönemde verilmiş olabilir.
       Kararın anı müşterinin reddi (Faz 19); eskiden `updated_at`'ti. */
    const m = calistir({
      talepler: [talep({ id: "a", stage: "lost", created_at: "2026-07-01T09:00:00Z", updated_at: "2026-10-12T09:00:00Z", lost_reason: "Fiyat" })],
      kayipTarihi: [["a", "2026-10-12T09:00:00Z"]],
    });
    assert.equal(m.yeniTalep, 0, "talep bu dönemde açılmadı");
    assert.equal(m.kayip, 1);
    assert.equal(m.kayipTarihsiz, 0);
    assert.equal(m.kayipSebepleri[0].ad, "Fiyat");
  });

  it("kayıp sebebi boşsa Belirtilmemiş grubuna düşer", () => {
    const m = calistir({ talepler: [talep({ stage: "lost", lost_reason: "  " })], kayipTarihi: [["t1", "2026-10-05T09:00:00Z"]] });
    assert.equal(m.kayipSebepleri[0].ad, "Belirtilmemiş");
    assert.equal(m.kayipSebepleri[0].pay, 100);
  });
});

describe("CRM analitiği — kaynaklar", () => {
  it("kaynak başına dönüşüm oranı hesaplar", () => {
    const m = calistir({ talepler: [
      talep({ id: "a", source: "Google", stage: "won" }),
      talep({ id: "b", source: "Google", stage: "lead" }),
      talep({ id: "c", source: "Referans", stage: "completed" }),
    ] });
    const google = m.kaynaklar.find((k) => k.ad === "Google")!;
    const referans = m.kaynaklar.find((k) => k.ad === "Referans")!;
    assert.equal(google.adet, 2);
    assert.equal(google.kazanilan, 1);
    assert.equal(google.donusum, 50);
    assert.equal(referans.donusum, 100);
  });

  it("kaynak yazım farkını tek grup yapar, ilk yazımı gösterir", () => {
    const m = calistir({ talepler: [
      talep({ id: "a", source: "Instagram" }),
      talep({ id: "b", source: "instagram " }),
    ] });
    assert.equal(m.kaynaklar.length, 1);
    assert.equal(m.kaynaklar[0].ad, "Instagram");
    assert.equal(m.kaynaklar[0].adet, 2);
  });

  it("kaynağı boş talebi ayrıca sayar", () => {
    const m = calistir({ talepler: [talep({ source: null }), talep({ id: "b", source: "" })] });
    assert.equal(m.kaynakBelirtilmemis, 2);
    assert.equal(m.kaynaklar[0].ad, "Belirtilmemiş");
  });

  it("kaynak paylarının toplamı yüzü verir", () => {
    const m = calistir({ talepler: [
      talep({ id: "a", source: "A" }), talep({ id: "b", source: "B" }),
      talep({ id: "c", source: "B" }), talep({ id: "d", source: "C" }),
    ] });
    assert.equal(Math.round(m.kaynaklar.reduce((t, k) => t + (k.pay ?? 0), 0)), 100);
    assert.equal(m.kaynaklar.reduce((t, k) => t + k.adet, 0), m.yeniTalep);
  });
});

describe("CRM analitiği — müşteriler ve tekrar satış", () => {
  it("tekrar eden müşteriyi ÖMÜR BOYU bakarak bulur", () => {
    /* Yalnızca dönem içine bakmak, iki yıllık bir müşteriyi "yeni"
       göstermek olurdu. */
    const m = calistir({ sozlesmeler: [
      sozlesme({ id: "eski", party_id: "c1", signed_at: "2025-03-10T09:00:00Z", amount: 100_000 }),
      sozlesme({ id: "yeni", party_id: "c1", signed_at: "2026-10-10T09:00:00Z", amount: 200_000 }),
      sozlesme({ id: "ilk", party_id: "c2", signed_at: "2026-10-12T09:00:00Z", amount: 50_000 }),
    ], cariler: [["c1", "Akademik Merkez"], ["c2", "Beta"]] });
    assert.equal(m.tekrarEden, 1);
    assert.equal(m.yeniMusteri, 1);
    assert.equal(m.tekrarOrani, 50);
  });

  it("yıl içinde iki kez imzalayanı da tekrar eden sayar", () => {
    /*
      İlk kural "dönemden ÖNCE de sözleşmesi varsa" diyordu ve dönem
      "Bu yıl" seçildiğinde 2026'da kurulmuş bir kurumda tekrar eden
      müşteri HİÇ çıkmıyordu (canlıda 25 ilk kez imzalayan, 0 tekrar
      eden görüldü). Doğru soru "daha önce de çalıştık mı".
    */
    const yil: Donem = { startKey: "2026-01-01", endKey: "2026-12-31", key: "bu_yil" };
    const m = calistir({
      donem: yil,
      sozlesmeler: [
        sozlesme({ id: "a", party_id: "c1", signed_at: "2026-03-10T09:00:00Z", amount: 100_000 }),
        sozlesme({ id: "b", party_id: "c1", signed_at: "2026-10-10T09:00:00Z", amount: 200_000 }),
        sozlesme({ id: "c", party_id: "c2", signed_at: "2026-10-12T09:00:00Z", amount: 50_000 }),
      ],
      cariler: [["c1", "Akademik Merkez"], ["c2", "Beta"]],
    });
    assert.equal(m.tekrarEden, 1, "aynı yıl iki iş yapan müşteri tekrar eden");
    assert.equal(m.yeniMusteri, 1);
    assert.equal(m.tekrarOrani, 50);
  });

  it("dönemde imzalamayan müşteriyi orana katmaz", () => {
    const m = calistir({ sozlesmeler: [
      sozlesme({ id: "eski", party_id: "c9", signed_at: "2025-01-10T09:00:00Z" }),
    ], cariler: [["c9", "Gama"]] });
    assert.deepEqual([m.yeniMusteri, m.tekrarEden], [0, 0]);
    assert.equal(m.tekrarOrani, null);
    // Ama ömür boyu listede duruyor.
    assert.equal(m.enDegerli.length, 1);
  });

  it("imzasız sözleşmeyi müşteri saymaz", () => {
    const m = calistir({ sozlesmeler: [
      sozlesme({ id: "a", status: "draft" }),
      sozlesme({ id: "b", status: "sent" }),
      sozlesme({ id: "c", status: "cancelled" }),
    ] });
    assert.deepEqual(m.enDegerli, []);
    assert.equal(m.musteriBasina, 0);
  });

  it("cari kaydı olmayan sözleşmeyi addan gruplar ve SAYISINI söyler", () => {
    /* Sessizce ada güvenmek, aynı müşteriyi iki müşteri gibi
       gösterip tekrar oranını olduğundan küçük yazardı. */
    const m = calistir({
      sozlesmeler: [
        sozlesme({ id: "a", party_id: null, opportunity_id: "t1", amount: 100_000 }),
        sozlesme({ id: "b", party_id: null, opportunity_id: "t2", amount: 50_000 }),
      ],
      musteriler: [["t1", "Akademik Merkez"], ["t2", "akademik  merkez"]],
    });
    assert.equal(m.kimliksizSozlesme, 2);
    assert.equal(m.enDegerli.length, 1, "yazım farkı tek müşteri");
    assert.equal(m.enDegerli[0].sozlesmeAdet, 2);
    assert.equal(m.enDegerli[0].cariId, null);
  });

  it("cari kimliği adı ezer — aynı ad iki cariyse iki müşteri", () => {
    const m = calistir({
      sozlesmeler: [
        sozlesme({ id: "a", party_id: "c1", amount: 100_000 }),
        sozlesme({ id: "b", party_id: "c2", amount: 60_000 }),
      ],
      cariler: [["c1", "Akademik Merkez"], ["c2", "Akademik Merkez"]],
    });
    assert.equal(m.enDegerli.length, 2);
    assert.equal(m.kimliksizSozlesme, 0);
  });

  it("en değerli müşteriyi tutara göre sıralar ve ilk/son işi verir", () => {
    const m = calistir({
      sozlesmeler: [
        sozlesme({ id: "a", party_id: "c1", amount: 100_000, signed_at: "2026-03-10T09:00:00Z" }),
        sozlesme({ id: "b", party_id: "c1", amount: 300_000, signed_at: "2026-10-10T09:00:00Z" }),
        sozlesme({ id: "c", party_id: "c2", amount: 250_000, signed_at: "2026-10-11T09:00:00Z" }),
      ],
      cariler: [["c1", "Akademik Merkez"], ["c2", "Beta"]],
    });
    assert.equal(m.enDegerli[0].ad, "Akademik Merkez");
    assert.equal(m.enDegerli[0].tutar, 400_000);
    assert.equal(m.enDegerli[0].ilkIs, "2026-03-10");
    assert.equal(m.enDegerli[0].sonIs, "2026-10-10");
    assert.equal(m.musteriBasina, 325_000);
  });

  it("imza tarihi eksik sözleşme ömür boyu müşteri listesinde, dönemde imzalayan sayısında yok (10.12.2026)", () => {
    /* Eskiden oluşturma gününe düşüp Ekim'in yeni müşterisi sayılıyordu (lib/imza-olcutu). */
    const m = calistir({ sozlesmeler: [
      sozlesme({ signed_at: null, created_at: "2026-10-09T09:00:00Z" }),
    ] });
    assert.equal(m.enDegerli[0].sozlesmeAdet, 1);
    assert.equal(m.yeniMusteri, 0);
  });
});

describe("CRM analitiği — aylık seri ve Excel", () => {
  it("aylık seri dönemden bağımsız altı ay", () => {
    const m = calistir({ talepler: [
      talep({ id: "a", created_at: "2026-08-10T09:00:00Z" }),
      talep({ id: "b", stage: "completed", created_at: "2026-07-01T09:00:00Z", updated_at: "2026-09-05T09:00:00Z" }),
    ] });
    assert.equal(m.aylik.length, 6);
    assert.equal(m.aylik.find((a) => a.ay === "2026-08")?.talep, 1);
    assert.equal(m.aylik.find((a) => a.ay === "2026-07")?.talep, 1);
    assert.equal(m.aylik.find((a) => a.ay === "2026-09")?.kazanilan, 0, "imza tarihli sözleşmesi yok: hiçbir aya yazılmaz");
    assert.equal(m.kazanimTarihsiz, 1, "ama sayısı biliniyor");
  });

  it("beş sekme üretir ve tarihleri tarih biçiminde yazar", () => {
    const model = calistir({
      talepler: [talep({ stage: "won", source: "Referans" })],
      sozlesmeler: [sozlesme({ amount: 400_000 })],
    });
    const sayfalar = crmSayfalari({ model, donemEtiket: "Bu ay" });
    assert.deepEqual(sayfalar.map((s) => s.ad), [
      "Özet", "Kaynaklar", "Kayıp sebepleri", "Aylara göre", "En değerli müşteriler",
    ]);
    const musteriSayfasi = sayfalar[4];
    assert.equal(musteriSayfasi.sutunlar[3].bicim, "tarih");
    assert.equal(musteriSayfasi.satirlar[0][3], "2026-10-10");
    const oku = (ad: string) => sayfalar[0].satirlar.find((r) => String(r[0]) === ad)?.[1];
    assert.deepEqual(oku("Müşteri başına ortalama toplam sözleşme değeri (tüm zamanlar, TRY)"), { deger: 4000, bicim: "para" });
    assert.deepEqual(oku("Kazanım oranı (kazanılan ÷ dönemde açılan)"), { deger: 1, bicim: "yuzde" });
  });

  it("boş kurumda sıfır döner, çökmez", () => {
    const m = calistir({});
    assert.deepEqual([m.yeniTalep, m.kazanilan, m.kayip, m.yeniMusteri, m.tekrarEden], [0, 0, 0, 0, 0]);
    assert.equal(m.donusum, null);
    assert.equal(m.tekrarOrani, null);
    const sayfalar = crmSayfalari({ model: m, donemEtiket: "Bu ay" });
    for (const sayfa of sayfalar) {
      for (const satir of sayfa.satirlar) assert.equal(satir.length, sayfa.sutunlar.length);
    }
  });

  it("müşteri anahtarı Türkçe küçültmeyle çalışır", () => {
    assert.equal(musteriAnahtari("  AKADEMİK   MERKEZ "), "akademik merkez");
  });
});

/*
  GEÇİŞ TARİHLERİ (10.12.2026, Faz 19). Eskiden aylık kazanım ve dönemsel
  kayıp `updated_at`'e bakıyordu; kazanılmış ya da kaybedilmiş talebin notu,
  telefonu veya (tetikleyiciyle yansıyan) cari adı düzenlenince kazanım/kayıp
  düzenlemenin ayına kayıyordu. Artık ilk imza ve müşteri reddi anı.
*/
describe("CRM analitiği — geçiş tarihleri", () => {
  const ARALIK: Donem = { startKey: "2026-12-01", endKey: "2026-12-31", key: "bu_ay" };
  const KASIM: Donem = { startKey: "2026-11-01", endKey: "2026-11-30", key: "gecen_ay" };
  const ret = (o: Partial<CrmTeklifKarari>): CrmTeklifKarari => ({
    opportunity_id: "k", status: "rejected", archive_reason: null,
    customer_responded_at: "2026-11-15T09:00:00Z", created_at: "2026-11-01T09:00:00Z", ...o,
  });

  it("talep sonradan düzenlenince kazanım ve kayıp ayı DEĞİŞMEZ", () => {
    const kazanilan = talep({ id: "w", stage: "won", created_at: "2026-10-20T09:00:00Z", updated_at: "2026-11-05T09:00:00Z" });
    const kaybedilen = talep({ id: "k", stage: "lost", created_at: "2026-10-20T09:00:00Z", updated_at: "2026-11-15T09:00:00Z", lost_reason: "Fiyat" });
    const sozlesmeler = [sozlesme({ opportunity_id: "w", signed_at: "2026-11-05T09:00:00Z" })];
    const kayipTarihi = kayipTarihleri([ret({})]);
    const hesapla = (talepler: CrmTalebi[], donem: Donem) => crmModeli({
      donem, talepler, sozlesmeler, musteriAdi: new Map(), cariAdi: new Map(), kayipTarihi,
    });
    const once = hesapla([kazanilan, kaybedilen], ARALIK);
    const onceKasim = hesapla([kazanilan, kaybedilen], KASIM);
    // Aralık'ta iki talebin notu düzenlendi: yalnızca updated_at ilerledi.
    const duzenli = [
      { ...kazanilan, updated_at: "2026-12-09T09:00:00Z" },
      { ...kaybedilen, updated_at: "2026-12-09T09:00:00Z" },
    ];
    const sonra = hesapla(duzenli, ARALIK);
    const sonraKasim = hesapla(duzenli, KASIM);

    assert.deepEqual(sonra.aylik, once.aylik, "aylık seri düzenlemeden etkilenmez");
    assert.equal(sonra.aylik.find((a) => a.ay === "2026-11")?.kazanilan, 1, "kazanım imza ayında (Kasım)");
    assert.equal(sonra.aylik.find((a) => a.ay === "2026-12")?.kazanilan, 0, "düzenleme ayına (Aralık) kaymaz");
    assert.equal(onceKasim.kayip, 1);
    assert.equal(sonraKasim.kayip, 1, "kayıp ret ayında (Kasım) kalır");
    assert.equal(sonra.kayip, 0, "düzenleme ayına (Aralık) kaymaz");
    assert.equal(sonra.kayipTarihsiz, 0, "tarihi bilinen kayıp tarihsiz sayılmaz");
  });

  it("kazanım = imzalı sözleşmelerin EN ERKEN imzası; imzasız ve iptal sayılmaz", () => {
    const harita = kazanimTarihleri([
      sozlesme({ id: "a", opportunity_id: "t1", signed_at: "2026-12-06T08:00:00Z" }),
      sozlesme({ id: "b", opportunity_id: "t1", signed_at: "2026-12-10T05:00:00Z" }),
      sozlesme({ id: "c", opportunity_id: "t2", status: "completed", signed_at: "2025-04-03T10:00:00Z" }),
      sozlesme({ id: "d", opportunity_id: "t3", signed_at: null }),
      sozlesme({ id: "e", opportunity_id: "t4", status: "cancelled", signed_at: "2026-12-01T10:00:00Z" }),
    ]);
    assert.equal(harita.get("t1"), "2026-12-06T08:00:00Z");
    assert.equal(harita.get("t2"), "2025-04-03T10:00:00Z", "dönemsel yeni sözleşme talebi yeniden kazandırmaz");
    assert.equal(harita.has("t3"), false, "imza tarihi boş: tahmin edilmez");
    assert.equal(harita.has("t4"), false);
  });

  it("kayıp = müşterinin SON reddi; sonra yeni teklif açıldıysa bilinmiyor", () => {
    const harita = kayipTarihleri([
      ret({ opportunity_id: "a", customer_responded_at: "2026-10-01T09:00:00Z" }),
      ret({ opportunity_id: "a", customer_responded_at: "2026-11-20T09:00:00Z", status: "archived", archive_reason: "rejected" }),
      ret({ opportunity_id: "b", customer_responded_at: "2026-10-01T09:00:00Z" }),
      ret({ opportunity_id: "b", status: "sent", customer_responded_at: null, created_at: "2026-10-05T09:00:00Z" }),
      ret({ opportunity_id: "c", customer_responded_at: null }),
      ret({ opportunity_id: "d", status: "archived", archive_reason: "accepted" }),
    ]);
    assert.equal(harita.get("a"), "2026-11-20T09:00:00Z");
    assert.equal(harita.has("b"), false, "retten sonra yeni teklif: talep yeniden canlandı");
    assert.equal(harita.has("c"), false, "personelin işaretlediği ret (müşteri yanıtı yok) doğrulanamaz");
    assert.equal(harita.has("d"), false);
  });

  it("tarihi doğrulanamayan kayıp ve kazanım hiçbir aya yazılmaz, sayısı verilir", () => {
    const m = crmModeli({
      donem: ARALIK,
      talepler: [
        // Elle kaybedildi'ye alınmış, Aralık'ta güncellenmiş: Aralık'ta kaybedilmiş olabilir.
        talep({ id: "k1", stage: "lost", created_at: "2026-11-20T09:00:00Z", updated_at: "2026-12-10T09:00:00Z" }),
        // Son hareketi Ekim: Aralık'ta kaybedilmiş olamaz.
        talep({ id: "k2", stage: "lost", created_at: "2026-09-20T09:00:00Z", updated_at: "2026-10-10T09:00:00Z" }),
        // İmza tarihi boş sözleşmeli kazanım.
        talep({ id: "w1", stage: "won", created_at: "2026-11-20T09:00:00Z", updated_at: "2026-12-10T09:00:00Z" }),
      ],
      sozlesmeler: [sozlesme({ opportunity_id: "w1", signed_at: null })],
      musteriAdi: new Map(), cariAdi: new Map(), kayipTarihi: new Map(),
    });
    assert.equal(m.kayip, 0, "tarih tahmin edilmez");
    assert.equal(m.kayipTarihsiz, 1, "yalnız dönemde olmuş olabilecek k1");
    assert.equal(m.aylik.reduce((t, a) => t + a.kazanilan, 0), 0);
    assert.equal(m.kazanimTarihsiz, 1);
    const ay = crmSayfalari({ model: m, donemEtiket: "Bu ay" })[3];
    assert.match(String(ay.satirlar.at(-1)?.[0]), /doğrulanamayan: 1 talep/);
  });
});

/*
  SON KABUL (10.12.2026): kart huniyi (dönemde açılan) söyler, yanında
  kazanım tarihine göre dönem kazanımı ayrı sayı. Eylül'de açılıp Ekim'de
  ilk imzası atılan talep huniye girmez, dönem kazanımına girer; sonradan
  yeni sözleşme (tekrar imza) kazanımı taşımaz.
*/
describe("CRM analitiği — huni ile dönem kazanımı ayrı", () => {
  it("açılış tarihi huni, ilk imza tarihi dönem kazanımı", () => {
    const m = calistir({
      talepler: [
        talep({ id: "eski", stage: "won", created_at: "2026-09-10T09:00:00Z", updated_at: "2026-10-12T09:00:00Z" }),
        talep({ id: "yeni", stage: "won", created_at: "2026-10-03T09:00:00Z", updated_at: "2026-10-20T09:00:00Z" }),
        talep({ id: "tekrar", stage: "won", created_at: "2026-03-03T09:00:00Z", updated_at: "2026-10-22T09:00:00Z" }),
      ],
      sozlesmeler: [
        sozlesme({ id: "s1", opportunity_id: "eski", signed_at: "2026-10-12T09:00:00Z" }),
        sozlesme({ id: "s2", opportunity_id: "yeni", signed_at: "2026-10-20T09:00:00Z" }),
        sozlesme({ id: "s3", opportunity_id: "tekrar", signed_at: "2026-04-01T09:00:00Z" }),
        sozlesme({ id: "s4", opportunity_id: "tekrar", signed_at: "2026-10-22T09:00:00Z" }),
      ],
    });
    assert.equal(m.kazanilan, 1, "huni: Ekim'de açılan kazanılmış talep");
    assert.equal(m.donemKazanim, 2, "dönem kazanımı: Ekim'de ilk imza (eski + yeni), tekrar imza değil");
  });
});
