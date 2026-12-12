import { getPanelContext } from "@/lib/panel-context";
import { panelTercihleriniOku, panelimBaglami } from "@/lib/panel-tercihleri-sunucu";
import { tercihleriCoz } from "@/lib/panel-tercihleri";
import { pushGenelAnahtar, pushYapilandi } from "@/lib/anlik-bildirim-gonder";
import { AnlikBildirimAyari } from "../notifications/anlik-bildirim-ayari";
import { PanelimFormu } from "./panelim-formu";

/*
  AYARLAR → PANELİM (12.12.2026). Kişinin kendi görünüm tercihleri; kurum
  ayarı değil, kimseyi etkilemez ve yetki istemez. Seçenekler kişinin
  izinli kümesinden (panelimBaglami): göremediği modül listede yok.
  Anlık bildirim bölümü mevcut bileşen (cihaz bazlı izin + posta tercihi);
  kendi kaydını kendisi yapıyor, Kaydet düğmesine bağlı değil.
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
      anlikBildirim={<AnlikBildirimAyari genelAnahtar={pushYapilandi() ? pushGenelAnahtar() : null} gorunum="serit" />}
    />
  );
}
