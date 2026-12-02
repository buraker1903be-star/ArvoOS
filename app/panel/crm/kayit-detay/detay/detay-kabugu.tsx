import type { ReactNode } from "react";
import { Sekmeler } from "@/app/panel/components/ui";
import "./detay.css";

/*
  CRM DETAY DÜZENİ (02.12.2026, onaylı Talep / Teklif / Sözleşme Detayı).

  Üç sayfa aynı iskeleti kullanıyor:
    • üstte kayıt başlığı, numarası, durumu; sağda ana işlem ve dişli
      (dişlinin işlemleri listedekiyle aynı kaynaktan:
      lib/crm-kayit-eylemleri.ts);
    • altında aşama çizgisi;
    • ortada Özet · Yorumlar · Etkinlik · Bağlı kayıtlar sekmeleri (seçili
      sekme adreste, ?sekme=; bölüm kaydından sonra açık kalıyor). Kurum
      içi yorumlar sağdaki dar sütunda değil, ana alanın genişliğinde
      (02.12.2026); dişli → "Yorum yap" bu sekmeyi açıp odağı yazma
      alanına veriyor;
    • sağda müşterinin tam adı, sorumlu, iletişim ve sonraki takip.
  Telefonda tek sütun: başlık, aşama, sekmeler, sonra sağ panel.
*/
export function DetayKabugu({ tur, baslik, no, durum, anaIslem, menu, uyari, asamalar, ozet, yorumlar, yorumSayisi, etkinlik, bagli, yan, sekme }: {
  tur: "talep" | "teklif" | "sozlesme";
  baslik: string;
  no: ReactNode;
  durum: { etiket: string; ton: string };
  anaIslem?: ReactNode;
  menu?: ReactNode;
  uyari?: ReactNode;
  asamalar?: ReactNode;
  ozet: ReactNode;
  /** Kurum içi yorumlar (InternalComments gorunum="sekme"). */
  yorumlar?: ReactNode;
  yorumSayisi?: number;
  etkinlik: ReactNode;
  bagli: ReactNode;
  yan: ReactNode;
  /** Adresteki ?sekme= (sunucu ilk çizimde doğru sekmeyi açsın). */
  sekme?: string;
}) {
  return (
    <main className="crm-page-stack detay-sayfa" data-detay={tur}>
      <header className="detay-bas">
        <div className="detay-bas-metin">
          <h1>{baslik}</h1>
          <p className="detay-meta">
            <span className="detay-no">{no}</span>
            <span className="detay-ayrac" aria-hidden="true" />
            <span className="status-pill" data-tone={durum.ton}>{durum.etiket}</span>
          </p>
        </div>
        <div className="detay-bas-eylem">{anaIslem}{menu}</div>
      </header>
      {uyari}
      <div className="detay-izgara">
        <div className="detay-ana">
          {asamalar ? <div className="detay-asama-kart">{asamalar}</div> : null}
          <Sekmeler
            className="detay-sekmeler"
            etiket="Kayıt bölümleri"
            adresAnahtari="sekme"
            acmaOlayi="crm:sekme-ac"
            baslangic={sekme}
            sekmeler={[
              { kimlik: "ozet", etiket: "Özet", icerik: ozet },
              ...(yorumlar ? [{ kimlik: "yorumlar", etiket: <>Yorumlar{yorumSayisi ? <span className="detay-sekme-sayi">{yorumSayisi}</span> : null}</>, icerik: yorumlar }] : []),
              { kimlik: "etkinlik", etiket: "Etkinlik", icerik: etkinlik },
              { kimlik: "bagli", etiket: "Bağlı kayıtlar", icerik: bagli },
            ]}
          />
        </div>
        <aside className="detay-yan" aria-label="Müşteri ve takip">{yan}</aside>
      </div>
    </main>
  );
}
