"use server";

import { revalidatePath } from "next/cache";
import { getPanelContext } from "@/lib/panel-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { panelTercihleriniOku } from "@/lib/panel-tercihleri-sunucu";
import { kayitNesnesi } from "@/lib/panel-tercihleri";
import { tercihDegisikligi } from "@/lib/hesap-tercihleri";
import { kapaliKategoriler } from "@/lib/bildirim-turleri";

/*
  TERCİHLER SUNUCU İŞLEMLERİ (17.12.2026, Ayarlar → Tercihler).

  - Tema / dil / tablo görünümü: public.hesap_tercihleri, kişinin TEK
    satırı. Oturum istemcisiyle yazılır; RLS yalnızca kendi satırına izin
    verir (kısıtlayıcı oturum politikası da kapatılmış oturumu durdurur).
    Kurumdan bağımsız: aynı kişi her kurumda, her cihazda aynısını görür.
  - Bildirim kanalları ve türleri: push_tercihleri (kurum + kişi). Tablo
    istemciye kapalı (20261013090223), anlik-actions.ts ile aynı yol:
    service_role, OTURUMDAKİ kişinin satırı, yetki burada.
  - Üst çubuğun posta uyarısı Panelim satırında kalıyor (kurum başına:
    ortak posta kutusu kurumun).
  Dönüş düz nesne: form istemcide kalır, hata metni kartın içinde yazılır.
*/
export type TercihSonucu = { ok: true } | { ok: false; hata: string };

export async function hesapTercihKaydet(ham: { tema?: unknown; dil?: unknown; tablo?: unknown }): Promise<TercihSonucu> {
  const degisiklik = tercihDegisikligi(ham);
  if (!Object.keys(degisiklik).length) return { ok: false, hata: "Geçersiz tercih." };
  const { supabase, userId } = await getPanelContext();
  const { error } = await supabase.from("hesap_tercihleri")
    .upsert({ user_id: userId, ...degisiklik, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) {
    console.error("[tercihler] kaydedilemedi", error.code ?? "", error.message);
    return { ok: false, hata: "Tercih kaydedilemedi. Lütfen tekrar deneyin." };
  }
  // Dil ve tablo görünümü yerleşimde çiziliyor; tema istemcide zaten uygulandı.
  if (degisiklik.dil || degisiklik.tablo) revalidatePath("/panel", "layout");
  return { ok: true };
}

export type BildirimDegisikligi = { anlik?: boolean; posta?: boolean; postaUyarisi?: boolean; kapaliTurler?: string[] };

export async function bildirimTercihKaydet(d: BildirimDegisikligi): Promise<TercihSonucu> {
  const { userId, membership, izin } = await getPanelContext();
  const orgId = membership.organization_id;
  if ((d.posta === true || typeof d.postaUyarisi === "boolean") && !izin("posta.gor")) return { ok: false, hata: "Ortak posta kutusunu görme yetkiniz yok." };

  const satir: Record<string, unknown> = {};
  if (typeof d.anlik === "boolean") satir.acik = d.anlik;
  if (typeof d.posta === "boolean") satir.posta = d.posta;
  if (Array.isArray(d.kapaliTurler)) satir.kapali_kategoriler = kapaliKategoriler(d.kapaliTurler.filter((x) => typeof x === "string"));
  if (Object.keys(satir).length) {
    const admin = createAdminClient();
    if (!admin) return { ok: false, hata: "Bildirim tercihleri bu kurulumda kaydedilemiyor (sunucu anahtarı tanımlı değil)." };
    const { error } = await admin.from("push_tercihleri")
      .upsert({ organization_id: orgId, user_id: userId, ...satir, updated_at: new Date().toISOString() }, { onConflict: "organization_id,user_id" });
    if (error) {
      console.error("[tercihler] bildirim tercihi kaydedilemedi", error.message);
      return { ok: false, hata: "Bildirim tercihi kaydedilemedi." };
    }
  }

  if (typeof d.postaUyarisi === "boolean") {
    const { supabase } = await getPanelContext();
    const { tercihler } = await panelTercihleriniOku();
    const { error } = await supabase.from("panel_kullanici_tercihleri")
      .upsert({ organization_id: orgId, user_id: userId, tercihler: kayitNesnesi({ ...tercihler, postaUyarisi: d.postaUyarisi }), updated_at: new Date().toISOString() }, { onConflict: "organization_id,user_id" });
    if (error) {
      console.error("[tercihler] posta uyarısı kaydedilemedi", error.message);
      return { ok: false, hata: "Posta uyarısı kaydedilemedi." };
    }
    revalidatePath("/panel", "layout");
  }
  return { ok: true };
}
