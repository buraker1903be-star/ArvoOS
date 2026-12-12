"use client";

import { useEffect, useRef } from "react";
import { TEMA_ANAHTARI, tercihOku, type TemaTercihi } from "@/lib/konsol-giris/tema";
import { temaAbone, temaDurumu, temaTercihiniUygula } from "@/app/_components/tema-istemci";
import { temaKaydet } from "../settings/panelim-actions";
import { temaEsitlemesiAtlaniyor } from "./tema-esitle-durum";

/*
  TEMA EŞİTLEME (Panelim, 12.12.2026). Tema eskiden yalnızca bu cihazın
  localStorage'ındaydı: başka cihazda ya da depolama temizlenince sistem
  temasına dönüyordu. Artık kişinin kaydı (panel_kullanici_tercihleri)
  asıl kaynak:
  - Kayıt varsa ve cihazdaki seçim farklıysa kayıt uygulanır (ilk boyamayı
    yerleşimdeki küçük betik yapıyor; bu, istemci içi gezinme içindir).
  - Kişi temayı üst çubuktan, profil menüsünden ya da Ctrl+K'dan
    değiştirirse değişiklik kayda yazılır.
  Kayıt yoksa ve seçim "sistem"se hiçbir şey yazılmaz — "Varsayılana dön"
  satırı silip temayı sisteme çevirdiğinde satırın yeniden doğmaması için.
*/
export function TemaEsitle({ kayitli }: { kayitli: TemaTercihi | null }) {
  const sonKayit = useRef<TemaTercihi | null>(kayitli);

  useEffect(() => {
    sonKayit.current = kayitli;
    if (kayitli && temaDurumu().tercih !== kayitli) temaTercihiniUygula(kayitli);
  }, [kayitli]);

  useEffect(() => {
    let onceki = temaDurumu().tercih;
    return temaAbone(() => {
      const simdiki = temaDurumu().tercih;
      if (simdiki === onceki) return;
      onceki = simdiki;
      if (temaEsitlemesiAtlaniyor()) return;
      const kayit = sonKayit.current;
      if (simdiki === kayit || (kayit === null && simdiki === "system")) return;
      sonKayit.current = simdiki;
      temaKaydet(simdiki).then((s) => {
        if (!s.ok) console.error("[panelim] tema kaydedilemedi", s.hata);
      }, (e) => console.error("[panelim] tema kaydedilemedi", e));
    });
  }, []);

  return null;
}

/** İlk boyamadan önce kayıtlı temayı cihaza yazan betik (yerleşim çizer). */
export function kayitliTemaBetigi(tema: TemaTercihi): string {
  const t = tercihOku(tema);
  return `(function(){try{localStorage.setItem(${JSON.stringify(TEMA_ANAHTARI)},${JSON.stringify(t)})}catch(e){}var d=document.documentElement,p=${JSON.stringify(t)},k=false;try{k=matchMedia("(prefers-color-scheme: dark)").matches}catch(e){}d.setAttribute("data-theme",p==="system"?(k?"dark":"light"):p);d.setAttribute("data-theme-tercih",p)})()`;
}
