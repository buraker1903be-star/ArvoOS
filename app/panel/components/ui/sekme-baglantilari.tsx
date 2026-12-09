import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import "./os5-bilesenler.css";

/*
  SEKME BAĞLANTILARI (09.12.2026). `Sekmeler` ile AYNI görünüm (os5-sekme
  listesi, seçili sekmenin altında birincil çizgi) ama her sekme bir
  ADRES: Finans'ta Giderler'in "İş Maliyetleri · Ödemeler · Alış
  faturaları" sekmeleri ayrı sayfalar, müşteri çekmecesinin "Bilgiler ·
  Ekstre · Kayıtlar"ı sunucuda çizilen ayrı içerikler. İstemci sekmesi
  (Sekmeler) bütün panelleri baştan çizdiği için buraya uymuyor.

  Eskiden Finans bunun için kendi `fn-cekmece-sekmeler` / `fn-sekmeler`
  stilini taşıyordu: yükseklik, yazı ağırlığı ve seçili çizgisi CRM'deki
  sekmelerden ayrıydı. Seçili sekme aria-current="page".
*/
export type SekmeBaglantisi = { kimlik: string; etiket: string; href: string; secili: boolean; sayi?: number | null };

export function SekmeBaglantilari({ etiket, sekmeler, kaydirmasiz, className }: {
  etiket: string;
  sekmeler: SekmeBaglantisi[];
  /** Aynı sayfanın çekmecesi değişiyorsa sayfa üste kaymasın. */
  kaydirmasiz?: boolean;
  className?: string;
}) {
  return (
    <nav className={["os5-sekme-listesi", className].filter(Boolean).join(" ")} aria-label={etiket}>
      {sekmeler.map((s) => (
        <Link key={s.kimlik} href={s.href} scroll={kaydirmasiz ? false : undefined} className="os5-sekme" data-sekme={s.kimlik} aria-current={s.secili ? "page" : undefined}>
          {s.etiket}{s.sayi != null ? <small className="os5-sekme-sayi">{s.sayi}</small> : null}
        </Link>
      ))}
    </nav>
  );
}
