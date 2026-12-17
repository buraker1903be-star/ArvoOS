"use server";

import { revalidatePath } from "next/cache";
import { getPanelContext } from "@/lib/panel-context";
import { telefonAnahtari } from "@/lib/liste-arama";
import { sifreHataAnahtari } from "@/lib/giris-hatasi";
import { mevcutParolaDogruMu } from "@/lib/hesap-guvenligi/parola-dogrula";
import type { Metin } from "@/lib/panel-dil";

/*
  HESABIM SUNUCU İŞLEMLERİ (17.12.2026).

  Profil: kişinin KENDİ satırları. profiles'ı yalnızca sahibi günceller
  (users_can_update_own_profile). Paneldeki ad ise kurumun personel
  kaydından (hr_employees) okunuyor; o kayıt kurumun İK kaydı ve onu
  değiştirme kuralı bugünkünün aynısı: hr.personel.yonet (RLS "admins
  update hr employees"). Yetkisi olmayan kişi adını hesabında
  güncelleyebilir, kurum kaydı İK'da kalır — ekran bunu açıkça yazar.
  Doğrulama İK formununkiyle aynı: ad en az 2, en çok 180 karakter;
  telefon yazıldıysa rakam anahtarına inebilmeli (lib/liste-arama).

  Parola: mevcut parola doğrulanmadan yeni parola yazılmaz; kurallar
  ilk parola ekranıyla aynı (en az 8, tekrar aynı) ve Supabase'in reddi
  aynı anahtarlarla açıklanır (lib/giris-hatasi).
*/
// Mesajlar iki dilde döner; ekran kişinin diliyle gösterir (Ayarlar ekranları iki dilli, 17.12.2026).
export type HesapSonucu = { ok: true; mesaj: Metin } | { ok: false; hata: Metin; alan?: string };
const m = (tr: string, en: string): Metin => ({ tr, en });

const metin = (f: FormData, ad: string, sinir: number) => String(f.get(ad) ?? "").trim().slice(0, sinir);

export async function profilKaydet(_onceki: HesapSonucu | null, f: FormData): Promise<HesapSonucu> {
  const { supabase, userId, membership, izin } = await getPanelContext();
  const ad = metin(f, "full_name", 180);
  const telefon = metin(f, "phone", 80);
  if (ad.length < 2) return { ok: false, hata: m("Ad soyad en az 2 karakter olmalıdır.", "Full name must be at least 2 characters."), alan: "full_name" };
  if (telefon && !telefonAnahtari(telefon)) return { ok: false, hata: m("Telefon numarası geçersiz.", "Phone number is invalid."), alan: "phone" };

  const { data, error } = await supabase.from("profiles")
    .update({ full_name: ad, phone: telefon || null, updated_at: new Date().toISOString() })
    .eq("id", userId).select("id");
  if (error) {
    console.error("[hesabim] profil kaydedilemedi", error.code ?? "", error.message);
    return { ok: false, hata: m("Profil kaydedilemedi. Lütfen tekrar deneyin.", "Profile could not be saved. Please try again.") };
  }
  if (!data?.length) return { ok: false, hata: m("Profil kaydınız bulunamadı; destekle iletişime geçin.", "Your profile record was not found; please contact support.") };

  let kurumKaydi = false;
  if (izin("hr.personel.yonet")) {
    const { data: calisan, error: hata } = await supabase.from("hr_employees")
      .update({ full_name: ad, phone: telefon || null })
      .eq("organization_id", membership.organization_id).eq("user_id", userId).select("id");
    if (hata) {
      console.error("[hesabim] personel kaydı güncellenemedi", hata.code ?? "", hata.message);
      return { ok: false, hata: m("Profiliniz kaydedildi ama kurumdaki personel kaydınız güncellenemedi.", "Your profile was saved but your staff record could not be updated.") };
    }
    kurumKaydi = Boolean(calisan?.length);
  }
  revalidatePath("/panel", "layout");
  return { ok: true, mesaj: kurumKaydi ? m("Profiliniz ve kurumdaki personel kaydınız güncellendi.", "Your profile and staff record were updated.") : m("Profiliniz kaydedildi.", "Your profile was saved.") };
}

const PAROLA_HATASI: Record<ReturnType<typeof sifreHataAnahtari>, Metin> = {
  ayni: m("Yeni parola eskisiyle aynı olamaz.", "The new password cannot be the same as the old one."),
  zayif: m("Bu parola çok zayıf; daha uzun ya da tahmin edilmesi zor bir parola seçin.", "This password is too weak; choose a longer or harder to guess one."),
  cok_deneme: m("Çok fazla deneme yapıldı. Biraz bekleyip tekrar deneyin.", "Too many attempts. Wait a moment and try again."),
  oturum: m("Oturumunuz doğrulanamadı; yeniden giriş yapın.", "Your session could not be verified; please sign in again."),
  failed: m("Parola değiştirilemedi. Lütfen tekrar deneyin.", "Password could not be changed. Please try again."),
};

export async function parolaDegistir(_onceki: HesapSonucu | null, f: FormData): Promise<HesapSonucu> {
  const mevcut = String(f.get("current_password") ?? "");
  const yeni = String(f.get("password") ?? "");
  const tekrar = String(f.get("confirm_password") ?? "");
  if (!mevcut) return { ok: false, hata: m("Mevcut parolanızı yazın.", "Enter your current password."), alan: "current_password" };
  if (yeni.length < 8) return { ok: false, hata: m("Yeni parola en az 8 karakter olmalıdır.", "The new password must be at least 8 characters."), alan: "password" };
  if (yeni !== tekrar) return { ok: false, hata: m("Yeni parola ile tekrarı aynı değil.", "The passwords do not match."), alan: "confirm_password" };

  const { supabase } = await getPanelContext();
  const { data: kim } = await supabase.auth.getUser();
  const email = kim?.user?.email ?? "";
  if (!email || !(await mevcutParolaDogruMu(email, mevcut))) return { ok: false, hata: m("Mevcut parola yanlış.", "Current password is incorrect."), alan: "current_password" };
  if (mevcut === yeni) return { ok: false, hata: PAROLA_HATASI.ayni, alan: "password" };

  const { error } = await supabase.auth.updateUser({ password: yeni });
  if (error) return { ok: false, hata: PAROLA_HATASI[sifreHataAnahtari(error)], alan: "password" };
  return { ok: true, mesaj: m("Parolanız değiştirildi. Diğer cihazlarınızdaki oturumlar açık kalır; kapatmak için Güvenlik’e gidin.", "Your password was changed. Sessions on your other devices stay open; go to Security to sign them out.") };
}
