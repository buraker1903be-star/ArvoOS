/*
  ÜAK TABLO PDF'İNİN KİMLİĞİ (15.12.2026): tablo numarası, temel alan ve
  başvuru dönemi, PDF'in KENDİ metninden ve kanıtıyla (sayfa + metin).

  Eskiden yönetici bunları PDF'i yüklerken elle seçiyordu: Eğitim
  Bilimleri PDF'i Sağlık Bilimleri seti olarak yüklenebiliyor, dönem ise
  belgede hiç yazmasa da "PDF'in dönemi" diye seçiliyordu. Artık:
    - tablo + temel alan PDF'in başlığından okunur; okunamazsa yükleme
      reddedilir (hangi sete bağlanacağı belirsiz kalmasın);
    - dönem yalnızca metinde açıkça yazıyorsa ("2027 Mart Dönemi")
      alınır. Yazmıyorsa (Eğitim Bilimleri Tablo 1 gibi) ya da iki farklı
      dönem geçiyorsa TAHMİN EDİLMEZ: taslak "Dönem doğrulanmalı" olur ve
      personel dönemi ÜAK duyurusundan doğrular.
  ArvoAI de aynı bilgileri önerir; çağıran ikisini karşılaştırır ve
  farkı çelişki olarak gösterir. Kanıt burada, deterministik.

  Saf modül; testi tests/unit/docentlik-uak-belge.test.ts.
*/
import { TEMEL_ALANLAR } from "./beyan";

/*
  Bir yüklemede en çok kaç PDF, toplam kaç bayt. Sunucu işlemi
  (kriter-actions.ts) ve yükleme çekmecesinin dosya seçicisi AYNI değeri
  okur: eskiden çekmece sınırı kendi yazısında ("en çok 6", "5 MB")
  tekrarlıyordu, sunucu sabiti ayrıydı. Gövde sınırı 6 MB (next.config.ts).
*/
export const UAK_PDF_SINIRI = { adet: 6, toplam: 5 * 1024 * 1024 } as const;

export type DonemKaniti = { donem: string; sayfa: number; metin: string };
export type BelgeKimligi = {
  tabloNo: number | null;
  temelAlan: (typeof TEMEL_ALANLAR)[number] | null;
  /** Başlığın PDF'teki yazılışı (kanıt). */
  baslik: string | null;
  /** Kesin dönem: metinde tek bir dönem açıkça yazıyorsa. */
  donem: string | null;
  /** Metinde geçen bütün dönem ifadeleri (ikiden fazla farklıysa dönem null). */
  donemKanitlari: DonemKaniti[];
};

/* PDF çıkarıcısı sözcük içine boşluk koyabiliyor ("E ğ itim", "kayd ıyla"): karşılaştırmada boşluk yok, harfler Türkçe büyük. */
const sikistir = (m: string) => m.normalize("NFC").replace(/\s+/g, "").toLocaleUpperCase("tr");

/*
  Alan adı karşılaştırması şapkayı (â, î, û) yok sayar. ÜAK kendi
  belgesinde iki yazımı da kullanıyor: Tablo 11'in başlığı "SOSYAL,
  BEŞERİ VE İDARİ BİLİMLER", listemizdeki ad "Sosyal, Beşerî ve İdari
  Bilimler". Eskiden (16.12.2026'ya kadar) "Î" ile "İ" ayrı harf
  sayılıyordu: Sosyal Bilimler PDF'i "başlıkta temel alan okunamadı"
  diye reddediliyor, hiçbir sosyal bilimler seti yüklenemiyordu. Yalnızca
  şapka indirilir; ğ, ş, ç, ö, ü ve İ'nin noktası alan adlarını
  ayırdığı için kalır. İndirme büyük harfe çevirmeden ÖNCE yapılır:
  "Î" Unicode'da noktasız I'nın şapkalısı, Türkçede ise karşılığı "İ".
*/
const SAPKASIZ: Record<string, string> = { â: "a", î: "i", û: "u", Â: "A", Î: "İ", Û: "U" };
const alanAnahtari = (m: string) => sikistir(m.normalize("NFC").replace(/[âîûÂÎÛ]/g, (h) => SAPKASIZ[h]));

const ALANLAR = TEMEL_ALANLAR.map((a) => ({ ad: a, anahtar: alanAnahtari(a) }));

/** Bir yazımı listedeki temel alan adına çevirir (boşluk, büyük/küçük harf ve şapka farkı yok sayılır); tanınmazsa null. */
export function temelAlanAdi(ad: string): (typeof TEMEL_ALANLAR)[number] | null {
  const anahtar = alanAnahtari(ad);
  return ALANLAR.find((a) => a.anahtar === anahtar)?.ad ?? null;
}

export function belgeKimligi(sayfalar: string[]): BelgeKimligi {
  let tabloNo: number | null = null;
  let temelAlan: BelgeKimligi["temelAlan"] = null;
  let baslik: string | null = null;
  // Başlık ilk iki sayfada aranır; dipnottaki "Tablo 1'de" gibi atıflar karışmasın diye "TEMEL ALANI" ile birlikte.
  for (const [i, sayfa] of sayfalar.slice(0, 2).entries()) {
    const m = /T\s*A\s*B\s*L\s*O\s*(\d{1,2})\s*\.\s*([^\n]{3,160}?)\s*T\s*E\s*M\s*E\s*L\s*A\s*L\s*A\s*N/iu.exec(sayfa);
    if (!m) continue;
    tabloNo = Number(m[1]);
    baslik = m[0].replace(/\s+/g, " ").trim();
    const ad = alanAnahtari(m[2]);
    // En uzun eşleşen alan ("Eğitim Bilimleri ve Öğretmen Yetiştirme" eski adı da Eğitim Bilimleri'ne düşer).
    temelAlan = ALANLAR.filter((a) => ad.startsWith(a.anahtar)).sort((x, y) => y.anahtar.length - x.anahtar.length)[0]?.ad ?? null;
    void i;
    break;
  }
  const donemKanitlari: DonemKaniti[] = [];
  /*
    Dönem ifadesi SIKIŞTIRILMIŞ metinde aranır: Chromium/Word çıktısında
    harfler aralıklı gelebiliyor ("2 0 2 7  M a r t  D ö n e m i"); kanıt
    metni okunur biçimde yeniden yazılır, sayfası belgedeki sayfadır.
  */
  sayfalar.forEach((sayfa, i) => {
    for (const m of sikistir(sayfa).matchAll(/(20\d\d)(MART|EKİM)DÖNEMİ|(MART|EKİM)(20\d\d)DÖNEMİ/gu)) {
      const yil = m[1] ?? m[4];
      const ay = m[2] ?? m[3];
      donemKanitlari.push({ donem: `${yil}-${ay === "MART" ? "03" : "10"}`, sayfa: i + 1, metin: `${yil} ${ay === "MART" ? "Mart" : "Ekim"} Dönemi` });
    }
  });
  const farkli = [...new Set(donemKanitlari.map((k) => k.donem))];
  return { tabloNo, temelAlan, baslik, donem: farkli.length === 1 ? farkli[0] : null, donemKanitlari };
}

/*
  ÜAK belgelerinin adresi /documents/documents/<onaltılık>.pdf. Dosya adı
  bu kalıptaysa adres önerilir (personel yine görür, değiştirebilir);
  değilse boş kalır ve elle yazılır. Uydurma adres üretilmez.
*/
export function uakAdresiOnerisi(dosyaAdi: string): string {
  return /^[0-9a-f]{10,16}\.pdf$/i.test(dosyaAdi) ? `https://www.uak.gov.tr/documents/documents/${dosyaAdi.toLowerCase()}` : "";
}

/*
  Sayfa süsü (ArvoLab lib/ai/uak-tablosu.ts → sayfaSusunuAyikla'dan
  taşındı, 15.12.2026): ÜAK PDF'lerinin her sayfasındaki aralıklı başlık
  ("Ü n i v e r s i t e l e r a r a s ı …") ve "Sayfa 1 / 5" satırı.
  Tablonun parçası değiller; modele giden metinden çıkarılır. Kaynak
  denetimi YİNE tam sayfa metniyle yapılır (alıntı birebir olmalı).
*/
export const sayfaSusunuAyikla = (metin: string) =>
  metin.split("\n").filter((s) => !/^\s*(Ü n i v e r s i t e|S\s*a\s*y\s*f\s*a\s+\d+\s*\/\s*\d+\s*$|-- \d+ of \d+ --)/.test(s)).join("\n");
