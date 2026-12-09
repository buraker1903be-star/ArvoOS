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
/*
  GEÇ GELEN SUNUCU ÇİZİMİ (09.12.2026, WebKit kabulü, gider ödemesi).
  Başarı olayı çerezden okunuyor; sunucu işleminin yanıtı (yenilenmiş
  sayfa) bazen dönüşten SONRA geliyor ve form görünümünü (?islem=…)
  adresiyle birlikte geri çiziyordu: ödeme kaydediliyor, tutarlar
  güncelleniyor ama çekmece formda kalıyordu (Chromium'da görülmedi).
  Dönüşten sonra adres 0,5 / 1,5 / 3 sn'de yeniden okunur; hedefte
  değilse dönüş tekrarlanır. Ölçüt bileşenin bağlı olması değil ADRES:
  geç çizim formu yeniden kurarsa bu bileşen de yeniden kurulur ve
  bekleyen olay kaybolurdu.
*/
const adresAnahtari = (a: string) => { const u = new URL(a, window.location.href); u.searchParams.sort(); return `${u.pathname}?${u.searchParams.toString()}`; };
function hedefteMi(hedef: string) {
  const u = new URL(window.location.href);
  const kayit = u.searchParams.get("kayit_ac");
  return adresAnahtari(kayit ?? `${u.pathname}${u.search}`) === adresAnahtari(hedef);
}
export function BasaridaDon({ hedef, metin }: { hedef: string; metin: string }) {
  const router = useRouter();
  useEffect(() => {
    /* Kayıt çekmecesinin içindeyse hedef (ör. alacak detayı) aynı çekmecede kalır. */
    const don = () => { if (!kayittaAc(router, hedef, null, { replace: true })) router.replace(hedef, { scroll: false }); };
    const basari = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== metin) return;
      don();
      for (const ms of [500, 1500, 3000]) window.setTimeout(() => { if (!hedefteMi(hedef)) don(); }, ms);
    };
    window.addEventListener("arvo:action-success", basari);
    return () => window.removeEventListener("arvo:action-success", basari);
  }, [router, hedef, metin]);
  return null;
}
