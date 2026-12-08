"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Dugme } from "../../components/ui";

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
  useEffect(() => {
    const kapandi = (e: Event) => {
      if ((e as CustomEvent<{ olay: string | null }>).detail?.olay !== olay) return;
      const url = new URL(window.location.href);
      for (const d of anahtar.split(",")) url.searchParams.delete(d);
      const q = url.searchParams.toString();
      const hedef = q ? `${url.pathname}?${q}` : url.pathname;
      window.history.replaceState(window.history.state, "", hedef);
      router.replace(hedef, { scroll: false });
    };
    window.addEventListener("panel-drawer-kapandi", kapandi);
    return () => window.removeEventListener("panel-drawer-kapandi", kapandi);
  }, [olay, anahtar, router]);
  return null;
}
