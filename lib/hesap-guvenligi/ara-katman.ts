import { NextResponse, type NextRequest } from "next/server";
import { oturumKapisi, oturumSorulurMu, type OturumDurumu } from "./oturum-kapisi";

/*
  Oturum kapısını ara katmanda uygular (17.12.2026). Gerçek ara katman
  (lib/supabase/proxy.ts) ve önizlemeninki (scripts/onizleme/proxy.ts)
  bunu çağırır; karar saf modülde (oturum-kapisi.ts), burada yalnızca
  yanıt kuruluyor.

  `sor` veritabanına hesap_oturum_denetle'yi sorar. Okunamazsa (migration
  canlıya henüz uygulanmamış: işlev yok; ya da ağ) istek GEÇER ve hata
  günlüğe yazılır: panel yine çalışsın. Bu bilinçli: aynı kural veri
  katmanında kısıtlayıcı RLS'te de var, kapı tek savunma değil.

  `cikis`: kapatılan oturumun çerezlerini yanıtta temizler (Supabase:
  "sb-" çerezleri silinir; önizleme kendi oturum çerezini "çıkış"a çevirir).
*/
export async function oturumKapisiniUygula(
  request: NextRequest,
  sor: () => Promise<{ data: unknown; error: { message?: string; code?: string } | null }>,
  cikis: (yanit: NextResponse) => void,
): Promise<NextResponse | null> {
  const istek = {
    yol: request.nextUrl.pathname,
    sorgu: request.nextUrl.search,
    sunucuIslemi: request.method === "POST" && request.headers.has("next-action"),
  };
  if (!oturumSorulurMu(istek)) return null;
  let durum: OturumDurumu = "tamam";
  try {
    const { data, error } = await sor();
    if (error) {
      console.error("[oturum-kapisi] durum okunamadı", error.code ?? "", (error.message ?? "").slice(0, 160));
      return null;
    }
    if (data === "tamam" || data === "iki_adim" || data === "kapali" || data === "oturumsuz") durum = data;
  } catch (hata) {
    console.error("[oturum-kapisi] durum okunamadı", hata instanceof Error ? hata.message.slice(0, 160) : "");
    return null;
  }
  const karar = oturumKapisi(istek, durum);
  if (karar.tur === "gec") return null;
  const yanit = karar.tur === "reddet"
    ? NextResponse.json(karar.govde, { status: karar.durum })
    : NextResponse.redirect(new URL(karar.adres, request.url), 307);
  if (karar.tur === "reddet" ? karar.govde.hata === "oturum_kapatildi" : karar.cikis) {
    cikis(yanit);
  }
  return yanit;
}

/** Gerçek ara katman: Supabase oturum çerezleri (sb-…) silinir. */
export const supabaseCerezleriniSil = (request: NextRequest) => (yanit: NextResponse) => {
  for (const c of request.cookies.getAll()) {
    if (c.name.startsWith("sb-")) yanit.cookies.set(c.name, "", { path: "/", maxAge: 0 });
  }
};
