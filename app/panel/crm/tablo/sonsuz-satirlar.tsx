"use client";

import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Dugme } from "../../components/ui/dugme";
import { yeniSatirlar } from "@/lib/sonsuz-liste";
import { LISTE_DONUS_HAZIR, bekleyenDonus } from "../liste-donusu";
import "./sonsuz-satirlar.css";

/*
  KAYDIRDIKÇA YÜKLEME (08.12.2026; İşler, Talepler, Teklifler,
  Sözleşmeler). Eskiden listelerin altında sayfa numaraları vardı
  (lib/liste-sayfalama, "← Önceki · 2 / 5 · Sonraki →"); her sayfa ayrı
  bir adres ve ayrı bir sunucu çizimiydi.

  İlk grup sayfayla birlikte sunucuda çiziliyor (tbody'nin ilk satırları).
  Bu bileşen tbody'nin SONUNDA duruyor: son satır görünür alana
  yaklaşınca (IntersectionObserver, kaydırma kutusu .talep-tablo ise onun
  içinde) `yukle(baslangic)` sunucu işlemini çağırıyor. İşlem sonraki
  grubu AYNI satır bileşenleriyle sunucuda çizip [kimlik, satır]
  çiftleri olarak döndürüyor; satırlar alta ekleniyor, kaydırma yerinde
  kalıyor. Satır tıklaması, sağ tık ve sütun tercihleri tbody'ye
  bağlandığı için eklenen satırlarda da çalışıyor.

  Yineleme: liste aralıkla (offset) okunuyor; iki yükleme arasında yeni
  bir kayıt eklenirse aynı satır iki grupta gelebilir. Görülen kimlikler
  tutuluyor ve ikinci kez gelen satır atlanıyor (lib/sonsuz-liste).
  Sıralamanın son anahtarı kimlik: eşit değerli satırların sırası
  sorgudan sorguya değişmiyor.

  Arama, süzgeç ya da sıralama değişince sayfa bileşeni `key` ile bunu
  yeniden kuruyor: liste baştan yükleniyor. Hata: "Tekrar dene".
*/
export type SonsuzSonuc = { satirlar: [string, ReactNode][]; devam: boolean } | { hata: string };

export function SonsuzSatirlar({
  yukle,
  baslangicIdleri,
  devam: ilkDevam,
  sutunSayisi,
  birim,
}: {
  /** Sunucu işlemi: baslangic sırasından itibaren sonraki grup. */
  yukle: (baslangic: number) => Promise<SonsuzSonuc>;
  /** Sunucunun ilk çizdiği satırların kimlikleri (yineleme denetimi ve ilk konum). */
  baslangicIdleri: string[];
  devam: boolean;
  sutunSayisi: number;
  /** "iş", "talep" … */
  birim: string;
}) {
  const [ekler, setEkler] = useState<[string, ReactNode][]>([]);
  const [devam, setDevam] = useState(ilkDevam);
  const [durum, setDurum] = useState<"bekliyor" | "yukleniyor" | "hata">("bekliyor");
  const [hata, setHata] = useState("");
  const gorulen = useRef(new Set(baslangicIdleri));
  /* Bir sonraki aralığın başı: sunucudan GELEN satır sayısı (atlananlar dahil). */
  const konum = useRef(baslangicIdleri.length);
  const gozcu = useRef<HTMLTableRowElement>(null);
  const calisiyor = useRef(false);

  const getir = useCallback(async () => {
    if (calisiyor.current || !devam) return;
    calisiyor.current = true;
    setDurum("yukleniyor");
    try {
      const sonuc = await yukle(konum.current);
      if ("hata" in sonuc) throw new Error(sonuc.hata);
      konum.current += sonuc.satirlar.length;
      const yeni = yeniSatirlar(sonuc.satirlar, gorulen.current);
      setEkler((onceki) => [...onceki, ...yeni]);
      setDevam(sonuc.devam && sonuc.satirlar.length > 0);
      setDurum("bekliyor");
    } catch (olay) {
      setHata(olay instanceof Error && olay.message ? olay.message : "Liste yüklenemedi.");
      setDurum("hata");
    } finally {
      calisiyor.current = false;
    }
  }, [devam, yukle]);

  /* Gözcü satır görünür alana yaklaşınca yükle. Her yüklemeden sonra
     yeniden gözlenir: eklenen satırlar kısaysa gözcü hâlâ görünür ve
     gözlemci "yeni kesişme" olmadan tekrar tetiklenmez. */
  useEffect(() => {
    const el = gozcu.current;
    if (!el || !devam || durum !== "bekliyor") return;
    const kutu = el.closest(".talep-tablo");
    const kok = kutu && getComputedStyle(kutu).overflowY !== "visible" && kutu.scrollHeight > kutu.clientHeight ? kutu : null;
    const gozlemci = new IntersectionObserver((girdiler) => {
      if (girdiler.some((g) => g.isIntersecting)) void getir();
    }, { root: kok, rootMargin: "0px 0px 600px 0px" });
    gozlemci.observe(el);
    return () => gozlemci.disconnect();
  }, [devam, durum, ekler.length, getir]);

  const gorunenSayi = baslangicIdleri.length + ekler.length;

  /*
    LİSTEYE DÖNÜŞ (10.12.2026, ../liste-donusu.ts). Tam sayfa detaydan bu
    adrese dönülüyorsa ve kişi listeyi kaydırarak daha fazla satır
    yüklemişse, aynı sayıya ulaşana (ya da liste bitene) kadar gruplar
    art arda yüklenir; bitince SatirTiklama kaydırmayı geri yazar.
    Eskiden dönüşte yalnızca ilk grup geliyordu ve kişi kaldığı satırı
    yeniden kaydırarak arıyordu.
  */
  const donusHedefi = useRef<number | null>(null);
  useEffect(() => {
    const k = bekleyenDonus();
    if (k && k.satir > baslangicIdleri.length) donusHedefi.current = k.satir;
    // Yalnızca ilk kurulumda: sonraki yüklemeler kişinin kendi kaydırması.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const hedef = donusHedefi.current;
    if (hedef === null || durum === "yukleniyor") return;
    if (gorunenSayi < hedef && devam && durum === "bekliyor") { void getir(); return; }
    donusHedefi.current = null;
    window.dispatchEvent(new CustomEvent(LISTE_DONUS_HAZIR));
  }, [devam, durum, getir, gorunenSayi]);

  return (
    <>
      {ekler.map(([id, satir]) => <Fragment key={id}>{satir}</Fragment>)}
      <tr ref={gozcu} className="sonsuz-gozcu" data-durum={durum === "hata" ? "hata" : !devam ? "bitti" : durum} aria-live="polite">
        <td colSpan={sutunSayisi}>
          {durum === "hata" ? (
            <span className="sonsuz-hata">
              <span>{hata || "Liste yüklenemedi."}</span>
              <Dugme tur="ikincil" boyut="sik" onClick={() => { setDurum("bekliyor"); void getir(); }}>Tekrar dene</Dugme>
            </span>
          ) : durum === "yukleniyor" ? (
            <span className="sonsuz-not">Yükleniyor…</span>
          ) : !devam && gorunenSayi > 0 ? (
            /* Görünen satır sayısı: sayım ile liste ayrışırsa ekranda gördüğünü yazsın (lib/sonsuz-liste · devamVarMi). */
            <span className="sonsuz-not">{gorunenSayi} {birim} · listenin sonu</span>
          ) : null}
        </td>
      </tr>
    </>
  );
}
