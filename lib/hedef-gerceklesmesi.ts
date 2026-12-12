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
  /** İmzası dönemde ama imza anındaki temsilcisi doğrulanamadı: hiçbir hedefe yazılmadı. */
  dogrulanamayan: { adet: number; tutar: number };
  /** Dönemde imzalanan dövizli sözleşme adedi: hedefe sayılmadı. */
  dovizli: number;
};

/*
  TEK SAYIM, İKİ ÇAĞIRAN (11.12.2026). Personel Performansı raporu da
  sözleşme adet/tutarını buradan alır; para birimine göre ayırmayı
  çağıran yapar (rapor her para birimini ayrı modelde hesaplıyor,
  hedef yalnızca TL). Eskiden rapor kendi eşlemesini kuruyor ve
  sözleşmeyi talebin BUGÜNKÜ sorumlusuna yazıyordu: Hedefler ile prim
  Aylin'e ₺200.000 derken rapor, imzadan sonra devredilen talebin
  sözleşmesini yeni sorumluya yazabiliyordu.
*/
export function imzaTemsilcisineBagla(
  sozlesmeler: readonly Omit<HedefSozlesmesi, "currency">[],
  donem: Donem,
): { kisi: Map<string, { adet: number; tutar: number }>; dogrulanamayan: { adet: number; tutar: number } } {
  const aralikta = aralikYuklemi(donem);
  const kisi = new Map<string, { adet: number; tutar: number }>();
  const dogrulanamayan = { adet: 0, tutar: 0 };
  for (const c of sozlesmeler) {
    if (!imzaDonemde(c, aralikta)) continue;
    const tutar = Number(c.amount) || 0;
    if (!c.imza_temsilcisi_id) { dogrulanamayan.adet += 1; dogrulanamayan.tutar += tutar; continue; }
    const m = kisi.get(c.imza_temsilcisi_id) ?? { adet: 0, tutar: 0 };
    kisi.set(c.imza_temsilcisi_id, { adet: m.adet + 1, tutar: m.tutar + tutar });
  }
  return { kisi, dogrulanamayan };
}

export function hedefGerceklesmesi(sozlesmeler: readonly HedefSozlesmesi[], donem: Donem): HedefGerceklesmesi {
  const aralikta = aralikYuklemi(donem);
  const dovizli = sozlesmeler.filter((c) => imzaDonemde(c, aralikta) && !esasMi(c.currency)).length;
  return { ...imzaTemsilcisineBagla(sozlesmeler.filter((c) => esasMi(c.currency)), donem), dovizli };
}

/*
  HESAPLAMA KAPSAMI DIŞINDA KALAN SÖZLEŞMELER (12.12.2026, Hedefler).

  Ekran yalnızca "1 doğrulanamayan, 2 dövizli" diye SAYI yazıyordu;
  hangi sözleşmeler olduğunu görmek için Prim Hesaplama'ya gitmek
  gerekiyordu. Liste buradan, sayımla AYNI ölçütten çıkıyor: ayrı bir
  süzgeç yazılsaydı başlıktaki sayı ile listenin satır sayısı bir gün
  ayrışırdı. Dövizli sözleşme hiç temsilciye bakılmadan "dövizli"
  sayılır (hedefGerceklesmesi ile aynı sıra).
*/
export function kapsamDisiSozlesmeler<T extends HedefSozlesmesi>(sozlesmeler: readonly T[], donem: Donem): { dogrulanamayan: T[]; dovizli: T[] } {
  const aralikta = aralikYuklemi(donem);
  const donemde = sozlesmeler.filter((c) => imzaDonemde(c, aralikta));
  return {
    dovizli: donemde.filter((c) => !esasMi(c.currency)),
    dogrulanamayan: donemde.filter((c) => esasMi(c.currency) && !c.imza_temsilcisi_id),
  };
}
