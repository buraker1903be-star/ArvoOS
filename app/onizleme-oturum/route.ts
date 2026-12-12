import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { OTURUM_COOKIE } from "@/scripts/onizleme/db-istemci";

/*
  ÖNİZLEMEDE OTURUM DEĞİŞTİRİR (30.11.2026).

  Önizlemenin oturumu bir çerez (`onizleme_oturum`); şifre yok, çünkü
  altında gerçek kimlik sağlayıcı da yok. Kabul koşularında çerez
  betikten yazılıyordu, elle denerken ise tarayıcı konsolu
  gerekiyordu: finans yetkilisi ile teknik personeli karşılaştırmak
  isteyen birinin devtools açması gerekmesin diye bu uç var.

  Kullanıcıyı tohum belirliyor (ARVOOS_ONIZLEME_TEST_OTURUMLARI=1);
  burada yapılan tek şey çerezi yazmak.

  YALNIZCA ÖNİZLEMENİN VERİTABANI KİPİNDE. Bayraklar yoksa 404 —
  üretim derlemesinde erişilebilir bir şey yapmıyor (önizleme bayrağı
  zaten üretim derlemesini durduruyor).
*/
export const dynamic = "force-dynamic";

export async function GET(istek: Request) {
  if (process.env.ARVOOS_ONIZLEME !== "1" || process.env.ARVOOS_ONIZLEME_DB !== "1") notFound();
  const adres = new URL(istek.url);
  const kullanici = (adres.searchParams.get("kullanici") ?? "").trim();
  /* Nereye döneceği de adresten, ama YALNIZCA panel içi bir yol:
     dışarıya yönlendiren bir uç açmanın gereği yok. */
  const ham = adres.searchParams.get("devam") ?? "/panel/baslangic";
  const devam = ham.startsWith("/") && !ham.startsWith("//") ? ham : "/panel";

  const kutu = await cookies();
  if (!kullanici || kullanici === "kurucu") kutu.delete(OTURUM_COOKIE);
  else if (/^[0-9a-f-]{36}$/i.test(kullanici)) {
    kutu.set(OTURUM_COOKIE, kullanici, { path: "/", httpOnly: false, sameSite: "lax" });
  } else return Response.json({ hata: "kullanici bir UUID ya da 'kurucu' olmalı" }, { status: 400 });

  redirect(devam);
}
