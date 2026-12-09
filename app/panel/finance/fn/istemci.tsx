"use client";

import { useEffect, useTransition } from "react";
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
