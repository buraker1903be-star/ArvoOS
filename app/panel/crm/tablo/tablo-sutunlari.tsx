"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BOS_TERCIH, EN_DAR, EN_GENIS, gorunurMu, sirali, sutunuTasi, type Sutun, type TabloAnahtari, type Tercih } from "@/lib/tablo-tercihleri";
import { tabloTercihiKaydet, tabloTercihiSifirla } from "./tablo-tercih-actions";
import "./tablo-sutunlari.css";

/*
  SÜTUN BAŞLIĞI MENÜSÜ, SIRA VE GENİŞLİK (02.12.2026, CRM tabloları).

  Ayrı bir "Sütunlar" düğmesi YOK (onaylı tasarım): menü sütun
  başlığından açılıyor —
    • fare: başlığa sağ tık;
    • klavye: başlık odaktayken Enter/Boşluk (sıralanamayan başlık), menü
      tuşu ya da Shift+F10 (her başlık; sıralanan başlıkta Enter sıralar);
    • dokunmatik: başlığa uzun basma (iOS Safari uzun basmada contextmenu
      üretmiyor, zamanlayıcı burada).
  Menüde yetkili olunan bütün sütunlar (eklenebilir olanlar dahil),
  sağ tıklanan sütun için "Sola taşı / Sağa taşı" ve "Varsayılana dön".
  Genişlik başlığın sağ kenarındaki tutamaçtan, klavyede Alt+← / Alt+→;
  tutamaca çift tıklamak o sütunu varsayılana döndürür.

  Görünürlük ve SIRA sunucuda çiziliyor (hücreler sütun listesinden);
  değişiklik kaydedilince sayfa yeniden istenir (router.refresh), adres
  ve süzgeçler aynı kalır. Genişlik anında CSS'le uygulanıyor
  (th[data-sutun]); sunucu ilk çizimde de aynı kuralı basıyor.
*/

type Props = {
  tablo: TabloAnahtari;
  /** Kullanıcının bütün sütunları (görünür ya da değil), varsayılan sırasıyla. */
  katalog: Sutun[];
  baslangic: Tercih;
};

const BEKLEME = 450;
const UZUN_BASMA = 500;

/** Genişlik kuralları (sunucu ve istemci aynı metni üretir). */
export function sutunKurallari(tablo: string, tercih: Tercih): string {
  const kok = `.talep-tablo table[data-tablo="${tablo}"]`;
  const satirlar = Object.entries(tercih.genislik).map(([a, g]) => `${kok} thead th[data-sutun="${a}"]{width:${g}px;min-width:${g}px;max-width:${g}px}`);
  return satirlar.length ? `@media (min-width:761px){${satirlar.join("")}}` : "";
}

export function TabloSutunlari({ tablo, katalog, baslangic }: Props) {
  const [tercih, setTercih] = useState<Tercih>(baslangic);
  const [menu, setMenu] = useState<{ x: number; y: number; th: HTMLElement | null } | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [, yenile] = useTransition();
  const router = useRouter();
  const isaret = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const bekleyen = useRef<ReturnType<typeof setTimeout> | null>(null);
  const kurallar = useMemo(() => sutunKurallari(tablo, tercih), [tablo, tercih]);
  /* Olay dinleyicileri güncel tercihi buradan okuyor (dinleyici bir kez bağlanıyor). */
  const guncel = useRef(tercih);
  useEffect(() => { guncel.current = tercih; }, [tercih]);
  /* Sunucu yeni tercihle çizince (refresh) yerel durum ona eşitlenir — efektte değil çizim sırasında (önceki değer izlenerek). */
  const baslangicMetni = JSON.stringify(baslangic);
  const [oncekiBaslangic, setOncekiBaslangic] = useState(baslangicMetni);
  if (oncekiBaslangic !== baslangicMetni) {
    setOncekiBaslangic(baslangicMetni);
    setTercih(baslangic);
  }

  /** Kaydeder; `cizim` true ise (görünürlük ya da sıra değişti) sayfa yeniden istenir. */
  const kaydet = useCallback((yeni: Tercih, cizim = false) => {
    guncel.current = yeni;
    setTercih(yeni);
    if (bekleyen.current) clearTimeout(bekleyen.current);
    bekleyen.current = setTimeout(async () => {
      const sonuc = await tabloTercihiKaydet(tablo, yeni);
      setHata(sonuc.hata);
      if (cizim && !sonuc.hata) yenile(() => router.refresh());
    }, cizim ? 0 : BEKLEME);
  }, [tablo, router]);

  const sifirla = async () => {
    if (bekleyen.current) clearTimeout(bekleyen.current);
    guncel.current = BOS_TERCIH;
    setTercih(BOS_TERCIH);
    const sonuc = await tabloTercihiSifirla(tablo);
    setHata(sonuc.hata);
    if (!sonuc.hata) yenile(() => router.refresh());
  };

  /* Başlık olayları: tek dinleyici tabloya bağlı (satir-tiklama ile aynı yaklaşım). */
  useEffect(() => {
    const tabloOge = isaret.current?.parentElement?.querySelector<HTMLTableElement>(`table[data-tablo="${tablo}"]`);
    const bas = tabloOge?.tHead;
    if (!tabloOge || !bas) return;
    const baslik = (hedef: EventTarget | null) => (hedef as HTMLElement | null)?.closest<HTMLElement>("th[data-sutun]") ?? null;
    let uzunBasma: ReturnType<typeof setTimeout> | null = null;
    let uzunBasmaOldu = false;
    let surukleme: { anahtar: string; basX: number; basG: number; id: number } | null = null;

    const sagTik = (olay: MouseEvent) => {
      const th = baslik(olay.target);
      if (!th) return;
      olay.preventDefault();
      setMenu({ x: olay.clientX, y: olay.clientY, th });
    };
    const tus = (olay: KeyboardEvent) => {
      const th = baslik(olay.target);
      if (!th) return;
      const menuTusu = olay.key === "ContextMenu" || (olay.key === "F10" && olay.shiftKey);
      const hucrede = olay.target === th && (olay.key === "Enter" || olay.key === " ");
      if (menuTusu || hucrede) {
        olay.preventDefault();
        const k = th.getBoundingClientRect();
        setMenu({ x: k.left, y: k.bottom, th });
      } else if (olay.altKey && (olay.key === "ArrowLeft" || olay.key === "ArrowRight")) {
        olay.preventDefault();
        const anahtar = th.dataset.sutun!;
        const simdiki = Math.round(th.getBoundingClientRect().width);
        const yeni = Math.min(EN_GENIS, Math.max(EN_DAR, simdiki + (olay.key === "ArrowRight" ? 16 : -16)));
        const t = guncel.current;
        kaydet({ ...t, genislik: { ...t.genislik, [anahtar]: yeni } });
      }
    };
    const basla = (olay: PointerEvent) => {
      const hedef = olay.target as HTMLElement;
      const th = baslik(hedef);
      if (!th) return;
      if (hedef.closest(".sutun-tutamac")) {
        olay.preventDefault();
        hedef.setPointerCapture(olay.pointerId);
        surukleme = { anahtar: th.dataset.sutun!, basX: olay.clientX, basG: th.getBoundingClientRect().width, id: olay.pointerId };
        tabloOge.dataset.boyutlaniyor = "";
        return;
      }
      if (olay.pointerType === "touch") {
        const { clientX: x, clientY: y } = olay;
        uzunBasmaOldu = false;
        uzunBasma = setTimeout(() => { uzunBasma = null; uzunBasmaOldu = true; setMenu({ x, y, th }); }, UZUN_BASMA);
      }
    };
    const iptal = () => { if (uzunBasma) { clearTimeout(uzunBasma); uzunBasma = null; } };
    const hareket = (olay: PointerEvent) => {
      if (surukleme && olay.pointerId === surukleme.id) {
        const g = Math.min(EN_GENIS, Math.max(EN_DAR, Math.round(surukleme.basG + olay.clientX - surukleme.basX)));
        const t = guncel.current;
        guncel.current = { ...t, genislik: { ...t.genislik, [surukleme.anahtar]: g } };
        setTercih(guncel.current);
      } else iptal();
    };
    const birak = (olay: PointerEvent) => {
      iptal();
      if (surukleme && olay.pointerId === surukleme.id) {
        surukleme = null;
        delete tabloOge.dataset.boyutlaniyor;
        kaydet(guncel.current);
      }
    };
    /* Uzun basmadan sonra parmak kalkınca gelen tıklama sıralama bağlantısını açmasın. */
    const tikla = (olay: MouseEvent) => { if (uzunBasmaOldu) { olay.preventDefault(); uzunBasmaOldu = false; } };
    const cift = (olay: MouseEvent) => {
      const hedef = olay.target as HTMLElement;
      const th = baslik(hedef);
      if (!th || !hedef.closest(".sutun-tutamac")) return;
      const genislik = { ...guncel.current.genislik };
      delete genislik[th.dataset.sutun!];
      kaydet({ ...guncel.current, genislik });
    };
    bas.addEventListener("contextmenu", sagTik);
    bas.addEventListener("keydown", tus);
    bas.addEventListener("pointerdown", basla);
    bas.addEventListener("pointermove", hareket);
    bas.addEventListener("pointerup", birak);
    bas.addEventListener("pointercancel", birak);
    bas.addEventListener("click", tikla, true);
    bas.addEventListener("dblclick", cift);
    return () => {
      iptal();
      bas.removeEventListener("contextmenu", sagTik);
      bas.removeEventListener("keydown", tus);
      bas.removeEventListener("pointerdown", basla);
      bas.removeEventListener("pointermove", hareket);
      bas.removeEventListener("pointerup", birak);
      bas.removeEventListener("pointercancel", birak);
      bas.removeEventListener("click", tikla, true);
      bas.removeEventListener("dblclick", cift);
    };
  }, [tablo, kaydet]);

  /* Menü üst katmanda; konum ekran içine kırpılır, ilk öğeye odak. */
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el || !menu) return;
    if (typeof el.showPopover === "function" && !el.matches(":popover-open")) el.showPopover();
    const x = Math.max(8, Math.min(menu.x, window.innerWidth - el.offsetWidth - 8));
    const y = menu.y + el.offsetHeight + 8 > window.innerHeight ? Math.max(8, menu.y - el.offsetHeight) : menu.y + 4;
    el.style.setProperty("--acilir-x", `${x}px`);
    el.style.setProperty("--acilir-y", `${y}px`);
    el.querySelector<HTMLButtonElement>("[role^='menuitem']:not([aria-disabled='true'])")?.focus();
    const disari = (olay: PointerEvent) => { if (!el.contains(olay.target as Node)) setMenu(null); };
    const kapatBoyut = () => setMenu(null);
    document.addEventListener("pointerdown", disari);
    window.addEventListener("resize", kapatBoyut);
    return () => {
      document.removeEventListener("pointerdown", disari);
      window.removeEventListener("resize", kapatBoyut);
      if (typeof el.hidePopover === "function" && el.matches(":popover-open")) el.hidePopover();
    };
  }, [menu]);

  const kapat = () => {
    const th = menu?.th;
    setMenu(null);
    (th?.querySelector<HTMLElement>("a.sutun-sirala") ?? th)?.focus();
  };
  const tusla = (olay: React.KeyboardEvent<HTMLDivElement>) => {
    const ogeler = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>("[role^='menuitem']:not([aria-disabled='true'])") ?? [])];
    const i = ogeler.indexOf(document.activeElement as HTMLButtonElement);
    const git = (n: number) => ogeler[(n + ogeler.length) % ogeler.length]?.focus();
    if (olay.key === "ArrowDown") { olay.preventDefault(); git(i + 1); }
    else if (olay.key === "ArrowUp") { olay.preventDefault(); git(i - 1); }
    else if (olay.key === "Home") { olay.preventDefault(); git(0); }
    else if (olay.key === "End") { olay.preventDefault(); git(ogeler.length - 1); }
    else if (olay.key === "Escape") { olay.preventDefault(); kapat(); }
    else if (olay.key === "Tab") setMenu(null);
  };
  const degistir = (s: Sutun) => {
    if (s.sabit) return;
    const t = guncel.current;
    const yeni = s.varsayilanGizli
      ? { ...t, acik: t.acik.includes(s.anahtar) ? t.acik.filter((x) => x !== s.anahtar) : [...t.acik, s.anahtar] }
      : { ...t, gizli: t.gizli.includes(s.anahtar) ? t.gizli.filter((x) => x !== s.anahtar) : [...t.gizli, s.anahtar] };
    kaydet(yeni, true);
  };
  const tasi = (yon: -1 | 1) => {
    const anahtar = menu?.th?.dataset.sutun;
    if (!anahtar) return;
    kaydet({ ...guncel.current, sira: sutunuTasi(katalog, guncel.current, anahtar, yon) }, true);
    setMenu(null);
  };
  const menuSutunu = menu?.th?.dataset.sutun ?? null;
  const gorunenSira = sirali(katalog, tercih).filter((s) => gorunurMu(s, tercih)).map((s) => s.anahtar);
  const konum = menuSutunu ? gorunenSira.indexOf(menuSutunu) : -1;

  return (
    <span ref={isaret} className="tablo-sutunlari">
      {/* Sunucu da aynı kuralları basıyor: yenilemede düzen zıplamasın. */}
      {kurallar ? <style>{kurallar}</style> : null}
      {menu ? (
        <div ref={menuRef} popover="manual" role="menu" aria-label="Sütunlar" className="sutun-menu" onKeyDown={tusla}>
          {menuSutunu ? (
            <>
              <button type="button" role="menuitem" className="sutun-menu-oge" aria-disabled={konum <= 0 || undefined} onClick={() => { if (konum > 0) tasi(-1); }}>
                <span className="sutun-menu-kutu sutun-menu-sifirla" aria-hidden="true">←</span><span>Sola taşı</span>
              </button>
              <button type="button" role="menuitem" className="sutun-menu-oge" aria-disabled={konum < 0 || konum >= gorunenSira.length - 1 || undefined} onClick={() => { if (konum >= 0 && konum < gorunenSira.length - 1) tasi(1); }}>
                <span className="sutun-menu-kutu sutun-menu-sifirla" aria-hidden="true">→</span><span>Sağa taşı</span>
              </button>
              <hr className="sutun-menu-ayirici" />
            </>
          ) : null}
          <p className="sutun-menu-baslik">Sütunlar</p>
          {sirali(katalog, tercih).map((s) => {
            const gorunur = gorunurMu(s, tercih);
            return (
              <button
                key={s.anahtar}
                type="button"
                role="menuitemcheckbox"
                aria-checked={gorunur}
                aria-disabled={s.sabit || undefined}
                title={s.sabit ? "Bu sütun gizlenemez" : undefined}
                className="sutun-menu-oge"
                onClick={() => degistir(s)}
              >
                <span className="sutun-menu-kutu" aria-hidden="true">{gorunur ? "✓" : ""}</span>
                <span>{s.ad}</span>
              </button>
            );
          })}
          <hr className="sutun-menu-ayirici" />
          <button type="button" role="menuitem" className="sutun-menu-oge" onClick={() => { void sifirla(); kapat(); }}>
            <span className="sutun-menu-kutu sutun-menu-sifirla" aria-hidden="true">↺</span>
            <span>Varsayılana dön</span>
          </button>
          {hata ? <p className="sutun-menu-hata" role="status">{hata}</p> : null}
        </div>
      ) : hata ? <span className="sutun-hata" role="status">{hata}</span> : null}
    </span>
  );
}
