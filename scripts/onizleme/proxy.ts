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
  const basliklar = new Headers(request.headers);
  basliklar.set(PANEL_YOL_BASLIGI, request.nextUrl.pathname);
  return NextResponse.next({ request: { headers: basliklar } });
}
