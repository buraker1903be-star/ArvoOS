"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { kHarfleAra, kSeciciTusu } from "@/lib/konsol/kontrol";
import { useAcilirKonum } from "../acilir-konum";
import { SimgeOkAsagi, SimgeOnay } from "../konsol-simgeler";
import "./os5-bilesenler.css";

/*
  SÜZGEÇ SEÇİCİSİ (müşteri paneli, 02.12.2026). Kaynak ArvoLab
  app/dashboard/_components/secici.tsx (d9ffc05c, os5 görünümü). Liste
  süzgeç satırlarındaki yerel <select>'in yerini alır.

  Eskiden Talepler'de işletim sisteminin gri menüsü (OtomatikSecim),
  Teklifler ve Sözleşmeler'de os5 yerel seçimi vardı: kapalıyken koyu
  temada zemine karışıyordu, açılınca seçenekler ayrışmıyor ve seçili
  satır yalnızca işletim sisteminin kendi işaretiyle (Chromium'da hiç)
  görünüyordu. Burada seçili satır onay işaretli ve vurgulu, üzerine
  gelinen satır ayrı zeminde, odak halkası düğmede.

  Erişilebilirlik WAI-ARIA'nın "yalnızca seçim yapılan combobox" kalıbı:
  odak hep düğmede kalır, etkin seçenek aria-activedescendant ile
  bildirilir. Klavye yerel seçiciyle aynı: oklar, Home/End, Enter/Boşluk,
  Esc, harfe basınca o harfle başlayan seçenek. Tuş kararları kurucu
  konsolunun seçicisiyle ortak ve testli (lib/konsol/kontrol.ts); konsolun
  kendi bileşeni (konsol-secici.tsx) ve görünümü ayrı kalıyor.

  Değer GİZLİ ALANLA gönderiliyor: süzgeç formları adresi form
  alanlarından kuruyor, sunucu tarafı hiçbir şey fark etmiyor. Liste
  tarayıcının üst katmanında (popover) açılıyor: kartın overflow'u ve
  çekmece onu kırpmasın (lib/acilir-konum.ts).

  FORMLARDA BU KULLANILMAZ: orada yerel <select> (Secim) kalıyor,
  telefonda sistem seçicisi daha kullanışlı. ArvoLab'ın kuralı. Tek
  istisna Talep Girişi çekmecesi (13.12.2026, kurum sahibinin isteği):
  orada kısa seçim (müşteri türü) bu bileşenle, uzun listeler
  AramaliSecici ile; Esc ilk basışta yalnızca listeyi kapatıyor
  (preventDefault, çekmece işaretli olayı yok sayar).
*/

export type SeciciSecenek = { deger: string; etiket: string };

export function Secici({
  name,
  deger,
  secenekler,
  etiket,
  otomatikGonder = false,
  className,
}: {
  /** Gizli alanın adı. */
  name: string;
  deger: string;
  secenekler: SeciciSecenek[];
  /** Ekran okuyucu etiketi. */
  etiket: string;
  /** Seçim değişince içinde bulunduğu formu gönderir (süzgeç satırları). */
  otomatikGonder?: boolean;
  className?: string;
}) {
  const kimlik = useId();
  const [secili, setSecili] = useState(deger);
  /* Değer dışarıdan değişirse (geri tuşu, adres değişikliği) onu izle. */
  const [oncekiDeger, setOncekiDeger] = useState(deger);
  if (deger !== oncekiDeger) {
    setOncekiDeger(deger);
    setSecili(deger);
  }
  const [acik, setAcik] = useState(false);
  const [etkin, setEtkin] = useState(-1);
  const kok = useRef<HTMLDivElement>(null);
  const dugme = useRef<HTMLButtonElement>(null);
  const liste = useRef<HTMLUListElement>(null);
  const arama = useRef({ metin: "", zaman: 0 });
  useAcilirKonum(acik, dugme, liste);

  const seciliSecenek = secenekler.find((s) => s.deger === secili) ?? secenekler[0];
  const secenekKimligi = (i: number) => `${kimlik}-s${i}`;

  /* Dışarı tıklayınca kapan. pointerdown: tıklama bir bağlantıya gidiyorsa
     menü gezinmeden önce kapanmış olsun. */
  useEffect(() => {
    if (!acik) return;
    const disari = (olay: PointerEvent) => {
      if (!kok.current?.contains(olay.target as Node)) setAcik(false);
    };
    document.addEventListener("pointerdown", disari);
    return () => document.removeEventListener("pointerdown", disari);
  }, [acik]);

  /* Etkin seçenek görünür kalsın (uzun listede klavyeyle inerken). */
  useEffect(() => {
    if (!acik || etkin < 0) return;
    document.getElementById(secenekKimligi(etkin))?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acik, etkin]);

  const ac = (baslangic?: number) => {
    setEtkin(baslangic ?? Math.max(0, secenekler.findIndex((s) => s.deger === secili)));
    setAcik(true);
  };

  const sec = (i: number) => {
    const secenek = secenekler[i];
    setAcik(false);
    dugme.current?.focus();
    if (!secenek || secenek.deger === secili) return;
    /* Gizli alan formu göndermeden ÖNCE yeni değeri taşımalı. */
    flushSync(() => setSecili(secenek.deger));
    if (otomatikGonder) dugme.current?.form?.requestSubmit();
  };

  const harfle = (harf: string, bas: number) => {
    const sonuc = kHarfleAra(harf, secenekler.map((s) => s.etiket), bas, arama.current, Date.now());
    arama.current = sonuc.durum;
    return sonuc.sira;
  };

  const tus = (olay: KeyboardEvent<HTMLButtonElement>) => {
    const { key } = olay;
    if (!acik) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) {
        olay.preventDefault();
        ac();
      } else if (key.length === 1 && /\S/.test(key)) {
        const i = harfle(key, secenekler.findIndex((s) => s.deger === secili));
        if (i >= 0) ac(i);
      }
      return;
    }
    if (key === "Escape") {
      olay.preventDefault();
      setAcik(false);
      return;
    }
    if (key === "Tab") {
      setAcik(false);
      return;
    }
    const yeni = kSeciciTusu(key, etkin, secenekler.length);
    if (yeni !== null) {
      olay.preventDefault();
      setEtkin(yeni);
      return;
    }
    /* Yazarak aramanın ortasındaki boşluk aramanın PARÇASI ("Merve A…"), seçim değil. */
    if (key === " " && arama.current.metin && Date.now() - arama.current.zaman <= 700) {
      olay.preventDefault();
      const i = harfle(key, etkin);
      if (i >= 0) setEtkin(i);
      return;
    }
    if (key === "Enter" || key === " ") {
      olay.preventDefault();
      sec(etkin);
      return;
    }
    if (key.length === 1 && /\S/.test(key)) {
      const i = harfle(key, etkin);
      if (i >= 0) setEtkin(i);
    }
  };

  return (
    <div className={className ? `os5-secici ${className}` : "os5-secici"} ref={kok} data-acik={acik || undefined}>
      <input type="hidden" name={name} value={secili} />
      <button
        ref={dugme}
        type="button"
        className="os5-secici-dugme"
        role="combobox"
        aria-label={etiket}
        aria-haspopup="listbox"
        aria-expanded={acik}
        aria-controls={`${kimlik}-liste`}
        aria-activedescendant={acik && etkin >= 0 ? secenekKimligi(etkin) : undefined}
        onClick={() => (acik ? setAcik(false) : ac())}
        onKeyDown={tus}
      >
        <span className="os5-secici-deger">{seciliSecenek?.etiket}</span>
        <SimgeOkAsagi boyut={16} className="os5-secici-ok" />
      </button>
      <ul
        ref={liste}
        id={`${kimlik}-liste`}
        role="listbox"
        aria-label={etiket}
        className="os5-secici-liste"
        popover="manual"
        hidden={!acik}
        tabIndex={-1}
      >
        {secenekler.map((s, i) => {
          const seciliMi = s.deger === secili;
          return (
            <li
              key={s.deger}
              id={secenekKimligi(i)}
              role="option"
              aria-selected={seciliMi}
              className="os5-secici-secenek"
              data-etkin={i === etkin || undefined}
              onPointerMove={() => setEtkin(i)}
              /* Fare basışında düğme odağı kaybetmesin; seçim click'te. */
              onMouseDown={(olay) => olay.preventDefault()}
              /* preventDefault: seçici bir <label>'ın içindeyse (Talep Girişi)
                 tıklama etiketin etkinleştirmesiyle düğmeye de gidiyor ve az
                 önce kapanan liste yeniden açılıyordu. */
              onClick={(olay) => { olay.preventDefault(); sec(i); }}
            >
              <span className="os5-secici-secenek-ad">{s.etiket}</span>
              {seciliMi ? <SimgeOnay boyut={16} className="os5-secici-isaret" /> : <span className="os5-secici-isaret" aria-hidden="true" />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
