import { Yonlendir } from "../../fn/yonlendir";
import { musteriAdresi } from "../../fn/adresler";

/*
  ESKİ FİNANS MÜŞTERİ SAYFASI (09.12.2026). Müşteri detayı artık Finans →
  Müşteriler'in geniş çekmecesinde: Müşteri bilgileri (iletişim, satış
  temsilcisi, Ara · WhatsApp · E-posta · Mesajlar · Bilgileri düzenle),
  Cari ekstre ve Bağlı kayıtlar. Asıl yönlendirme next.config.ts'te
  (sunucuda, 307); bu sayfa yalnızca yedek. Eskiden burada CRM müşteri
  sayfasının (musteri-detayi.tsx) ikinci adresi vardı ve Finans
  çekmecesindeki "Müşteri sayfası" düğmesi buraya gidiyordu. Panel içi
  redirect() React #310 bıraktığı için yedek istemcide (fn/yonlendir.tsx).
*/
export default async function EskiFinansMusteriAdresi({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pencere?: string }> }) {
  const { id } = await params;
  const { pencere } = await searchParams;
  return <Yonlendir hedef={musteriAdresi(id, pencere === "cari" ? "ekstre" : "bilgiler")} metin="Müşteri kaydı açılıyor…" />;
}
