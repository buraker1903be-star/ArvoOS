import type { getPanelContext } from "@/lib/panel-context";
import { BOS_TERCIH, tercihTemizle, type Sutun, type TabloAnahtari, type Tercih } from "@/lib/tablo-tercihleri";

type Baglam = Pick<Awaited<ReturnType<typeof getPanelContext>>, "supabase" | "membership" | "userId">;

/*
  Kullanıcının bu tablodaki sütun tercihi (panel_tablo_tercihleri,
  kendi oturumuyla: RLS yalnızca kendi satırını gösteriyor). Katalogla
  kesiştiriliyor: yetkisi olmadığı sütun tercihte yazılı olsa da düşer.

  Okunamazsa liste VARSAYILAN düzenle açılır: bu bir görünüm tercihi,
  hiçbir sayının ya da kaydın doğruluğu ona bağlı değil — sayfayı
  düşürmek, kullanıcıyı listeye hiç ulaştırmamak olur.
*/
export async function tabloTercihiOku(baglam: Baglam, tablo: TabloAnahtari, katalog: readonly Sutun[]): Promise<Tercih> {
  const { data, error } = await baglam.supabase
    .from("panel_tablo_tercihleri")
    .select("gizli,acik,sira,genislik")
    .eq("organization_id", baglam.membership.organization_id)
    .eq("user_id", baglam.userId)
    .eq("tablo", tablo)
    .maybeSingle();
  // hata-tamam: görünüm tercihi; okunamazsa varsayılan düzen (yukarıdaki gerekçe), hata günlüğe yazılıyor.
  if (error) {
    console.error("[tablo-tercihi] okunamadı", tablo, error.message);
    return BOS_TERCIH;
  }
  return data ? tercihTemizle(data, katalog) : BOS_TERCIH;
}
