import Link from "next/link";
import type { BekleyenSayi } from "@/lib/bekleyen-sayilar";
import "./ana-sayi-kartlari.css";

/*
  ANA EKRAN SAYI KARTLARI (03.12.2026, onaylı AkademikMerkez ana ekran
  mockup'ı): başlığın altında Yeni talepler · Yanıt bekleyen teklifler ·
  İmza bekleyen sözleşmeler · Bu hafta teslim. Her kart, sayıma giren
  kayıtları gösteren süzülmüş listeye gider (lib/bekleyen-sayilar —
  kartın sayısı gidilen listenin sayısı).

  Eskiden ana ekranda sayı kartı yoktu (2026-10'da kaldırılmıştı: "şu an
  ne oluyor" listesi); bekleyen teklif ve sözleşme yalnızca CRM Genel
  Bakış'ta, haftanın teslimleri yalnızca işler listesinde görünüyordu.

  Kart yalnızca kullanıcının modülüne açıksa çizilir (page.tsx). Sayı
  okunamazsa "Yüklenemedi" yazar: 0 bir SONUÇ, okunamayan sayı değil.
*/
/* "aktif" · "hafta" · "geciken" · "onay": Operasyon → İşler özet kartları (03.12.2026, onaylı İşler mockup'ı); aynı bileşen, aynı görünüm. */
export type AnaSayiKarti = { anahtar: "talep" | "teklif" | "sozlesme" | "teslim" | "aktif" | "hafta" | "geciken" | "onay"; baslik: string; href: string; sonuc: BekleyenSayi; secili?: boolean };

export function AnaSayiKartlari({ kartlar, etiket = "Bekleyen işler" }: { kartlar: AnaSayiKarti[]; etiket?: string }) {
  if (!kartlar.length) return null;
  return (
    <nav className="ana-sayi-kartlari" aria-label={etiket} data-adet={kartlar.length}>
      {kartlar.map((k) => {
        const yuklenemedi = k.sonuc.sayi === null;
        return (
          <Link key={k.anahtar} className="ana-sayi-karti" href={k.href} data-kart={k.anahtar} data-durum={yuklenemedi ? "yuklenemedi" : undefined} aria-current={k.secili ? "page" : undefined}
            aria-label={`${k.baslik}: ${yuklenemedi ? "yüklenemedi" : k.sonuc.sayi}`}>
            <span className="ana-sayi-simge" aria-hidden="true"><KartSimgesi ad={k.anahtar} /></span>
            <span className="ana-sayi-metin">
              <span className="ana-sayi-baslik">{k.baslik}</span>
              {yuklenemedi ? <span className="ana-sayi-yuklenemedi">Yüklenemedi</span> : <strong className="ana-sayi-deger">{k.sonuc.sayi}</strong>}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function KartSimgesi({ ad }: { ad: AnaSayiKarti["anahtar"] }) {
  return (
    <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {ad === "talep" ? <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M14 3v5h5" /><path d="M12 11v6M9 14h6" /></>
        : ad === "teklif" ? <><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" /><path d="M8.5 10.5h7M8.5 13.5h4.5" /></>
        : ad === "sozlesme" ? <><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></>
        : ad === "aktif" ? <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18" /></>
        : ad === "hafta" ? <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>
        : ad === "geciken" ? <><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4M12 17h.01" /></>
        : ad === "onay" ? <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>
        : <><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9Z" /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" /></>}
    </svg>
  );
}
