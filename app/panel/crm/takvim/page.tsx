import { redirect } from "next/navigation";

/*
  ESKİ CRM TAKVİMİ ADRESİ (02.12.2026, onaylı CRM tasarımı). Takvim CRM
  navigasyonundan ve Ctrl+K'dan çıktı: takip kaydın üstünde (detayda
  "Hatırlatıcı ekle", listelerde "Sonraki takip", Genel Bakış'ta "Bugün ve
  geciken takipler"). Yer imine kaydedilmiş ya da eski bildirimlerdeki
  bağlantı boş bir sayfaya değil, takiplerin bulunduğu yere götürsün.

  Veri SİLİNMEDİ: crm_appointments satırları duruyor; kayda bağlı
  olmayan eski randevular Genel Bakış'ın takip tablosunda "Randevu"
  rozetiyle görünüyor, Ertele / Tamamla orada. "Yeni randevu" formu ve
  onun sunucu işlemleri (takvim/actions.ts, appointment-form.tsx)
  kaldırıldı — yeni takip kayıttan "Hatırlatıcı ekle" ile açılıyor.
  Operasyonun kendi takvimi (/panel/operations/takvim) ayrı ve duruyor.
*/
export default function EskiCrmTakvimi() {
  redirect("/panel/crm/genel-bakis");
}
