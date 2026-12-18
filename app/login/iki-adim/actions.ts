"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { guvenliDevam } from "@/lib/hesap-guvenligi/oturum-kapisi";
import { kodSadelestir } from "@/lib/hesap-guvenligi/totp";

/*
  GİRİŞİN İKİNCİ ADIMI (17.12.2026). Kod veritabanında doğrulanır
  (iki_adim_giris_dogrula / iki_adim_kurtarma_kullan); doğruysa bu
  oturum ikinci adımı geçmiş sayılır ve ara katman paneli açar. Yanlış
  kodun sebebi adrese yalnızca bir anahtar olarak yazılır (kodun kendisi
  değil).
*/
export async function ikinciAdimiDogrula(formData: FormData) {
  const devam = guvenliDevam(String(formData.get("devam") ?? ""));
  const kurtarma = formData.get("yontem") === "kurtarma";
  const { tur, kod } = kodSadelestir(formData.get("kod"));
  const geri = (hata: string) => redirect(`/login/iki-adim?hata=${hata}${kurtarma ? "&yontem=kurtarma" : ""}${devam !== "/panel" ? `&devam=${encodeURIComponent(devam)}` : ""}`);
  if (tur === "bos") geri("bos");
  if (!kurtarma && tur !== "uygulama") geri("bicim");

  const supabase = await createClient();
  const { data, error } = kurtarma
    ? await supabase.rpc("iki_adim_kurtarma_kullan", { p_kod: kod })
    : await supabase.rpc("iki_adim_giris_dogrula", { p_kod: kod });
  if (error) {
    console.error("[iki-adim] doğrulanamadı", error.code ?? "", error.message);
    geri("sunucu");
  }
  const sonuc = data as { tamam: boolean; hata: string | null; kalan?: number } | null;
  if (!sonuc?.tamam) geri(sonuc?.hata === "kilitli" ? "kilitli" : "hatali");
  /* Kurtarma koduyla girildiyse kişi Güvenlik'e: kalan kodu ve 2FA'yı yeniden kurmayı görsün. */
  redirect(kurtarma ? `/panel/settings/guvenlik?kurtarma=${sonuc?.kalan ?? 0}` : devam);
}

/** "Farklı hesapla giriş": bu oturumu kapatıp girişe döner. */
export async function ikinciAdimdanCik() {
  const supabase = await createClient();
  await supabase.rpc("hesap_oturumu_sonlandir");
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
