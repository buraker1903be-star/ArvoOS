import { redirect } from "next/navigation";
import { adimSablonlariAdresi } from "@/lib/adim-sablonlari-adresi";

/* Adım şablonları Ayarlar → Operasyon → Adım şablonları altına taşındı.
   Eski adres (yer imleri, kılavuzdaki eski bağlantılar) oraya yönleniyor;
   ?tur= seçimi korunuyor. */
export default async function EskiAdimSablonuAdresi({ searchParams }: { searchParams: Promise<{ tur?: string }> }) {
  const { tur } = await searchParams;
  redirect(adimSablonlariAdresi(tur));
}
