import { SekmeBaglantilari } from "../../components/ui";
import { FATURALAR, MALIYETLER, ODEMELER, TAHSILATLAR } from "./adresler";
import "./finans.css";

/*
  FİNANS BÖLÜM SEKMELERİ (09.12.2026, CRM ve Operasyon kullanım standardı).
  Menü beş satıra indi; Tahsilatlar ve Giderler'in alt ekranları sayfanın
  başlığının altında ortak sekmeyle (SekmeBaglantilari, os5-sekme):

   Tahsilatlar → Tahsilatlar · Satış faturaları
   Giderler    → İş Maliyetleri · Ödemeler · Alış faturaları

  Adresler DEĞİŞMEDİ (/tahsilatlar, /maliyetler, /odemeler, /faturalar,
  /faturalar?yon=alis): eskiden her biri menüde ayrı satırdı, kayıtlı
  bağlantılar ve satır menülerindeki adresler aynen çalışıyor.
  Maliyet yetkisi (finance.maliyet.yonet) olmayan kullanıcı Giderler'de
  yalnızca Alış faturaları sekmesini görür; menüdeki kural da aynı
  (os-bolumler.ts → finansBolumleri).
*/
export type TahsilatBolumu = "tahsilatlar" | "satis-faturalari";
export type GiderBolumu = "maliyetler" | "odemeler" | "alis-faturalari";

export function TahsilatSekmeleri({ secili }: { secili: TahsilatBolumu }) {
  return (
    <SekmeBaglantilari
      etiket="Tahsilatlar bölümleri"
      className="fn-bolum-sekmeleri"
      sekmeler={[
        { kimlik: "tahsilatlar", etiket: "Tahsilatlar", href: TAHSILATLAR, secili: secili === "tahsilatlar" },
        { kimlik: "satis-faturalari", etiket: "Satış faturaları", href: FATURALAR, secili: secili === "satis-faturalari" },
      ]}
    />
  );
}

export function GiderSekmeleri({ secili, maliyet }: { secili: GiderBolumu; maliyet: boolean }) {
  return (
    <SekmeBaglantilari
      etiket="Giderler bölümleri"
      className="fn-bolum-sekmeleri"
      sekmeler={[
        ...(maliyet ? [
          { kimlik: "maliyetler", etiket: "İş Maliyetleri", href: MALIYETLER, secili: secili === "maliyetler" },
          { kimlik: "odemeler", etiket: "Ödemeler", href: ODEMELER, secili: secili === "odemeler" },
        ] : []),
        { kimlik: "alis-faturalari", etiket: "Alış faturaları", href: `${FATURALAR}?yon=alis`, secili: secili === "alis-faturalari" },
      ]}
    />
  );
}
