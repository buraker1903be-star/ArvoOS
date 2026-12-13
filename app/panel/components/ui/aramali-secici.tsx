"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { etkinSinirla, serbestSatirYeri, suz, tamEslesme, type AramaliSecenek } from "@/lib/arayuz/aramali-secici";
import { kSeciciTusu } from "@/lib/konsol/kontrol";
import { useAcilirKonum } from "../acilir-konum";
import { SimgeOkAsagi, SimgeOnay } from "../konsol-simgeler";
import "./os5-bilesenler.css";
import "./aramali-secici.css";

export type { AramaliSecenek } from "@/lib/arayuz/aramali-secici";

/*
  ARAMALI SEÇİCİ (13.12.2026, Talep Girişi). Yazarak süzülen liste;
  iki kip:

  - "secim": değer listeden seçilir (hizmet türü, satış temsilcisi).
    Değer GİZLİ ALANLA gider; görünen kutu yalnızca seçilenin adını ve
    aramayı taşır. Listede olmayan bir metinle ayrılınca kutu son seçime
    döner — eskiden select'te bu durum yoktu, datalist'te ise yazılan
    rastgele metin hizmet türü diye kaydedilebiliyordu.
  - "serbest": kutunun kendisi gönderilir (talep kaynağı, künye). Liste
    yalnızca öneri; listede birebir karşılığı olmayan metin için en üstte
    "“…” yazdığınız gibi kullanılır" satırı çıkar, yani serbest girişin
    mümkün olduğu listede açıkça söyleniyor.

  Satır tıklamaları preventDefault ile işaretli: bileşen formda bir
  <label>'ın içinde ve etiketin etkinleştirmesi tıklamayı kutuya da
  iletip az önce kapanan listeyi yeniden açardı.

  WAI-ARIA "listeli düzenlenebilir combobox": odak kutuda kalır, etkin
  satır aria-activedescendant ile bildirilir. Oklar, Home/End, Enter
  seçer (açıkken formu GÖNDERMEZ), Esc yalnızca listeyi kapatır: olay
  preventDefault ile işaretlenir ve çekmecenin Esc dinleyicisi
  (panel-drawer.tsx) işaretli olayı yok sayar; çekmece ancak İKİNCİ Esc'te
  kapanır. Tıklamak listeyi tek adımda açar ve kısa listelerde hepsini
  gösterir: süzme ancak kullanıcı yazmaya başlayınca devreye girer.

  Liste tarayıcının ÜST KATMANINDA (popover) açılıyor: çekmece gövdesinin
  overflow'u ve yapışık "Talebi kaydet" çubuğu onu kırpmasın, örtmesin
  (lib/acilir-konum.ts; Secici ile aynı kanca). Saf kararlar (Türkçe
  arama, tam eşleşme, serbest satır) lib/arayuz/aramali-secici.ts'te ve
  testli.
*/

type Ortak = {
  /** Gönderilecek alanın adı. */
  name: string;
  secenekler: AramaliSecenek[];
  placeholder?: string;
  id?: string;
  className?: string;
  /** Listenin başlığı / ekran okuyucu adı (görünen etiket dıştaki <label>'da). */
  listeEtiketi: string;
};

type SecimKipi = Ortak & {
  kip: "secim";
  /** Başlangıç değeri (gizli alan). */
  varsayilan?: string;
  /** Kontrollü kullanım: değer dışarıdan (sıfırlama, ön doldurma). */
  deger?: string;
  onSecim?: (deger: string) => void;
  required?: boolean;
  /** Boş liste (katalogda hiç seçenek yok) durumunda gösterilecek metin. */
  bosListe?: ReactNode;
  /** Arama sonuç vermediğinde (liste dolu). */
  sonucYok?: (sorgu: string) => ReactNode;
  gecersizMesaji?: string;
};

type SerbestKip = Ortak & {
  kip: "serbest";
  varsayilan?: string;
  maxLength?: number;
};

type Satir = { tur: "secenek"; secenek: AramaliSecenek } | { tur: "serbest"; metin: string };

export function AramaliSecici(props: SecimKipi | SerbestKip) {
  const { name, secenekler, placeholder, id, className, listeEtiketi } = props;
  const secimKipi = props.kip === "secim";
  const kimlik = useId();
  const girdiKimligi = id ?? `${kimlik}-girdi`;
  const etiketBul = (d: string) => secenekler.find((s) => s.deger === d)?.etiket ?? "";

  /*
    Serbest kipte kutu KONTROLSÜZ (defaultValue): formun ön doldurması
    (request-entry-form.tsx, "Bu müşteri için yeni talep") künye alanlarına
    form.elements üzerinden doğrudan değer yazıyor; kontrollü bir kutu bu
    değeri bir sonraki çizimde geri silerdi. Süzme için metin durumda da
    tutuluyor ve liste her açılışta kutudan yeniden okunuyor.
  */
  const ilkDeger = props.kip === "secim" ? (props.deger ?? props.varsayilan ?? "") : "";
  const [secili, setSecili] = useState(ilkDeger);
  const [metin, setMetin] = useState(props.kip === "secim" ? etiketBul(ilkDeger) : (props.varsayilan ?? ""));
  /* Kontrollü değer dışarıdan değişirse (form sıfırlandı) izle. */
  const disDeger = props.kip === "secim" ? props.deger : undefined;
  const [oncekiDis, setOncekiDis] = useState(disDeger);
  if (disDeger !== oncekiDis) {
    setOncekiDis(disDeger);
    if (disDeger !== undefined) { setSecili(disDeger); setMetin(etiketBul(disDeger)); }
  }
  const [acik, setAcik] = useState(false);
  /* Süzme yalnızca yazınca: tıklayınca kısa liste tek adımda, tam açılır. */
  const [yaziyor, setYaziyor] = useState(false);
  const [etkin, setEtkin] = useState(-1);
  const kok = useRef<HTMLDivElement>(null);
  const kutu = useRef<HTMLDivElement>(null);
  const girdi = useRef<HTMLInputElement>(null);
  const liste = useRef<HTMLDivElement>(null);
  useAcilirKonum(acik, kutu, liste);

  const sorgu = yaziyor ? metin : "";
  const uyan = suz(secenekler, sorgu);
  const serbestYer = !secimKipi && yaziyor ? serbestSatirYeri(secenekler, metin) : "yok";
  const serbestSatir: Satir[] = serbestYer === "yok" ? [] : [{ tur: "serbest", metin: metin.trim() }];
  const satirlar: Satir[] = [
    ...(serbestYer === "bas" ? serbestSatir : []),
    ...uyan.map((secenek) => ({ tur: "secenek" as const, secenek })),
    ...(serbestYer === "son" ? serbestSatir : []),
  ];
  const satirKimligi = (i: number) => `${kimlik}-s${i}`;
  const etkinSira = etkinSinirla(etkin, satirlar.length);

  /* Seçim kipinde geçerlilik: zorunluysa ve kutudaki metin bir seçime karşılık gelmiyorsa form gönderilmez. */
  const gecersizMesaji = props.kip === "secim" ? (props.gecersizMesaji ?? "Listeden bir seçenek seçin.") : "";
  const zorunlu = props.kip === "secim" && Boolean(props.required);
  useEffect(() => {
    const el = girdi.current;
    if (!el || !secimKipi) return;
    /* Boş kutuyu zorunluluk (required) yakalar; dolu ama seçime karşılık gelmeyen metni bu. */
    const gecerli = metin.trim() === "" || metin === etiketBul(secili);
    el.setCustomValidity(gecerli ? "" : gecersizMesaji);
    // etiketBul seçeneklere bağlı; seçenekler değişince de yeniden denetlenir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metin, secili, secimKipi, gecersizMesaji, secenekler]);

  /* Etkin satır görünür kalsın. */
  useEffect(() => {
    if (!acik || etkinSira < 0) return;
    document.getElementById(satirKimligi(etkinSira))?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acik, etkinSira]);

  /* Dışarı tıklamak ayrıca dinlenmiyor: liste açıkken odak hep kutuda
     (satırlar ve ok mousedown'da odağı almıyor), dışarı tıklama kutunun
     blur'unu tetikliyor ve onBlur listeyi kapatıp uzlaştırıyor. */

  const kutuyuOku = () => (secimKipi ? metin : (girdi.current?.value ?? metin));
  const metniYaz = (yeni: string) => {
    setMetin(yeni);
    if (!secimKipi && girdi.current) girdi.current.value = yeni;
  };

  const ac = () => {
    if (!secimKipi) setMetin(kutuyuOku());
    const baslangic = secimKipi ? Math.max(0, suz(secenekler, "").findIndex((s) => s.deger === secili)) : 0;
    setYaziyor(false);
    setEtkin(baslangic);
    setAcik(true);
    /* Seçim kipinde kutu seçilenin adını taşıyor ("Atanmamış"): metin
       seçili gelir ki yazılan onun YERİNE geçsin. Eskiden yazılan sona
       ekleniyordu ("AtanmamışAylin") ve hiçbir şey bulunmuyordu. */
    if (secimKipi) girdi.current?.select();
  };

  /** Seçim kipinde ayrılırken: birebir eşleşen metin seçilir, değilse kutu son seçime döner. */
  const uzlas = () => {
    if (props.kip !== "secim") return;
    const tam = tamEslesme(secenekler, metin);
    if (tam) { secimiYaz(tam.deger); return; }
    if (!metin.trim()) {
      const bos = secenekler.find((s) => s.deger === "");
      if (bos) { secimiYaz(""); return; }
      if (!props.required) { secimiYaz(""); return; }
    }
    setMetin(etiketBul(secili));
  };

  const secimiYaz = (deger: string) => {
    setMetin(etiketBul(deger));
    if (deger !== secili) {
      setSecili(deger);
      if (props.kip === "secim") props.onSecim?.(deger);
    }
  };

  function kapat(uzlastir: boolean) {
    setAcik(false);
    setYaziyor(false);
    if (uzlastir) uzlas();
  }

  const satirSec = (i: number) => {
    const satir = satirlar[i];
    if (!satir) return;
    if (satir.tur === "serbest") metniYaz(satir.metin);
    else if (secimKipi) secimiYaz(satir.secenek.deger);
    else metniYaz(satir.secenek.etiket);
    setAcik(false);
    setYaziyor(false);
    girdi.current?.focus();
  };

  const tus = (olay: KeyboardEvent<HTMLInputElement>) => {
    const { key } = olay;
    if (!acik) {
      if (key === "ArrowDown" || key === "ArrowUp") { olay.preventDefault(); ac(); }
      return;
    }
    if (key === "Escape") {
      /* İlk Esc yalnızca listeyi kapatır; çekmece açık kalır (yukarıdaki not). */
      olay.preventDefault();
      kapat(true);
      return;
    }
    if (key === "Tab") { kapat(true); return; }
    if (key === "Enter") {
      olay.preventDefault();
      if (etkinSira >= 0) satirSec(etkinSira); else kapat(true);
      return;
    }
    const yeni = kSeciciTusu(key, etkinSira, satirlar.length);
    if (yeni !== null && (key === "ArrowDown" || key === "ArrowUp" || key === "PageUp" || key === "PageDown")) {
      olay.preventDefault();
      setEtkin(yeni);
    }
  };

  /* Boş liste (katalogda seçenek yok) ile arama sonuç vermedi AYRI durumlar; sabit satırlar ("Atanmamış", katalog boşken "Diğer") ikisinde de listede kalır. */
  const bosListe = props.kip === "secim" && !secenekler.some((s) => !s.sabit);
  const sonucYok = !bosListe && yaziyor && metin.trim() !== "" && !uyan.some((s) => !s.sabit) && !satirlar.some((s) => s.tur === "serbest");
  return (
    <div ref={kok} className={className ? `os5-aramali ${className}` : "os5-aramali"} data-acik={acik || undefined}>
      {secimKipi ? <input type="hidden" name={name} value={secili} /> : null}
      <div ref={kutu} className="os5-aramali-kutu">
        <input
          ref={girdi}
          id={girdiKimligi}
          className="os5-girdi os5-aramali-girdi"
          name={secimKipi ? undefined : name}
          type="text"
          role="combobox"
          autoComplete="off"
          spellCheck={false}
          aria-autocomplete="list"
          aria-expanded={acik}
          aria-controls={`${kimlik}-liste`}
          aria-activedescendant={acik && etkinSira >= 0 ? satirKimligi(etkinSira) : undefined}
          required={zorunlu || undefined}
          maxLength={props.kip === "serbest" ? props.maxLength : undefined}
          placeholder={placeholder}
          value={secimKipi ? metin : undefined}
          defaultValue={secimKipi ? undefined : (props.kip === "serbest" ? props.varsayilan : undefined)}
          onChange={(olay) => {
            setMetin(olay.target.value);
            setYaziyor(true);
            setEtkin(0);
            setAcik(true);
          }}
          /* Tek adımda aç: tıklama listeyi açar (kapatmak oka, Esc'ye ya da dışarı tıklamaya; metnin içine tıklayıp imleci taşımak listeyi kapatmasın). Sekmeyle gelmek açmaz (Tab ile formda gezen listeye takılmasın). */
          onClick={() => { if (!acik) ac(); }}
          onBlur={() => { if (acik) kapat(true); else uzlas(); }}
          onKeyDown={tus}
        />
        <button
          type="button"
          className="os5-aramali-ok"
          tabIndex={-1}
          aria-label={acik ? `${listeEtiketi} listesini kapat` : `${listeEtiketi} listesini aç`}
          onMouseDown={(olay) => olay.preventDefault()}
          onClick={() => { girdi.current?.focus(); if (acik) kapat(true); else ac(); }}
        >
          <SimgeOkAsagi boyut={16} />
        </button>
      </div>
      <div ref={liste} id={`${kimlik}-liste`} role="listbox" aria-label={listeEtiketi} className="os5-aramali-liste" popover="manual" hidden={!acik} tabIndex={-1}
        /* Liste boşluğuna ya da kaydırma çubuğuna basmak odağı kutudan almasın (blur listeyi kapatırdı). */
        onMouseDown={(olay) => olay.preventDefault()}>
        {satirlar.map((satir, i) => {
          if (satir.tur === "serbest") {
            return (
              <div key="__serbest" id={satirKimligi(i)} role="option" aria-selected={false} className="os5-aramali-secenek os5-aramali-serbest" data-etkin={i === etkinSira || undefined}
                onPointerMove={() => setEtkin(i)} onMouseDown={(olay) => olay.preventDefault()} onClick={(olay) => { olay.preventDefault(); satirSec(i); }}>
                <span className="os5-aramali-secenek-ad">“{satir.metin}”</span>
                <small className="os5-aramali-secenek-alt">Listede yok — yazdığınız gibi kullanılır</small>
              </div>
            );
          }
          const s = satir.secenek;
          const seciliMi = secimKipi ? s.deger === secili && metin === s.etiket : s.etiket === metin;
          return (
            <div key={`${s.deger}|${s.etiket}`} id={satirKimligi(i)} role="option" aria-selected={seciliMi} className="os5-aramali-secenek" data-etkin={i === etkinSira || undefined} data-sabit={s.sabit || undefined}
              onPointerMove={() => setEtkin(i)} onMouseDown={(olay) => olay.preventDefault()} onClick={(olay) => { olay.preventDefault(); satirSec(i); }}>
              <span className="os5-aramali-secenek-metin">
                <span className="os5-aramali-secenek-ad">{s.etiket}</span>
                {s.aciklama ? <small className="os5-aramali-secenek-alt">{s.aciklama}</small> : null}
              </span>
              {seciliMi ? <SimgeOnay boyut={16} className="os5-aramali-isaret" /> : <span className="os5-aramali-isaret" aria-hidden="true" />}
            </div>
          );
        })}
        {bosListe ? <p className="os5-aramali-durum" role="status">{props.kip === "secim" ? props.bosListe ?? "Listede seçenek yok." : null}</p> : null}
        {sonucYok ? (
          <p className="os5-aramali-durum" role="status">{props.kip === "secim" && props.sonucYok ? props.sonucYok(metin.trim()) : <>“{metin.trim()}” ile eşleşen seçenek yok.</>}</p>
        ) : null}
      </div>
    </div>
  );
}
