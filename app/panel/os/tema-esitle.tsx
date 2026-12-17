"use client";

import { useEffect, useRef } from "react";
import type { TemaTercihi } from "@/lib/konsol-giris/tema";
import { temaAbone, temaDurumu, temaTercihiniUygula } from "@/app/_components/tema-istemci";
import { hesapTercihKaydet } from "../settings/tercihler/actions";
import { temaEsitlemesiAtlaniyor } from "./tema-esitle-durum";

/*
  TEMA EŞİTLEME (Panelim, 12.12.2026; hesap düzeyi 17.12.2026). Tema
  eskiden yalnızca bu cihazın localStorage'ındaydı: başka cihazda ya da
  depolama temizlenince sistem temasına dönüyordu. Sonra kurum başına
  Panelim satırına yazıldı; artık kişinin HESAP tercihi
  (hesap_tercihleri, Ayarlar → Tercihler) asıl kaynak — Panelim'de eski
  bir değer varsa okumada geri düşülüyor:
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
      hesapTercihKaydet({ tema: simdiki }).then((s) => {
        if (!s.ok) console.error("[tercihler] tema kaydedilemedi", s.hata);
      }, (e) => console.error("[tercihler] tema kaydedilemedi", e));
    });
  }, []);

  return null;
}
