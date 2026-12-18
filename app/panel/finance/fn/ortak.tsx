import Link from "next/link";
import { duzeltmeDegeri, type DuzeltmeIslemi, type DuzeltmeTuru } from "@/lib/finans/duzeltme";
import type { ReactNode } from "react";
import { randomUUID } from "node:crypto";
import { paraYaz } from "@/lib/para";
import { KartBilgisi, TekrarDene } from "./istemci";
import "../../components/ui/os5-bilesenler.css";
import "../../components/kayit-formu.css";
import "./finans.css";

/*
  FİNANS EKRANLARININ ORTAK PARÇALARI (08.12.2026). Genel Bakış,
  Müşteriler, Tahsilatlar, İş Maliyetleri, Ödemeler ve Faturalar aynı
  başlık, özet kartı, sekme, durum rozeti ve hata kutusunu kullanır;
  her ekran kendi tablosunu .fn-tablo sınıflarıyla çizer.
*/

/** Kuruş → "₺68.400,00". TRY dışı birim kendi kodunu taşır, toplanmaz. */
export const tl = (kurus: number, birim = "TRY") => paraYaz({ altBirim: Math.round(Number(kurus)), paraBirimi: birim === "USD" ? "USD" : "TRY" });
export const gunYaz = (gun: string | null | undefined) => (gun ? new Date(`${gun.slice(0, 10)}T12:00:00Z`).toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Istanbul" }) : "—");
export const gunKisa = (gun: string | null | undefined) => (gun ? new Date(`${gun.slice(0, 10)}T12:00:00Z`).toLocaleDateString("tr-TR", { day: "numeric", month: "short", timeZone: "Europe/Istanbul" }) : "—");

export type Okuma<T> = { veri: T; hata: false } | { veri: null; hata: true };
/** Okuma hatası kartın kendi durumu; boş liste ayrı (Operasyon Genel Bakış ile aynı kural). */
export async function oku<T>(ad: string, f: () => Promise<T> | T): Promise<Okuma<T>> {
  try { return { veri: await f(), hata: false }; }
  catch (hata) { console.error(`[finans] ${ad} okunamadı:`, hata); return { veri: null, hata: true }; }
}

export function FnBaslik({ baslik, aciklama, children }: { baslik: string; aciklama?: string; children?: ReactNode }) {
  return (
    <header className="fn-baslik">
      <div>
        <h1>{baslik}</h1>
        {aciklama ? <p>{aciklama}</p> : null}
      </div>
      {children ? <div className="fn-baslik-eylem">{children}</div> : null}
    </header>
  );
}

export type Ton = "tehlike" | "uyari" | "basari" | "bilgi";
/*
  Kart tutarı birim başına (09.12.2026): TRY büyük rakam, diğer birimler
  altında ayrı satır ("+ 2.500,00 USD"), listenin toplam şeridiyle aynı
  küme. Eskiden kart yalnızca TRY'yi gösteriyordu; USD alacağı olan kurumda
  kart listeden küçük, sayısı (kalem/tahsilat) tutarından büyüktü.
*/
/*
  TL / USD KARŞILIĞI (15.12.2026). Kur alınabildiyse kartın ana satırı
  kayıtların TCMB döviz alış kuruyla BİRLEŞİK TL toplamı, altında aynı
  toplamın USD karşılığı, üçüncü satırda sayı (müşteri / kalem /
  tahsilat). Kaydın özgün dağılımı (₺… + … USD) ve kur bilgisi başlıktaki
  bilgi düğmesinde. Eskiden (aynı günün ilk sürümü) ayrı birim tutarları
  yerinde kalıp altına "≈ ₺… · ≈ … USD" ve kur kaynağı satırları
  ekleniyordu: kart 97 px'ten 158 px'e uzuyor, telefonda iki kez
  kırılıyordu. "≈" yalnızca çevrilen bir tutar varsa: yalnız TL kaydı
  olan kartın TL'si kesin tutardır.
  Kur alınamadıysa kart kayıt birimleriyle (₺… ve "+ … USD") kalır ve
  nedenini yazar; tutarlar kurdan bağımsızdır. Hesap lib/finans/tcmb-kur.ts'te.

  Kart = liste: kartın tamamı yine listeyi açar. Bağlantı kartın adında,
  ::after ile kartın bütün yüzeyini kaplar; bilgi düğmesi onun üstünde
  durur. Eskiden kartın kendisi <a> idi — bir düğme bağlantının içine
  konamaz (iç içe etkileşimli öğe).
*/
export type KartKarsiligi = { tl: number; usd: number; kaynak: string } | { yok: string };

export function FnSayi({ ad, sonuc, href, ton, simge, alt, karsilik }: { ad: string; sonuc: Okuma<readonly { birim: string; tutar: number }[]>; href: string; ton?: Ton; simge: SimgeAdi; alt?: string; karsilik?: KartKarsiligi }) {
  if (sonuc.hata) {
    return (
      <div className="fn-sayi" data-hata="" data-ton={ton}>
        <span className="fn-sayi-simge"><Simge ad={simge} /></span>
        <span className="fn-sayi-metin"><span>{ad}</span><strong>—</strong><small>Yüklenemedi</small></span>
        <TekrarDene etiket={ad} />
      </div>
    );
  }
  const ana = sonuc.veri.find((x) => x.birim === "TRY") ?? { birim: "TRY", tutar: 0 };
  const doviz = sonuc.veri.filter((x) => x.birim !== "TRY");
  const dagilim = [tl(ana.tutar), ...doviz.map((x) => tl(x.tutar, x.birim))].join(" + ");
  const birlesik = karsilik && !("yok" in karsilik) ? karsilik : null;
  const yaklasik = doviz.length > 0;
  const yazi = birlesik
    ? `${yaklasik ? "yaklaşık " : ""}${tl(birlesik.tl)}, yaklaşık ${tl(birlesik.usd, "USD")}${alt ? `, ${alt}` : ""}`
    : `${dagilim}${alt ? `, ${alt}` : ""}`;
  const bilgi = karsilik
    ? [
        { baslik: "Kayıt dağılımı", metin: doviz.length ? dagilim : `${dagilim} (yalnız TL)` },
        { baslik: "Kur", metin: "yok" in karsilik ? karsilik.yok : karsilik.kaynak },
      ]
    : null;
  return (
    <div className="fn-sayi" data-ton={ton}>
      <span className="fn-sayi-simge"><Simge ad={simge} /></span>
      <span className="fn-sayi-metin">
        <span className="fn-sayi-bas">
          <Link href={href} className="fn-sayi-bag" aria-label={`${ad}: ${yazi}`}>{ad}</Link>
          {bilgi ? <KartBilgisi ad={ad} satirlar={bilgi} /> : null}
        </span>
        {birlesik ? (
          <>
            <strong data-birim="TRY" data-birlesik="">{yaklasik ? <span className="fn-sayi-yaklasik">≈ </span> : null}{tl(birlesik.tl)}</strong>
            <em className="fn-sayi-doviz" data-birim="USD" data-birlesik="">≈ {tl(birlesik.usd, "USD")}</em>
          </>
        ) : (
          <>
            <strong data-birim="TRY">{tl(ana.tutar)}</strong>
            {doviz.map((x) => <em key={x.birim} className="fn-sayi-doviz" data-birim={x.birim}>+ {tl(x.tutar, x.birim)}</em>)}
          </>
        )}
        {alt ? <small>{alt}</small> : null}
        {karsilik && "yok" in karsilik ? <small className="fn-sayi-kur" data-yok="">{karsilik.yok}</small> : null}
      </span>
    </div>
  );
}

export function FnKartHatasi({ ad }: { ad: string }) {
  return (
    <div className="fn-hata" role="alert">
      <p><b>{ad} yüklenemedi.</b> Bağlantı ya da yetki sorunu olabilir.</p>
      <TekrarDene etiket={ad} />
    </div>
  );
}

/* FnSekmeler ve FnDurum 09.12.2026'da kaldırıldı: sekmeler ortak
   SekmeBaglantilari (os5-sekme), durum ortak DurumEtiketi (status-pill).
   Eskiden ikisi de Finans'a özel stilde çiziliyordu (hap biçimli durum,
   kutulu sekme) ve CRM ile Operasyon'dan farklı görünüyordu. */

/** Alacak durumunun rozet tonu; listeler ve çekmeceler aynı renkle. */
export const durumTonu = (d: "tahsil_edildi" | "kismi" | "bekleyen" | "vadesi_gecen"): Ton => (d === "vadesi_gecen" ? "tehlike" : d === "kismi" ? "uyari" : d === "tahsil_edildi" ? "basari" : "bilgi");

export function FnTumu({ href, children = "Tümünü gör" }: { href: string; children?: ReactNode }) {
  return <Link className="fn-tumu" href={href}>{children} <Simge ad="ok" boyut={14} /></Link>;
}

export type SimgeAdi = "alacak" | "uyari" | "takvim" | "tamam" | "ok" | "kisi" | "kurum" | "belge" | "katman" | "kart";
export function Simge({ ad, boyut = 20 }: { ad: SimgeAdi; boyut?: number }) {
  const yol: Record<SimgeAdi, ReactNode> = {
    alacak: <><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6" /><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" /></>,
    uyari: <><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4" /><path d="M12 17h.01" /></>,
    takvim: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
    tamam: <path d="M20 6 9 17l-5-5" />,
    ok: <path d="m9 18 6-6-6-6" />,
    kisi: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
    kurum: <><rect x="4" y="3" width="16" height="18" rx="1" /><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1" /></>,
    belge: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M8 13h8M8 17h5" /></>,
    katman: <><path d="m12 2 10 5-10 5L2 7Z" /><path d="m2 17 10 5 10-5M2 12l10 5 10-5" /></>,
    kart: <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></>,
  };
  return <svg width={boyut} height={boyut} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{yol[ad]}</svg>;
}

/** Adres yardımcısı: mevcut değişkenleri koruyarak birini değiştirir/siler. */
/*
  Finans kaydı Düzenle / Sil çekmecesinin adresi (18.12.2026,
  fn/duzeltme-cekmecesi.tsx): aynı liste, süzgeçler korunur; ötekini
  düşürür (iki çekmece aynı anda açılmasın).
*/
export const duzeltmeAdresi = (yol: string, mevcut: Record<string, string | undefined>, tur: DuzeltmeTuru, id: string) => (islem: DuzeltmeIslemi) =>
  adresKur(yol, mevcut, islem === "duzelt" ? { duzelt: duzeltmeDegeri(tur, id), sil: null } : { sil: duzeltmeDegeri(tur, id), duzelt: null });

export function adresKur(yol: string, mevcut: Record<string, string | undefined>, degisen: Record<string, string | null | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...mevcut, ...degisen })) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${yol}?${s}` : yol;
}

/*
  Forma tek seferlik istek anahtarı (sunucuda, her çizimde yeni). Aynı
  formun ikinci gönderimi (çift tıklama, ağ yeniden denemesi) aynı
  anahtarı taşır; veritabanındaki unique kısıt ikinci satırı yazdırmaz.
*/
export function IstekAnahtari() {
  return <input type="hidden" name="istek_anahtari" value={randomUUID()} readOnly />;
}
