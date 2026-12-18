"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
import { ceviriciKur, etiket, type Cevirici, type Dil } from "@/lib/panel-dil";

/*
  Panelin seçili dili istemci bileşenlerine (17.12.2026). Dil hesabın
  tercihi; yerleşim sunucuda okuyup sağlayıcıya verir, ilk boyama doğru
  dilde çizilir. Sağlayıcının DIŞINDA kalan bir bileşen (kurucu konsolu,
  giriş ekranları) Türkçe görür: bağlamın varsayılanı "tr".
*/
const DilBaglami = createContext<Dil>("tr");

export function PanelDilSaglayici({ dil, children }: { dil: Dil; children: React.ReactNode }) {
  // <html lang> kök yerleşimde "tr"; ilk boyamayı yerleşimdeki küçük betik, dil değişikliğini bu efekt düzeltir.
  useEffect(() => { document.documentElement.lang = dil; }, [dil]);
  return <DilBaglami.Provider value={dil}>{children}</DilBaglami.Provider>;
}

export function usePanelDili(): Dil {
  return useContext(DilBaglami);
}

/** t({ tr, en }) ve menü adları için e("Ayarlar"). */
export function useT(): { dil: Dil; t: Cevirici; e: (tr: string) => string } {
  const dil = useContext(DilBaglami);
  return useMemo(() => ({ dil, t: ceviriciKur(dil), e: (tr: string) => etiket(dil, tr) }), [dil]);
}

/*
  Metin düğümü için: <C tr="Uygulamalar" en="Apps" />. Sunucu bileşeni de
  kullanabilir (profil menüsü sunucuda çiziliyor); dili sağlayıcıdan okur.
*/
export function C({ tr, en }: { tr: string; en: string }) {
  return useContext(DilBaglami) === "en" ? en : tr;
}
