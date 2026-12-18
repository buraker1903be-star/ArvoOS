import { aralikYuklemi, type Donem } from "@/lib/rapor-donemi";
import { ESAS_PARA_BIRIMI, paraBirimi } from "@/lib/rapor-para-birimi";
import type { Hucre } from "@/lib/xlsx";

/*
  İMZA ÖLÇÜTÜ — RAPORLARIN ORTAK KURALI (10.12.2026, son kabul).

  Bir sözleşme imza tarihine göre dönemlenen toplamlara YALNIZCA dolu
  `signed_at` ile girer. Eskiden imza tarihi boşsa `created_at` kullanılıyordu
  (RPR-00/01/02/05/07): durumu imzalı ama imza anı kayıtlı olmayan sözleşme
  (eski veri, içe aktarım, service_role; 18.09.2026'dan beri imzalı durumu
  yalnız imza işlevleri yazabiliyor) oluşturulduğu aya satış diye yazılıyordu.
  O ay imzalandığı kanıtlanamaz.

  Bu kayıtlar artık hiçbir döneme yazılmıyor; "İmza tarihi eksik" başlığıyla
  adet ve para birimine göre tutar olarak ayrıca gösteriliyor. Ayrı listenin
  kapsamı OLUŞTURMA tarihi seçili dönemde olanlar: böylece "eski toplam = yeni
  toplam + imza tarihi eksik" mutabakatı her dönem için kurulabiliyor
  (demo kurumda Kasım 2026: ₺12.000 + 2.400 USD).
*/

export const IMZALI_DURUMLAR: readonly string[] = ["signed", "completed"];

export type ImzaKaydi = { status: string; signed_at: string | null };
export type ImzaEksikKaydi = ImzaKaydi & { created_at: string; amount: number | string; currency?: string | null };

export const imzali = (status: string) => IMZALI_DURUMLAR.includes(status);

/** İmzalı ve İMZA TARİHİ seçili dönemde mi. İmza tarihi boşsa hiçbir dönemde değil. */
export const imzaDonemde = (c: ImzaKaydi, aralikta: (deger: string | null) => boolean) =>
  imzali(c.status) && Boolean(c.signed_at) && aralikta(c.signed_at);

export type ImzaEksikSatiri = { paraBirimi: string; adet: number; tutar: number };
export type ImzaEksik = { adet: number; satirlar: ImzaEksikSatiri[] };

/** İmzalı, imza tarihi boş, oluşturma tarihi dönemde olan sözleşmeler — para birimine göre (TRY önce). */
export function imzaTarihiEksik(sozlesmeler: readonly ImzaEksikKaydi[], donem: Donem): ImzaEksik {
  const aralikta = aralikYuklemi(donem);
  const harita = new Map<string, ImzaEksikSatiri>();
  for (const c of sozlesmeler) {
    if (!imzali(c.status) || c.signed_at || !aralikta(c.created_at)) continue;
    const pb = paraBirimi(c.currency);
    const satir = harita.get(pb) ?? { paraBirimi: pb, adet: 0, tutar: 0 };
    satir.adet += 1;
    satir.tutar += Number(c.amount);
    harita.set(pb, satir);
  }
  const satirlar = [...harita.values()].sort((a, b) =>
    (a.paraBirimi === ESAS_PARA_BIRIMI ? -1 : b.paraBirimi === ESAS_PARA_BIRIMI ? 1 : a.paraBirimi.localeCompare(b.paraBirimi)));
  return { adet: satirlar.reduce((t, s) => t + s.adet, 0), satirlar };
}

/** Excel Özet satırları: adet + her para birimi için tutar. Kayıt yoksa "0" satırı (kuralın varlığı görünsün). */
export function imzaEksikSatirlari(e: ImzaEksik | undefined): Hucre[][] {
  const eksik = e ?? { adet: 0, satirlar: [] };
  return [
    ["İmza tarihi eksik — adet (imza tarihli toplamlara girmedi; oluşturma tarihi dönemde)", { deger: eksik.adet, bicim: "sayi" }],
    ...eksik.satirlar.map((s): Hucre[] => [`İmza tarihi eksik — tutar (${s.paraBirimi})`,
      s.paraBirimi === ESAS_PARA_BIRIMI ? { deger: s.tutar / 100, bicim: "para" } : { deger: s.tutar / 100, bicim: "sayi" }]),
  ];
}
