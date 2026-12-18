import type { ReactNode } from "react";
import { istanbulDateTime } from "@/lib/istanbul-date";
import type { LastContact } from "../last-contact";
import { relativeTime } from "../last-contact";
import "./tablo-sutunlari.css";

/*
  EKLENEBİLİR SÜTUNLARIN HÜCRELERİ (02.12.2026). Varsayılan sütunların
  duyarlı sınıfları (crm-col-date, crm-col-contact) dar ekranda sütunu
  gizliyor; kullanıcının KENDİ açtığı sütun gizlenmesin diye bunlar o
  sınıfları taşımıyor.
*/
export function EkHucre({ etiket, children, bos = false }: { etiket: string; children: ReactNode; bos?: boolean }) {
  return <td data-label={etiket} className="crm-col-ek" data-bos={bos ? "" : undefined}>{children}</td>;
}

/** Bir AN (zaman damgası) → Türkiye günü. Gün anahtarını UTC'den kesmek gece 00–03 arasında dünü yazıyordu (AGENTS.md: tarih Türkiye saatiyle). */
export function AnHucresi({ etiket, an }: { etiket: string; an?: string | null }) {
  return <EkHucre etiket={etiket} bos={!an}>{an ? <time dateTime={an}>{istanbulDateTime(an, { day: "2-digit", month: "2-digit", year: "numeric" })}</time> : "—"}</EkHucre>;
}

/** Yalnızca gün taşıyan değer ("2026-12-08"): saat dilimi kaydırmasın diye öğlen UTC. */
export function GunHucresi({ etiket, gun }: { etiket: string; gun?: string | null }) {
  return <EkHucre etiket={etiket} bos={!gun}>{gun ? new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(`${gun.slice(0, 10)}T12:00:00Z`)) : "—"}</EkHucre>;
}

export function SonTemasHucresi({ temas }: { temas?: LastContact | null }) {
  return (
    <EkHucre etiket="Son temas" bos={!temas}>
      {temas ? (
        <span className="crm-last-contact" title={temas.preview}>
          <span className="crm-last-contact-who">{temas.authorInitials}</span>
          <span className="crm-last-contact-when">{relativeTime(temas.at)}</span>
        </span>
      ) : <span className="crm-last-contact-none">Not yok</span>}
    </EkHucre>
  );
}
