/*
  FİNANS → RAPORLAR: GİDERLER · TCMB KARŞILIĞI (17.12.2026).

  Finansal Performans raporunun gider bölümü ve aynı raporun Excel
  dosyası bu modeli kullanır; satırlar Finans → Giderler listesiyle AYNI
  okumadan (maliyetVerisi) ve AYNI çevrimden (giderKarsiliklari →
  satirKarsiligi) geçer. Böylece bir gider listede, raporda ve dosyada aynı
  TL/USD karşılığıyla görünür.

  Kapsam: gider günü (listedeki Tarih = kur günü) seçili dönemde olan iş
  maliyeti kalemleri ve genel giderler, ödenip ödenmediğinden bağımsız
  (listede de öyle). Kategori süzgeci adresten (gider_kategori).

  Okuma oturum istemcisiyle (RLS); rapor kapısı sayfada ve indirme
  rotasında (rapor.finans + rapor.disa_aktar).
*/
import "server-only";
import { maliyetVerisi } from "./maliyet-verisi";
import { giderKarsiliklari } from "./gider-karsiligi";
import { karsilikToplami, kategoriSecenekleri, kategoriToplamlari, kategoriyeUyar, type KarsilikToplami, type KategoriToplami, type SatirKarsiligi } from "./kur-karsilik";
import type { RaporGirdisi } from "@/app/panel/finance/raporlar/rapor-girdisi";

export type GiderKarsilikSatiri = {
  kaynak: string;
  aciklama: string;
  kategori: string;
  kapsam: "is" | "genel";
  gun: string;
  birim: string;
  tutar: number;
  karsilik: SatirKarsiligi;
};

export type GiderKarsilikModeli = {
  satirlar: GiderKarsilikSatiri[];
  kategoriler: KategoriToplami[];
  toplam: KarsilikToplami;
  /** Süzgeç seçenekleri: dönemdeki bütün giderlerin kategorileri (süzgeçten önce). */
  secenekler: string[];
  kategori: string;
  /** Bazı günlerin TCMB bülteni okunamadı. */
  kurHatasi: boolean;
  /** Kullanılan kur günleri (rapor notu): bülten günü → kaç gider. */
  kurGunleri: { gun: string; adet: number }[];
};

export async function giderKarsilikRaporu(g: Pick<RaporGirdisi, "supabase" | "organizationId" | "donem">, kategoriParam?: string | null): Promise<GiderKarsilikModeli> {
  const v = await maliyetVerisi({ supabase: g.supabase, membership: { organization_id: g.organizationId } });
  const donemde = v.satirlar.filter((s) => s.kurGunu >= g.donem.startKey && s.kurGunu <= g.donem.endKey);
  const secenekler = kategoriSecenekleri(donemde.map((s) => s.kategori));
  const kategori = kategoriParam && secenekler.includes(kategoriParam) ? kategoriParam : "";
  const secili = donemde.filter((s) => kategoriyeUyar(s.kategori, kategori));
  const kur = await giderKarsiliklari(secili);
  const satirlar: GiderKarsilikSatiri[] = secili
    .map((s) => ({ kaynak: s.kaynak, aciklama: s.aciklama, kategori: (s.kategori ?? "").trim() || "Kategorisiz", kapsam: s.kapsam, gun: s.kurGunu, birim: s.paraBirimi || "TRY", tutar: s.toplam, karsilik: kur.karsilik.get(s.kaynak)! }))
    .sort((a, b) => b.gun.localeCompare(a.gun) || a.aciklama.localeCompare(b.aciklama, "tr"));
  const sayac = new Map<string, number>();
  for (const s of satirlar) if (s.karsilik.kurGunu) sayac.set(s.karsilik.kurGunu, (sayac.get(s.karsilik.kurGunu) ?? 0) + 1);
  return {
    satirlar,
    kategoriler: kategoriToplamlari(satirlar),
    toplam: karsilikToplami(satirlar.map((s) => s.karsilik)),
    secenekler, kategori, kurHatasi: kur.hata,
    kurGunleri: [...sayac.entries()].map(([gun, adet]) => ({ gun, adet })).sort((a, b) => b.gun.localeCompare(a.gun)),
  };
}
