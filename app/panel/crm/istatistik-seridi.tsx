import type { IstatistikKutusu } from "./istatistik-karti";
import "./crm-liste.css";

/*
  İSTATİSTİK ŞERİDİ (müşteri paneli, 02.12.2026): Talepler, Teklifler ve
  Sözleşmeler'in dört ana metriği sayfa başlığının hemen altında, tek
  yatay şeritte, dört eşit sütun. Dar ekranda 2 × 2.

  Eskiden aynı dört sayı sağdaki "İstatistikler" kartındaydı (istatistik-
  karti.tsx) ve tablodan 340–360 px alıyordu: 1440'ta liste 834 px'e
  sıkışıyor, teslim tarihi sütunu bu yüzden 1600 px'in altında gizleniyordu.
  Kartın dağılım grafikleri (hizmet türü, son 6 ay değeri) şeride
  taşınmadı; kurucu konsolu kartı olduğu gibi kullanmaya devam ediyor.

  Değerler ve hesap kapsamı DEĞİŞMEDİ: sayfa aynı kutuları (ad, değer,
  bağlam, ton) kartın yerine buraya veriyor. Bağlam satırı ("önceki 30
  güne göre +%12", "ortanca · 48 teklif") küçük ve soluk; değeri okumak
  için gerekmiyor ama sayının neye göre olduğunu söylüyor.
*/
export function IstatistikSeridi({ kapsam, kutular }: { kapsam: string; kutular: IstatistikKutusu[] }) {
  return (
    <section className="istat-serit" aria-label={`İstatistikler · ${kapsam}`}>
      <dl>
        {kutular.map((kutu) => (
          <div key={kutu.ad}>
            <dt>{kutu.ad}</dt>
            <dd className="istat-serit-deger" data-ton={kutu.ton === "uyari" ? "uyari" : undefined}>{kutu.deger}</dd>
            {kutu.alt ? <dd className="istat-serit-alt" data-ton={kutu.ton}>{kutu.alt}</dd> : null}
          </div>
        ))}
      </dl>
    </section>
  );
}
