import Link from "next/link";
import type { ReactNode } from "react";
import "./ozet-karti.css";

/*
  ÖZET KARTI (10.12.2026, ortak). Operasyon Genel Bakış'ın sayı kartı
  (operations/page.tsx → OzetKarti) modülden bağımsız hâli: simge, ad,
  büyük sayı; tıklanınca o sayının süzgecini açar. Okunamayan sayı "—"
  ve "Yüklenemedi" ile çizilir, sıfır gibi görünmez (AGENTS.md: okunamayan
  sorgu emin emin yanlış ekrandır). İK Genel Bakış'ın dört kartı bunu
  kullanıyor; Operasyon'unki de artık buradan.
*/
export function OzetKartlari({ etiket = "Özet", children }: { etiket?: string; children: ReactNode }) {
  return <section className="ogb-ozet" aria-label={etiket}>{children}</section>;
}

export function OzetKarti({ ad, simge, deger, href, ton, hataEylemi }: {
  ad: string;
  simge: ReactNode;
  /** null: okunamadı. */
  deger: number | null;
  href: string;
  /** tehlike: kırmızı zemin; uyari: nötr zemin, amber simge. Yalnızca değer sıfırdan büyükse. */
  ton?: "tehlike" | "uyari";
  hataEylemi?: ReactNode;
}) {
  if (deger === null) {
    return (
      <div className="ogb-sayi" data-hata="">
        <span className="ogb-sayi-simge">{simge}</span>
        <span className="ogb-sayi-metin"><span>{ad}</span><strong>—</strong></span>
        <span className="ogb-sayi-hata"><small role="status">Yüklenemedi</small>{hataEylemi}</span>
      </div>
    );
  }
  return (
    <Link href={href} className="ogb-sayi" data-ton={ton && deger > 0 ? ton : undefined} aria-label={`${ad}: ${deger}`}>
      <span className="ogb-sayi-simge">{simge}</span>
      <span className="ogb-sayi-metin"><span>{ad}</span><strong>{deger}</strong></span>
    </Link>
  );
}

const YOL = {
  saat: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  takvim: <><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  kisi: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></>,
  zarf: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 6.5 8.5 6.5 8.5-6.5" /></>,
  ekip: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 20a6.5 6.5 0 0 0-3-5.5" /></>,
  sinyal: <><circle cx="12" cy="12" r="2.5" /><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14" /></>,
  kilit: <><rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></>,
  belge: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 13h6M9 17h4" /></>,
} as const;
export type OzetSimgeAdi = keyof typeof YOL;

export function OzetSimge({ ad }: { ad: OzetSimgeAdi }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{YOL[ad]}</svg>;
}
