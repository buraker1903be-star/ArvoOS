import type { ReactNode } from "react";
import { SatirTiklama } from "../../../crm/satir-tiklama";
import "../../../crm/crm.css";
import "../../../crm/crm-liste.css";
import "../../../crm/kayit-detay/kayit-detay.css";
import "./fn-liste.css";

/*
  GENEL BAKIŞ KARTLARININ KÜÇÜK TABLOSU (09.12.2026). Finans listeleri ve
  rapor dökümleriyle AYNI tablo: `talep-tablo` + `crm-data-table` başlığı
  ve satır yüksekliği, tutar sütunları sağa hizalı (crm-col-amount), durum
  ortak etiketle (DurumEtiketi), satıra tıklama + sağ tık + dişli
  (SatirTiklama, FinansSatiri) ve telefonda tek kart (MobilSatir).

  Eskiden Genel Bakış kendi `.fn-tablo`sunu çiziyordu: başlık gri ve
  büyük, tarih iki satıra kırılıyor, durum `fn-durum` ile ayrı renkte,
  telefonda etiket/değer listesi.

  Başlık BİLEREK TabloBasligi değil: kartta altı satırlık sabit bir özet
  var, sütun menüsü/sıralama/sürükleme yok. TabloBasligi her başlığa
  "sağ tıkla sütun seçenekleri" ipucu ve menü rolü koyuyor; burada o
  menü açılmayacağı için ipucu yalan olurdu. Sınıflar aynı, görünüm aynı.
*/
export type OzetSutunu = { anahtar: string; ad: string; sag?: boolean };

export function OzetTablosu({ etiket, sutunlar, children }: { etiket: string; sutunlar: readonly OzetSutunu[]; children: ReactNode }) {
  return (
    <div className="talep-tablo fn-ortak-tablo fn-ozet-tablo">
      <table className="crm-data-table" aria-label={etiket}>
        <thead>
          <tr>
            {sutunlar.map((s) => <th key={s.anahtar} scope="col" data-sutun={s.anahtar} className={s.sag ? "crm-col-amount" : undefined}>{s.ad}</th>)}
            <th aria-label="İşlemler" />
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
      <SatirTiklama />
    </div>
  );
}
