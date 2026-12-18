/*
  GİDERLERİN TCMB KARŞILIKLARI — SUNUCU PARÇASI (17.12.2026).

  Giderler listesi (alt toplam dahil), Finans → Raporlar'daki gider bölümü
  ve raporun Excel dosyası bu işlevi çağırır; hesap saf modülde
  (kur-karsilik.ts). Kur bültenleri gün başına bir kez okunur (bellek →
  tcmb_kur_gunleri → TCMB).

  Yetkiyi ÇAĞIRAN doğrular (Giderler: finance.maliyet.yonet; rapor:
  rapor.finans + dışa aktarım yetkisi): buraya gelen satırlar zaten
  kullanıcının okuyabildiği giderler.
*/
import "server-only";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { gunlerinBultenleri } from "./tcmb-kur-oku";
import { satirKarsiligi, type SatirKarsiligi } from "./kur-karsilik";

export type GiderKarsiliklari = {
  /** kaynak ("kalem:<id>" | "gider:<id>") → karşılık */
  karsilik: Map<string, SatirKarsiligi>;
  /** Bazı günlerin bülteni okunamadı (o kayıtlar "Kur bulunamadı"). */
  hata: boolean;
  /** Bugünün bülteni yerine son doğrulanan kur kullanıldı. */
  yedek: boolean;
  bugun: string;
};

export async function giderKarsiliklari(satirlar: readonly { kaynak: string; kurGunu: string; paraBirimi: string; toplam: number }[]): Promise<GiderKarsiliklari> {
  const bugun = todayInIstanbul();
  /* İleri tarihli giderler bugünün eşlemesine bakar (gunIcinArsiv ileri günü bugüne çeker). */
  const gunler = [...new Set(satirlar.map((s) => (s.kurGunu > bugun ? bugun : s.kurGunu)))];
  const { eslesme, hata, yedek } = gunler.length ? await gunlerinBultenleri(gunler, bugun) : { eslesme: {}, hata: false, yedek: false };
  const son = eslesme[bugun] ?? null;
  const karsilik = new Map(satirlar.map((s) => [s.kaynak, satirKarsiligi({ gun: s.kurGunu, birim: s.paraBirimi, tutar: s.toplam }, eslesme, bugun, son)]));
  return { karsilik, hata, yedek, bugun };
}
