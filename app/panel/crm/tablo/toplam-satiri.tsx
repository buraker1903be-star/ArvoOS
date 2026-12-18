import type { ReactNode } from "react";
/* Toplam satırının kuralları ortak tablo CSS'inde (dişli sütunu kuralının yanında): satırı kullanan her rota CSS'i bileşenle birlikte alır. */
import "./tablo-sutunlari.css";

/*
  ORTAK TOPLAM SATIRI (17.12.2026). Panelde alt toplamı olan her tablo
  bunu kullanır: Finans listeleri (FinansTablosu), personel detayındaki
  kural bazlı prim dökümü ve Ücret → Prim Hesaplama.

  Eskiden üç ekran kendi <tfoot>'unu yazıyordu ve Finans'ın satırında iki
  kusur vardı (17.12.2026'da 1440 px'te ölçüldü):
   - sağdaki boş işlem hücresi crm.css'in `.crm-table-actions{display:flex}`
     kuralıyla tablo hücresi olmaktan çıkıyor, ne sağa yapışık ne de
     opak kalıyordu: kaydırma alanının sağ alt köşesinde ARKADAKİ satırın
     dişlisi toplam satırının içinde görünüyordu;
   - satır hücreleri sağa yapışık dişli sütunuyla aynı katmandaydı
     (z-index 1): kayan satırın dişlisi toplamın üstüne çıkabiliyordu.
  Şimdi satır, ilk görünür sütundan sağ kenara kadar kesintisiz ve opak;
  işlem sütunu varsa onu boş bir hücreyle kaplar (sağa ve alta yapışık,
  en üst katman). Kurallar tablo-sutunlari.css → "TOPLAM SATIRI".

  HÜCRELER GÖRÜNEN SÜTUNLARIN SIRASIYLA gelir (çağıran tablonun kendi
  sırası: sütun tercihi → sunucuda yeniden çizim). Gizlenen sütunun
  toplamı da kalkar, taşınan sütunun toplamı onunla gider; genişlik th'den
  geldiği için toplam hücresi aynı genişlikte kalır. Etiket hücresi ilk
  tutarlı sütuna kadar olanları kaplar (colSpan); ilk sütunun kendisi
  tutarlıysa etiket onun içinde, tutarın üstünde.

  Toplamı ÇAĞIRAN hesaplar ve süzgece uyan BÜTÜN kümeden hesaplamalıdır
  (sayfalama ve kaydırdıkça yükleme toplamı değiştirmez); bu bileşen
  yalnızca yerleşimi tek yerde tutar.
*/

export type ToplamHucresi = {
  anahtar: string;
  /** Telefonda kartta hücrenin adı (data-label). */
  etiket: string;
  /** Hücrenin toplamı; null ise boş hücre. */
  icerik: ReactNode | null;
};

export function ToplamSatiri({ etiket, hucreler, islemSutunu, mobilSutunu, aciklama }: {
  etiket: ReactNode;
  /** Görünen sütunların sırasıyla, tablonun her veri sütunu için bir hücre. */
  hucreler: ToplamHucresi[];
  /** Tablonun sağında işlem (dişli) sütunu var mı: boş, opak, sağa yapışık bir hücreyle kaplanır. */
  islemSutunu?: boolean;
  /** Telefon kartı hücresi (MobilSatir) olan tablolarda sütun sayısı tutsun diye. */
  mobilSutunu?: boolean;
  aciklama?: string;
}) {
  const ilkTutar = hucreler.findIndex((h) => h.icerik !== null);
  const etiketGenisligi = Math.max(1, ilkTutar);
  return (
    <tfoot className="fn-toplam-satiri tablo-toplam-satiri" aria-label={aciklama ?? "Süzgece uyan kayıtların toplamı"}>
      <tr>
        <td colSpan={etiketGenisligi} className="fn-toplam-etiket">
          <b>{etiket}</b>
          {ilkTutar === 0 ? <span className="fn-toplam-tutar" data-label={hucreler[0].etiket}>{hucreler[0].icerik}</span> : null}
        </td>
        {hucreler.slice(etiketGenisligi).map((h) => h.icerik !== null
          ? <td key={h.anahtar} className="crm-col-amount fn-toplam-tutar" data-sutun={h.anahtar} data-label={h.etiket}>{h.icerik}</td>
          : <td key={h.anahtar} data-sutun={h.anahtar} data-bos="" />)}
        {islemSutunu ? <td className="crm-table-actions tablo-toplam-islem" data-bos="" aria-hidden="true" /> : null}
        {mobilSutunu ? <td className="mobil-satir" data-bos="" /> : null}
      </tr>
    </tfoot>
  );
}
