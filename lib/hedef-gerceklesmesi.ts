import { aralikYuklemi, type Donem } from "@/lib/rapor-donemi";
import { imzaDonemde } from "@/lib/imza-olcutu";
import { esasMi } from "@/lib/rapor-para-birimi";

/*
  HEDEF GERÇEKLEŞMESİ — İMZA ANINDAKİ TEMSİLCİ (11.12.2026).

  Hedefler ekranı ve personel profilinin hedef özeti, satış hedef primiyle
  (lib/prim-motoru → satis_hedef) AYNI kuralı kullanır:
    - sözleşme imzalı/tamamlanmış ve İMZA TARİHİ dönemde (lib/imza-olcutu),
    - satış, imza anındaki temsilciye (crm_contracts.imza_temsilcisi_id)
      yazılır — talebin BUGÜNKÜ sorumlusuna değil,
    - hedef TL tutardır; dövizli sözleşme hedefe sayılmaz.

  Eskiden iki ekran da sözleşmeyi talebin şu anki sorumlusuna bağlıyordu
  (lib/rapor-personel → sozlesmeleriBagla). Talep imzadan sonra başka
  birine devredildiğinde satış yeni sorumluya geçiyordu: demo kurumda
  Hedefler Aylın için ₺80.000 / ₺150.000 (%53,3) derken prim önizlemesi
  aynı ay için "hedef aşıldı" diyordu. Temsilcisi kayıtlı olmayan
  sözleşme prim motorunda "doğrulanamadı" sayılıyor; burada da kimseye
  yazılmaz, ayrıca sayılır ki ekran sessizce eksik göstermesin.
*/

export type HedefSozlesmesi = {
  status: string;
  signed_at: string | null;
  amount: number | string;
  currency?: string | null;
  imza_temsilcisi_id: string | null;
};

export type HedefGerceklesmesi = {
  /** Personel kimliği → imzalı TL sözleşme adedi ve tutarı (kuruş). */
  kisi: Map<string, { adet: number; tutar: number }>;
  /** İmzası dönemde ama temsilcisi kayıtlı değil: hiçbir hedefe yazılmadı. */
  dogrulanamayan: { adet: number; tutar: number };
  /** Dönemde imzalanan dövizli sözleşme adedi: hedefe sayılmadı. */
  dovizli: number;
};

export function hedefGerceklesmesi(sozlesmeler: readonly HedefSozlesmesi[], donem: Donem): HedefGerceklesmesi {
  const aralikta = aralikYuklemi(donem);
  const kisi = new Map<string, { adet: number; tutar: number }>();
  const dogrulanamayan = { adet: 0, tutar: 0 };
  let dovizli = 0;
  for (const c of sozlesmeler) {
    if (!imzaDonemde(c, aralikta)) continue;
    if (!esasMi(c.currency)) { dovizli += 1; continue; }
    const tutar = Number(c.amount) || 0;
    if (!c.imza_temsilcisi_id) { dogrulanamayan.adet += 1; dogrulanamayan.tutar += tutar; continue; }
    const m = kisi.get(c.imza_temsilcisi_id) ?? { adet: 0, tutar: 0 };
    kisi.set(c.imza_temsilcisi_id, { adet: m.adet + 1, tutar: m.tutar + tutar });
  }
  return { kisi, dogrulanamayan, dovizli };
}
