import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { raporOlustur, type DocentlikRaporu } from "./rapor";
import { karsilastir, type Karsilastirma } from "./karsilastirma";
import { kurallariDenetle, type OnPuan } from "./puan";
import type { AdayBeyani } from "./beyan";

/*
  DOÇENTLİK DEĞERLENDİRME RAPORUNUN VERİSİ (14.12.2026). Rapor ekranı ve
  PDF rotası bu tek okumayı kullanır: ikisinin sayısı aynı KAYITTAN gelir
  (on_puan + teslim beyanı + teslimi puanlayan, dondurulmuş kriter seti).
  Puan burada yeniden hesaplanmaz.

  Okuma oturum istemcisiyle (RLS: talebi görebilen). Kurum logosu ve
  unvanı organizations'tan. Her okuma hatası fırlatılır: yarım veriyle
  "rapor" basmak, kurumun antetiyle yanlış bir belge üretmek olur.
*/
export type RaporFormu = {
  id: string; opportunity_id: string; aday_ad: string; temel_alan: string | null; donem: string | null;
  teslim_at: string | null; teslim: AdayBeyani | null; on_puan: OnPuan | null; kriter_set_id: string | null;
  kriter_durumu: "dogrulandi" | "demo" | "on_hesap" | "bekleniyor" | null; deneme: boolean; rapor_no: string | null;
  uzman_puan: number | string | null; uzman_ad: string | null; uzman_at: string | null;
  uzman_maddeler: Record<string, number> | null; uzman_gerekceler: Record<string, string> | null;
  kabul_at: string | null; kabul_ad: string | null; olusturan_ad: string | null;
};
export type RaporKurumu = { ad: string; unvan: string | null; logo: string | null };
export type RaporVerisi = { form: RaporFormu; kurum: RaporKurumu; rapor: DocentlikRaporu; karsilastirma: Karsilastirma | null; setSurumu: { ad: string; surum: number } | null };

const SUTUNLAR = "id,opportunity_id,aday_ad,temel_alan,donem,teslim_at,teslim,on_puan,kriter_set_id,kriter_durumu,deneme,rapor_no,uzman_puan,uzman_ad,uzman_at,uzman_maddeler,uzman_gerekceler,kabul_at,kabul_ad,olusturan_ad";

/** null: form yok ya da henüz teslim edilmedi (rapor yalnızca teslimden sonra). */
export async function raporVerisi(supabase: SupabaseClient, kurumId: string, formId: string): Promise<RaporVerisi | null> {
  const { data, error } = await supabase.from("docentlik_formlari").select(SUTUNLAR).eq("id", formId).eq("organization_id", kurumId).maybeSingle();
  if (error) throw new Error("Form okunamadı: " + error.message);
  const form = data as RaporFormu | null;
  if (!form || !form.teslim_at || !form.teslim) return null;

  const { data: org, error: orgHatasi } = await supabase.from("organizations").select("name,legal_name,logo_url").eq("id", kurumId).maybeSingle();
  if (orgHatasi) throw new Error("Kurum bilgisi okunamadı: " + orgHatasi.message);
  const o = (org ?? {}) as { name?: string | null; legal_name?: string | null; logo_url?: string | null };

  // Teslimi puanlayan set (doğrulanan set değiştirilemez); bekleyen teslimde set yok.
  let kurallar = null;
  let setSurumu: RaporVerisi["setSurumu"] = null;
  if (form.kriter_set_id && (form.kriter_durumu === "dogrulandi" || form.kriter_durumu === "demo")) {
    const { data: set, error: setHatasi } = await supabase.from("docentlik_kriter_setleri").select("ad,surum,kurallar").eq("id", form.kriter_set_id).eq("organization_id", kurumId).maybeSingle();
    if (setHatasi) throw new Error("Kriter seti okunamadı: " + setHatasi.message);
    if (!set) throw new Error("Teslimi puanlayan kriter seti bulunamadı.");
    const okunan = kurallariDenetle((set as { kurallar: unknown }).kurallar);
    if (!okunan.kurallar) throw new Error("Kriter setinin kuralları okunamıyor; rapor üretilemez.");
    kurallar = okunan.kurallar;
    setSurumu = { ad: (set as { ad: string }).ad, surum: (set as { surum: number }).surum };
  }

  /*
    Ön hesaplama (15.12.2026, 'on_hesap') müşteriye giden rapora GİRMEZ: kurallar
    uzman onayı bekleyen taslaktan. Rapor onu "kriter doğrulaması bekleniyor"
    gibi okur; personel ön hesaplamayı panelde dayanaklarıyla görür.
  */
  const onHesap = form.kriter_durumu === "on_hesap";
  const kriterDurumu = form.kriter_durumu === "on_hesap" ? "bekleniyor" : form.kriter_durumu;
  const rapor = raporOlustur({ beyan: form.teslim, onPuan: onHesap ? null : form.on_puan, kurallar, kriterDurumu });
  const karsilastirma = rapor.toplam !== null && form.on_puan && !onHesap
    ? karsilastir(form.on_puan, form.uzman_maddeler ? { maddeler: form.uzman_maddeler, gerekceler: form.uzman_gerekceler ?? {} } : null)
    : null;
  return { form, kurum: { ad: o.name ?? "Kurum", unvan: o.legal_name ?? null, logo: o.logo_url ?? null }, rapor, karsilastirma, setSurumu };
}
