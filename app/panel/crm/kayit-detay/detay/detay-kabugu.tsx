import type { ReactNode } from "react";
import { Sekmeler } from "@/app/panel/components/ui";
import { ListeyeDon } from "../../listeye-don";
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

  ÇEKMECE GÖRÜNÜMÜ (09.12.2026, `cekmecede`; şimdilik Sözleşme). Kayıt
  bulunulan sayfanın geniş sağ çekmecesinde (panel içi kayıt açılışı)
  açıldığında, Alacak detayının çekmece standardı: başlık çekmecenin
  başlığıdır (kicker, ad, altında kod · durum, sağda birincil eylem +
  Önizle + dişli; çekmecenin kendi şeridi gizli), sağ sütun yoktur.
  Müşteri ve sorumlu Özet'in başında kompakt bir şerit (`bilgi`), sağ
  paneldeki işlemler (hatırlatıcı, imza bağlantısı, takip kodu) Özet'in
  altında kendi başlıklarıyla (`alt`). Eskiden çekmecede tam sayfa düzeni
  880 px'e sığdırılıyordu: 360 px'lik müşteri sütunu Özet'i daraltıyor,
  süreç adımlarının etiketleri ikiye bölünüyor, "Sözleşme" şeridinin
  altında sayfanın başlığı ikinci kez yazıyordu.
*/
/* Tam sayfada başlığın üstündeki "← liste" bağlantısı (10.12.2026, listeye-don.tsx); çekmecede çizilmez. */
const LISTELER = { talep: { adres: "/panel/crm", etiket: "Talepler" }, teklif: { adres: "/panel/crm/proposals", etiket: "Teklifler" }, sozlesme: { adres: "/panel/crm/contracts", etiket: "Sözleşmeler" } } as const;

export function DetayKabugu({ tur, baslik, no, durum, anaIslem, menu, uyari, asamalar, ozet, yorumlar, yorumSayisi, etkinlik, bagli, yan, sekme, cekmecede = false, kicker, bilgi, alt }: {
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
  /** Çekmece görünümü (yukarıdaki not). */
  cekmecede?: boolean;
  /** Çekmece başlığının üst satırı (ör. "SÖZLEŞME"). */
  kicker?: string;
  /** Çekmecede Özet'in başındaki bilgi şeridi (müşteri, sorumlu, iletişim). */
  bilgi?: ReactNode;
  /** Çekmecede Özet'in altındaki bölümler (sağ panelin işlemleri). */
  alt?: ReactNode;
}) {
  const ozetIcerik = cekmecede ? <>{bilgi}{ozet}{alt ? <div className="detay-alt">{alt}</div> : null}</> : ozet;
  return (
    <main className="crm-page-stack detay-sayfa" data-detay={tur} data-cekmece={cekmecede ? "" : undefined}>
      <header className="detay-bas">
        <div className="detay-bas-metin">
          {cekmecede ? null : <ListeyeDon {...LISTELER[tur]} />}
          {cekmecede && kicker ? <small className="panel-kicker detay-kicker">{kicker}</small> : null}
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
              { kimlik: "ozet", etiket: "Özet", icerik: ozetIcerik },
              ...(yorumlar ? [{ kimlik: "yorumlar", etiket: <>Yorumlar {yorumSayisi ? <small className="os5-sekme-sayi">{yorumSayisi}</small> : null}</>, icerik: yorumlar }] : []),
              { kimlik: "etkinlik", etiket: "Etkinlik", icerik: etkinlik },
              { kimlik: "bagli", etiket: "Bağlı kayıtlar", icerik: bagli },
            ]}
          />
        </div>
        {cekmecede ? null : <aside className="detay-yan" aria-label="Müşteri ve takip">{yan}</aside>}
      </div>
    </main>
  );
}
