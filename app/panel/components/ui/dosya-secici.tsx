"use client";

import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { aciklamaBaglantisi } from "@/lib/arayuz/os5-bilesen";
import { boyutYazisi, dosyaSecimiDenetle, type DosyaKurali, type SecilenDosya } from "@/lib/arayuz/dosya-secimi";
import { Alan } from "./alan";
import "./dosya-secici.css";

export type DosyaSecimi = { dosyalar: SecilenDosya[]; toplam: number; hata: string | null; gecerli: boolean };

/*
  DOSYA SEÇİCİ — panelin ortak dosya yükleme alanı (15.12.2026, ilk
  kullanıcısı Doçentlik → ÜAK PDF'i yükle). Girdi ile aynı Alan
  çerçevesi (etiket, açıklama, hata); yerel dosya kutusu formun içinde
  kalır, yani gönderim ve sunucu tarafı değişmez.

  Eskiden dosya alanı yalnızca `Girdi type="file"` idi: seçilen dosyanın
  adı tarayıcının kendi yazısında ("3 dosya"), boyutu hiçbir yerde
  görünmüyor, sınırı aşan seçim ancak gönderimden SONRA sunucu hatasıyla
  öğreniliyordu. Burada gönderimden ÖNCE: her dosyanın adı ve boyutu,
  toplam boyut ve sınır, ilk doğrulama hatası. Hata kutuya
  `setCustomValidity` ile de yazılır; düğmeyi kapatmayı unutan bir form
  bile geçersiz seçimi göndermez. Çağıran `onSecim` ile geçerliliği alır
  (ör. birincil düğmeyi ancak geçerli seçimde açmak için).
*/
export function DosyaSecici({
  etiket,
  aciklama,
  kural,
  onSecim,
  id,
  required,
  className,
  onChange,
  ...geri
}: {
  etiket: string;
  aciklama?: ReactNode;
  kural: DosyaKurali;
  onSecim?: (secim: DosyaSecimi) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const uretilen = useId();
  const kimlik = id ?? uretilen;
  const [secim, setSecim] = useState<DosyaSecimi>({ dosyalar: [], toplam: 0, hata: null, gecerli: false });
  const kutuRef = useRef<HTMLInputElement>(null);
  const onSecimRef = useRef(onSecim);
  useEffect(() => { onSecimRef.current = onSecim; });
  /* Form sıfırlanınca (React 19 form işlemi gönderimden sonra formu sıfırlar; Vazgeç
     sonrası reset) kutu boşalır ama özet eski dosyaları gösterip düğmeyi açık
     bırakırdı. Özet kutunun kendisinden yeniden okunur. */
  useEffect(() => {
    const form = kutuRef.current?.form;
    if (!form) return;
    const bosalt = () => {
      kutuRef.current?.setCustomValidity("");
      const bos = { dosyalar: [], toplam: 0, hata: null, gecerli: false };
      setSecim(bos);
      onSecimRef.current?.(bos);
    };
    form.addEventListener("reset", bosalt);
    return () => form.removeEventListener("reset", bosalt);
  }, []);
  const ozetKimligi = `${kimlik}-ozet`;
  const baglanti = [aciklamaBaglantisi(kimlik, { aciklama: Boolean(aciklama), hata: Boolean(secim.hata) }), secim.dosyalar.length ? ozetKimligi : null].filter(Boolean).join(" ") || undefined;
  return (
    <Alan kimlik={kimlik} etiket={etiket} zorunlu={required} aciklama={aciklama} hata={secim.hata}
      sonEk={secim.dosyalar.length ? (
        <div className="os5-dosya-ozet" id={ozetKimligi} aria-live="polite" data-hata={secim.hata ? "evet" : undefined}>
          <ul>
            {secim.dosyalar.map((d, i) => (
              <li key={`${i}-${d.ad}`}><span className="os5-dosya-ad" title={d.ad}>{d.ad}</span><span className="os5-dosya-boyut">{boyutYazisi(d.boyut)}</span></li>
            ))}
          </ul>
          <p>
            <b>{secim.dosyalar.length} dosya · toplam {boyutYazisi(secim.toplam)}</b>
            {kural.toplamSinir != null ? <span> / en çok {boyutYazisi(kural.toplamSinir)}</span> : null}
          </p>
        </div>
      ) : null}>
      <input
        {...geri}
        ref={kutuRef}
        type="file"
        id={kimlik}
        required={required}
        className={className ? `os5-dosya ${className}` : "os5-dosya"}
        aria-invalid={secim.hata ? true : undefined}
        aria-describedby={baglanti}
        onChange={(e) => {
          const kutu = e.currentTarget;
          const dosyalar = Array.from(kutu.files ?? []).map((f) => ({ ad: f.name, boyut: f.size, tur: f.type }));
          const { toplam, hata } = dosyaSecimiDenetle(dosyalar, kural);
          kutu.setCustomValidity(hata ?? "");
          const yeni = { dosyalar, toplam, hata, gecerli: dosyalar.length > 0 && !hata };
          setSecim(yeni);
          onSecim?.(yeni);
          onChange?.(e);
        }}
      />
    </Alan>
  );
}
