import "server-only";
import { cache } from "react";
// Kabuk erişimi kapalı kurumda da çizilir (kilit ekranı); tercih okuması yönlendirme yapmamalı.
import { getPanelContextErisimdenBagimsiz as getPanelContext } from "@/lib/panel-context";
import { osUygulamalari } from "@/app/panel/os/os-apps";
import { VARSAYILAN_TERCIHLER, tercihleriCoz, type PanelTercihleri } from "@/lib/panel-tercihleri";

/*
  Oturumdaki kişinin Panelim tercihleri (public.panel_kullanici_tercihleri).
  İstek başına bir kez okunur (kabuk, ana ekran ve Ayarlar aynı sonucu
  kullanır). Burada yalnızca BİÇİM doğrulanır; izinli modül/kart kümesiyle
  kesiştirme kullanılan yerde yapılır (kabuğun uygulama listesi, ana
  ekranın görünür kartları).

  Okunamazsa (tablo henüz yok — migration canlıya uygulanmadan önce — ya da
  sorgu düştü) VARSAYILAN döner: tercih süstür, paneli düşürmez. Hata
  günlüğe yazılır; "kayitli: false" Panelim'in "kaydedilmiş tercih yok"
  demesini sağlar.
*/
export const panelTercihleriniOku = cache(async (): Promise<{ tercihler: PanelTercihleri; kayitli: boolean; okunamadi: boolean }> => {
  const { supabase, userId, membership } = await getPanelContext();
  const { data, error } = await supabase
    .from("panel_kullanici_tercihleri")
    .select("tercihler")
    .eq("organization_id", membership.organization_id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("[panelim] tercihler okunamadı", error.message);
    return { tercihler: VARSAYILAN_TERCIHLER, kayitli: false, okunamadi: true };
  }
  return { tercihler: tercihleriCoz((data as { tercihler?: unknown } | null)?.tercihler), kayitli: Boolean(data), okunamadi: false };
});

export type PanelimSecenegi = { kod: string; ad: string };
export type PanelimBaglami = {
  /** Menüde sıralanabilen izinli modüller (kabuğun uygulama listesiyle aynı kural). */
  moduller: PanelimSecenegi[];
  /** Başlangıç sayfası olarak seçilebilecek izinli adresler. */
  baslangiclar: PanelimSecenegi[];
};

/*
  Panelim'in seçenekleri KABUKLA AYNI kuraldan türetilir (osUygulamalari:
  paket + rol + kurumun gizlediği modüller + yetenek). Böylece kişi
  göremediği bir modülü ne sıralayabilir ne başlangıç yapabilir; sunucu
  işlemi de kaydı bu kümelerle kesiştirir — istemciden gelen anahtar
  listesine güvenilmez.
*/
export const panelimBaglami = cache(async (): Promise<PanelimBaglami> => {
  const { modules, membership, hiddenModuleKeys, yetkiler, isPlatformOwner } = await getPanelContext();
  const uygulamalar = osUygulamalari({ modules, role: membership.role, hiddenModuleKeys, erisim: { yetkiler, isPlatformOwner } })
    .filter((u) => !u.yalnizBaslatici);
  const moduller = uygulamalar.map((u) => ({ kod: u.key, ad: u.kisaEtiket ?? u.label }));
  const baslangiclar: PanelimSecenegi[] = [{ kod: "/panel", ad: "Ana ekran" }];
  for (const u of uygulamalar) {
    if (u.key === "home" || u.key === "settings") continue;
    if (!baslangiclar.some((b) => b.kod === u.href)) baslangiclar.push({ kod: u.href, ad: u.kisaEtiket ?? u.label });
    for (const b of u.bolumler ?? []) {
      if (!baslangiclar.some((x) => x.kod === b.href)) baslangiclar.push({ kod: b.href, ad: `${u.kisaEtiket ?? u.label} › ${b.label}` });
    }
  }
  return { moduller, baslangiclar };
});
