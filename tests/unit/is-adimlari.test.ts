import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  adimZatenHedefte,
  ASAMA_EN_UZUN,
  SET_EN_COK,
  setAdiSorunu,
  VARSAYILAN_ADIMLAR,
  asamaliMi,
  asamalaraBol,
  gorevRozeti,
  ozetPenceresi,
  hatirlatilacaklar,
  hatirlatmaDurumu,
  hatirlatmaMetni,
  kodTuret,
  sablonSorunu,
  type HatirlatilacakAdim,
} from "@/lib/is-adimlari";

const adim = (over: Partial<HatirlatilacakAdim> = {}): HatirlatilacakAdim => ({
  id: "a1",
  workflow_id: "w1",
  organization_id: "o1",
  title: "Literatür 1. kısım",
  due_date: "2026-10-10",
  is_completed: false,
  reminder_state: null,
  assigned_employee_id: null,
  ...over,
});

describe("termin uyarısı", () => {
  test("geçmiş tarih gecikti, üç gün içi yaklaştı, ötesi sessiz", () => {
    assert.equal(hatirlatmaDurumu(adim({ due_date: "2026-10-09" }), "2026-10-10"), "overdue");
    assert.equal(hatirlatmaDurumu(adim({ due_date: "2026-10-10" }), "2026-10-10"), "due_soon");
    assert.equal(hatirlatmaDurumu(adim({ due_date: "2026-10-13" }), "2026-10-10"), "due_soon");
    assert.equal(hatirlatmaDurumu(adim({ due_date: "2026-10-14" }), "2026-10-10"), null);
  });

  test("biten adım ve tarihsiz adım uyarı üretmez", () => {
    assert.equal(hatirlatmaDurumu(adim({ due_date: "2026-01-01", is_completed: true }), "2026-10-10"), null);
    assert.equal(hatirlatmaDurumu(adim({ due_date: null }), "2026-10-10"), null);
  });

  test("bozuk tarih sessizce 'gecikti' sayılmıyor", () => {
    // Date.parse("2026-13-40") NaN verir; guard olmasaydı fark NaN olur ve
    // "NaN < 0" false döndüğü için adım sessizce hiç uyarılmazdı.
    assert.equal(hatirlatmaDurumu(adim({ due_date: "2026-13-40" }), "2026-10-10"), null);
    assert.equal(hatirlatmaDurumu(adim({ due_date: "2026-02-30" }), "2026-10-10"), null);
  });
});

describe("aynı uyarı iki kez gitmiyor", () => {
  test("durum değişmedikçe yeniden gönderilmez", () => {
    const liste = [
      adim({ id: "yeni", due_date: "2026-10-11", reminder_state: null }),
      adim({ id: "zaten", due_date: "2026-10-11", reminder_state: "due_soon" }),
    ];
    assert.deepEqual(hatirlatilacaklar(liste, "2026-10-10").map((s) => s.adim.id), ["yeni"]);
  });

  test("yaklaştıdan geciktiye geçince bir kez daha gider", () => {
    const liste = [adim({ id: "gecikti", due_date: "2026-10-09", reminder_state: "due_soon" })];
    const cikan = hatirlatilacaklar(liste, "2026-10-10");
    assert.equal(cikan.length, 1);
    assert.equal(cikan[0].durum, "overdue");
  });

  test("tamamlanan adım, işareti dursa bile listeye girmez", () => {
    const liste = [adim({ due_date: "2026-10-01", reminder_state: "due_soon", is_completed: true })];
    assert.deepEqual(hatirlatilacaklar(liste, "2026-10-10"), []);
  });
});

describe("bildirim metni", () => {
  test("gecikme, bugün ve kalan gün ayrı ayrı yazılır", () => {
    assert.match(hatirlatmaMetni("Analiz bölümü", "2026-10-08", "2026-10-10"), /2 gün gecikti/);
    assert.match(hatirlatmaMetni("Analiz bölümü", "2026-10-10", "2026-10-10"), /bugün teslim/);
    assert.match(hatirlatmaMetni("Analiz bölümü", "2026-10-13", "2026-10-10"), /3 gün kaldı/);
  });
});

describe("şablon denetimi", () => {
  const satir = (over = {}) => ({ code: "taslak", title: "Taslak ve kaynaklar", sort_order: 10, day_offset: 7, is_active: true, ...over });

  test("geçerli şablon sorunsuz", () => assert.equal(sablonSorunu([satir()]), null));

  test("aynı kod iki kez yazılamaz", () => {
    // Birincil anahtar (organization_id, code): veritabanı zaten reddeder ama
    // hata mesajı "duplicate key" olurdu; kullanıcı hangi satır olduğunu görmeli.
    assert.match(sablonSorunu([satir(), satir({ title: "Başka adım" })]) ?? "", /benzersiz/);
  });

  test("boş başlık, bozuk kod ve akıl dışı gün sayısı reddedilir", () => {
    assert.match(sablonSorunu([satir({ title: " " })]) ?? "", /adını yazın/);
    assert.match(sablonSorunu([satir({ code: "Taslak Kod" })]) ?? "", /kodu geçersiz/);
    assert.match(sablonSorunu([satir({ day_offset: -1 })]) ?? "", /gün sayısı/);
    assert.match(sablonSorunu([satir({ day_offset: 1.5 })]) ?? "", /gün sayısı/);
  });

  test("ofset boş bırakılabilir: tarihi belli olmayan adım", () => {
    assert.equal(sablonSorunu([satir({ day_offset: null })]), null);
  });
});

describe("başlıktan kod türetme", () => {
  test("Türkçe harfler ASCII'ye iniyor", () => {
    assert.equal(kodTuret("Literatür 1. kısım"), "literatur_1_kisim");
    assert.equal(kodTuret("İç Kontrol Yapılıyor"), "ic_kontrol_yapiliyor");
    assert.equal(kodTuret("Şablon Çalışması"), "sablon_calismasi");
  });

  test("büyük I ile İ karışmıyor", () => {
    /*
      toLocaleLowerCase("tr") "I"yı "ı" yapar, "ı" da ASCII'de "i"dir.
      Sırasıyla çevrilmezse "IŞIK" ile "Işık" aynı koda düşmez ve biri
      "k" gibi bir kırıntıya iner.
    */
    assert.equal(kodTuret("IŞIK"), kodTuret("Işık"));
    assert.equal(kodTuret("IŞIK"), "isik");
  });

  test("üretilen kod desene uyuyor ve çakışınca numaralanıyor", () => {
    assert.match(kodTuret("Sunum"), /^[a-z0-9_]{2,40}$/);
    assert.equal(kodTuret("Sunum", new Set(["sunum"])), "sunum_2");
    // Hiç harf içermeyen başlık boş koda düşerdi; desen 2 karakter istiyor.
    assert.equal(kodTuret("—"), "adim");
  });
});

describe("varsayılan adımlar", () => {
  test("sekiz adım, kodları benzersiz ve desene uygun", () => {
    // add_standard_operation_steps ile aynı liste: "varsayılanı kopyala"
    // düğmesi bunu yazıyor, ikisi ayrışırsa kurum başka bir şablon alır.
    assert.equal(VARSAYILAN_ADIMLAR.length, 8);
    assert.equal(VARSAYILAN_ADIMLAR[0].title, "İş Kabul Edildi");
    assert.equal(VARSAYILAN_ADIMLAR[7].title, "Evrak Teslimine Hazır");
    assert.equal(new Set(VARSAYILAN_ADIMLAR.map((a) => a.code)).size, 8);
    assert.ok(VARSAYILAN_ADIMLAR.every((a) => /^[a-z0-9_]{2,40}$/.test(a.code)));
  });
});

describe("aşama grupları", () => {
  const g = (phase_title: string | null, title: string) => ({ phase_title, title });

  test("ardışık aynı aşamalar tek grup, numaralar sırayla", () => {
    const gruplar = asamalaraBol([
      g("Hazırlık", "Tez Öneri Formu"),
      g("Hazırlık", "Etik Kurul İzin Dosyaları"),
      g("Veri ve Analiz", "Veri Toplama"),
      g("Veri ve Analiz", "Bulgular Bölümü"),
      g("Teslim", "Nihai Teslim"),
    ]);
    assert.deepEqual(gruplar.map((grup) => [grup.no, grup.baslik, grup.adimlar.length]), [
      [1, "Hazırlık", 2],
      [2, "Veri ve Analiz", 2],
      [3, "Teslim", 1],
    ]);
  });

  test("büyük/küçük harf ve fazla boşluk aynı aşamadır", () => {
    const gruplar = asamalaraBol([g("Veri ve Analiz", "a"), g("veri  ve analiz", "b")]);
    assert.equal(gruplar.length, 1);
    // Başlık İLK satırdan geliyor: kullanıcının yazdığı biçim korunmalı.
    assert.equal(gruplar[0].baslik, "Veri ve Analiz");
  });

  test("aşamasız görev kendi başlıksız grubunda, bulunduğu yerde kalır", () => {
    /*
      Sonradan elle eklenen görev (ör. müşteri isterse hazırlanan sunum)
      aşamasızdır. Listeden düşmemeli, başına da uydurma bir başlık
      konmamalı; numarasız bir grupta sırasında duruyor.
    */
    const gruplar = asamalaraBol([g("Hazırlık", "a"), g(null, "sunum"), g("Teslim", "b")]);
    assert.deepEqual(gruplar.map((grup) => [grup.no, grup.baslik]), [
      [1, "Hazırlık"],
      [null, null],
      [2, "Teslim"],
    ]);
  });

  test("aynı başlık listenin iki ayrı yerinde geçerse iki grup olur", () => {
    // Başlığa göre toplamak görevlerin SIRASINI bozardı; sıra akışın kendisi.
    const gruplar = asamalaraBol([g("Revizyon", "a"), g("Teslim", "b"), g("Revizyon", "c")]);
    assert.deepEqual(gruplar.map((grup) => grup.no), [1, 2, 3]);
  });

  test("hiç aşama yoksa tek grup ve ekran başlık basmaz", () => {
    const duz = [g(null, "a"), g(null, "b")];
    assert.equal(asamalaraBol(duz).length, 1);
    assert.equal(asamaliMi(duz), false);
    assert.equal(asamaliMi([g("Hazırlık", "a")]), true);
    // Yalnızca boşluktan ibaret başlık aşama sayılmaz.
    assert.equal(asamaliMi([g("   ", "a")]), false);
  });

  test("şablonda aşama adı 2–80 karakter; boş bırakılabilir", () => {
    const satir = (over = {}) => ({ code: "taslak", title: "Taslak", sort_order: 10, day_offset: 7, is_active: true, ...over });
    assert.equal(sablonSorunu([satir({ phase_title: "Hazırlık" })]), null);
    assert.equal(sablonSorunu([satir({ phase_title: "" })]), null);
    assert.equal(sablonSorunu([satir({ phase_title: null })]), null);
    assert.match(sablonSorunu([satir({ phase_title: "x" })]) ?? "", /aşama adı/);
    assert.match(sablonSorunu([satir({ phase_title: "x".repeat(ASAMA_EN_UZUN + 1) })]) ?? "", /aşama adı/);
  });
});

describe("çalışma türü", () => {
  test("ad 2–80 karakter olmalı", () => {
    assert.equal(setAdiSorunu("Tez"), null);
    assert.equal(setAdiSorunu("  Makale  "), null, "baştaki boşluk ayıklanmalı");
    assert.match(setAdiSorunu("T") ?? "", /2–80/);
    assert.match(setAdiSorunu("") ?? "", /2–80/);
    assert.match(setAdiSorunu("x".repeat(81)) ?? "", /2–80/);
  });

  test("tür sayısı sınırlı: sekmeler kaydırmalı şeride dönmesin", () => {
    assert.ok(SET_EN_COK >= 4, "tez, makale, ödev ve analiz en azından sığmalı");
    assert.ok(SET_EN_COK <= 20);
  });
});

/* Çift gönderim (10.11.2026): koşullu güncelleme sıfır satır etkilediğinde
   "zaten hedefte" mi yoksa yetki mi — sunucu bu kurala göre ayırıyor. */
describe("adım zaten hedef durumda mı", () => {
  test("tamamla: yalnızca done zaten hedefte", () => {
    assert.equal(adimZatenHedefte("done", true), true);
    for (const d of ["planned", "in_progress", "review"]) assert.equal(adimZatenHedefte(d, true), false, d);
  });
  test("geri al: done olmayan her durum zaten hedefte", () => {
    assert.equal(adimZatenHedefte("done", false), false);
    assert.equal(adimZatenHedefte("planned", false), true);
  });
  test("satır okunamadıysa (RLS) hedefte sayılmaz — sessiz başarı değil hata", () => {
    assert.equal(adimZatenHedefte(null, true), false);
    assert.equal(adimZatenHedefte(undefined, false), false);
  });
});

// İş detayı görev satırı (07.12.2026): termin uyarısı adımın durumunun önüne geçer.
test("gorevRozeti: tamam > gecikti > yaklaştı > adımın durumu; planlandı 'Bekliyor'", () => {
  const bugun = "2026-12-07";
  assert.deepEqual(gorevRozeti({ due_date: "2026-12-01", is_completed: true, status: "done" }, bugun), { etiket: "Tamamlandı", ton: "success", uyari: null });
  assert.equal(gorevRozeti({ due_date: "2026-12-06", is_completed: false, status: "in_progress" }, bugun).etiket, "Gecikti");
  assert.equal(gorevRozeti({ due_date: "2026-12-09", is_completed: false, status: "planned" }, bugun).etiket, "Yaklaştı");
  assert.equal(gorevRozeti({ due_date: null, is_completed: false, status: "planned" }, bugun).etiket, "Bekliyor");
  assert.equal(gorevRozeti({ due_date: "2026-12-30", is_completed: false, status: "review" }, bugun).etiket, "Kontrolde");
  // Tarih ileri alınınca gecikme kalkar: rozet yalnızca tarihe bakıyor.
  assert.equal(gorevRozeti({ due_date: "2026-12-20", is_completed: false, status: "planned" }, bugun).etiket, "Bekliyor");
});

test("ozetPenceresi: sıradaki görev pencerede, sınırlar içinde", () => {
  assert.deepEqual(ozetPenceresi(3, 1), { bas: 0, son: 3 });
  assert.deepEqual(ozetPenceresi(8, 0), { bas: 0, son: 4 });
  assert.deepEqual(ozetPenceresi(8, 2), { bas: 0, son: 4 });
  assert.deepEqual(ozetPenceresi(8, 5), { bas: 3, son: 7 });
  assert.deepEqual(ozetPenceresi(8, 7), { bas: 4, son: 8 });
  assert.deepEqual(ozetPenceresi(8, -1), { bas: 4, son: 8 });
});
