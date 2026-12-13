"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal, useFormStatus } from "react-dom";
import { menuKonumu } from "@/lib/arayuz/menu-konumu";
import { Dugme } from "../../components/ui/dugme";
import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { SimgeTakvim } from "@/app/panel/components/konsol-simgeler";
import { assignStep, setStepDueDate, toggleWorkflowStep } from "../actions";
import { AnindaForm } from "./aninda";
import "./gorev-listesi.css";
import { DurumEtiketi } from "../../components/ui/durum-etiketi";
import { Secici } from "../../components/ui/secici";
import { GOREV_SUTUNLARI, gorevSutunKaydi, gorevSutunSablonu, gorevSutunuBoyutla } from "@/lib/gorev-sutunlari";
import { tabloTercihiKaydet } from "../../crm/tablo/tablo-tercih-actions";

/*
  İŞ DETAYI GÖREV LİSTESİ (07.12.2026, kurum sahibinin çizimi).

  Aynı satır iki yerde çiziliyor: Görevler kartında sıradaki görevin
  çevresindeki birkaç satır ("ozet") ve sağdan açılan çekmecede bütün
  liste ("cekmece"). Sütunlar ikisinde de Görev · Sorumlu · Termin ·
  Durum; tamamlama kutusu ikisinde de AYNI sunucu işlemi
  (toggleWorkflowStep), yani kartta ve çekmecede tiklemek aynı şey.

  Eskiden her görev satırında üç anında kaydeden denetim vardı (durum
  seçici, tarih kutusu, sorumlu seçici) ve liste sayfanın sağ sütununu
  boydan boya kaplıyordu. Şimdi:
  - Termin çekmecede bir DÜĞME: tarihe ya da takvim simgesine tıklayınca
    düğmeye bağlı, satırın üzerinde yüzen "Görev terminini düzenle"
    paneli açılıyor (TerminPaneli, aşağıda); Kaydet
    yalnızca O görevin terminini yazıyor (setStepDueDate — yetki kuralı
    sunucuda aynı: yönetici, işin sorumlusu ya da ek sorumlusu). Tarihi
    olmayan görevde düğmenin yazısı "Tarih gir". Yetkisi olmayan düz
    tarih görür.
  - Durum sütunu salt okunur bir rozet (lib/is-adimlari gorevRozeti):
    gecikme, adımın durumunun önüne geçiyor ve yeni termin kaydedilince
    sayfa yenilenip rozet yeni tarihe göre hesaplanıyor.
  - İşin kendi termini burada değil, başlıktaki "Yeni termin tarihi
    belirle"de.
*/
export type GorevSatiri = {
  id: string;
  no: number;
  baslik: string;
  tamam: boolean;
  /** "Tamamlandı · 4 Ara 2026 14:05 · Deniz Yılmaz" */
  tamamBilgi: string | null;
  sorumluId: string | null;
  sorumluAd: string | null;
  sorumluBas: string | null;
  termin: string | null;
  /** "4 Ara" */
  terminKisa: string | null;
  /** "4 Aralık 2026" (ekran okuyucu ve ipucu) */
  terminUzun: string | null;
  rozet: { etiket: string; ton: string };
  /** Tamamlanmamış ilk görev: satır vurgulu. */
  siradaki: boolean;
  /** Bu görev bir aşamanın ilk göreviyse aşamanın başlığı (yalnızca çekmecede). */
  asama: { no: number | null; baslik: string; biten: number; toplam: number } | null;
  /** İş akışındaki sorumlu rol ("Operasyon Personeli") ve zorunluluk (20261212235711). */
  rolAd?: string | null;
  zorunlu?: boolean;
};

const CheckIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);

function KaydetDugmesi() {
  const { pending } = useFormStatus();
  return <Dugme type="submit" tur="birincil" boyut="sik" yukleniyor={pending}>{pending ? "Kaydediliyor…" : "Kaydet"}</Dugme>;
}

/*
  GÖREV TERMİNİ PANELİ (08.12.2026). Termin düğmesine bağlı, satırın
  üzerinde YÜZEN küçük panel. Eskiden form satırın altında tablo
  akışının içinde açılıyordu: satır uzuyor, alttaki görevler aşağı
  kayıyor, son satırda çekmece gövdesi kendiliğinden kayıyordu.

  Nerede: çekmecenin kökünde (.panel-drawer-root; createPortal),
  position:fixed. Kaydırılan gövdenin (overflow) dışında olduğu için
  kırpılmıyor; kök dönüşümsüz olduğu için fixed ekrana göre çözülüyor.
  Takvim (tarih-secici) panelin köküne ve 1200 katmanına çiziliyor;
  çekmece kökü 1010'da, yani takvim bu panelin ÜSTÜNDE açılıyor. İlk
  denemedeki "ikinci üst katman takvimle çakışır" kaygısı (eski CSS
  notu) bu katman sırasıyla çözülüyor.

  Konum: lib/arayuz/menu-konumu, çekmecenin kenarlarına göre (panel
  çekmeceden taşmasın): altta yer yoksa yukarı, sağda yer yoksa düğmenin
  sağ kenarına yaslı. Gövde kayınca düğmeyi izler; düğme gövdede
  görünmez olunca panel kapanır. Dışarı basınca kapanır; düğmeye,
  panele ve takvime basmak kapatmaz. Fareyle düğmeden panele geçmek
  hiçbir şeyi kapatmaz (üzerine gelme dinlenmiyor).

  Klavye: açılınca odak tarih kutusunda (preventScroll: gövde kaymasın),
  Tab panelin içinde döner. Esc ve Vazgeç yalnızca paneli kapatır, odak
  termin düğmesine döner (dinleyici GorevListesi'nde; portal React
  olaylarını ağaçta yukarı taşıyor).
*/
function TerminPaneli({ satir, onKapat, onDisari }: { satir: GorevSatiri; onKapat: () => void; onDisari: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [konum, setKonum] = useState<ReturnType<typeof menuKonumu> | null>(null);
  const dugmeBul = () => document.querySelector<HTMLElement>(`[data-termin-dugme="${satir.id}"]`);
  /* Panel yalnızca tıklamadan sonra çiziliyor (istemci); hedef bir kez bulunur. */
  const [hedef] = useState<Element | null>(() =>
    typeof document === "undefined" ? null : (dugmeBul()?.closest(".panel-drawer-root") ?? document.querySelector(".panel-root") ?? document.body),
  );
  const disariRef = useRef(onDisari);
  useEffect(() => { disariRef.current = onDisari; });

  useLayoutEffect(() => {
    const el = ref.current;
    const dugme = dugmeBul();
    if (!el || !dugme) return;
    /* Kenarlık dahil boy: max-height kenarlığı da kapsıyor (scrollHeight 2 px eksik kalıp kaydırma çubuğu çıkarıyordu). */
    const dogal = { genislik: el.offsetWidth, yukseklik: el.offsetHeight };
    const cekmece = dugme.closest(".panel-drawer");
    const kesenler: Element[] = [];
    for (let ata = dugme.parentElement; ata && ata !== document.body; ata = ata.parentElement) {
      if (getComputedStyle(ata).overflowY !== "visible") kesenler.push(ata);
    }
    const hesapla = () => {
      const kutu = dugme.getBoundingClientRect();
      const gorunmez = kutu.bottom < 0 || kutu.top > window.innerHeight || kesenler.some((ata) => {
        const alan = ata.getBoundingClientRect();
        return kutu.bottom <= alan.top || kutu.top >= alan.bottom;
      });
      if (gorunmez) { disariRef.current(); return; }
      /* Yatayda çekmecenin sınırları: hesap çekmecenin solundan ölçülüp geri kaydırılır. */
      const sol = cekmece ? cekmece.getBoundingClientRect().left : 0;
      const en = cekmece ? cekmece.getBoundingClientRect().width : window.innerWidth;
      const k = menuKonumu({
        dugme: { top: kutu.top, bottom: kutu.bottom, left: kutu.left - sol, right: kutu.right - sol },
        menu: dogal,
        ekran: { genislik: en, yukseklik: window.innerHeight },
      });
      setKonum({ ...k, left: k.left + sol });
    };
    hesapla();
    const kaydirma = (olay: Event) => {
      const kaynak = olay.target as Node;
      if (ref.current?.contains(kaynak) || (kaynak instanceof Element && kaynak.closest(".tsc-takvim"))) return;
      hesapla();
    };
    const disari = (olay: PointerEvent) => {
      const t = olay.target as Element;
      if (ref.current?.contains(t) || dugme.contains(t) || t.closest?.(".tsc-takvim")) return;
      disariRef.current();
    };
    window.addEventListener("scroll", kaydirma, true);
    window.addEventListener("resize", hesapla);
    document.addEventListener("pointerdown", disari);
    return () => {
      window.removeEventListener("scroll", kaydirma, true);
      window.removeEventListener("resize", hesapla);
      document.removeEventListener("pointerdown", disari);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [satir.id]);

  /* Odak panel YERLEŞTİKTEN sonra: gizli (ölçüm) çizimde öğe odak almıyor. */
  const yerlesti = konum !== null;
  useEffect(() => {
    if (yerlesti) ref.current?.querySelector<HTMLInputElement>(".tsc input:not([type=hidden]):not([type=date])")?.focus({ preventScroll: true });
  }, [yerlesti]);

  /* Tab panelin içinde döner: panel çekmece kökünün sonunda, dışarı çıkan odak görünmeyen bir yere düşerdi. */
  const tab = (olay: KeyboardEvent<HTMLDivElement>) => {
    if (olay.key !== "Tab" || !ref.current) return;
    const odaklar = [...ref.current.querySelectorAll<HTMLElement>("input:not([type=hidden]), button:not([disabled])")].filter((e) => e.offsetParent !== null);
    if (!odaklar.length) return;
    const ilk = odaklar[0], son = odaklar[odaklar.length - 1];
    if (olay.shiftKey && document.activeElement === ilk) { olay.preventDefault(); son.focus(); }
    else if (!olay.shiftKey && document.activeElement === son) { olay.preventDefault(); ilk.focus(); }
  };

  if (!hedef) return null;
  return createPortal(
    <div
      ref={ref}
      className="opd-gt-pop"
      role="dialog"
      aria-label={`${satir.baslik} · görev terminini düzenle`}
      data-yukari={konum?.yukari ? "" : undefined}
      onKeyDown={tab}
      style={konum ? { top: konum.top, left: konum.left, maxHeight: konum.maxYukseklik } : { visibility: "hidden", top: 0, left: 0 }}
    >
      <form
        action={async (veri) => {
          await setStepDueDate(veri);
          onKapat();
        }}
      >
        <b className="opd-gt-pop-baslik">Görev terminini düzenle</b>
        <input type="hidden" name="step_id" value={satir.id} />
        <TarihSecici className="tsc-kucuk" name="due_date" defaultValue={satir.termin ?? ""} aria-label={`${satir.baslik} termini`} />
        <div className="opd-gt-pop-eylem">
          <Dugme type="button" tur="ikincil" boyut="sik" onClick={onKapat}>Vazgeç</Dugme>
          <KaydetDugmesi />
        </div>
      </form>
    </div>,
    hedef,
  );
}

export function GorevListesi({
  satirlar,
  workflowId,
  gorunum,
  terminDuzenler = false,
  atayabilir = false,
  calisanlar = [],
  sutunAgirliklari,
  saltOkunur = false,
}: {
  satirlar: GorevSatiri[];
  workflowId: string;
  gorunum: "ozet" | "cekmece";
  /** Satırın terminini düzenleyebilir (sayfadaki canEditDue; arşivde kapalı). */
  terminDuzenler?: boolean;
  /** Görevin sorumlusunu atayabilir (operations.gorev.ata; arşivde kapalı). */
  atayabilir?: boolean;
  calisanlar?: { id: string; ad: string }[];
  /** Görevler kartı: kullanıcının kayıtlı sütun oranları (verilirse başlık kenarları sürüklenebilir). */
  sutunAgirliklari?: number[];
  /** Satış temsilcisinin takip görünümü (08.12.2026): tamamlama kutusu düğme değil, yalnızca durum. */
  saltOkunur?: boolean;
}) {
  const [acikId, setAcikId] = useState<string | null>(null);
  const [agirlik, setAgirlik] = useState<number[] | null>(sutunAgirliklari ?? null);
  const [kayitHatasi, setKayitHatasi] = useState<string | null>(null);
  const kok = useRef<HTMLDivElement>(null);
  const cekmece = gorunum === "cekmece";
  /* Pencere kapanınca odak açan tarih düğmesine döner (klavyeyle çalışan kaybolmasın). */
  const kapat = (id: string) => {
    setAcikId(null);
    requestAnimationFrame(() => kok.current?.querySelector<HTMLElement>(`[data-termin-dugme="${id}"]`)?.focus({ preventScroll: true }));
  };

  /*
    Esc AÇIK TERMİN PENCERESİNİ kapatır, çekmeceyi değil. Dinleyici
    listenin kökünde: odak pencerenin içinde de, onu açan tarih düğmesinde
    de olabilir (eskiden yalnızca pencerede dinleniyordu ve odak düğmede
    kalınca Esc bütün çekmeceyi kapatıyordu). Açık takvimin Escape'i
    yalnızca takvimi kapatır (tarih-secici preventDefault ediyor).
  */
  const tus = (olay: KeyboardEvent<HTMLDivElement>) => {
    if (olay.key !== "Escape" || !acikId || olay.defaultPrevented) return;
    olay.preventDefault();
    kapat(acikId);
  };

  /*
    SÜTUN GENİŞLİĞİ (08.12.2026; kural ve hesap lib/gorev-sutunlari.ts).
    Başlığın sağ kenarındaki tutamaç sürüklenince iki komşu sütunun
    sınırı kayar, kartın boyu ve öteki kartlar değişmez. Ölçü o anki
    piksel genişliklerinden alınıyor; bırakınca kullanıcının tercihine
    sessizce yazılıyor (bildirim yok, hata olursa başlığın altında).
    Klavye: tutamaçta ← / → 16 px.
  */
  const basRef = useRef<HTMLDivElement>(null);
  const surukleme = useRef<{ kenar: number; basX: number; bas: number[]; id: number } | null>(null);
  const olcum = () => [...(basRef.current?.querySelectorAll<HTMLElement>("[role=columnheader]") ?? [])].map((h) => h.getBoundingClientRect().width);
  const kaydet = (genislikler: number[]) => {
    void tabloTercihiKaydet("operasyon_gorev_ozeti", { genislik: gorevSutunKaydi(genislikler) }).then((sonuc) => setKayitHatasi(sonuc.hata));
  };
  const tutBasla = (kenar: number) => (olay: ReactPointerEvent<HTMLSpanElement>) => {
    if (olay.button !== 0) return;
    olay.preventDefault();
    olay.currentTarget.setPointerCapture(olay.pointerId);
    surukleme.current = { kenar, basX: olay.clientX, bas: olcum(), id: olay.pointerId };
    kok.current?.setAttribute("data-boyutlaniyor", "");
  };
  const tutHareket = (olay: ReactPointerEvent<HTMLSpanElement>) => {
    const s = surukleme.current;
    if (!s || s.id !== olay.pointerId) return;
    setAgirlik(gorevSutunuBoyutla(s.bas, s.kenar, olay.clientX - s.basX));
  };
  const tutBirak = (olay: ReactPointerEvent<HTMLSpanElement>) => {
    const s = surukleme.current;
    if (!s || s.id !== olay.pointerId) return;
    surukleme.current = null;
    kok.current?.removeAttribute("data-boyutlaniyor");
    const son = gorevSutunuBoyutla(s.bas, s.kenar, olay.clientX - s.basX);
    setAgirlik(son);
    if (son.some((g, i) => g !== Math.round(s.bas[i]))) kaydet(son);
  };
  const tutTus = (kenar: number) => (olay: KeyboardEvent<HTMLSpanElement>) => {
    if (olay.key !== "ArrowLeft" && olay.key !== "ArrowRight") return;
    olay.preventDefault();
    const son = gorevSutunuBoyutla(olcum(), kenar, olay.key === "ArrowRight" ? 16 : -16);
    setAgirlik(son);
    kaydet(son);
  };
  const boyutlanir = !cekmece && Boolean(sutunAgirliklari);
  const BASLIKLAR = ["Görev", "Sorumlu", "Termin", "Durum"];

  return (
    <div
      ref={kok}
      className="opd-gt"
      onKeyDown={tus}
      data-gorunum={gorunum}
      data-boyutlanir={boyutlanir ? "" : undefined}
      role="table"
      aria-label={cekmece ? "Bütün görevler" : "Görev özeti"}
      style={boyutlanir && agirlik ? ({ "--opd-gt-sutunlar": gorevSutunSablonu(agirlik) } as CSSProperties) : undefined}
    >
      <div className="opd-gt-bas" role="row" ref={basRef}>
        {BASLIKLAR.map((ad, i) => (
          <span key={GOREV_SUTUNLARI[i]} role="columnheader" data-sutun={GOREV_SUTUNLARI[i]}>
            {ad}
            {boyutlanir && i < BASLIKLAR.length - 1 ? (
              <span
                className="opd-gt-tutamac"
                role="separator"
                aria-orientation="vertical"
                aria-label={`${ad} sütununun genişliği`}
                tabIndex={0}
                onPointerDown={tutBasla(i)}
                onPointerMove={tutHareket}
                onPointerUp={tutBirak}
                onPointerCancel={tutBirak}
                onKeyDown={tutTus(i)}
              />
            ) : null}
          </span>
        ))}
      </div>
      {kayitHatasi ? <p className="opd-gt-hata" role="status">{kayitHatasi}</p> : null}
      {satirlar.map((satir) => (
        <Fragment key={satir.id}>
          {cekmece && satir.asama ? (
            <div className="opd-gt-asama" role="row">
              <span role="cell">
                {satir.asama.no ? <i aria-hidden="true">{satir.asama.no}</i> : null}
                <b>{satir.asama.baslik}</b>
                <small>{satir.asama.biten}/{satir.asama.toplam} görev</small>
              </span>
            </div>
          ) : null}
          <div
            className="opd-gt-satir"
            role="row"
            data-gorev={satir.id}
            data-tamam={satir.tamam ? "1" : undefined}
            data-siradaki={satir.siradaki ? "1" : undefined}
            data-ton={satir.rozet.ton}
          >
            <div className="opd-gt-gorev" role="cell">
              {/*
                TAKİP GÖRÜNÜMÜ (08.12.2026): satış temsilcisi görevi
                tamamlayamaz; kutu form değil, durumu söyleyen simge.
                Sunucu da reddediyor (RLS + toggleWorkflowStep).
              */}
              {saltOkunur ? (
                <span className="opd-gt-kutu is-salt-okunur" data-tamam={satir.tamam ? "1" : undefined} role="img" aria-label={satir.tamam ? `${satir.baslik} · tamamlandı` : `${satir.baslik} · açık`}>
                  {satir.tamam ? <CheckIcon /> : null}
                </span>
              ) : (
              <form action={toggleWorkflowStep}>
                <input type="hidden" name="step_id" value={satir.id} />
                <input type="hidden" name="workflow_id" value={workflowId} />
                <input type="hidden" name="is_completed" value={String(!satir.tamam)} />
                <button
                  className="opd-gt-kutu"
                  type="submit"
                  role="checkbox"
                  aria-checked={satir.tamam}
                  aria-label={satir.tamam ? `${satir.baslik} · yeniden aç` : `${satir.baslik} · tamamla`}
                >
                  {satir.tamam ? <CheckIcon /> : null}
                </button>
              </form>
              )}
              <span className="opd-gt-ad">
                <b>{cekmece ? `${satir.no}. ` : ""}{satir.baslik}</b>
                {satir.rolAd || satir.zorunlu ? (
                  <small className="opd-gt-akis">
                    {satir.rolAd ? <span>{satir.rolAd}</span> : null}
                    {satir.zorunlu ? <DurumEtiketi ton="warning" title="İş akışında zorunlu: işten kaldırılamaz, bitmeden iş tamamlanamaz">Zorunlu</DurumEtiketi> : null}
                  </small>
                ) : null}
                {cekmece && satir.tamamBilgi ? <small>{satir.tamamBilgi}</small> : null}
              </span>
            </div>
            <div className="opd-gt-sorumlu" role="cell">
              {cekmece && atayabilir ? (
                <AnindaForm action={assignStep} className="opd-gt-ata">
                  <input type="hidden" name="step_id" value={satir.id} />
                  {/*
                    SORUMLU SEÇİCİ (08.12.2026): panelin ortak seçicisi
                    (components/ui/secici): düğmede odak halkası, seçili
                    satır onay işaretli, liste tarayıcının üst katmanında
                    açıldığı için çekmece gövdesi onu kırpmıyor. Seçim
                    yalnızca bu satırın formunu gönderir (step_id).
                    Eskiden yerel <select>'ti: koyu temada sistemin gri
                    menüsü açılıyor, seçili satır işaretsiz kalıyordu;
                    React 19 form sıfırlaması yüzünden key ile yeniden
                    kuruluyordu. Secici gizli alanı kendisi yönetiyor ve
                    sunucudan gelen yeni değeri izliyor, key gerekmiyor.
                  */}
                  <Secici
                    name="assigned_employee_id"
                    deger={satir.sorumluId ?? ""}
                    etiket={`${satir.baslik} sorumlusu`}
                    secenekler={[{ deger: "", etiket: "Sorumlu yok" }, ...calisanlar.map((c) => ({ deger: c.id, etiket: c.ad }))]}
                    otomatikGonder
                  />
                </AnindaForm>
              ) : satir.sorumluAd ? (
                <>
                  <i className="opd-gt-avatar" aria-hidden="true">{satir.sorumluBas}</i>
                  <span>{satir.sorumluAd}</span>
                </>
              ) : (
                <span className="opd-gt-yok">—</span>
              )}
            </div>
            <div className="opd-gt-termin" role="cell">
              {cekmece && terminDuzenler ? (
                <button
                  className="opd-gt-tarih"
                  type="button"
                  data-termin-dugme={satir.id}
                  data-bos={satir.termin ? undefined : "1"}
                  aria-expanded={acikId === satir.id}
                  aria-label={satir.termin ? `${satir.baslik} termini ${satir.terminUzun} · düzenle` : `${satir.baslik} · tarih gir`}
                  title={satir.terminUzun ?? undefined}
                  onClick={() => setAcikId(acikId === satir.id ? null : satir.id)}
                >
                  <SimgeTakvim boyut={14} />
                  <span>{satir.terminKisa ?? "Tarih gir"}</span>
                </button>
              ) : satir.termin ? (
                <span className="opd-gt-tarih-duz" title={satir.terminUzun ?? undefined}><SimgeTakvim boyut={14} />{satir.terminKisa}</span>
              ) : (
                <span className="opd-gt-yok">—</span>
              )}
            </div>
            <div className="opd-gt-durum" role="cell">
              <DurumEtiketi ton={satir.rozet.ton}>{satir.rozet.etiket}</DurumEtiketi>
            </div>
            {cekmece && acikId === satir.id ? <TerminPaneli satir={satir} onKapat={() => kapat(satir.id)} onDisari={() => setAcikId(null)} /> : null}
          </div>
        </Fragment>
      ))}
    </div>
  );
}

/*
  "Tüm görevleri göster (n)": kartın sağ üstündeki genişletme simgesiyle
  AYNI çekmeceyi açar (PanelDrawer acmaOlayi). İkinci bir çekmece
  yazılmıyor; odak, kaydırma ve Esc davranışı ortak.
*/
export function GorevleriGoster({ olay, toplam }: { olay: string; toplam: number }) {
  return (
    <button className="opd-gt-hepsi" type="button" onClick={() => window.dispatchEvent(new CustomEvent(olay))}>
      Tüm görevleri göster ({toplam})
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </button>
  );
}
