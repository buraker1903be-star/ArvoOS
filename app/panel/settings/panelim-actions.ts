"use server";

import { revalidatePath } from "next/cache";
import { getPanelContext } from "@/lib/panel-context";
import { panelTercihleriniOku, panelimBaglami } from "@/lib/panel-tercihleri-sunucu";
import { ANA_KARTLAR, kayitNesnesi, tercihleriCoz } from "@/lib/panel-tercihleri";
import { TEMA_TERCIHLERI, type TemaTercihi } from "@/lib/konsol-giris/tema";

/*
  Panelim sunucu işlemleri (12.12.2026). Tercih KİŞİNİN kendi satırıdır:
  kullanıcının oturum istemcisiyle yazılır, RLS yalnızca kendi satırına
  (ve etkin üyeliği olan kuruma) izin verir — service_role kullanılmaz.
  Gelen nesne istemciden geldiği için tercihleriCoz ile kişinin İZİNLİ
  kümeleriyle kesiştirilir: göremediği bir modülü sıralayamaz, yetkisi
  olmayan bir sayfayı başlangıç yapamaz. Menüden gizlemek yetki değildir;
  paket ve rol kuralı (osUygulamalari, assertModuleAccess) değişmeden
  uygulanmaya devam eder.

  Sonuç çerez/yönlendirme yerine değer olarak döner: form istemcide kalır,
  önizleme açık kalır ve hata metni formun içinde gösterilir.
*/
export type PanelimSonucu = { ok: true } | { ok: false; hata: string };

async function yaz(tercihler: Record<string, unknown>): Promise<PanelimSonucu> {
  const { supabase, userId, membership } = await getPanelContext();
  const { error } = await supabase
    .from("panel_kullanici_tercihleri")
    .upsert({ organization_id: membership.organization_id, user_id: userId, tercihler, updated_at: new Date().toISOString() }, { onConflict: "organization_id,user_id" });
  if (error) {
    console.error("[panelim] tercihler kaydedilemedi", error.message);
    return { ok: false, hata: "Tercihler kaydedilemedi. Lütfen tekrar deneyin." };
  }
  revalidatePath("/panel", "layout");
  return { ok: true };
}

export async function panelimKaydet(ham: unknown): Promise<PanelimSonucu> {
  const baglam = await panelimBaglami();
  const temiz = tercihleriCoz(ham, {
    uygulamalar: baglam.moduller.map((m) => m.kod),
    baslangiclar: baglam.baslangiclar.map((b) => b.kod),
    kartlar: ANA_KARTLAR.map((k) => k.kod),
  });
  return yaz(kayitNesnesi(temiz));
}

/** Varsayılana dön: satır silinir; okuma VARSAYILAN döndürür. Tema cihaz seçimine (sistem) döner. */
export async function panelimVarsayilan(): Promise<PanelimSonucu> {
  const { supabase, userId, membership } = await getPanelContext();
  const { error } = await supabase
    .from("panel_kullanici_tercihleri")
    .delete()
    .eq("organization_id", membership.organization_id)
    .eq("user_id", userId);
  if (error) {
    console.error("[panelim] tercihler sıfırlanamadı", error.message);
    return { ok: false, hata: "Varsayılana dönülemedi. Lütfen tekrar deneyin." };
  }
  revalidatePath("/panel", "layout");
  return { ok: true };
}

/*
  Üst çubuktaki tema düğmesi, profil menüsü ve Ctrl+K da temayı değiştirir;
  TemaEsitle bu değişikliği buradan kaydeder ki yenilemede ve başka
  cihazda aynı tema gelsin. Diğer tercihlere dokunulmaz.
*/
export async function temaKaydet(tema: TemaTercihi): Promise<PanelimSonucu> {
  if (!(TEMA_TERCIHLERI as readonly string[]).includes(tema)) return { ok: false, hata: "Geçersiz tema." };
  const { tercihler } = await panelTercihleriniOku();
  if (tercihler.tema === tema) return { ok: true };
  return yaz(kayitNesnesi({ ...tercihler, tema }));
}
