"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { supabaseAyarlari } from "@/lib/supabase/yapilandirma";
import { girisHataAnahtari } from "@/lib/giris-hatasi";
import { epostayiHatirla } from "@/lib/eposta-hatirla";

export async function login(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  /* Hata dönüşünde e-posta kutusu dolu gelsin (adrese yazmadan, çerezde). */
  await epostayiHatirla(email);
  if (!email || !password) redirect("/login?error=missing");

  /*
    Supabase ayarlı değilse createClient fırlatıyor ve giriş denemesi
    çıplak bir sunucu hatasıyla bitiyordu (15.10.2026). Neden belli:
    ortam değişkeni eksik — kullanıcıya da bu yazılır, "parolanız
    hatalı" değil.
  */
  /* Önizlemenin veritabanı kipinde (ARVOOS_ONIZLEME_DB) istemci PGlite'a
     bağlanır ve parola auth.users'ta doğrulanır (scripts/onizleme); orada
     Supabase ortam değişkeni bilerek yok. 17.12.2026'ya kadar önizlemede
     gerçek giriş hiç denenmiyordu (oturum çerezle seçiliyordu). */
  const onizlemeDb = process.env.ARVOOS_ONIZLEME === "1" && process.env.ARVOOS_ONIZLEME_DB === "1";
  if (!supabaseAyarlari() && !onizlemeDb) redirect("/login?error=yapilandirma");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  /* Hata kodu açıklamaya çevriliyor: çok deneme ya da doğrulanmamış e-posta
     "parola hatalı" değil (lib/giris-hatasi). */
  if (error) redirect(`/login?error=${girisHataAnahtari(error)}`);
  /*
    2FA (17.12.2026). Sunucu işleminin yönlendirmesi hedef sayfayı AYNI
    istekte çizer ve ara katmandan geçmez: ikinci adımı ara katmana
    bırakınca 2FA'lı hesap paroladan sonra panel kabuğunu bir kez
    görüyordu (veri RLS'te zaten kapalıydı). Oturumun durumunu burada
    sorup ikinci adıma doğrudan gidiyoruz. Okunamazsa (migration yoksa)
    ara katmanın kararına kalır.
  */
  const { data: durum, error: durumHatasi } = await supabase.rpc("hesap_oturum_denetle", { p_tarayici: (await headers()).get("user-agent") });
  if (durumHatasi) console.error("[giris] oturum durumu okunamadı", durumHatasi.code ?? "");
  else if (durum === "iki_adim") redirect("/login/iki-adim");
  // Panelim (12.12.2026): açılış kişinin başlangıç sayfası; /panel/baslangic yönlendirir.
  redirect("/panel/baslangic");
}
