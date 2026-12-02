import { TembelBaglanti } from "../tembel-baglanti";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { dugmeSinifi, type DugmeBoyutu, type DugmeTuru } from "@/lib/arayuz/os5-bilesen";
import "./os5-bilesenler.css";

/*
  DÜĞME (müşteri paneli, 01.12.2026). ArvoLab app/_components/ui/dugme.tsx
  ile aynı API: dört tür (birincil, ikincil, sessiz, tehlike), iki boy;
  düşük radius, hiyerarşi renkten ve dolgudan. Değerler panel-tokens.css'te
  (--os5-*; ArvoLab os5-tokens.css karşılıkları).

  `yukleniyor`: düğme kendiliğinden kapanmaz ama aria-busy taşır ve ikinci
  tıklamayı yutar — form iki kez gönderilmesin. Yazı yerinde kalır, düğmenin
  eni değişip yerleşim zıplamaz.

  Gezinme bir düğme değildir: adres varsa DugmeBaglanti (ekran okuyucu
  "bağlantı" der). Bağlantı TembelBaglanti üzerinden: liste sayfalarında
  önyükleme yalnızca fare/odak/dokunuşla başlıyor (tembel-baglanti.tsx);
  geçirilen sayfalar zaten onu kullanıyordu, davranış değişmesin.
  Geçilemeyen sayfalama adımı için DugmePasif.
*/
type Ortak = { tur?: DugmeTuru; boyut?: DugmeBoyutu; tamGenislik?: boolean; children: ReactNode };

export function Dugme({
  tur,
  boyut,
  tamGenislik,
  yukleniyor = false,
  className,
  type = "button",
  onClick,
  children,
  ...geri
}: Ortak & { yukleniyor?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...geri}
      type={type}
      className={dugmeSinifi({ tur, boyut, tamGenislik, ek: className })}
      aria-busy={yukleniyor || undefined}
      /* Sunucu bileşeninde işleyici verilemez: yalnızca gerektiğinde bağlanır. */
      {...(yukleniyor ? { onClick: (olay: { preventDefault: () => void }) => olay.preventDefault() } : onClick ? { onClick } : {})}
    >
      {yukleniyor ? <span className="os5-dugme-donen" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export function DugmeBaglanti({
  href,
  tur,
  boyut,
  tamGenislik,
  className,
  children,
  ...geri
}: Ortak & { href: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "children">) {
  return (
    <TembelBaglanti {...geri} href={href} className={dugmeSinifi({ tur, boyut, tamGenislik, ek: className })}>
      {children}
    </TembelBaglanti>
  );
}

/** Şu an geçilemeyen adım (ör. ilk sayfada "Önceki"): odaklanmaz, aria-disabled. */
export function DugmePasif({ tur = "ikincil", boyut, className, children }: Ortak & { className?: string }) {
  return <span className={dugmeSinifi({ tur, boyut, ek: className })} aria-disabled="true">{children}</span>;
}
