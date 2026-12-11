import { money } from "@/lib/rapor-bicim";
import { ESAS_PARA_BIRIMI, dovizYaz } from "@/lib/rapor-para-birimi";
import type { ImzaEksik } from "@/lib/imza-olcutu";
import "./imza-eksik.css";

/*
  İMZA TARİHİ EKSİK (10.12.2026, son kabul; kural lib/imza-olcutu). İmzalı ama
  imza tarihi boş sözleşmeler imza tarihine göre dönemlenen toplamlara GİRMİYOR;
  burada adet ve para birimine göre tutarla ayrıca yazıyor. Eskiden oluşturma
  tarihiyle toplama katılıyordu. Kayıt yoksa satır da yok. Baskıda/PDF'te de
  görünür (ekran satırı aynen basılıyor).
*/
export function ImzaEksikSatiri({ eksik }: { eksik: ImzaEksik | undefined }) {
  if (!eksik?.adet) return null;
  return (
    <p className="rapor-imza-eksik" data-imza-eksik={eksik.adet}>
      <strong>İmza tarihi eksik</strong>
      <span><b>{eksik.adet}</b> sözleşme</span>
      {eksik.satirlar.map((s) => <span key={s.paraBirimi} data-pb={s.paraBirimi}>
        <b>{s.paraBirimi === ESAS_PARA_BIRIMI ? money(s.tutar) : dovizYaz(s.tutar, s.paraBirimi)}</b> · {s.adet} sözleşme
      </span>)}
      <span>İmza tarihine göre dönem toplamlarına girmedi · oluşturma tarihi bu dönemde</span>
    </p>
  );
}

/*
  İMZA ANINDAKİ TEMSİLCİSİ DOĞRULANAMAYAN SÖZLEŞME (11.12.2026).
  `imza_temsilcisi_id` boş: alan eklenmeden önce imzalanmış ve talep
  atama geçmişi imza anını kapsamayan kayıt (migration 20261210203332
  bugünkü sorumluyu YAZMIYOR) ya da imza anında talep kimseye atanmamıştı.
  Bu sözleşmeler hiçbir kişinin satışına yazılmaz (talebin bugünkü
  sorumlusuna yazmak, devredilmiş talepte satışı yanlış kişiye verirdi);
  dönem toplamından da çıkar, burada ayrıca söylenir ki rapor sessizce
  eksik göstermesin. Hedefler ekranı ve prim hesaplama aynı kaydı aynı
  biçimde ayırıyor.
*/
export function TemsilciEksikSatiri({ eksik }: { eksik: { adet: number; tutar: number } | undefined }) {
  if (!eksik?.adet) return null;
  return (
    <p className="rapor-imza-eksik" data-temsilci-eksik={eksik.adet}>
      <strong>İmza anındaki temsilci doğrulanamadı</strong>
      <span><b>{money(eksik.tutar)}</b> · {eksik.adet} sözleşme</span>
      <span>İmza tarihi bu dönemde · hiçbir kişiye yazılmadı, toplamlara girmedi · Prim Hesaplama&apos;da dayanakla doğrulanır</span>
    </p>
  );
}
