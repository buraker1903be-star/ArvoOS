"use server";

import { getPanelContext } from "@/lib/panel-context";
import { TABLO_SUTUNLARI, tabloMu, tercihBosMu, tercihTemizle } from "@/lib/tablo-tercihleri";

/*
  SÜTUN TERCİHİNİ KAYDET / SIFIRLA (02.12.2026).

  Yazma kullanıcının KENDİ oturumuyla: RLS satırın yalnızca kendisine ve
  etkin üyesi olduğu kuruma ait olmasını şart koşuyor
  (20261202144931). Sunucu girdiyi tablonun sütun listesine göre
  ayıklıyor; okurken ayrıca kullanıcının katalogu ile kesiştiriliyor
  (tablo-tercih-sunucu.ts) — yani buraya yazılan anahtar hiçbir şey
  AÇMAZ, yalnızca gizler.

  runPanelAction KULLANILMIYOR: her sürükleme ve işaretleme sessizce
  kaydediliyor, başarı bildirimi ekranda gürültü olurdu. Hata sonuç
  olarak dönüyor ve menüde yazılıyor.
*/
export async function tabloTercihiKaydet(tablo: string, ham: unknown): Promise<{ hata: string | null }> {
  if (!tabloMu(tablo)) return { hata: "Bilinmeyen tablo." };
  const { supabase, membership, userId } = await getPanelContext();
  const tercih = tercihTemizle(ham, TABLO_SUTUNLARI[tablo]);
  if (tercihBosMu(tercih)) return tabloTercihiSifirla(tablo);
  const { error } = await supabase.from("panel_tablo_tercihleri").upsert(
    { organization_id: membership.organization_id, user_id: userId, tablo, gizli: tercih.gizli, acik: tercih.acik, sira: tercih.sira, genislik: tercih.genislik, updated_at: new Date().toISOString() },
    { onConflict: "organization_id,user_id,tablo" },
  );
  if (error) {
    console.error("[tablo-tercihi] yazılamadı", tablo, error.message);
    return { hata: "Sütun tercihi kaydedilemedi; sayfa yenilenince eski düzen gelir." };
  }
  return { hata: null };
}

export async function tabloTercihiSifirla(tablo: string): Promise<{ hata: string | null }> {
  if (!tabloMu(tablo)) return { hata: "Bilinmeyen tablo." };
  const { supabase, membership, userId } = await getPanelContext();
  const { error } = await supabase.from("panel_tablo_tercihleri").delete()
    .eq("organization_id", membership.organization_id).eq("user_id", userId).eq("tablo", tablo);
  if (error) {
    console.error("[tablo-tercihi] silinemedi", tablo, error.message);
    return { hata: "Varsayılan düzene dönülemedi; yeniden deneyin." };
  }
  return { hata: null };
}
