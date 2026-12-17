/*
  Önizleme: @/lib/supabase/proxy yerine.

  Gerçek ara katman oturumu çerezden çözüyor ve host kurallarını
  uyguluyor; önizlemede oturum yok ve host localhost — o yol her panel
  isteğini /login'e indiriyordu. Burada yalnızca O KISIM atlanıyor.

  ESKİ ADRES YÖNLENDİRMELERİ ÇALIŞIYOR: kural saf bir modülde
  (lib/konsol/eski-adresler) ve ara katmanın işi. Önizlemede
  atlansaydı, düzeltilen yumuşak yönlendirme hatası burada hâlâ
  görünür, yani kabul betiği düzeltmeyi hiç sınayamazdı.
*/
import { NextResponse, type NextRequest } from "next/server";
/* Göreli: `@/lib/...` yazılsaydı alias bunu kendine çevirmezdi ama
   öteki önizleme dosyalarıyla aynı üslup kalsın. */
import { eskiKonsolAdresi } from "../../lib/konsol/eski-adresler";
import { PANEL_YOL_BASLIGI } from "../../lib/panel-kabuk-yonlendirme";
import { eskiPanelAdresi } from "../../lib/panel-eski-adresler";
import { calismaAlaniCerezSecenekleri, ilkZiyaretCereziGerekirMi, ilkZiyaretKurumuOku, WORKSPACE_COOKIE } from "../../lib/calisma-alani-secimi";
/* Takma ad önizlemenin host kuralına çevirir (bağlamla aynı karar). */
import { hostFromHeaders, isManagementHost } from "@/lib/site/host-rules";
import { CIKIS, cerezdenOturum, dbIstemcisi, OTURUM_COOKIE, OTURUM_KIMLIGI_COOKIE } from "./db-istemci";
import { ANON } from "./pglite";
import { oturumKapisiniUygula } from "../../lib/hesap-guvenligi/ara-katman";

export async function updateSession(request: NextRequest) {
  const eski = eskiKonsolAdresi({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
  });
  if (eski) return NextResponse.redirect(new URL(eski, request.url), 308);
  /* Müşteri panelinin eski adresleri — gerçek ara katmanla aynı kural (lib/panel-eski-adresler). */
  const eskiPanel = eskiPanelAdresi({ pathname: request.nextUrl.pathname, search: request.nextUrl.search });
  if (eskiPanel) return NextResponse.redirect(new URL(eskiPanel, request.url), 307);
  /* Bulunulan yol panel yerleşimine — gerçek ara katmanla AYNI başlık
     (lib/supabase/proxy.ts, React #310 düzeltmesi). Burada yazılmasaydı
     önizlemede yerleşim yolu bilmez, kabul betiği düzeltmeyi sınayamazdı. */
  /* İlk ziyaret çerezi — gerçek ara katmanla AYNI kural (lib/supabase/proxy.ts,
     17.12.2026). Yalnızca veritabanı kipinde: sahte istemcide bağlam zaten
     tek okumada. Burada yazılmasaydı önizleme ilk açılışın tekrarlı
     okumalarını hep eski hâliyle gösterir, düzeltme ölçülemezdi. */
  let kurum: string | null = null;
  const oturum = request.cookies.get(OTURUM_COOKIE)?.value?.trim();
  /*
    GİRİŞ VE OTURUM KAPISI (17.12.2026). Gerçek ara katmanla aynı karar:
    çıkış yapılmış tarayıcı korumalı adreste girişe iner; oturumu
    kapatılmış ya da 2FA'nın ikinci adımını bekleyen tarayıcı
    lib/hesap-guvenligi/oturum-kapisi.ts'in kararını alır. Yalnızca
    veritabanı kipinde (sahte istemcide oturum yok).
  */
  if (process.env.ARVOOS_ONIZLEME_DB === "1") {
    const { kullanici, oturum: oturumKimligi } = cerezdenOturum(oturum, request.cookies.get(OTURUM_KIMLIGI_COOKIE)?.value?.trim());
    const yol = request.nextUrl.pathname;
    if (kullanici === ANON) {
      if (yol === "/panel" || yol.startsWith("/panel/") || yol === "/login/iki-adim") {
        return NextResponse.redirect(new URL("/login", request.url), 307);
      }
    } else {
      const kapi = await oturumKapisiniUygula(
        request,
        async () => await (dbIstemcisi(kullanici, oturumKimligi) as unknown as { rpc: (ad: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }> })
          .rpc("hesap_oturum_denetle", { p_tarayici: request.headers.get("user-agent") }),
        (yanit) => {
          yanit.cookies.set(OTURUM_COOKIE, CIKIS, { path: "/", sameSite: "lax" });
          yanit.cookies.set(OTURUM_KIMLIGI_COOKIE, "", { path: "/", maxAge: 0 });
        },
      );
      if (kapi) return kapi;
    }
  }
  if (process.env.ARVOOS_ONIZLEME_DB === "1" && ilkZiyaretCereziGerekirMi({
    yol: request.nextUrl.pathname,
    oturumVar: true,
    cerezVar: Boolean(request.cookies.get(WORKSPACE_COOKIE)?.value),
    yonetimHostu: isManagementHost(hostFromHeaders(request.headers)),
    kurumAlanAdi: false,
  })) {
    const istemci = dbIstemcisi(oturum && /^[0-9a-f-]{36}$/i.test(oturum) ? oturum : undefined, null) as unknown as { rpc: (ad: string) => PromiseLike<{ data: unknown; error: unknown }> };
    kurum = await ilkZiyaretKurumuOku(() => istemci.rpc("get_my_workspaces"));
    if (kurum) request.cookies.set(WORKSPACE_COOKIE, kurum);
  }
  const basliklar = new Headers(request.headers);
  basliklar.set(PANEL_YOL_BASLIGI, request.nextUrl.pathname);
  const yanit = NextResponse.next({ request: { headers: basliklar } });
  if (kurum) yanit.cookies.set(WORKSPACE_COOKIE, kurum, calismaAlaniCerezSecenekleri(false));
  return yanit;
}
