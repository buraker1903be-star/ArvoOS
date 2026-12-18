import { GonderDugmesi } from "./gonder-dugmesi";
import { VazgecDugmesi } from "./vazgec-dugmesi";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import "./kayit-formu.css";

/*
  ÇEKMECE FORMUNUN SABİT ALT İŞLEM ALANI — ortak (10.12.2026, İK).
  CRM, Operasyon ve Finans çekmecelerindeki kalıbın (finance/fn/form-eylemi)
  modülden bağımsız hâli: `panel-form-actions kayit-formu-eylem` içinde
  Vazgeç (X ile aynı yoldan kapatır, yazılanı silmez) ve birincil gönder
  düğmesi (bekleme etiketi, çift tıklamada ikinci gönderim yok). İK'nın
  personel, departman, hedef ve prim kuralı çekmeceleri bunu kullanıyor;
  eskiden İK formlarında yalnızca düz `panel-primary` düğmesi vardı.
*/
export function CekmeceFormEylemi({ children, bekleyen = "Kaydediliyor…", not }: { children: React.ReactNode; bekleyen?: string; not?: React.ReactNode }) {
  return (
    <div className="wide panel-form-actions kayit-formu-eylem">
      {not ? <p>{not}</p> : null}
      <VazgecDugmesi />
      <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket={bekleyen}>{children}</GonderDugmesi>
    </div>
  );
}
