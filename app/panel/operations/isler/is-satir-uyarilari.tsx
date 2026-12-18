"use client";

import { useKanalGorulme } from "../../crm/kayit-detay/kanal-dugmesi";
import "./is-satir-uyarilari.css";

/*
  İŞ SATIRININ OKUNMAMIŞ UYARILARI (08.12.2026).

  Eskiden yalnızca müşteri mesajı vardı: sunucu `okunmamis_mesaj` sayısını
  yazıyor, satır `has-alert` sınıfıyla kırmızılaşıyor ve "n yeni müşteri
  mesajı" etiketi çıkıyordu; okunduktan sonra sayfa yenilenene kadar
  kırmızı kalıyordu. Kurum içi yorum listede hiç görünmüyordu.

  Şimdi iki uyarı da bu bileşende ve iş detayının rozetleriyle AYNI
  kurala bağlı (kanal-dugmesi.tsx, aynı localStorage anahtarları):
    Müşteriden mesaj var        → müşterinin okunmamış mesajı (read_at boş,
                                  veritabanından) ve bu tarayıcıda o
                                  mesajlar henüz görülmedi.
    Okunmamış kurum içi yorum   → başkalarının yorumu, görüntüleyenin son
                                  yorumundan ve son görüldü anından yeni.
  Çekmece (İşler'de ya da detayda) açılınca görüldü yazılır ve satır
  sayfa yenilenmeden söner: kayıt değişince bileşen yeniden çiziliyor.

  Satırın rengi CSS'te `tr:has(...)` ile: kırmızı mesaj, sarı yorum, ikisi
  birden varsa kırmızı zemin ve iki etiket. Etiketler başlığın altındaki
  satırda tek sıra (taşarsa kırpılır): Müşteri hücresi zaten iki satırlı,
  satır yüksekliği artmıyor.
*/
export function IsSatirUyarilari({
  isId,
  mesajlar,
  yorumlar,
  sonYorumum,
  bicim = "masaustu",
}: {
  isId: string;
  /** Müşterinin okunmamış mesajlarının zamanları (ISO). */
  mesajlar: string[];
  /** Başkalarının yorumlarının zamanları (ISO). */
  yorumlar: string[];
  /** Görüntüleyenin son yorumu: öncesi görülmüş sayılır (detaydaki rozetle aynı). */
  sonYorumum: string;
  bicim?: "masaustu" | "mobil";
}) {
  const mesajGorulme = useKanalGorulme(`kanal:${isId}:mesaj`);
  const yorumGorulme = useKanalGorulme(`kanal:${isId}:yorum`, sonYorumum);
  const mesaj = mesajlar.some((zaman) => zaman > mesajGorulme);
  const yorum = yorumlar.some((zaman) => zaman > yorumGorulme);
  if (!mesaj && !yorum) return null;
  return (
    <span className="is-uyarilar" data-bicim={bicim} data-mesaj={mesaj || undefined} data-yorum={yorum || undefined}>
      {mesaj ? <span className="is-uyari" data-ton="mesaj" title="Müşteriden mesaj var">Müşteriden mesaj var</span> : null}
      {yorum ? <span className="is-uyari" data-ton="yorum" title="Okunmamış kurum içi yorum var">Okunmamış kurum içi yorum var</span> : null}
    </span>
  );
}
