import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { tasimaliCoz, VARSAYILAN_HESAP_TERCIHLERI, type HesapTercihleri } from "@/lib/hesap-tercihleri";

/*
  Oturumdaki kişinin hesap tercihleri (public.hesap_tercihleri), istek
  başına bir kez. Okunamazsa (migration canlıya uygulanmadan önce tablo
  yok ya da sorgu düştü) VARSAYILAN + eski Panelim değerleri: tercih
  süstür, paneli düşürmez. `eski` çağıran tarafından verilir (Panelim
  okuması zaten yapılıyor; ikinci sorgu olmasın).
*/
export const hesapTercihSatiri = cache(async (): Promise<{ satir: unknown; okunamadi: boolean }> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const kisi = auth?.claims?.sub;
  if (!kisi) return { satir: null, okunamadi: false };
  const { data, error } = await supabase.from("hesap_tercihleri").select("tema,dil,tablo").eq("user_id", kisi).maybeSingle();
  if (error) {
    console.error("[tercihler] hesap tercihleri okunamadı", error.code ?? "", error.message);
    return { satir: null, okunamadi: true };
  }
  return { satir: data, okunamadi: false };
});

export async function hesapTercihleriniOku(eski?: { tema?: unknown; yogunluk?: unknown } | null): Promise<HesapTercihleri> {
  const { satir } = await hesapTercihSatiri();
  return satir || eski ? tasimaliCoz(satir, eski) : VARSAYILAN_HESAP_TERCIHLERI;
}
