/*
  DENEME KRİTER SETİ (14.12.2026). Resmî set, başvurusu yapılan DÖNEMİN
  ÜAK tablosundan hazırlanmalı. Başka bir dönemin tablosundan hazırlanan
  set (ör. Mart 2027 dönemi için Ekim 2026 tablosu: Mart 2027 tablosu
  henüz yayımlanmadı) yalnızca deneme/test verisidir:
    - ekranda açıkça "Deneme" yazar,
    - onaylanamaz ve gerçek adayın puanında kullanılamaz.
  Eskiden böyle bir set "Taslak · Uzman onayı bekliyor" görünüyor ve
  dönem belgesi alanına eski dönemin adresi yazılınca onaylanıp gerçek
  adayı puanlayabiliyordu (önizlemede Ekim 2026 belgesiyle Mart 2027
  seti böyle onaylandı). Veritabanı aynı kuralı uygular
  (private.arvo_docentlik_deneme_seti_mi).

  Saf modül; testi tests/unit/docentlik-deneme-seti.test.ts.
*/
import { donemAdi } from "./beyan";

type SetBilgisi = { tur: string; donem: string; kurallar: unknown };

/** Setin hazırlandığı tablonun dönemi (kurallar.belge.hazirlanan_donem); yazılmamışsa null. */
export function tabloDonemi(kurallar: unknown): string | null {
  const belge = (kurallar as { belge?: { hazirlanan_donem?: unknown } } | null)?.belge;
  const d = belge?.hazirlanan_donem;
  return typeof d === "string" && /^\d{4}-(03|10)$/.test(d) ? d : null;
}

/** Resmî set başka bir dönemin tablosundan hazırlandıysa Deneme'dir. Demo set ayrı bir tür, burada sayılmaz. */
export function denemeSetiMi(s: SetBilgisi): boolean {
  const t = tabloDonemi(s.kurallar);
  return s.tur === "resmi" && t !== null && t !== s.donem;
}

/** Ekrandaki açıklama: "Ekim 2026 belgesiyle hazırlandı; Mart 2027 adaylarının gerçek puanında kullanılmaz." */
export function denemeSetiAciklamasi(s: SetBilgisi): string | null {
  if (!denemeSetiMi(s)) return null;
  return `${donemAdi(tabloDonemi(s.kurallar))} belgesiyle hazırlandı; ${donemAdi(s.donem)} adaylarının gerçek puanında kullanılmaz ve onaylanamaz.`;
}
