/*
  KURUM VURGU RENGİ → MÜŞTERİ KİMLİK EKRANLARININ RENKLERİ (30.11.2026).

  Saf modül; testi tests/unit/kurum-vurgusu.test.ts.

  Eskiden türetilmiş tonlar CSS'te sabit color-mix oranlarıyla
  yazılıyordu (bağlantı = kurum rengi %72 + mürekkep). Oran bir renk
  için doğru, öteki için yanlıştı: sarı bir kurum renginde (#F2C230)
  "Şifremi unuttum" bağlantısı beyaz zeminde 2,9:1'de kalıyordu
  (gereken 4,5:1), odak halkası 3:1'in altındaydı. Düğme yazısının
  rengini de lib/tenant-theme'in readableOn'u seçiyordu; onun eşiği
  (parlaklık 0,45) orta tonlarda iki seçeneğin ZAYIF olanını veriyordu
  (#3FA9F5 üstünde beyaz yazı 2,6:1).

  Şimdi her ton ÖLÇÜLEREK bulunuyor: başlangıç rengi hedef zemine karşı
  WCAG kontrastı yeterli olana kadar adım adım koyulaştırılıyor ya da
  açılıyor. Böylece kurumun rengine en yakın OKUNUR ton seçiliyor;
  koyu lacivert gibi zaten yeterli bir renge dokunulmuyor.

  readableOn bilerek değiştirilmedi: panelin teması (tenant-theme) onu
  kullanıyor ve bu teslim yalnızca kimlik ekranlarını kapsıyor.

  Zeminler login-konsol.css'teki .kg-kimlik değerleriyle AYNI olmalı;
  birim testi ikisini karşılaştırır.
*/

export const ZEMIN = { acik: "#ffffff", koyu: "#0f1626" } as const;
export const MUREKKEP = { acik: "#141b2b", koyu: "#050c1a" } as const;
const BEYAZ = "#ffffff";
const KOYU_YAZI = "#0d2138";
const MARKA_LACIVERT = { acik: "#08142a", koyu: "#050c1a" } as const;
/* Marka alanındaki ikincil yazının rengi (login-konsol.css --kg-marka-soluk). */
export const MARKA_SOLUK = "#9eafc5";

type Rgb = [number, number, number];

function hexOku(hex: string): Rgb | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = Number.parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hexYaz([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((k) => Math.round(Math.min(255, Math.max(0, k))).toString(16).padStart(2, "0")).join("")}`;
}

function karistir(a: Rgb, b: Rgb, bOrani: number): Rgb {
  return [0, 1, 2].map((i) => a[i] * (1 - bOrani) + b[i] * bOrani) as Rgb;
}

function parlaklik([r, g, b]: Rgb): number {
  const kanal = (k: number) => {
    const s = k / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * kanal(r) + 0.7152 * kanal(g) + 0.0722 * kanal(b);
}

/** WCAG 2.x kontrast oranı (1–21). */
export function kontrast(a: string, b: string): number {
  const x = hexOku(a);
  const y = hexOku(b);
  if (!x || !y) return 1;
  const [acik, koyu] = [parlaklik(x), parlaklik(y)].sort((p, q) => q - p);
  return (acik + 0.05) / (koyu + 0.05);
}

/*
  `renk`i `hedef` yönünde %2'lik adımlarla kaydırır, `zemin`e karşı
  `esik` sağlanınca durur. Hedef siyah/beyaz olduğundan en geç %100'de
  sağlanır (beyaz zeminde siyah 21:1, koyu zeminde beyaz ~17:1).
*/
function okunurTon(renk: Rgb, hedef: string, zemin: string, esik: number): string {
  const h = hexOku(hedef)!;
  for (let oran = 0; oran <= 1.0001; oran += 0.02) {
    const aday = hexYaz(karistir(renk, h, oran));
    if (kontrast(aday, zemin) >= esik) return aday;
  }
  return hedef;
}

export type KurumVurgusu = {
  /** "acik": üstüne koyu yazı gereken renk. Marka alanı o zaman lacivert kalır. */
  ton: "acik" | "koyu";
  /** CSS değişkenleri; login-kurum.css bunları .kg- değişkenlerine bağlar. */
  degiskenler: Record<string, string>;
};

export function kurumVurgusu(renk: string | null | undefined): KurumVurgusu | null {
  const rgb = renk ? hexOku(renk) : null;
  if (!rgb) return null;
  const hex = hexYaz(rgb);

  /* Düğme: zemin kurum rengi; iki yazı renginden daha okunuru. İkisi de 4,5'e
     yetişmiyorsa (orta tonlar) zemin beyaz yazıya yetecek kadar koyulaşır. */
  const beyazla = kontrast(hex, BEYAZ);
  const koyuyla = kontrast(hex, KOYU_YAZI);
  let dugme = hex;
  let dugmeYazi = beyazla >= koyuyla ? BEYAZ : KOYU_YAZI;
  if (Math.max(beyazla, koyuyla) < 4.5) {
    dugme = okunurTon(rgb, "#000000", BEYAZ, 4.5);
    dugmeYazi = BEYAZ;
  }
  const ton: KurumVurgusu["ton"] = dugmeYazi === BEYAZ ? "koyu" : "acik";
  const dugmeRgb = hexOku(dugme)!;
  /* Üzerine gelince: yazı beyazsa koyulaşır, koyuysa açılır — kontrast düşmez. */
  const dugmeUzerinde = hexYaz(karistir(dugmeRgb, hexOku(ton === "koyu" ? "#000000" : BEYAZ)!, 0.12));

  /* Açık temada bağlantı ve odak: hafif vurgu zemininde (soft) bile 4,5. */
  const yumusak = hexYaz(karistir(hexOku(ZEMIN.acik)!, rgb, 0.1));
  const baglanti = okunurTon(rgb, MUREKKEP.acik, yumusak, 4.5);

  /* Koyu tema: düğme kurum renginden AÇILARAK bulunur, üstünde koyu yazı. */
  const koyuDugme = okunurTon(rgb, BEYAZ, MUREKKEP.koyu, 4.5);
  const koyuDugmeUzerinde = hexYaz(karistir(hexOku(koyuDugme)!, hexOku(BEYAZ)!, 0.14));
  const koyuYumusak = hexYaz(karistir(hexOku(ZEMIN.koyu)!, rgb, 0.22));
  const koyuBaglanti = okunurTon(rgb, BEYAZ, koyuYumusak, 4.5);

  /*
    Marka alanı: koyu kurum renginde rengin koyu bir tonu. Ölçü SOLUK
    yazı (#9eafc5) için 4,5: beyaz başlık ondan hep daha okunur. Önce
    beyaz için 7 aranıyordu; o zeminde soluk alt metin 3:1'e düşüyordu.
  */
  const markaZemin = (tema: "acik" | "koyu") => {
    if (ton === "acik") return MARKA_LACIVERT[tema];
    const taban = karistir(rgb, hexOku(MARKA_LACIVERT[tema])!, tema === "acik" ? 0.62 : 0.74);
    return okunurTon(taban, "#000000", MARKA_SOLUK, 4.5);
  };

  return {
    ton,
    degiskenler: {
      "--kv-birincil": dugme,
      "--kv-birincil-hover": dugmeUzerinde,
      "--kv-birincil-yazi": dugmeYazi,
      "--kv-baglanti": baglanti,
      "--kv-yumusak": yumusak,
      "--kv-marka-zemin": markaZemin("acik"),
      "--kv-k-birincil": koyuDugme,
      "--kv-k-birincil-hover": koyuDugmeUzerinde,
      "--kv-k-birincil-yazi": MUREKKEP.koyu,
      "--kv-k-baglanti": koyuBaglanti,
      "--kv-k-yumusak": koyuYumusak,
      "--kv-k-marka-zemin": markaZemin("koyu"),
    },
  };
}
