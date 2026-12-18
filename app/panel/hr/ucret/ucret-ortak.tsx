import Link from "next/link";
import type { ReactNode } from "react";
import { HrIcon } from "../hr-icons";
import "../../finance/fn/finans.css";
import "../hedefler/hedefler.css";
import "./ucret.css";

/*
  ÜCRET VE HAKEDİŞ'İN ORTAK PARÇALARI (12.12.2026, onaylı mockup).

  Dört sekme Finans'ın özet kartını (fn-ozet / fn-sayi), ortak süzgeç
  satırını (ListeSuzgeci) ve sağ çekmeceyi kullanıyor; Hedefler ekranı da
  aynı kartla yazıldı. Kart ve kişi hücresi burada tek yerde: dört sekmede
  ayrı ayrı yazılınca biri alt satırsız kalıp kart hizası bozuluyordu
  (Hedefler'de yaşandı).
*/

export function OzetKarti({ ad, deger, alt, simge, ton }: { ad: string; deger: ReactNode; alt?: ReactNode; simge: string; ton?: "basari" | "bilgi" | "uyari" }) {
  return (
    <div className="fn-sayi" data-ton={ton}>
      <span className="fn-sayi-simge"><HrIcon name={simge} size={18} /></span>
      <span className="fn-sayi-metin"><span>{ad}</span><strong>{deger}</strong>{alt ? <small>{alt}</small> : null}</span>
    </div>
  );
}

const basHarf = (ad: string) => ad.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr-TR")).join("") || "?";

/** Personel hücresi: baş harf, profil bağlantısı ve alt satır (ekip / unvan). */
export function KisiHucresi({ id, ad, alt }: { id: string | null; ad: string; alt?: ReactNode }) {
  return (
    <span className="crm-rep hedefler-kisi">
      <i aria-hidden="true">{basHarf(ad)}</i>
      <span>{id ? <Link href={`/panel/hr/${id}`}>{ad}</Link> : <b>{ad}</b>}{alt ? <small>{alt}</small> : null}</span>
    </span>
  );
}

/** Boş görünüm tablonun TEK satırı; telefonda da aynı cümle. */
export function BosSatir({ sutun, children }: { sutun: number; children: ReactNode }) {
  return <tr className="hedef-bos-satir"><td colSpan={sutun}>{children}</td></tr>;
}

export const gunYazisi = (g: string | null | undefined) => (g ? `${g.slice(8, 10)}.${g.slice(5, 7)}.${g.slice(0, 4)}` : "—");
export const YONTEM_ADI: Record<string, string> = { havale: "Havale/EFT", nakit: "Nakit", diger: "Diğer" };
