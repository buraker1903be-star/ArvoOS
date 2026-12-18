/*
  PRİM HESAPLAMA · "ONAYLI PRİM" KARTININ ALT YAZISI (12.12.2026).

  Eskiden kart, seçili kapsamda onaylı kayıt olsun olmasın her zaman
  "Hakedişlere aktarıldı" yazıyordu: hiç onay yapılmamış bir dönemde
  "— · Hakedişlere aktarıldı" okunuyordu, yani olmayan bir aktarım
  bildiriliyordu. Yazı artık onaylı satırların hakediş bağından
  (hr_prim_satirlari.hakedis_id) türetiliyor:

  - kapsamda onaylı satır yok            → "Henüz onaylı prim yok"
  - her onaylı anahtar hakedişe bağlı    → "Hakedişlere aktarıldı"
  - bir kısmı bağlı                       → "3/4 kayıt hakedişlere aktarıldı"
  - hiçbiri bağlı değil (ör. yalnızca
    mahsup bekleyen eksi düzeltme)       → "Hakedişe aktarılmadı · mahsup bekliyor"

  Bir anahtarın BÜTÜN onaylı sürümleri hakedişe bağlıysa o anahtar
  aktarılmış sayılır; mahsup bekleyen eksi düzeltmesi olan anahtar sayılmaz.
*/
export type AktarimDurumu = "bos" | "aktarildi" | "kismen" | "aktarilmadi";

export function primAktarimDurumu(
  satirlar: { anahtar: string; onayli: number | null }[],
  onaylilar: { anahtar: string; hakedisId: string | null }[],
): { durum: AktarimDurumu; yazi: string; aktarilan: number; onayli: number } {
  const onayliAnahtarlar = [...new Set(satirlar.filter((s) => s.onayli !== null).map((s) => s.anahtar))];
  if (!onayliAnahtarlar.length) return { durum: "bos", yazi: "Henüz onaylı prim yok", aktarilan: 0, onayli: 0 };
  const bagli = new Map<string, boolean>();
  for (const o of onaylilar) bagli.set(o.anahtar, (bagli.get(o.anahtar) ?? true) && o.hakedisId !== null);
  const aktarilan = onayliAnahtarlar.filter((a) => bagli.get(a) === true).length;
  const n = onayliAnahtarlar.length;
  if (aktarilan === n) return { durum: "aktarildi", yazi: "Hakedişlere aktarıldı", aktarilan, onayli: n };
  if (aktarilan > 0) return { durum: "kismen", yazi: `${aktarilan}/${n} kayıt hakedişlere aktarıldı`, aktarilan, onayli: n };
  return { durum: "aktarilmadi", yazi: "Hakedişe aktarılmadı · mahsup bekliyor", aktarilan, onayli: n };
}
