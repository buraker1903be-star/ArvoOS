"use client";

import { useImperativeHandle, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type Ref } from "react";
import { useT } from "../../os/dil-baglami";
import "./os5-bilesenler.css";
import "./arama-kutusu.css";

/*
  ARAMA KUTUSU (17.12.2026): panelin ortak araması. TEK çerçeveli giriş
  alanı (os5-girdi: 40 px, kontrol kenarlığı, odak halkası), içinde solda
  arama simgesi, yazı varken sağda temizleme düğmesi.

  Eskiden her ekran kendi aramasını yazıyordu: Ayarlar'da dış kutu bir
  çerçeve çiziyor, panelin genel girdi kuralı içteki <input>'a ikinci bir
  çerçeve ekliyordu (ekranda iç içe iki kutu); liste süzgeçlerinde ise
  simge ve temizleme yoktu. Odak halkası artık girdinin KENDİSİNDE, yani
  klavyeyle gelen kullanıcı halkayı her yerde aynı görür.

  İki kullanım:
  - Denetimli (value + onChange): Ayarlar araması gibi yazarken süzen yerler.
  - Formda (name + defaultValue): liste süzgeçleri. Temizle, kutu dolu
    açılmışsa formu da gönderir — liste aramasız hâline döner; yalnızca
    kutuyu boşaltmak ekranda eski sonuçları bırakırdı.

  Erişilebilir ad `etiket`ten (yer tutucu etiket değildir). Tarayıcının
  kendi "x"i gizlenir: iki temizleme düğmesi olmasın.
*/
export function AramaKutusu({
  etiket,
  className,
  girdiRef,
  kisayol,
  onTemizle,
  value,
  defaultValue,
  onChange,
  onKeyDown,
  ...geri
}: {
  etiket: string;
  girdiRef?: Ref<HTMLInputElement>;
  /** Kutunun sağında gösterilen kısayol tuşu (ör. "/"); yazı varken ve dokunmatikte gizlenir. */
  kisayol?: string;
  /** Temizle düğmesi ya da Escape ile kutu boşaltıldığında. */
  onTemizle?: () => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const { t } = useT();
  const ic = useRef<HTMLInputElement | null>(null);
  const denetimli = value !== undefined;
  const [icDeger, setIcDeger] = useState(String(defaultValue ?? ""));
  const dolu = String(denetimli ? value : icDeger).length > 0;
  const formdanGeldi = !denetimli && String(defaultValue ?? "").length > 0;

  /* Dışarıya aynı <input>'u verir (kısayolla odak, ok tuşları); prop'a elle yazmak yerine React'in yolu. */
  useImperativeHandle(girdiRef, () => ic.current as HTMLInputElement, []);

  const temizle = () => {
    const el = ic.current;
    if (!denetimli && el) { el.value = ""; setIcDeger(""); }
    onTemizle?.();
    el?.focus();
    if (formdanGeldi && el?.form) el.form.requestSubmit();
  };

  return (
    <div className={className ? `os5-arama ${className}` : "os5-arama"}>
      <svg className="os5-arama-simge" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
      </svg>
      <input
        {...geri}
        ref={ic}
        type="search"
        className="os5-girdi os5-arama-girdi"
        aria-label={etiket}
        title={geri.title ?? etiket}
        autoComplete={geri.autoComplete ?? "off"}
        enterKeyHint={geri.enterKeyHint ?? "search"}
        {...(denetimli ? { value } : { defaultValue })}
        onChange={(o) => { if (!denetimli) setIcDeger(o.target.value); onChange?.(o); }}
        onKeyDown={(o: KeyboardEvent<HTMLInputElement>) => {
          onKeyDown?.(o);
          // Escape dolu kutuyu boşaltır (tarayıcının kendi davranışı; "x" gizlendiği için burada da aynı yol).
          if (!o.defaultPrevented && o.key === "Escape" && dolu) { o.preventDefault(); temizle(); }
        }}
      />
      {dolu ? (
        <button type="button" className="os5-arama-temizle" aria-label={t({ tr: "Aramayı temizle", en: "Clear search" })} onClick={temizle}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      ) : kisayol ? <kbd className="os5-arama-kisayol" aria-hidden="true">{kisayol}</kbd> : null}
    </div>
  );
}
