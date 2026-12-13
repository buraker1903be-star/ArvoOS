/*
  Doçentlik formunun durumu (13.12.2026). Liste, sonuç ekranı ve aday
  kapısı aynı kuralı kullanır: teslim edilen form teslimdir (süresi sonra
  dolsa da), sonra iptal, sonra süre. Veritabanındaki
  arvo_docentlik_aday_formu ile aynı sıra.

  Saf modül: tests/unit/docentlik-puan.test.ts.
*/
export type FormDurumu = "acik" | "teslim" | "iptal" | "suresi_doldu";

export function formDurumu(f: { teslim_at: string | null; iptal_at: string | null; son_gecerlilik: string }, simdi: number): FormDurumu {
  if (f.teslim_at) return "teslim";
  if (f.iptal_at) return "iptal";
  return Date.parse(f.son_gecerlilik) <= simdi ? "suresi_doldu" : "acik";
}

export const FORM_DURUMU_ADLARI: Record<FormDurumu, string> = {
  acik: "Adayda",
  teslim: "Teslim edildi",
  iptal: "İptal edildi",
  suresi_doldu: "Süresi doldu",
};

export const FORM_DURUMU_TONLARI: Record<FormDurumu, "info" | "success" | "neutral" | "warning"> = {
  acik: "info",
  teslim: "success",
  iptal: "neutral",
  suresi_doldu: "warning",
};

/** Liste sekmeleri: açık bağlantılar, teslimler, kapananlar (iptal + süresi dolan). */
export const FORM_SEKMELERI = [
  { kod: "tumu", ad: "Tümü" },
  { kod: "acik", ad: "Adayda" },
  { kod: "teslim", ad: "Teslim edildi" },
  { kod: "kapali", ad: "Kapandı" },
] as const;
export type FormSekmesi = (typeof FORM_SEKMELERI)[number]["kod"];
export const formSekmesi = (ham: string | undefined): FormSekmesi => (FORM_SEKMELERI.find((s) => s.kod === ham)?.kod ?? "tumu");
