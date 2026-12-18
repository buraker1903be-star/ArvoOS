import type { ReactNode } from "react";
import { Girdi, Secim, MetinAlani, TarihAlani } from "../../components/ui";
import { FormEylemi } from "./form-eylemi";
import type { AlacakSatiri } from "@/lib/finans/veri";
import { ODEME_YONTEMLERI, ODEME_YONTEMI_ADI } from "@/lib/finans/odeme-yontemi";
import { IstekAnahtari, gunYaz, tl } from "./ortak";
import { tahsilatKaydet } from "./actions";
import "./fn-tahsilat.css";

/* Finans formları: aynı form birden çok çekmecede (alacak detayı, yeni tahsilat, müşteri ekstresi) kullanılır. */

/*
  TAHSİLAT FORMU — ORTAK YERLEŞİM (09.12.2026). Tahsilatlar'ın üst
  düğmesinden / satır menüsünden açılan "Tahsilat kaydet" ile Alacak
  detayının içindeki tahsilat görünümü AYNI formu ve AYNI yerleşimi
  kullanır: en üstte seçili müşteri kartı (`musteri`, tam genişlik),
  Alacak kalemi tam genişlik, Tutar | Tarih yan yana, Ödeme yöntemi
  sonraki satırda, Açıklama tam genişlik; alt çubukta Vazgeç ve
  Tahsilatı kaydet çekmecenin dibinde (fn-tahsilat.css). Eskiden üst
  düğmenin çekmecesi 520 px'te her alanı alt alta diziyordu, alt çubuk
  formun ortasında kalıyordu; alacak detayındaki form iki sütundu.
*/

/** Tahsilat formu: kalem seçilirse tahsilat o kaleme gider; seçilmezse vade sırasıyla dağıtılır. Kısmi tutar serbest. */
export function TahsilatFormu({ partyId, kalemler, bugun, vazgec = false, vazgecAdresi, secili, musteri }: { partyId: string; kalemler: AlacakSatiri[]; bugun: string; vazgec?: boolean; vazgecAdresi?: string; secili?: string | null; musteri?: ReactNode }) {
  const tryKalemler = kalemler.filter((a) => a.paraBirimi === "TRY");
  /* Yalnızca döviz kalemi olan müşteride form AÇILMAZ (09.12.2026): tahsilat
     TRY olarak yazılıyor ve "Otomatik" yalnızca TRY kalemlere dağıtıyor.
     Eskiden form açılıyor, gönderince "açık bakiyeyi aşamaz" diyordu —
     kullanıcı sorunun tutarda olduğunu sanıyordu. Ek hizmetteki
     "Sözleşme TRY dışında" notuyla aynı dil. */
  if (kalemler.length > 0 && tryKalemler.length === 0) {
    return (
      <div className="fn-tf-govde">
        {musteri ? <div className="fn-tf-genis">{musteri}</div> : null}
        <p className="fn-not fn-tf-genis" data-doviz="">Açık kalemler TRY dışında ({[...new Set(kalemler.map((a) => a.paraBirimi))].join(", ")}); döviz tahsilatı bu ekrandan kaydedilmiyor.</p>
      </div>
    );
  }
  return (
    <form action={tahsilatKaydet} className="panel-form kayit-formu fn-tf">
      <IstekAnahtari />
      <input type="hidden" name="party_id" value={partyId} />
      <div className="fn-tf-govde">
        {musteri ? <div className="fn-tf-genis">{musteri}</div> : null}
        {/* Hazır kalem: çağıran seçtiyse o (listeden/satır menüsünden açılan taksit), yoksa ilk açık kalem. */}
        <Secim etiket="Alacak kalemi" name="kalem" defaultValue={(secili && tryKalemler.some((a) => a.id === secili) ? secili : tryKalemler[0]?.id) ?? ""}>
          <option value="">Otomatik — en eski vadeden başlayarak</option>
          {tryKalemler.map((a) => <option key={a.id} value={a.id}>{a.aciklama} · vade {gunYaz(a.vade)} · kalan {tl(a.kalan)}</option>)}
        </Secim>
        <Girdi etiket="Tutar (₺)" name="tutar" required inputMode="decimal" autoComplete="off" placeholder="0,00" aciklama="Kısmi tahsilat girilebilir; kalanı aşamaz." />
        <TarihAlani etiket="Tarih" name="tarih" required defaultValue={bugun} max={bugun} />
        <Secim etiket="Ödeme yöntemi" name="odeme_yontemi" required defaultValue="havale_eft">
          {ODEME_YONTEMLERI.map((y) => <option key={y} value={y}>{ODEME_YONTEMI_ADI[y]}</option>)}
        </Secim>
        <MetinAlani etiket="Açıklama" name="aciklama" rows={2} maxLength={500} />
      </div>
      <FormEylemi vazgec={vazgec} vazgecAdresi={vazgecAdresi}>Tahsilatı kaydet</FormEylemi>
    </form>
  );
}
