import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { hostFromHeaders, isManagementHost } from "@/lib/site/host-rules";
import { panelTercihleriniOku, panelimBaglami } from "@/lib/panel-tercihleri-sunucu";

/*
  BAŞLANGIÇ SAYFASI (Panelim, 12.12.2026). Girişten, ana ekrana eklenen
  uygulamadan (manifest start_url) ve önizleme oturumundan sonra buraya
  gelinir; kişinin seçtiği sayfaya yönlendirilir. Ana ekran adresi (/panel)
  bilerek değişmedi: logoya ve "Ana ekran"a basan herkes yine ana ekranı
  görür, yalnızca AÇILIŞ kişiseldir.

  Seçim izinli kümeyle yeniden doğrulanır: kişinin rolü ya da kurumun
  paketi kaydettiği günden beri değişmiş olabilir; artık giremediği bir
  modüle göndermek yerine ana ekrana düşülür.
*/
export async function GET() {
  // Kurucu konsolu Panelim kapsamı dışında: açılışı her zaman kendi ana ekranı.
  if (isManagementHost(hostFromHeaders(await headers()))) redirect("/panel");
  const [{ tercihler }, baglam] = await Promise.all([panelTercihleriniOku(), panelimBaglami()]);
  const hedef = baglam.baslangiclar.some((b) => b.kod === tercihler.baslangic) ? tercihler.baslangic : "/panel";
  redirect(hedef);
}
