import { kullaniciKatalogu, siralamaCoz, type TabloAnahtari } from "./tablo-tercihleri";
import { finansSirala, type SiraAnahtarlari } from "./finans/liste-motoru";
import type { BuyukSatis } from "./rapor-satis";
import type { MusteriAlacagi } from "./rapor-tahsilat";
import type { GecikenIs } from "./rapor-operasyon";
import type { BekleyenImza } from "./rapor-teklif";
import type { MusteriSatiri } from "./rapor-crm";

/*
  RAPOR DÖKÜMLERİNİN SIRA ANAHTARLARI TEK YERDE (09.12.2026, kurum
  sahibinin kararı: "kullanıcı sıralamayı değiştirirse Excel ve
  yazdırma ekrandaki sırayı izlesin").

  Eskiden anahtarlar her raporun bileşeninde satır içinde yazılıydı ve
  Excel bilerek VARSAYILAN sırayla iniyordu (dokum_sirala dosyaya
  taşınmıyordu). Kullanıcı ekranda "Müşteri A→Z" dizip dosyayı
  indirdiğinde başka sırayla karşılaşıyordu. Artık ekran (RaporDokumu)
  ve dosya (raporlar/indir) AYNI anahtarlarla AYNI işlevden geçiyor;
  ikinci bir kopya, bir sütun eklendiğinde ekranla dosyanın sessizce
  ayrışmasının en kısa yoluydu.

  KÜME DEĞİŞMİYOR: sıralama yalnızca modelin verdiği sınırlı dökümü
  (ilk 10/20/25) yeniden diziyor; "ilk 20" seçimi raporun ölçütüyle
  yapılmış olarak kalıyor.
*/

/** CRM'in müşteri satırının kimliği `anahtar`; döküm `id` bekliyor. */
export type DegerliMusteri = MusteriSatiri & { id: string };

export const DOKUM_SIRA_ANAHTARLARI = {
  rapor_satis_buyuk: { sozlesme: (x) => x.no, musteri: (x) => x.musteri, imza: (x) => x.gun, tutar: (x) => x.tutar } satisfies SiraAnahtarlari<BuyukSatis>,
  rapor_tahsilat_musteri: { musteri: (x) => x.ad, acik: (x) => x.bakiye, geciken: (x) => x.gecikmis || null, yaklasan: (x) => x.yaklasan || null } satisfies SiraAnahtarlari<MusteriAlacagi>,
  rapor_operasyon_geciken: { is: (g) => g.baslik, sorumlu: (g) => g.sorumlu, bekleyen: (g) => g.bekleyenTaraf, termin: (g) => g.termin, gecikme: (g) => g.gecikmeGun } satisfies SiraAnahtarlari<GecikenIs>,
  rapor_teklif_bekleyen: { sozlesme: (b) => b.no, musteri: (b) => b.musteri, gonderim: (b) => b.gonderimGun, bekleme: (b) => b.beklemeGun, tutar: (b) => b.tutar } satisfies SiraAnahtarlari<BekleyenImza>,
  rapor_crm_degerli: { musteri: (x) => x.ad, adet: (x) => x.sozlesmeAdet, ilk: (x) => x.ilkIs, son: (x) => x.sonIs, toplam: (x) => x.tutar } satisfies SiraAnahtarlari<DegerliMusteri>,
} as const;

export const degerliMusteriler = (satirlar: readonly MusteriSatiri[]): DegerliMusteri[] => satirlar.map((x) => ({ ...x, id: x.anahtar }));

/** Adresteki dokum_sirala/dokum_yon'u tablonun kataloğuna göre çözer (tanımsız sütun → null, varsayılan sıra). */
export const dokumSiralamasi = (tablo: TabloAnahtari, sirala: unknown, yon: unknown) =>
  siralamaCoz(kullaniciKatalogu(tablo, null, () => true), sirala, yon);

/**
 * Dökümü ekrandaki sırayla dizer. Sıralama yoksa raporun verdiği sıra
 * (dizideki konum) korunur; eşitlikte son söz kimlik.
 */
export function dokumSirala<T extends { id: string }>(
  tablo: TabloAnahtari,
  kayitlar: readonly T[],
  anahtarlar: SiraAnahtarlari<T>,
  sirala: unknown,
  yon: unknown,
): T[] {
  const konum = new Map(kayitlar.map((k, i) => [k.id, i]));
  return finansSirala(kayitlar, dokumSiralamasi(tablo, sirala, yon), anahtarlar, (a, b) => (konum.get(a.id) ?? 0) - (konum.get(b.id) ?? 0));
}
