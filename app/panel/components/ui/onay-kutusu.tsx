import type { InputHTMLAttributes } from "react";
import "./onay-kutusu.css";

/*
  ONAY KUTUSU (08.12.2026). Panelde ortak bir onay kutusu yoktu: her ekran
  tarayıcının yerel kutusunu `accent-color` ile boyuyordu ve boyu, köşesi,
  koyu temadaki zemini ekrana göre değişiyordu (Sorumlu ata listesi 18 px
  yerel kutu; personel formu, prim ödemesi, abonelik modülleri ayrı ayrı).
  Bu bileşen kutuyu kontrol değişkenlerinden çiziyor (--os5-kontrol-*):
  18 px kare, kontrol köşesi, kenarlığı ve zemini; işaretliyken birincil
  düğme rengi ve beyaz onay işareti; odakta ortak halka.

  Kutu yine yerel <input type="checkbox">: form gönderimi, klavye (Boşluk),
  ekran okuyucu ve etiket tıklaması tarayıcıdan geliyor. Görünüm
  `appearance: none` + üstteki işaret (SVG). Satırın tamamı tıklanacaksa
  bileşeni bir <label> içine koyun.
*/
export function OnayKutusu({ className, ...geri }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  return (
    <span className={className ? `os5-onay ${className}` : "os5-onay"}>
      <input {...geri} type="checkbox" className="os5-onay-girdi" />
      <svg className="os5-onay-isaret" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
      </svg>
    </span>
  );
}
