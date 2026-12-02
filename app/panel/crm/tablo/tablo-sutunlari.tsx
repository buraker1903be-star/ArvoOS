"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { EN_DAR, EN_GENIS, type Sutun, type TabloAnahtari, type Tercih } from "@/lib/tablo-tercihleri";
import { tabloTercihiKaydet, tabloTercihiSifirla } from "./tablo-tercih-actions";
import "./tablo-sutunlari.css";

/*
  SÜTUN BAŞLIĞI MENÜSÜ VE GENİŞLİK (02.12.2026, CRM tabloları).

  Ayrı bir "Sütunlar" düğmesi YOK (onaylı tasarım): menü sütun
  başlığından açılıyor —
    • fare: başlığa sağ tık;
    • klavye: başlık odaktayken Enter, Boşluk, menü tuşu ya da Shift+F10;
    • dokunmatik: başlığa uzun basma (iOS Safari uzun basmada
      contextmenu üretmediği için zamanlayıcı burada).
  Genişlik başlığın sağ kenarındaki tutamaçtan sürüklenerek, klavyede
  başlık odaktayken Alt+← / Alt+→ ile; tutamaca çift tıklamak o sütunu
  varsayılana döndürür.

  Görünüm CSS'le uygulanıyor (sütun SIRASI katalogdan, nth-child): sunucu
  ilk çizimde aynı kuralları basıyor, sayfa yenilenince düzen zıplamadan
  geliyor. Telefonda (≤760) liste kart görünümünde; sütun kuralları
  yalnızca tablo düzeninde (≥761) işliyor.

  Kayıt sessiz ve gecikmeli: art arda işaretleme ya da sürükleme tek
  yazmaya iniyor (tablo-tercih-actions.ts, kullanıcının kendi oturumu).
*/

type Props = {
  tablo: TabloAnahtari;
  katalog: Sutun[];
  baslangic: Tercih;
};

const BEKLEME = 450;
const UZUN_BASMA = 500;

/** Görünüm kuralları: gizli sütun ve genişlik (sunucu ve istemci aynı metni üretir). */
export function sutunKurallari(tablo: string, katalog: readonly Sutun[], tercih: Tercih): string {
  const kok = `.talep-tablo table[data-tablo="${tablo}"]`;
  const satirlar: string[] = [];
  katalog.forEach((s, i) => {
    const n = i + 1;
    if (tercih.gizli.includes(s.anahtar)) satirlar.push(`${kok} tr>:nth-child(${n}){display:none}`);
    const g = tercih.genislik[s.anahtar];
    if (g) satirlar.push(`${kok} thead th:nth-child(${n}){width:${g}px;min-width:${g}px;max-width:${g}px}${kok} tbody td:nth-child(${n}){max-width:${g}px}`);
  });
  return satirlar.length ? `@media (min-width:761px){${satirlar.join("")}}` : "";
}

export function TabloSutunlari({ tablo, katalog, baslangic }: Props) {
  const [tercih, setTercih] = useState<Tercih>(baslangic);
  const [menu, setMenu] = useState<{ x: number; y: number; th: HTMLElement | null } | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const isaret = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const bekleyen = useRef<ReturnType<typeof setTimeout> | null>(null);
  const kurallar = useMemo(() => sutunKurallari(tablo, katalog, tercih), [tablo, katalog, tercih]);
  /* Olay dinleyicileri güncel tercihi buradan okuyor (dinleyici bir kez bağlanıyor). */
  const guncel = useRef(tercih);
  useEffect(() => { guncel.current = tercih; }, [tercih]);

  const kaydet = useCallback((yeni: Tercih) => {
    guncel.current = yeni;
    setTercih(yeni);
    if (bekleyen.current) clearTimeout(bekleyen.current);
    bekleyen.current = setTimeout(async () => {
      const sonuc = await tabloTercihiKaydet(tablo, yeni);
      setHata(sonuc.hata);
    }, BEKLEME);
  }, [tablo]);

  const sifirla = async () => {
    if (bekleyen.current) clearTimeout(bekleyen.current);
    guncel.current = { gizli: [], genislik: {} };
    setTercih(guncel.current);
    const sonuc = await tabloTercihiSifirla(tablo);
    setHata(sonuc.hata);
  };

  /* Başlık olayları: tek dinleyici tabloya bağlı (satir-tiklama ile aynı yaklaşım). */
  useEffect(() => {
    const tabloOge = isaret.current?.parentElement?.querySelector<HTMLTableElement>(`table[data-tablo="${tablo}"]`);
    const bas = tabloOge?.tHead;
    if (!tabloOge || !bas) return;
    const baslik = (hedef: EventTarget | null) => (hedef as HTMLElement | null)?.closest<HTMLElement>("th[data-sutun]") ?? null;
    let uzunBasma: ReturnType<typeof setTimeout> | null = null;
    let surukleme: { anahtar: string; basX: number; basG: number; id: number } | null = null;

    const sagTik = (olay: MouseEvent) => {
      const th = baslik(olay.target);
      if (!th) return;
      olay.preventDefault();
      setMenu({ x: olay.clientX, y: olay.clientY, th });
    };
    const tus = (olay: KeyboardEvent) => {
      const th = baslik(olay.target);
      if (!th || olay.target !== th) return;
      if (olay.key === "ContextMenu" || (olay.key === "F10" && olay.shiftKey) || olay.key === "Enter" || olay.key === " ") {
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
    const bas_ = (olay: PointerEvent) => {
      const hedef = olay.target as HTMLElement;
      const th = baslik(hedef);
      if (!th) return;
      if (hedef.closest(".sutun-tutamac")) {
        /* Genişlik sürükleme: başlığın şimdiki genişliğinden başlar. */
        olay.preventDefault();
        hedef.setPointerCapture(olay.pointerId);
        surukleme = { anahtar: th.dataset.sutun!, basX: olay.clientX, basG: th.getBoundingClientRect().width, id: olay.pointerId };
        tabloOge.dataset.boyutlaniyor = "";
        return;
      }
      if (olay.pointerType === "touch") {
        const { clientX: x, clientY: y } = olay;
        uzunBasma = setTimeout(() => { uzunBasma = null; setMenu({ x, y, th }); }, UZUN_BASMA);
      }
    };
    const iptal = () => { if (uzunBasma) { clearTimeout(uzunBasma); uzunBasma = null; } };
    const hareket = (olay: PointerEvent) => {
      if (surukleme && olay.pointerId === surukleme.id) {
        const g = Math.min(EN_GENIS, Math.max(EN_DAR, Math.round(surukleme.basG + olay.clientX - surukleme.basX)));
        const anahtar = surukleme.anahtar;
        const t = guncel.current;
        /* Sürüklerken yalnızca ekran; kayıt bırakınca (aşağıda). */
        guncel.current = { ...t, genislik: { ...t.genislik, [anahtar]: g } };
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
    const cift = (olay: MouseEvent) => {
      const hedef = olay.target as HTMLElement;
      const th = baslik(hedef);
      if (!th || !hedef.closest(".sutun-tutamac")) return;
      const anahtar = th.dataset.sutun!;
      const genislik = { ...guncel.current.genislik };
      delete genislik[anahtar];
      kaydet({ ...guncel.current, genislik });
    };
    bas.addEventListener("contextmenu", sagTik);
    bas.addEventListener("keydown", tus);
    bas.addEventListener("pointerdown", bas_);
    bas.addEventListener("pointermove", hareket);
    bas.addEventListener("pointerup", birak);
    bas.addEventListener("pointercancel", birak);
    bas.addEventListener("dblclick", cift);
    return () => {
      iptal();
      bas.removeEventListener("contextmenu", sagTik);
      bas.removeEventListener("keydown", tus);
      bas.removeEventListener("pointerdown", bas_);
      bas.removeEventListener("pointermove", hareket);
      bas.removeEventListener("pointerup", birak);
      bas.removeEventListener("pointercancel", birak);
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
    const kaydir = () => setMenu(null);
    document.addEventListener("pointerdown", disari);
    window.addEventListener("resize", kaydir);
    return () => {
      document.removeEventListener("pointerdown", disari);
      window.removeEventListener("resize", kaydir);
      if (typeof el.hidePopover === "function" && el.matches(":popover-open")) el.hidePopover();
    };
  }, [menu]);

  const kapat = () => { const th = menu?.th; setMenu(null); th?.focus(); };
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
    const gizli = tercih.gizli.includes(s.anahtar) ? tercih.gizli.filter((x) => x !== s.anahtar) : [...tercih.gizli, s.anahtar];
    kaydet({ ...tercih, gizli });
  };

  return (
    <span ref={isaret} className="tablo-sutunlari">
      {/* Sunucu da aynı kuralları basıyor: yenilemede düzen zıplamasın. */}
      {kurallar ? <style>{kurallar}</style> : null}
      {menu ? (
        <div ref={menuRef} popover="manual" role="menu" aria-label="Sütunlar" className="sutun-menu" onKeyDown={tusla}>
          <p className="sutun-menu-baslik">Sütunlar</p>
          {katalog.map((s) => {
            const gorunur = !tercih.gizli.includes(s.anahtar);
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
