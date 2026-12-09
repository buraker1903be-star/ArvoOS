import { Girdi, Secim, MetinAlani, TarihAlani } from "../../components/ui";
import { FormEylemi } from "./form-eylemi";
import type { AlacakSatiri } from "@/lib/finans/veri";
import { ODEME_YONTEMLERI, ODEME_YONTEMI_ADI } from "@/lib/finans/odeme-yontemi";
import { IstekAnahtari, gunYaz, tl } from "./ortak";
import { tahsilatKaydet } from "./actions";

/* Finans formları: aynı form birden çok çekmecede (alacak detayı, yeni tahsilat, müşteri ekstresi) kullanılır. */

/** Tahsilat formu: kalem seçilirse tahsilat o kaleme gider; seçilmezse vade sırasıyla dağıtılır. Kısmi tutar serbest. */
export function TahsilatFormu({ partyId, kalemler, bugun, vazgec = false }: { partyId: string; kalemler: AlacakSatiri[]; bugun: string; vazgec?: boolean }) {
  const tryKalemler = kalemler.filter((a) => a.paraBirimi === "TRY");
  return (
    <form action={tahsilatKaydet} className="panel-form kayit-formu">
      <IstekAnahtari />
      <input type="hidden" name="party_id" value={partyId} />
      <Secim etiket="Alacak kalemi" name="kalem" defaultValue={tryKalemler[0]?.id ?? ""}>
        <option value="">Otomatik — en eski vadeden başlayarak</option>
        {tryKalemler.map((a) => <option key={a.id} value={a.id}>{a.aciklama} · vade {gunYaz(a.vade)} · kalan {tl(a.kalan)}</option>)}
      </Secim>
      <Girdi etiket="Tutar (₺)" name="tutar" required inputMode="decimal" autoComplete="off" placeholder="0,00" aciklama="Kısmi tahsilat girilebilir; kalanı aşamaz." />
      <TarihAlani etiket="Tarih" name="tarih" required defaultValue={bugun} max={bugun} />
      <Secim etiket="Ödeme yöntemi" name="odeme_yontemi" required defaultValue="havale_eft">
        {ODEME_YONTEMLERI.map((y) => <option key={y} value={y}>{ODEME_YONTEMI_ADI[y]}</option>)}
      </Secim>
      <MetinAlani etiket="Açıklama" name="aciklama" rows={2} maxLength={500} />
      <FormEylemi vazgec={vazgec}>Tahsilatı kaydet</FormEylemi>
    </form>
  );
}

