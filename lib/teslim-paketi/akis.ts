import type { BelgeBlogu, BelgeMetni } from "@/lib/arvolab-belge";

/*
  TESLİM PAKETİ: ORTAK AKIŞ (14.12.2026).

  Word, PDF, erişilebilir HTML ve Markdown aynı sürümden üretiliyor ve
  aynı şeyi söylemeli: madde imleri, sıralı liste numaraları, başlık
  numaraları ve tablo başlık satırı dört çıktıda ayrı ayrı hesaplanırsa
  biri sapar (ArvoLab'da 26.09.2026'da asılı girinti üç çıktıdan birinde
  yoktu). Bu yüzden belge ağacı (lib/arvolab-belge belgeyiCoz) burada BİR
  KEZ düz bir akışa çevrilir; çıktılar yalnızca akışı çizer.
*/

export type Parca = { metin: string; kalin?: boolean; italik?: boolean; alti?: boolean } | { kesme: true };

export type AkisPara = {
  tur: "baslik" | "paragraf" | "madde" | "alinti";
  /** Başlık düzeyi 1–6. */
  seviye?: number;
  /** Başlık numarası ("2.1"); numaralandırma kapalıysa yok. */
  numara?: string;
  /** Liste derinliği (0 = liste dışı). */
  derinlik: number;
  /** Maddenin ilk paragrafındaki işaret: "•" ya da "3.". Maddenin sonraki paragrafları işaretsiz, aynı girintide. */
  isaret?: string;
  sirali?: boolean;
  parcalar: Parca[];
};

/* oranlar: sütun genişlik oranları (verilmezse eşit); boy: tablo yazı boyu (verilmezse gövdeden 1 pt küçük).
   İkisi de doçentlik raporu için eklendi (14.12.2026): altı sütunlu dökümde eşit sütun beyanı ezer. */
/** basTekrar (17.12.2026, iş raporu): tablo sayfaya bölünürse baştaki başlık satırları yeni sayfada yeniden basılır. */
export type AkisTablo = { tur: "tablo"; satirlar: { bas: boolean; hucreler: Parca[][] }[]; oranlar?: number[]; boy?: number; basTekrar?: boolean };
export type AkisOgesi = AkisPara | AkisTablo;

export type SayfaAyarlari = {
  sayfa: "A4" | "Letter";
  /** Kenar boşlukları santimetre. */
  ust: number; alt: number; sol: number; sag: number;
  sayfaNumarasi: boolean;
  baslikNumarasi: boolean;
};

const sayi = (x: unknown, varsayilan: number) => {
  const n = Number(x);
  return Number.isFinite(n) && n >= 0.5 && n <= 6 ? n : varsayilan;
};

/** Sürümün ayar anlık görüntüsü (ArvoLab yedekAl / arvoos_surum_kaydet). Ara paylaşım sürümünde ayar yok: A4, 2,5 cm. */
export function ayarlariOku(ham: unknown): SayfaAyarlari {
  const a = (typeof ham === "object" && ham !== null ? ham : {}) as Record<string, unknown>;
  const numara = a.heading_numbering;
  return {
    sayfa: typeof a.page_size === "string" && /letter/i.test(a.page_size) ? "Letter" : "A4",
    ust: sayi(a.margin_top_cm, 2.5), alt: sayi(a.margin_bottom_cm, 2.5),
    sol: sayi(a.margin_left_cm, 2.5), sag: sayi(a.margin_right_cm, 2.5),
    sayfaNumarasi: a.show_page_numbers !== false,
    baslikNumarasi: numara === true || (typeof numara === "string" && numara !== "" && numara !== "none" && numara !== "kapali"),
  };
}

const metinMi = (x: BelgeBlogu | BelgeMetni): x is BelgeMetni => !("cocuklar" in x);

/** Bir bloğun satır içi içeriği; iç içe blok varsa (hücrede paragraf) aralarına satır sonu konur. */
function parcalar(blok: BelgeBlogu): Parca[] {
  const sonuc: Parca[] = [];
  const yuru = (b: BelgeBlogu) => {
    b.cocuklar.forEach((c) => {
      if (metinMi(c)) sonuc.push("kesme" in c ? { kesme: true } : { ...c });
      else {
        if (sonuc.length && !("kesme" in sonuc[sonuc.length - 1])) sonuc.push({ kesme: true });
        yuru(c);
      }
    });
  };
  yuru(blok);
  return sonuc;
}

export function akisaCevir(bloklar: BelgeBlogu[], ayar: Pick<SayfaAyarlari, "baslikNumarasi">): AkisOgesi[] {
  const akis: AkisOgesi[] = [];
  const sayac = [0, 0, 0, 0, 0, 0];

  const blokYaz = (b: BelgeBlogu, derinlik: number, isaret?: string, sirali?: boolean) => {
    switch (b.tur) {
      case "baslik": {
        const seviye = b.seviye ?? 2;
        let numara: string | undefined;
        if (ayar.baslikNumarasi) {
          sayac[seviye - 1] += 1;
          for (let i = seviye; i < 6; i++) sayac[i] = 0;
          numara = sayac.slice(0, seviye).map((n) => (n === 0 ? 1 : n)).join(".");
        }
        akis.push({ tur: "baslik", seviye, numara, derinlik: 0, parcalar: parcalar(b) });
        return;
      }
      case "liste":
      case "sirali": {
        let no = 0;
        for (const madde of b.cocuklar) {
          if (metinMi(madde)) continue;
          no += 1;
          maddeYaz(madde, derinlik + 1, b.tur === "sirali" ? `${no}.` : "•", b.tur === "sirali");
        }
        return;
      }
      case "madde":
        maddeYaz(b, derinlik + 1, isaret ?? "•", sirali);
        return;
      case "alinti":
        for (const c of b.cocuklar) {
          if (metinMi(c)) continue;
          if (c.tur === "paragraf" || c.tur === "blok") akis.push({ tur: "alinti", derinlik, parcalar: parcalar(c) });
          else blokYaz(c, derinlik);
        }
        return;
      case "tablo": {
        const satirlar = b.cocuklar.filter((s): s is BelgeBlogu => !metinMi(s)).map((s) => {
          const hucreler = s.cocuklar.filter((h): h is BelgeBlogu => !metinMi(h));
          return { bas: hucreler.length > 0 && hucreler.every((h) => h.basHucre), hucreler: hucreler.map(parcalar) };
        }).filter((s) => s.hucreler.length);
        if (satirlar.length) akis.push({ tur: "tablo", satirlar });
        return;
      }
      default: {
        /* "blok": tanınmayan düğüm (görsel, dipnot vb.); içinde blok varsa onlar, yoksa metni paragraf olarak. */
        const icBloklar = b.cocuklar.filter((c): c is BelgeBlogu => !metinMi(c));
        if (b.tur === "blok" && icBloklar.length && icBloklar.length === b.cocuklar.length) {
          icBloklar.forEach((c) => blokYaz(c, derinlik));
          return;
        }
        akis.push({ tur: derinlik ? "madde" : "paragraf", derinlik, ...(isaret ? { isaret, sirali } : {}), parcalar: parcalar(b) });
      }
    }
  };

  const maddeYaz = (madde: BelgeBlogu, derinlik: number, isaret: string, sirali?: boolean) => {
    let ilk = true;
    for (const c of madde.cocuklar) {
      if (metinMi(c)) continue;
      if (c.tur === "liste" || c.tur === "sirali") {
        blokYaz(c, derinlik);
        continue;
      }
      if (c.tur === "paragraf" || c.tur === "blok") {
        akis.push({ tur: "madde", derinlik, ...(ilk ? { isaret, sirali } : {}), parcalar: parcalar(c) });
        ilk = false;
        continue;
      }
      blokYaz(c, derinlik);
    }
    if (ilk) akis.push({ tur: "madde", derinlik, isaret, sirali, parcalar: [] });
  };

  bloklar.forEach((b) => blokYaz(b, 0));
  return akis;
}

/** Düz metin (Markdown ve dosya özetleri için). */
export const parcaMetni = (p: Parca[]) => p.map((x) => ("kesme" in x ? "\n" : x.metin)).join("");
