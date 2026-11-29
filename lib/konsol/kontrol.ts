/*
  KONSOL KONTROL AİLESİNİN SAF KARARLARI (29.11.2026).

  Kaynak: ArvoLab lib/os5/bilesen.ts. Orada gerekçe şöyle yazılı:
  bileşenler React'e bağlı, `tests/unit` React'e dokunamıyor; bu yüzden
  sınıf adı ve aria bağlantısı kararları ayrı bir saf modülde durur ki
  test ÜRETİMLE AYNI kodu sınasın, kendi kopyasını değil. ArvoOS'ta da
  aynı kural geçerli (AGENTS.md → Testler).

  Sınıflar `kb-` önekli ve değerleri app/panel/konsol-bilesen.css'ten
  geliyor: aile YALNIZCA Yönetim Merkezi'nde (.os-konsol) tanımlı,
  kiracı ekranlarına yayılmıyor.
*/

export type KDugmeTuru = "birincil" | "ikincil" | "sessiz" | "tehlike";
export type KDugmeBoyutu = "normal" | "sik";

/**
 * Düğmenin sınıfları. ArvoLab'daki `dugmeSinifi` ile birebir aynı karar;
 * yalnızca önek farklı (os5- → kb-).
 */
export function kDugmeSinifi({
  tur = "birincil",
  boyut = "normal",
  tamGenislik = false,
  ek,
}: {
  tur?: KDugmeTuru;
  boyut?: KDugmeBoyutu;
  tamGenislik?: boolean;
  ek?: string;
} = {}): string {
  const siniflar = ["kb-dugme", `kb-dugme--${tur}`];
  if (boyut === "sik") siniflar.push("kb-dugme--sik");
  if (tamGenislik) siniflar.push("kb-dugme--tam");
  if (ek) siniflar.push(ek);
  return siniflar.join(" ");
}

/** Alanın açıklama ve hata metinlerinin kimlikleri; ikisi de aynı kökten türer. */
export function kAlanKimlikleri(kok: string) {
  return { aciklama: `${kok}-aciklama`, hata: `${kok}-hata` };
}

/*
  aria-describedby: ÖNCE HATA, sonra açıklama. Ekran okuyucu ilk kimliği
  önce okuyor; alan hatalıyken kullanıcının önce NEYİN yanlış olduğunu
  duyması gerekir. Hiçbiri yoksa öznitelik hiç yazılmaz — boş metin
  geçersiz bir başvuru.
*/
export function kAciklamaBaglantisi(kok: string, { aciklama, hata }: { aciklama?: boolean; hata?: boolean }): string | undefined {
  const k = kAlanKimlikleri(kok);
  const liste = [hata ? k.hata : null, aciklama ? k.aciklama : null].filter(Boolean);
  return liste.length ? liste.join(" ") : undefined;
}

/*
  Bağlam seçicisinde klavye. ArvoLab'ın secici.tsx'indeki kalıbın saf
  hâli: karar burada, olay işleyicisi bileşende. Yerel <select> ile aynı
  his isteniyor — oklar, Home/End, PageUp/PageDown uçlara gider.
  Dönen değer yeni ETKİN sıra; tuş bu listede değilse null (olay
  tarayıcıya bırakılır).
*/
export function kSeciciTusu(tus: string, etkin: number, adet: number): number | null {
  if (adet <= 0) return null;
  switch (tus) {
    case "ArrowDown":
      return Math.min(adet - 1, etkin + 1);
    case "ArrowUp":
      return Math.max(0, etkin - 1);
    case "Home":
    case "PageUp":
      return 0;
    case "End":
    case "PageDown":
      return adet - 1;
    default:
      return null;
  }
}

/*
  HARFE BASARAK ARAMA (yerel <select> davranışı). Tek harf: aynı harfle
  başlayan BİR SONRAKİ seçeneğe geçer (aralarında dolaşmak için). Birden
  çok harf: baştan eşleşen ilk seçeneği bulur, yani "te" yazınca
  "Teslim" bulunur ve ikinci "e" seçimi kaydırmaz.

  `onceki` çağıranın tuttuğu arama durumu; 700 ms sessizlikten sonra
  sıfırlanır (tarayıcıların kendi eşiği).

  AYNI HARFE ÜST ÜSTE BASMAK dolaşmaktır, arama değil. Kaynaktaki
  (ArvoLab secici.tsx) `metin.length > 1 ? k - 1 : k` ayrımı tam bunu
  amaçlıyor ama tampon harfi biriktirdiği için amacına ulaşmıyordu:
  "Taslak" üzerindeyken ikinci "t" tamponu "tt" yapıyor, hiçbir etikete
  uymuyor ve etkin seçenek YERİNDE KALIYOR — yani "t"ye basarak
  "Teslim"e geçilemiyor. Tarayıcıların yerel <select>'i bu durumda
  tamponu tek harf sayıp bir sonrakine geçer; burada da öyle.
*/
export function kHarfleAra(
  harf: string,
  etiketler: string[],
  bas: number,
  onceki: { metin: string; zaman: number },
  simdi: number,
): { sira: number; durum: { metin: string; zaman: number } } {
  const metin = simdi - onceki.zaman > 700 ? harf : onceki.metin + harf;
  const durum = { metin, zaman: simdi };
  /* Tampon tek harfin yinelemesiyse ("ttt") aranan o harftir ve dolaşılır. */
  const yineleme = metin.length > 1 && [...metin].every((h) => h === metin[0]);
  const aranan = (yineleme ? metin[0] : metin).toLocaleLowerCase();
  const dolasilir = yineleme || metin.length === 1;
  const adet = etiketler.length;
  for (let k = 1; k <= adet; k++) {
    const i = ((bas < 0 ? 0 : bas) + (dolasilir ? k : k - 1) + adet) % adet;
    if (etiketler[i].toLocaleLowerCase().startsWith(aranan)) return { sira: i, durum };
  }
  return { sira: -1, durum };
}
