"use client";

import { useEffect, useId, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Dugme } from "../../components/ui";
import { kayitKapat, kayittaAc, useKayitIci } from "../../components/kayit-gezinme";

/* Kartın okuması düştüğünde yalnızca sayfayı sunucudan yeniden ister; adres yerinde kalır. */
export function TekrarDene({ etiket }: { etiket: string }) {
  const router = useRouter();
  const [bekliyor, basla] = useTransition();
  return (
    <Dugme tur="ikincil" boyut="sik" yukleniyor={bekliyor} aria-label={`${etiket}: tekrar dene`} onClick={() => basla(() => router.refresh())}>
      Tekrar dene
    </Dugme>
  );
}

/*
  ADRESLE AÇILAN ÇEKMECE KAPANINCA DEĞİŞKENLERİ DÜŞÜR (İşler listesinin
  cekmece-yonlendirici.tsx kalıbı). Detay çekmecesi sunucuda adresteki
  kayıtla çiziliyor (?musteri=…, ?alacak=…); kapanınca değişkenler
  replace ile adresten silinir — geri tuşu kapanmış çekmeceyi açmaz,
  süzgeç ve sekme yerinde kalır.
*/
export function CekmeceAdresi({ olay, degiskenler }: { olay: string; degiskenler: string[] }) {
  const router = useRouter();
  const anahtar = degiskenler.join(",");
  /* Başka bir sayfanın üstünde açıldıysa (panel içi kayıt açılışı, ?kayit_ac=) kapanış kayit_ac'ı düşürür / geri döner. */
  const kayitIci = useKayitIci();
  useEffect(() => {
    const kapandi = (e: Event) => {
      if ((e as CustomEvent<{ olay: string | null }>).detail?.olay !== olay) return;
      if (kayitIci) { kayitKapat(router); return; }
      const url = new URL(window.location.href);
      for (const d of anahtar.split(",")) url.searchParams.delete(d);
      const q = url.searchParams.toString();
      const hedef = q ? `${url.pathname}?${q}` : url.pathname;
      window.history.replaceState(window.history.state, "", hedef);
      router.replace(hedef, { scroll: false });
    };
    window.addEventListener("panel-drawer-kapandi", kapandi);
    return () => window.removeEventListener("panel-drawer-kapandi", kapandi);
  }, [olay, anahtar, router, kayitIci]);
  return null;
}

/*
  BAŞARIDA GÖRÜNÜME DÖN (09.12.2026, alacak detayı). Tahsilat ve ek hizmet
  formu detay çekmecesinin içinde bir görünüm (?islem=…); çekmece başarıda
  açık kalıyor (basaridaAcikKal) ve adres değişmediği için form yerinde
  duruyordu. Başarı bildirimi (FlashToast "arvo:action-success") bu
  görünümün metniyle gelince önceki sekmeye `replace` ile dönülür; panel
  içinde sunucu redirect() kullanılmaz (yonlendir.tsx).
*/
export function BasaridaDon({ hedef, metin }: { hedef: string; metin: string }) {
  const router = useRouter();
  useEffect(() => {
    /* Kayıt çekmecesinin içindeyse hedef (ör. alacak detayı) aynı çekmecede kalır. */
    const basari = (e: Event) => { if ((e as CustomEvent<string>).detail === metin && !kayittaAc(router, hedef, null, { replace: true })) router.replace(hedef, { scroll: false }); };
    window.addEventListener("arvo:action-success", basari);
    return () => window.removeEventListener("arvo:action-success", basari);
  }, [router, hedef, metin]);
  return null;
}

/*
  KART BİLGİ DÜĞMESİ (15.12.2026, Finans Genel Bakış). Kart tutarı TCMB
  kuruyla birleşik TL / USD olarak yazıldığından, kaydın özgün dağılımı
  (₺… + … USD) ve kullanılan kur buradan okunur. Tarayıcının üst
  katmanında (popover="auto"): dışarı dokunma ve Esc kapatır, kartın ya
  da ızgaranın taşması kırpmaz. Konum düğmenin altında, ekrana sığmazsa
  üstünde; yatayda ekran içine kırpılır. Kaydırmada düğmeyi izler
  (pano kart menüsündeki gibi: her kaydırmada kapatmak telefonda
  açıldığı anda kapanmaya yol açabiliyordu).
*/
export function KartBilgisi({ ad, satirlar }: { ad: string; satirlar: { baslik: string; metin: string }[] }) {
  const id = useId();
  const dugme = useRef<HTMLButtonElement>(null);
  const kutu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = kutu.current;
    const d = dugme.current;
    if (!el || !d) return;
    const konumla = () => {
      const r = d.getBoundingClientRect();
      const w = el.offsetWidth || 280;
      const h = el.offsetHeight;
      const x = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
      const y = h && r.bottom + 6 + h + 8 > window.innerHeight ? Math.max(8, r.top - 6 - h) : r.bottom + 6;
      el.style.setProperty("--bilgi-x", `${Math.round(x)}px`);
      el.style.setProperty("--bilgi-y", `${Math.round(y)}px`);
    };
    const acik = () => el.matches(":popover-open");
    const degisti = () => { if (acik()) konumla(); d.setAttribute("aria-expanded", String(acik())); };
    const izle = () => { if (acik()) konumla(); };
    el.addEventListener("beforetoggle", konumla);
    el.addEventListener("toggle", degisti);
    window.addEventListener("scroll", izle, true);
    window.addEventListener("resize", izle);
    return () => {
      el.removeEventListener("beforetoggle", konumla);
      el.removeEventListener("toggle", degisti);
      window.removeEventListener("scroll", izle, true);
      window.removeEventListener("resize", izle);
    };
  }, []);
  return (
    <>
      <button ref={dugme} type="button" className="fn-sayi-bilgi" popoverTarget={id} aria-expanded="false" aria-label={`${ad}: kayıt dağılımı ve kur`}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" /></svg>
      </button>
      <div ref={kutu} id={id} popover="auto" className="fn-sayi-bilgi-kutu" aria-label={`${ad}: kayıt dağılımı ve kur`}>
        {satirlar.map((s) => (
          <p key={s.baslik}><b>{s.baslik}</b><span>{s.metin}</span></p>
        ))}
      </div>
    </>
  );
}
