import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseAyarlari } from "@/lib/supabase/yapilandirma";

/*
  MEVCUT PAROLAYI DOĞRULAR (Hesabım → Parolayı değiştir, 17.12.2026).

  Eskiden panelde parola yalnızca "Parolamı unuttum" e-postasıyla
  değişiyordu. Panelden değiştirirken mevcut parola sorulur: açık
  bırakılmış bir oturumu ele geçiren biri hesabı kalıcı olarak ele
  geçiremesin.

  Doğrulama AYRI, oturum saklamayan bir istemciyle yapılır: kişinin
  çerezdeki oturumu değişmez. Açılan geçici oturum hemen YALNIZCA kendisi
  kapatılır (scope: "local") — varsayılan "global" kişinin bütün
  oturumlarını kapatırdı. Parola günlüğe yazılmaz.

  Önizlemede scripts/onizleme/parola-dogrula.ts (next.config takma adı).
*/
export async function mevcutParolaDogruMu(email: string, parola: string): Promise<boolean> {
  const ayar = supabaseAyarlari();
  if (!ayar || !email || !parola) return false;
  const gecici = createClient(ayar.adres, ayar.anahtar, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await gecici.auth.signInWithPassword({ email, password: parola });
  if (error || !data.session) return false;
  await gecici.auth.signOut({ scope: "local" }).catch(() => undefined);
  return true;
}
