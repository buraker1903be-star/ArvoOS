"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { kHarfleAra, kSeciciTusu } from "@/lib/konsol/kontrol";
import { useAcilirKonum } from "./acilir-konum";
import { SimgeOkAsagi, SimgeOnay } from "./konsol-simgeler";
import "../konsol-bilesen.css";

/*
  BAĞLAM SEÇİCİSİ (29.11.2026). Kaynak: ArvoLab
  app/dashboard/_components/secici.tsx (+ os5 görünümü). Liste
  çubuklarındaki yerel <select>'in yerini alır.

  Konsolda eskiden `OtomatikSecim` vardı, yani işletim sisteminin gri
  menüsü: "Filtreler" kutusunun dört süzgeci açılınca panelin dilinden
  çıkıyor, seçili değer bağlamsız okunuyor ("Bütün ürünler" neyin
  süzgeci?) ve durum rengi hiç görünmüyordu. Burada seçeneklerin başında
  soluk bir ön ek ("Ürün:"), durum rengi noktayla, seçili olan işaretli.

  FORMLARDA BU KULLANILMAZ: orada yerel <select> kalıyor (KSecim) —
  telefonda sistem seçicisi ve erişilebilirlik kendiliğinden geliyor.
  Kural ArvoLab'ın kendi kuralı; iki tarafta da aynı.

  Erişilebilirlik WAI-ARIA'nın "yalnızca seçim yapılan combobox" kalıbı:
  odak hep düğmede kalır, etkin seçenek aria-activedescendant ile
  bildirilir. Klavye yerel seçiciyle aynı: oklar, Home/End, Enter/Boşluk,
  Esc, harfe basınca o harfle başlayan seçenek (kararlar
  lib/konsol/kontrol.ts'te, testli).

  Değer GİZLİ ALANLA gönderiliyor: süzgeç formları adresi form
  alanlarından kuruyor, sunucu tarafı hiçbir şey fark etmiyor.
*/

export type KSeciciSecenek = { deger: string; etiket: string; ton?: string };
export type KSeciciGrup = { baslik?: string; secenekler: KSeciciSecenek[] };

export function KSecici({
  name,
  deger,
  gruplar,
  etiket,
  onEk,
  otomatikGonder = false,
  degisince,
}: {
  /** Gizli alanın adı; verilmezse alan yazılmaz (yalnızca `degisince`). */
  name?: string;
  deger: string;
  gruplar: KSeciciGrup[];
  /** Ekran okuyucu etiketi. */
  etiket: string;
  /** Düğmede değerin önünde soluk yazılan kısa ad ("Ürün"). */
  onEk?: string;
  /** Seçim değişince içinde bulunduğu formu gönderir (süzgeç çubukları). */
  otomatikGonder?: boolean;
  degisince?: (deger: string) => void;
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

  const duz = gruplar.flatMap((g) => g.secenekler);
  /* Her grubun düz listedeki başlangıç sırası (etkin seçenek düz sırayla tutuluyor). */
  const baslangiclar = gruplar.map((_, g) => gruplar.slice(0, g).reduce((n, onceki) => n + onceki.secenekler.length, 0));
  /* Ton noktası yalnızca renkli seçeneği olan listede; sıralama listesinde boş sütun olmasın. */
  const tonlu = duz.some((s) => s.ton);
  const seciliSecenek = duz.find((s) => s.deger === secili) ?? duz[0];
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
    setEtkin(baslangic ?? Math.max(0, duz.findIndex((s) => s.deger === secili)));
    setAcik(true);
  };

  const sec = (i: number) => {
    const secenek = duz[i];
    setAcik(false);
    dugme.current?.focus();
    if (!secenek || secenek.deger === secili) return;
    /* Gizli alan formu göndermeden ÖNCE yeni değeri taşımalı. */
    flushSync(() => setSecili(secenek.deger));
    degisince?.(secenek.deger);
    if (otomatikGonder) dugme.current?.form?.requestSubmit();
  };

  const harfle = (harf: string, bas: number) => {
    const sonuc = kHarfleAra(harf, duz.map((s) => s.etiket), bas, arama.current, Date.now());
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
        const i = harfle(key, duz.findIndex((s) => s.deger === secili));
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
    const yeni = kSeciciTusu(key, etkin, duz.length);
    if (yeni !== null) {
      olay.preventDefault();
      setEtkin(yeni);
      return;
    }
    /*
      Yazarak aramanın ortasındaki boşluk aramanın PARÇASI ("yazım a…");
      ArvoLab'da bu düzeltilmeden önce etkin seçeneği seçip süzgeç
      formunu gönderiyordu.
    */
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
    <div className="kb-secici" ref={kok} data-acik={acik || undefined}>
      {name ? <input type="hidden" name={name} value={secili} /> : null}
      <button
        ref={dugme}
        type="button"
        className="kb-secici-dugme"
        role="combobox"
        aria-label={etiket}
        aria-haspopup="listbox"
        aria-expanded={acik}
        aria-controls={`${kimlik}-liste`}
        aria-activedescendant={acik && etkin >= 0 ? secenekKimligi(etkin) : undefined}
        onClick={() => (acik ? setAcik(false) : ac())}
        onKeyDown={tus}
      >
        {onEk ? <span className="kb-secici-onek">{onEk}</span> : null}
        {seciliSecenek?.ton ? <span className="kb-secici-nokta" data-tone={seciliSecenek.ton} aria-hidden="true" /> : null}
        <span className="kb-secici-deger">{seciliSecenek?.etiket}</span>
        <SimgeOkAsagi boyut={15} className="kb-secici-ok" />
      </button>
      <ul
        ref={liste}
        id={`${kimlik}-liste`}
        role="listbox"
        aria-label={etiket}
        className="kb-secici-liste"
        popover="manual"
        hidden={!acik}
        tabIndex={-1}
      >
        {gruplar.map((grup, g) => (
          <li key={g} role="presentation" className="kb-secici-grup">
            {grup.baslik ? (
              <span className="kb-secici-grup-baslik" aria-hidden="true">
                {grup.baslik}
              </span>
            ) : null}
            <ul role="group" aria-label={grup.baslik}>
              {grup.secenekler.map((s, j) => {
                const i = baslangiclar[g] + j;
                const seciliMi = s.deger === secili;
                return (
                  <li
                    key={s.deger}
                    id={secenekKimligi(i)}
                    role="option"
                    aria-selected={seciliMi}
                    className="kb-secici-secenek"
                    data-etkin={i === etkin || undefined}
                    onPointerMove={() => setEtkin(i)}
                    /* Fare basışında düğme odağı kaybetmesin; seçim click'te. */
                    onMouseDown={(olay) => olay.preventDefault()}
                    onClick={() => sec(i)}
                  >
                    {tonlu ? <span className="kb-secici-nokta" data-tone={s.ton} aria-hidden="true" /> : null}
                    <span className="kb-secici-secenek-ad">{s.etiket}</span>
                    {seciliMi ? <SimgeOnay boyut={15} className="kb-secici-isaret" /> : null}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
