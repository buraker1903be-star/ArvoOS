import { GonderDugmesi } from "../../components/gonder-dugmesi";
import { VazgecDugmesi } from "../../components/vazgec-dugmesi";
import Link from "next/link";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import "../../components/kayit-formu.css";

/*
  ÇEKMECE FORMUNUN ALT İŞLEM ALANI (09.12.2026). CRM ve Operasyon'daki
  kalıp aynen (iş detayı termin çekmecesi, iş düzenle, operasyona aktar):
  `panel-form-actions kayit-formu-eylem` içinde Vazgeç (ortak
  VazgecDugmesi: X ile aynı yoldan kapatır, yazılanı silmez) ve birincil
  gönder düğmesi (GonderDugmesi + os5 birincil sınıfı: bekleme etiketi,
  çift tıklamada ikinci gönderim yok).

  Eskiden Finans formlarında yalnızca `panel-primary` gönder düğmesi
  vardı, Vazgeç yoktu; çekmece yalnızca X ile kapanıyordu.

  `vazgec={false}`: form bir DETAY çekmecesinin içindeki bölümse
  (alacak detayında "Tahsilat kaydet", maliyet detayında "Ödeme kaydet")
  Vazgeç bütün detayı kapatırdı; orada yalnızca gönder düğmesi.

  `vazgecAdresi` (09.12.2026, alacak detayı): form detay çekmecesinin
  İÇİNDE bir görünümse Vazgeç çekmeceyi kapatmaz, önceki görünüme döner
  (aynı sayfa, kaydırmasız: arkadaki liste yerinde kalır).
*/
/* `tehlike` (18.12.2026): silme / iptal onayının gönder düğmesi kırmızı. */
export function FormEylemi({ children, vazgec = true, vazgecAdresi, bekleyen = "Kaydediliyor…", tehlike = false }: { children: React.ReactNode; vazgec?: boolean; vazgecAdresi?: string; bekleyen?: string; tehlike?: boolean }) {
  return (
    <div className="wide panel-form-actions kayit-formu-eylem fn-form-eylemi">
      {vazgecAdresi ? <Link className={dugmeSinifi({ tur: "ikincil" })} href={vazgecAdresi} scroll={false} replace>Vazgeç</Link> : vazgec ? <VazgecDugmesi /> : null}
      <GonderDugmesi className={dugmeSinifi(tehlike ? { tur: "tehlike" } : {})} bekleyenEtiket={bekleyen}>{children}</GonderDugmesi>
    </div>
  );
}
