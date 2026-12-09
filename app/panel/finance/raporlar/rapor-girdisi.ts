import type { getPanelContext } from "@/lib/panel-context";
import type { Donem } from "@/lib/rapor-donemi";

/*
  BİR RAPORUN İHTİYACI (2026-10-24).

  Sekiz raporun gövdesi aynı üç şeyi alıyor: okuma istemcisi, kurum
  kimliği ve dönem. Yetki ve modül kapısı rapor gövdesinde DEĞİL,
  pencereyi açan sayfada: kapıyı her gövdeye bırakmak, birinde
  unutulduğunda sessizce açık bir rapor bırakırdı.

  Oturum istemcisi RLS'li (`createClient`), `service_role` DEĞİL:
  rapor ne okuyabiliyorsa kullanıcının kendi yetkisiyle okuyor.
*/
export type RaporGirdisi = {
  supabase: Awaited<ReturnType<typeof getPanelContext>>["supabase"];
  organizationId: string;
  donem: Donem;
  /*
    Raporun kendi seçenekleri (08.12.2026, Finansal Performans
    Aylık/Yıllık). Adresten gelir; ekran, Excel ve yazdırma aynı değeri
    okur. Diğer raporlar kullanmaz.
  */
  gorunum?: "aylik" | "yillik";
  /** Rapor içi bağlantıların dönemi taşıması için adresteki değişkenler. */
  params?: Record<string, string | undefined>;
  /*
    Kayıt dökümlerinin sütun tercihi (09.12.2026, rapor-dokumu.tsx):
    kullanıcının kendi tercih satırı kendi oturumuyla okunuyor. Verilmezse
    döküm varsayılan düzende çizilir (Excel ve testler).
  */
  tercihBaglami?: Pick<Awaited<ReturnType<typeof getPanelContext>>, "supabase" | "membership" | "userId">;
};
