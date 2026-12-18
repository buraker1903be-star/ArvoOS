import { getPanelContext } from "@/lib/panel-context";
import { panelTercihleriniOku, panelimBaglami } from "@/lib/panel-tercihleri-sunucu";
import { tercihleriCoz } from "@/lib/panel-tercihleri";
import { PanelimFormu } from "./panelim-formu";

/*
  AYARLAR → PANELİM (12.12.2026). Kişinin kendi görünüm tercihleri; kurum
  ayarı değil, kimseyi etkilemez ve yetki istemez. Seçenekler kişinin
  izinli kümesinden (panelimBaglami): göremediği modül listede yok.
  17.12.2026: Tercihler'in "Panel düzeni" alt bölümü; anlık bildirim
  kartı, tema ve tablo yoğunluğu Tercihler'e taşındı.
*/
export async function Panelim() {
  const [{ organization }, { tercihler, kayitli, okunamadi }, baglam] = await Promise.all([getPanelContext(), panelTercihleriniOku(), panelimBaglami()]);
  // Kayıtlı tercih izinli kümeyle yeniden süzülür: rol değiştiyse eski bir modül formda görünmesin.
  const temiz = tercihleriCoz(tercihler, { uygulamalar: baglam.moduller.map((m) => m.kod), baslangiclar: baglam.baslangiclar.map((b) => b.kod) });
  return (
    <PanelimFormu
      baslangicTercihleri={temiz}
      kayitli={kayitli}
      okunamadi={okunamadi}
      moduller={baglam.moduller}
      baslangiclar={baglam.baslangiclar}
      kurumRengi={organization.brand_color ?? null}
      kurumAdi={organization.name}
    />
  );
}
