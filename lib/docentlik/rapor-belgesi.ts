import type { AkisOgesi, Parca } from "@/lib/teslim-paketi/akis";
import { donemAdi } from "./beyan";
import { puanYazisi } from "./puan";
import { SATIR_DURUM_ADI, type DocentlikRaporu, type RaporSatiri } from "./rapor";
import type { Karsilastirma } from "./karsilastirma";

/*
  DOÇENTLİK RAPORUNUN ORTAK METNİ (14.12.2026). Ekran (rapor sayfası) ve
  PDF aynı alanları, aynı etiketleri ve aynı sayı yazımını buradan alır:
  iki ayrı yerde kurulan "ön puan" yazısı, birinde "bilgi bekleyenler
  hariç" notunu düşürmenin en kolay yoluydu. Tarihler çağıranda Türkiye
  saatiyle biçimlenip metin olarak gelir (saf modül; saat dilimi yok).

  Saf modül: tests/unit/docentlik-rapor.test.ts.
*/
export type RaporBelgesiGirdisi = {
  aday: string;
  temelAlan: string | null;
  donem: string | null;
  deneme: boolean;
  setSurumu: { ad: string; surum: number } | null;
  rapor: DocentlikRaporu;
  karsilastirma: Karsilastirma | null;
  uzmanPuan: number | null;
  uzmanAd: string | null;
  kabulAd: string | null;
};

export type RaporAlani = { etiket: string; deger: string; not?: string };

export function onPuanYazisi(r: DocentlikRaporu): string {
  if (r.toplam === null) return r.kriterDurumu === "bekleniyor" ? "Kriter doğrulaması bekleniyor" : "Hesaplanmadı";
  return `${puanYazisi(r.toplam)} puan`;
}

/** Ayrı alanlar: temel alan/dönem, kriter seti sürümü, beyana dayalı ön puan, uzman onaylı puan, zorunlu koşullar. */
export function raporAlanlari(g: RaporBelgesiGirdisi): RaporAlani[] {
  const r = g.rapor;
  const karsilanan = r.kosullar.filter((k) => k.karsilaniyor).length;
  const kars = g.karsilastirma;
  return [
    { etiket: "Temel alan / dönem", deger: `${g.temelAlan ?? "—"} · ${donemAdi(g.donem)}` },
    {
      etiket: "Kriter seti sürümü",
      deger: g.setSurumu ? `${g.setSurumu.ad} · sürüm ${g.setSurumu.surum}` : "Kriter doğrulaması bekleniyor",
      not: r.kriterDurumu === "demo" ? "Demo tablo: yalnızca deneme (test verisi) formunda; resmî sonuç değildir." : undefined,
    },
    {
      etiket: "Beyana dayalı ön puan",
      deger: onPuanYazisi(r),
      not: r.toplam !== null && r.bilgiBekleyen > 0 ? `${r.bilgiBekleyen} satır bilgi bekliyor; toplam bu satırlar HARİÇ, sıfır sayılmadı.` : undefined,
    },
    {
      etiket: "Uzman onaylı puan",
      deger: g.uzmanPuan !== null ? `${puanYazisi(g.uzmanPuan)} puan${g.uzmanAd ? ` · ${g.uzmanAd}` : ""}` : "Uzman değerlendirmesi bekleniyor",
      not: kars
        ? kars.uzmanToplam === null ? "Uzman madde hesabı girilmedi; kabul açık."
          : kars.engel ? `Kabul açık: ${kars.engel}` : g.kabulAd ? `Madde ve toplamda birebir; kabulü kapatan: ${g.kabulAd}.` : "Madde ve toplamda birebir eşleşiyor."
        : undefined,
    },
    {
      etiket: "Zorunlu koşullar",
      deger: r.kosullar.length ? `${karsilanan} / ${r.kosullar.length} karşılanıyor` : r.kriterDurumu === "bekleniyor" ? "Kriter doğrulaması bekleniyor" : "—",
    },
  ];
}

export const kaynakYazisi = (s: { kaynak: { url: string; sayfa: number } | null }) => (s.kaynak ? `ÜAK PDF s. ${s.kaynak.sayfa}` : "—");
export const satirPuanYazisi = (s: RaporSatiri) => (s.puan === null ? SATIR_DURUM_ADI[s.durum] : puanYazisi(s.puan));

const m = (metin: string, kalin = false): Parca[] => [{ metin, kalin }];
const p = (metin: string): AkisOgesi => ({ tur: "paragraf", derinlik: 0, parcalar: m(metin) });
const b = (metin: string, seviye = 2): AkisOgesi => ({ tur: "baslik", seviye, derinlik: 0, parcalar: m(metin) });

/** PDF akışı: ekrandakiyle aynı alanlar ve aynı satırlar. */
export function raporAkisi(g: RaporBelgesiGirdisi, ust: { raporNo: string; tarih: string; teslimTarihi: string }): AkisOgesi[] {
  const r = g.rapor;
  const akis: AkisOgesi[] = [
    b("Doçentlik Ön Değerlendirme Raporu", 1),
    { tur: "paragraf", derinlik: 0, parcalar: [{ metin: "Aday: ", kalin: true }, { metin: g.aday }, { kesme: true }, { metin: "Rapor no: ", kalin: true }, { metin: ust.raporNo }, { metin: " · Rapor tarihi: ", kalin: true }, { metin: ust.tarih }, { metin: " · Teslim: ", kalin: true }, { metin: ust.teslimTarihi }] },
  ];
  if (g.deneme) akis.push(p("DENEME · test verisi: bu rapor gerçek bir aday değerlendirmesi değildir."));
  akis.push({ tur: "tablo", oranlar: [1, 2], satirlar: raporAlanlari(g).map((a) => ({ bas: false, hucreler: [m(a.etiket, true), a.not ? [{ metin: a.deger }, { kesme: true }, { metin: a.not, italik: true }] : m(a.deger)] })) });
  for (const u of r.uyarilar) akis.push({ tur: "madde", derinlik: 1, isaret: "•", parcalar: m(u) });

  akis.push(b("Satır satır döküm"));
  if (r.satirlar.length) {
    akis.push({
      tur: "tablo", boy: 8, oranlar: [3.2, 1.6, 2.6, 1.1, 1.2],
      satirlar: [
        { bas: true, hucreler: [m("Beyan"), m("ÜAK bendi"), m("Hesaplama"), m("Sayılan puan"), m("PDF kaynak sayfası")] },
        ...r.satirlar.map((s) => ({ bas: false, hucreler: [
          s.not ? [{ metin: `${s.bolum}: ${s.beyan}` }, { kesme: true }, { metin: s.not, italik: true }] as Parca[] : m(`${s.bolum}: ${s.beyan}`),
          m([s.madde, s.bent].filter(Boolean).join(" · ") || "—"),
          m(s.hesaplama),
          m(satirPuanYazisi(s), s.durum === "sayildi"),
          m(kaynakYazisi(s)),
        ] })),
      ],
    });
  } else akis.push(p("Beyanda satır yok."));

  if (r.maddeler.length) {
    akis.push(b("Madde toplamları"));
    akis.push({
      tur: "tablo", boy: 8.5, oranlar: [3, 1.3, 1, 1, 1.3],
      satirlar: [
        { bas: true, hucreler: [m("Madde"), m("ÜAK bendi"), m("Ham"), m("Sayılan"), m("PDF kaynak sayfası")] },
        ...r.maddeler.map((x) => ({ bas: false, hucreler: [m(`${x.kod} · ${x.ad}`), m(x.bent ?? "—"), m(puanYazisi(x.ham)), m(`${puanYazisi(x.sayilan)}${x.tavan !== null ? ` / tavan ${puanYazisi(x.tavan)}` : ""}`, true), m(kaynakYazisi(x))] })),
        { bas: true, hucreler: [m("Toplam"), m(""), m(""), m(onPuanYazisi(r)), m("")] },
      ],
    });
  }
  if (r.kosullar.length) {
    akis.push(b("Zorunlu koşullar"));
    akis.push({
      tur: "tablo", boy: 8.5, oranlar: [2.6, 1, 2.4, 1.3, 1.2],
      satirlar: [
        { bas: true, hucreler: [m("Koşul"), m("Durum"), m("Mevcut / eksik"), m("ÜAK bendi"), m("PDF kaynak sayfası")] },
        ...r.kosullar.map((k) => ({ bas: false, hucreler: [m(k.ad), m(k.karsilaniyor ? "Karşılanıyor" : "Karşılanmıyor", true), m(k.eksik ? `${k.mevcut} · eksik: ${k.eksik}` : k.mevcut), m(k.bent ?? "—"), m(kaynakYazisi(k))] })),
      ],
    });
  }
  if (r.ekSorular.length) {
    akis.push(b("Ek soru raporu"));
    akis.push({
      tur: "tablo", boy: 8, oranlar: [1.4, 1.8, 3, 2.2],
      satirlar: [
        { bas: true, hucreler: [m("ÜAK maddesi"), m("Eksik bilgi / belge"), m("Adaya sorulacak"), m("Neden önemli")] },
        ...r.ekSorular.map((q) => ({ bas: false, hucreler: [m(q.madde), m(q.eksik), m(q.soru), m(q.neden)] })),
      ],
    });
  }
  akis.push(p("Bu rapor adayın beyanına dayalı bir ön değerlendirmedir; ÜAK başvurusunun sonucu hakkında taahhüt içermez. Puanlar teslimde kaydedilen hesaptan alınmıştır; belirsiz bilgi sıfır sayılmaz, “Bilgi bekleniyor” olarak yazılır."));
  return akis;
}
