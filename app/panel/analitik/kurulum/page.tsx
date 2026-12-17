import { redirect } from "next/navigation";

/*
  Eskiden Analitik → Kurulum ekranıydı; 17.12.2026'da Ayarlar → Analitik
  Kurulumu'na taşındı. Asıl yönlendirme next.config.ts'te (render'dan önce
  gerçek 307, #310 dersi); bu sayfa yedek. Yetkisiz kişi hedefte
  durdurulur (settings/analitik-kurulumu/layout.tsx).
*/
export default function EskiAnalitikKurulum(): never {
  redirect("/panel/settings/analitik-kurulumu");
}
