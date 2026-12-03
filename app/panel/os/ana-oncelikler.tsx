"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { OncelikSekmesi } from "@/lib/crm-takip";
import "./ana-oncelikler.css";

/*
  ANA EKRAN: ÖNCELİKLER + YAKLAŞAN TESLİMLER (03.12.2026, AkademikMerkez
  ana ekran mockup'ı). Sayı kartlarının altında iki bölüm: solda takipler
  (Bugün · Geciken · Bu hafta), sağda termini en yakın açık işler.
  Eskiden ana ekranda takip hiç yoktu (yalnızca CRM Genel Bakış'ta) ve
  yaklaşan teslimler Operasyon kartında gecikmişlerle aynı listedeydi.

  Veri sunucuda okunur ve biçimlenir (saat Türkiye saatiyle, page.tsx);
  burası yalnızca hangi sekmenin görüneceğini seçiyor: sekme değişince
  sorgu ya da sayfa yenilemesi yok. Sekmenin sayısı gerçek toplam
  (`count`), listedeki satır sayısı değil.

  Satır ilgili kaydı açar. Kayda bağlı olmayan eski Takvim randevusunun
  açılacak sayfası yok, satırı da bağlantı değil (CRM Genel Bakış'la aynı).
  Hangi takiplerin ve işlerin geldiği RLS + Takvim kapsamıyla sunucuda
  belirleniyor; bileşen yetki kararı vermiyor.

  Okunamayan liste "Yüklenemedi" der, boş liste değil (AGENTS.md).
*/
export type OncelikSatiri = {
  id: string;
  islem: string;
  ilgili: string | null;
  zaman: string;
  zamanIso: string;
  gecikti: boolean;
  durum: string | null;
  href: string | null;
};
export type OncelikVerisi = Record<OncelikSekmesi, { toplam: number; satirlar: OncelikSatiri[] }>;
export type TeslimSatiri = { id: string; baslik: string; musteri: string | null; tarih: string; tarihIso: string; kalan: string; ton: "danger" | "warning" | "info" };

const SEKMELER: { anahtar: OncelikSekmesi; ad: string; bos: string }[] = [
  { anahtar: "bugun", ad: "Bugün", bos: "Bugün için kalan takip yok." },
  { anahtar: "geciken", ad: "Geciken", bos: "Geciken takip yok." },
  { anahtar: "hafta", ad: "Bu hafta", bos: "Bu hafta için takip yok." },
];

export function AnaOncelikIzgarasi({ children }: { children: ReactNode }) {
  return <div className="ana-oncelik-izgara">{children}</div>;
}

export function Oncelikler({ veri, href }: { veri: OncelikVerisi | null; href: string }) {
  const [secili, setSecili] = useState<OncelikSekmesi>("bugun");
  return (
    <section className="ana-bolum ana-oncelikler" aria-labelledby="ana-oncelikler-baslik">
      <header className="ana-bolum-bas">
        <h2 id="ana-oncelikler-baslik">Öncelikler</h2>
        <Link className="ana-bolum-tumu" href={href}>Tüm takipler</Link>
      </header>
      {veri ? (
        <>
          <div className="ana-oncelik-sekmeler" role="tablist" aria-label="Öncelikleri süz">
            {SEKMELER.map((s) => (
              <button key={s.anahtar} type="button" role="tab" id={`ana-oncelik-sekme-${s.anahtar}`} aria-controls="ana-oncelik-liste"
                aria-selected={secili === s.anahtar} tabIndex={secili === s.anahtar ? 0 : -1}
                data-ton={s.anahtar === "geciken" && veri.geciken.toplam ? "danger" : undefined}
                onClick={() => setSecili(s.anahtar)}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                  const i = SEKMELER.findIndex((x) => x.anahtar === secili);
                  const yeni = SEKMELER[(i + (e.key === "ArrowRight" ? 1 : SEKMELER.length - 1)) % SEKMELER.length].anahtar;
                  setSecili(yeni);
                  document.getElementById(`ana-oncelik-sekme-${yeni}`)?.focus();
                }}>
                {s.ad} <small>{veri[s.anahtar].toplam}</small>
              </button>
            ))}
          </div>
          <div className="ana-bolum-govde" id="ana-oncelik-liste" role="tabpanel" aria-labelledby={`ana-oncelik-sekme-${secili}`} data-sekme={secili}>
            {veri[secili].satirlar.length ? (
              <ul className="ana-oncelik-liste">
                {veri[secili].satirlar.map((s) => <li key={s.id}><OncelikSatiriOgesi satir={s} /></li>)}
              </ul>
            ) : (
              <p className="ana-bolum-bos">{SEKMELER.find((s) => s.anahtar === secili)!.bos}</p>
            )}
            {veri[secili].toplam > veri[secili].satirlar.length
              ? <p className="ana-bolum-not">İlk {veri[secili].satirlar.length} takip gösteriliyor · toplam {veri[secili].toplam}. <Link href={href}>Tümünü gör</Link></p>
              : null}
          </div>
        </>
      ) : (
        <p className="ana-bolum-bos ana-bolum-yuklenemedi" role="status">Takipler yüklenemedi. Sayfayı yenileyin.</p>
      )}
    </section>
  );
}

function OncelikSatiriOgesi({ satir }: { satir: OncelikSatiri }) {
  const icerik = (
    <>
      <span className="ana-oncelik-metin">
        <span className="ana-oncelik-islem">{satir.islem}</span>
        {satir.ilgili ? <span className="ana-oncelik-ilgili">{satir.ilgili}</span> : null}
        <span className="ana-oncelik-zaman" data-gecikti={satir.gecikti || undefined}>
          <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          <time dateTime={satir.zamanIso}>{satir.zaman}</time>
        </span>
      </span>
      {satir.durum ? <span className="ana-oncelik-durum">{satir.durum}</span> : null}
      {satir.href ? <svg className="ana-satir-ok" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg> : null}
    </>
  );
  return satir.href
    ? <Link className="ana-oncelik-satir" href={satir.href} data-baglantili>{icerik}</Link>
    : <div className="ana-oncelik-satir">{icerik}</div>;
}

export function YaklasanTeslimler({ satirlar, href }: { satirlar: TeslimSatiri[] | null; href: string }) {
  return (
    <section className="ana-bolum ana-teslimler" aria-labelledby="ana-teslimler-baslik">
      <header className="ana-bolum-bas">
        <h2 id="ana-teslimler-baslik">Yaklaşan teslimler</h2>
        <Link className="ana-bolum-tumu" href={href}>Tüm işler</Link>
      </header>
      {satirlar === null ? (
        <p className="ana-bolum-bos ana-bolum-yuklenemedi" role="status">Teslimler yüklenemedi. Sayfayı yenileyin.</p>
      ) : satirlar.length ? (
        <div className="ana-bolum-govde">
          <ul className="ana-teslim-liste">
            {satirlar.map((t) => (
              <li key={t.id}>
                <Link className="ana-teslim-satir" href={`/panel/operations/${t.id}`} data-ton={t.ton}>
                  <span className="ana-teslim-simge" aria-hidden="true">
                    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></svg>
                  </span>
                  <span className="ana-teslim-metin">
                    <span className="ana-teslim-baslik">{t.baslik}</span>
                    {t.musteri ? <span className="ana-teslim-musteri">{t.musteri}</span> : null}
                  </span>
                  <span className="ana-teslim-tarih" title={t.kalan}>
                    <time dateTime={t.tarihIso}>{t.tarih}</time>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="ana-bolum-bos">Yaklaşan teslim yok.</p>
      )}
    </section>
  );
}
