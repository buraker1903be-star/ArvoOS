/*
  PDF'İN SAYFA SAYFA İŞLENİŞİ (15.12.2026, Doçentlik Hesaplayıcı uçtan
  uca). Personel "ArvoAI belgenin tamamını okudu mu?" sorusunun cevabını
  görmeli: hangi sayfa kaç kurala dayanak oldu, hangi sayfada okunamayan
  ya da anlamı belirsiz hüküm kaldı. Eskiden yalnızca kural listesi
  vardı; dipnot sayfası (Eğitim Bilimleri Tablo 1, s. 5: Q diliminin
  tanımı, "yayımlanmış makale" tanımı) hiçbir kurala bağlanmıyordu ve
  bunun okunup okunmadığı belli değildi.

  İki kaynaktan: ArvoAI'nın sayfa raporu (cikarim.sayfalar: ne okudu,
  neyi okuyamadı) ve DETERMİNİSTİK sayım (kaynakların sayfası). Model
  "okudum" dese de kurala bağlanmayan bir hüküm sayfası "incelemede"
  kalır; modelin sözüne güvenilmez.

  Saf modül; testi tests/unit/docentlik-hesaplayici.test.ts.
*/
import { anahtar, kurallarinKaynaklari, type BelgeMetni } from "./kaynak-denetimi";
import type { DesteklenmeyenKural, KriterKurallari, SayfaOkumasi } from "./puan";

export type SayfaDurumu = "islendi" | "incelemede";
export type SayfaKapsami = {
  url: string; ad: string; sayfa: number;
  /** Boşluksuz karakter sayısı (metni çıkarılamayan sayfa: taranmış görüntü). */
  karakter: number;
  /** Bu sayfaya dayanan kural sayısı. */
  kural: number;
  okuma: SayfaOkumasi | null;
  /** Okunamayan/belirsiz hüküm (model raporu + belirsiz/çelişkili işaretli kural). */
  belirsiz: number;
  durum: SayfaDurumu;
  neden: string | null;
};

/* Kural içermeyen sayfa türleri: kısaltma listesi ve boş sayfa kuralsız olabilir. */
const KURALSIZ_OLABILIR = new Set(["kisaltma", "bos"]);

export function sayfaKapsami(k: KriterKurallari, belgeler: BelgeMetni[]): SayfaKapsami[] {
  const yerler = kurallarinKaynaklari(k);
  const okumalar = k.cikarim?.sayfalar ?? [];
  const adlar = new Map((k.cikarim?.pdfler ?? []).map((p) => [p.url, p.ad]));
  const sira = [...new Set([...(k.cikarim?.pdfler ?? []).map((p) => p.url), ...belgeler.map((b) => b.url)])];
  const out: SayfaKapsami[] = [];
  for (const url of sira) {
    const belge = belgeler.find((b) => b.url === url);
    if (!belge) continue;
    belge.sayfalar.forEach((metin, i) => {
      const sayfa = i + 1;
      const burada = yerler.filter((y) => y.kaynak?.url === url && y.kaynak.sayfa === sayfa);
      const okuma = okumalar.find((o) => (o.url === url || !o.url) && o.sayfa === sayfa) ?? null;
      const isaretli = burada.filter((y) => y.kaynak?.belirsiz?.trim() || y.kaynak?.celiski?.trim()).length;
      const belirsiz = (okuma?.belirsiz?.length ?? 0) + isaretli;
      const karakter = anahtar(metin).length;
      let durum: SayfaDurumu = "islendi";
      let neden: string | null = null;
      // Sayfa üst bilgisi ("Sayfa 1 / 5") dışında metin yoksa: taranmış görüntü, ArvoAI okuyamadı.
      if (karakter < 40) { durum = "incelemede"; neden = "Sayfada metin çıkarılamadı (taranmış görüntü olabilir); sayfayı PDF'ten okuyun."; }
      else if (belirsiz) { durum = "incelemede"; neden = `${belirsiz} hüküm okunamadı ya da anlamı belirsiz`; }
      else if (!burada.length) {
        if (okuma && okuma.icerik.length && okuma.icerik.every((x) => KURALSIZ_OLABILIR.has(x))) neden = "Kural içermiyor";
        else { durum = "incelemede"; neden = okuma ? "Sayfadaki hükümler hiçbir kurala bağlanmadı" : "ArvoAI bu sayfayı raporlamadı ve hiçbir kural bu sayfaya dayanmıyor"; }
      }
      out.push({ url, ad: adlar.get(url) ?? "ÜAK belgesi", sayfa, karakter, kural: burada.length, okuma, belirsiz, durum, neden });
    });
  }
  return out;
}

/*
  ArvoAI'nın okuyamadığı ya da anlamını kesinleştiremediği hükümler
  "desteklenmeyen" kurala çevrilir: uzman çözene kadar set onaylanmaz ve
  maddesine bağlıysa o maddeyi kullanan adayın sonucu Kısmi ön hesaplama
  olur (lib/docentlik/on-hesap.ts). Kod sayfa ve sıradan: s3_belirsiz_1.
  Aynı alıntı ikinci kez eklenmez. Kurallar yerinde değiştirilir; eklenen
  sayı döner.
*/
export function belirsizleriIncelemeyeAl(k: KriterKurallari, okumalar: SayfaOkumasi[]): number {
  const liste: DesteklenmeyenKural[] = k.desteklenmeyen ?? [];
  const varolan = new Set(liste.map((d) => anahtar(d.kaynak?.alinti ?? "")));
  let eklenen = 0;
  for (const o of okumalar) {
    (o.belirsiz ?? []).forEach((b, i) => {
      const a = anahtar(b.alinti ?? "");
      if (!a || varolan.has(a)) return;
      varolan.add(a);
      const madde = typeof b.madde === "string" && /^m\d+$/.test(b.madde) ? b.madde : null;
      const yer = belirsizYeri(k, o, b);
      liste.push({
        ...(yer ? { yer } : {}),
        kod: `s${o.sayfa}_belirsiz_${i + 1}`,
        ad: `Okunamayan / belirsiz hüküm · s. ${o.sayfa}`,
        aciklama: b.neden?.trim() || "ArvoAI bu hükmün anlamını kesinleştiremedi.",
        kaynak: { url: o.url, sayfa: o.sayfa, bent: madde ? `Madde ${madde.slice(1)} · belirsiz hüküm` : `Sayfa ${o.sayfa} · belirsiz hüküm`, alinti: b.alinti.trim().slice(0, 600) },
      });
      eklenen++;
    });
  }
  if (eklenen) k.desteklenmeyen = liste;
  return eklenen;
}

/*
  Belirsiz hükmün nitelediği kural (16.12.2026): modelin verdiği yer
  setteki bir kural yeriyse o; değilse alıntı eşleşmesiyle — belirsiz
  cümle bir kuralın kaynak alıntısının içinde geçiyorsa (ya da tersi) o
  kural. Aynı sayfadaki ve en kısa (en özgül) alıntılı kural seçilir.
  Bulunamazsa null: hüküm eskisi gibi maddesine (madde) bağlanır.
*/
export function belirsizYeri(k: KriterKurallari, o: { sayfa: number; url: string }, b: { alinti: string; yer?: string }): string | null {
  const yerler = kurallarinKaynaklari(k).filter((y) => !y.yer.startsWith("destek:"));
  if (typeof b.yer === "string" && yerler.some((y) => y.yer === b.yer)) return b.yer;
  const a = anahtar(b.alinti ?? "");
  if (a.length < 20) return null;
  /* Kesişim: biri ötekinin içinde ya da ortak ardışık parça ≥ 40 karakter / kısa alıntının %60'ı (model alıntıyı bazen cümlenin ortasında keser). */
  const adaylar = yerler.flatMap((y) => {
    const ka = anahtar(y.kaynak?.alinti ?? "");
    if (ka.length < 20) return [];
    const ortak = ka.includes(a) || a.includes(ka) ? Math.min(ka.length, a.length) : enUzunOrtak(a, ka);
    return ortak >= Math.min(40, Math.ceil(Math.min(a.length, ka.length) * 0.6)) || ortak >= Math.min(a.length, ka.length) * 0.6 ? [{ y, ortak }] : [];
  });
  adaylar.sort((x, y) => Number(y.y.kaynak?.sayfa === o.sayfa) - Number(x.y.kaynak?.sayfa === o.sayfa) || y.ortak - x.ortak || (x.y.kaynak?.alinti ?? "").length - (y.y.kaynak?.alinti ?? "").length);
  return adaylar[0]?.y.yer ?? null;
}

/* En uzun ortak ardışık parça (iki satırlı dinamik programlama; alıntılar birkaç yüz karakter). */
function enUzunOrtak(a: string, b: string): number {
  let onceki = new Array<number>(b.length + 1).fill(0), en = 0;
  for (let i = 1; i <= a.length; i++) {
    const simdi = new Array<number>(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) if (a[i - 1] === b[j - 1]) { simdi[j] = onceki[j - 1] + 1; if (simdi[j] > en) en = simdi[j]; }
    onceki = simdi;
  }
  return en;
}

/* Modelin sayfa raporunu okur: tanınmayan alan düşer, sayfa numarası belgenin içinde kalır. */
export function sayfaRaporuOku(v: unknown, url: string, sayfaSayisi: number): SayfaOkumasi[] {
  if (!Array.isArray(v)) return [];
  const out: SayfaOkumasi[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const sayfa = typeof o.sayfa === "number" && Number.isInteger(o.sayfa) && o.sayfa >= 1 && o.sayfa <= sayfaSayisi ? o.sayfa : null;
    if (!sayfa || out.some((s) => s.sayfa === sayfa)) continue;
    const icerik = Array.isArray(o.icerik) ? o.icerik.filter((i): i is string => typeof i === "string").map((i) => i.slice(0, 30)).slice(0, 6) : [];
    const belirsiz = Array.isArray(o.belirsiz) ? o.belirsiz.flatMap((b) => {
      const r = b as Record<string, unknown> | null;
      return r && typeof r.alinti === "string" && r.alinti.trim().length >= 8
        ? [{ alinti: r.alinti.trim().slice(0, 600), neden: typeof r.neden === "string" ? r.neden.trim().slice(0, 300) : "", ...(typeof r.madde === "string" ? { madde: r.madde.slice(0, 6) } : {}), ...(typeof r.yer === "string" && /^[a-z_]+(:[\p{L}\p{N}_]+)?$/u.test(r.yer) ? { yer: r.yer.slice(0, 60) } : {}) }]
        : [];
    }).slice(0, 20) : [];
    out.push({ url, sayfa, icerik, ozet: typeof o.ozet === "string" ? o.ozet.trim().slice(0, 400) : "", belirsiz });
  }
  return out.sort((a, b) => a.sayfa - b.sayfa);
}
