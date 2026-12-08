"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { menuKonumu } from "@/lib/arayuz/menu-konumu";
import "./durum-secici.css";

/*
  DURUM SEÇİCİ (16.10.2026). Durum şeritlerindeki seçimler tarayıcının
  kendi <select>'iydi: açılınca işletim sisteminin mavi listesi çıkıyor,
  tonu yalnızca yazı rengindeydi ve panelin geri kalanıyla hiç
  benzeşmiyordu. Kurum sahibi "buton klasında, premium" istedi ve bunun
  bütün ekosistemde ortak olmasını: bu dosya ArvoARC'ta da aynı
  (src/components/arvo-ui/durum-secici.tsx). Birinde değişen öbürüne de
  taşınır.

  Bir FORMUN parçası: değer gizli input'ta, seçim yapılınca form
  gönderiliyor (requestSubmit). AnindaForm'un "seçim değişince gönder"
  davranışının aynısı; gizli input'a programla yazmak change olayı
  üretmediği için iki kez gönderilmez.

  Klavye: düğmede ↓/↑/Enter/Boşluk listeyi açar; listede ↑/↓ gezinir,
  Enter seçer, Esc kapatır ve odağı düğmeye geri verir.

  LİSTE PANELİN KÖKÜNDE (08.12.2026). Liste panelin köküne (.panel-root)
  çiziliyor ve konumu ekrana göre hesaplanıyor (lib/arayuz/menu-konumu):
  düğmenin altında, sığmıyorsa üstünde; sağ kenara yakınsa sağa yaslı;
  genişlik seçeneklerden, metin kesilmez. Kaydırma ve yeniden
  boyutlamada izler; düğme ekrandan çıkınca kapanır. Eskiden liste
  düğmenin altında position:absolute açılıyordu: iş detayının İş
  bilgileri kartı en alta kaydırılmışken kartın kaydırılan gövdesi
  (overflow) listeyi kesiyordu. Tarih seçicinin takvimi de aynı yoldan
  çiziliyor (tarih-secici.tsx). ArvoARC'taki eşine taşınmadı: o depo bu
  çalışmanın kapsamında değil.
*/

export type DurumSecenegi = { deger: string; etiket: string; ton?: string };

export function DurumSecici({
  name,
  deger,
  secenekler,
  etiket,
  disabled = false,
  gonder = true,
  bicim = "hap",
}: {
  name: string;
  deger: string;
  secenekler: DurumSecenegi[];
  /** Ekran okuyucu için alanın adı ("Durum", "Ödeme"). */
  etiket: string;
  disabled?: boolean;
  /** false: yalnızca değeri değiştirir, formu göndermez. */
  gonder?: boolean;
  /*
    "kontrol" (07.12.2026, ArvoOS iş detayı: Durum ve Top kimde?): ince
    kenarlıklı, hafif köşeli seçici düğmesi — panelin öteki seçicileriyle
    (--os5-kontrol-*) aynı aile. Varsayılan "hap" ArvoARC'taki eşiyle aynı
    kalıyor; ikisi ayrışmasın diye biçim bir seçenek, değiştirme değil.
  */
  bicim?: "hap" | "kontrol";
}) {
  const [secili, setSecili] = useState(deger);
  const [acik, setAcik] = useState(false);
  const [etkin, setEtkin] = useState(0);
  const kok = useRef<HTMLDivElement>(null);
  const dugme = useRef<HTMLButtonElement>(null);
  const girdi = useRef<HTMLInputElement>(null);
  const listeRef = useRef<HTMLUListElement>(null);
  const liste = useId();
  const [konum, setKonum] = useState<ReturnType<typeof menuKonumu> | null>(null);

  /* Sunucudan yeni değer gelince (kayıt sonrası yeniden çizim) eşitle. */
  const [onceki, setOnceki] = useState(deger);
  if (onceki !== deger) {
    setOnceki(deger);
    setSecili(deger);
  }

  const mevcut = secenekler.find((s) => s.deger === secili) ?? secenekler[0];

  /*
    React 19 eylemden sonra formu sıfırlıyor ve gizli alan İLK çizimdeki
    değere dönüyor (ArvoOS iş detayında görev seçimleri bu yüzden key
    taşıyor). Her çizimde seçili değer gizli alana yeniden yazılıyor:
    aynı formdaki başka bir alan (ör. "Ne bekleniyor?") gönderildiğinde
    eski değer gitmesin.
  */
  useEffect(() => {
    if (girdi.current) girdi.current.value = secili;
  });

  useEffect(() => {
    if (!acik) return;
    const disari = (olay: PointerEvent) => {
      const hedef = olay.target as Node;
      if (!kok.current?.contains(hedef) && !listeRef.current?.contains(hedef)) setAcik(false);
    };
    document.addEventListener("pointerdown", disari);
    return () => document.removeEventListener("pointerdown", disari);
  }, [acik]);

  /*
    Konum: açılışta listenin doğal eni ve boyu bir kez ölçülüyor (gizli
    çizim, boyamadan önce), sonra düğmeye göre yerleştiriliyor. Kart
    gövdesi ya da sayfa kayarsa liste düğmeyle birlikte gider; düğme
    görünür alandan çıkınca liste kapanır. Görünür alan yalnızca ekran
    değil, düğmeyi kesen kaydırma kutuları da (kart gövdesi): düğme
    kartın içinde kaybolup ekranda kaldığında liste boşlukta asılı
    kalıyordu.
  */
  useLayoutEffect(() => {
    if (!acik) return;
    const ul = listeRef.current;
    if (!ul) return;
    /* Kenarlık dahil boy (offsetHeight): eskiden scrollHeight ölçülüyordu;
       max-height kenarlığı da kapsadığı için liste 2 px taşıp kendi
       kaydırma çubuğunu gösteriyordu (08.12.2026). */
    const dogal = { genislik: ul.offsetWidth, yukseklik: ul.offsetHeight };
    const kesenler: Element[] = [];
    for (let ata = dugme.current?.parentElement; ata && ata !== document.body; ata = ata.parentElement) {
      if (getComputedStyle(ata).overflowY !== "visible") kesenler.push(ata);
    }
    const hesapla = () => {
      const kutu = dugme.current?.getBoundingClientRect();
      if (!kutu) return;
      const gorunmez = kutu.bottom < 0 || kutu.top > window.innerHeight || kesenler.some((ata) => {
        const alan = ata.getBoundingClientRect();
        return kutu.bottom <= alan.top || kutu.top >= alan.bottom;
      });
      if (gorunmez) { setAcik(false); return; }
      setKonum(menuKonumu({ dugme: kutu, menu: dogal, ekran: { genislik: window.innerWidth, yukseklik: window.innerHeight } }));
    };
    hesapla();
    const kaydirma = (olay: Event) => { if (!listeRef.current?.contains(olay.target as Node)) hesapla(); };
    window.addEventListener("scroll", kaydirma, true);
    window.addEventListener("resize", hesapla);
    return () => {
      window.removeEventListener("scroll", kaydirma, true);
      window.removeEventListener("resize", hesapla);
      /* Kapanınca konum sıfırlanır: yeniden açılışta doğal boy, eski
         genişlik kısıtı olmadan ölçülsün. */
      setKonum(null);
    };
  }, [acik]);

  /* Odak liste YERLEŞTİKTEN sonra: ölçüm çiziminde liste gizli
     (visibility:hidden) ve gizli öğe odak almıyor; odak düğmede kalınca
     ok tuşları ve Esc listeye ulaşmıyordu. preventScroll: odak kart
     gövdesini ya da sayfayı kaydırmasın. */
  const yerlesti = konum !== null;
  useEffect(() => {
    if (acik && yerlesti) listeRef.current?.focus({ preventScroll: true });
  }, [acik, yerlesti]);

  const ac = () => {
    if (disabled) return;
    setEtkin(Math.max(0, secenekler.findIndex((s) => s.deger === secili)));
    setAcik(true);
  };
  const sec = (yeni: string) => {
    setAcik(false);
    dugme.current?.focus();
    if (yeni === secili) return;
    setSecili(yeni);
    if (girdi.current) girdi.current.value = yeni;
    if (gonder) girdi.current?.form?.requestSubmit();
  };

  return (
    <div className="durum-secici" ref={kok} data-acik={acik ? "" : undefined} data-bicim={bicim === "kontrol" ? "kontrol" : undefined}>
      <input ref={girdi} type="hidden" name={name} defaultValue={deger} />
      <button
        ref={dugme}
        type="button"
        className="durum-secici-dugme"
        data-tone={mevcut?.ton ?? "neutral"}
        aria-haspopup="listbox"
        aria-expanded={acik}
        aria-controls={liste}
        aria-label={`${etiket}: ${mevcut?.etiket ?? ""}`}
        disabled={disabled}
        onClick={() => (acik ? setAcik(false) : ac())}
        onKeyDown={(olay) => {
          if (["ArrowDown", "ArrowUp", "Enter", " "].includes(olay.key) && !acik) {
            olay.preventDefault();
            ac();
          }
        }}
      >
        <i className="durum-secici-nokta" aria-hidden="true" />
        <span>{mevcut?.etiket}</span>
        <svg className="durum-secici-ok" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
      </button>
      {acik ? createPortal(
        <ul
          id={liste}
          role="listbox"
          aria-label={etiket}
          tabIndex={-1}
          className="durum-secici-liste"
          data-bicim={bicim === "kontrol" ? "kontrol" : undefined}
          data-yukari={konum?.yukari ? "" : undefined}
          ref={listeRef}
          style={konum
            ? { top: konum.top, left: konum.left, width: konum.genislik, maxHeight: konum.maxYukseklik }
            : { visibility: "hidden", top: 0, left: 0 }}
          aria-activedescendant={`${liste}-${etkin}`}
          onKeyDown={(olay) => {
            if (olay.key === "Escape" || olay.key === "Tab") {
              olay.preventDefault();
              setAcik(false);
              dugme.current?.focus();
            } else if (olay.key === "ArrowDown") {
              olay.preventDefault();
              setEtkin((e) => Math.min(secenekler.length - 1, e + 1));
            } else if (olay.key === "ArrowUp") {
              olay.preventDefault();
              setEtkin((e) => Math.max(0, e - 1));
            } else if (olay.key === "Enter" || olay.key === " ") {
              olay.preventDefault();
              sec(secenekler[etkin].deger);
            }
          }}
        >
          {secenekler.map((secenek, sira) => (
            <li
              key={secenek.deger}
              id={`${liste}-${sira}`}
              role="option"
              aria-selected={secenek.deger === secili}
              data-tone={secenek.ton ?? "neutral"}
              data-etkin={sira === etkin ? "" : undefined}
              onPointerEnter={() => setEtkin(sira)}
              onClick={() => sec(secenek.deger)}
            >
              <i className="durum-secici-nokta" aria-hidden="true" />
              <span>{secenek.etiket}</span>
              {secenek.deger === secili ? (
                <svg className="durum-secici-tik" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" /></svg>
              ) : null}
            </li>
          ))}
        </ul>,
        document.querySelector(".panel-root") ?? document.body,
      ) : null}
    </div>
  );
}
