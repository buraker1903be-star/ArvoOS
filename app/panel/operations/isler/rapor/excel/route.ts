import { unstable_rethrow } from "next/navigation";
import { raporDosyaAdi, raporSayfasi } from "@/lib/is-raporu";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { xlsxBasliklari, xlsxUret } from "@/lib/xlsx";
import { RaporHatasi, excelSatirlari } from "../veri";

/*
  İŞ RAPORU EXCEL'İ (17.12.2026). POST: { satirlar: [{ id, not }] }.
  Her iş kimliği sunucuda kurum + RLS ile doğrulanır, müşteri adı ve
  güncel adım sunucuda okunur (istemcinin yazdığı ad dosyaya girmez);
  istemciden yalnızca seçim ve notlar gelir. Notlar kaydedilmez.
  GET değil: notlar adrese (tarayıcı geçmişi, vekil günlükleri) yazılmasın.
*/
export const dynamic = "force-dynamic";

const hata = (metin: string, durum: number) => new Response(metin, { status: durum, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

export async function POST(istek: Request) {
  let ham: unknown;
  try {
    ham = await istek.json();
  } catch {
    return hata("Rapor isteği okunamadı.", 400);
  }
  try {
    const { satirlar, hazirlayan } = await excelSatirlari(ham);
    const dosya = xlsxUret([raporSayfasi(satirlar)]);
    return new Response(new Uint8Array(dosya), { headers: { ...xlsxBasliklari(raporDosyaAdi(hazirlayan, todayInIstanbul())), "cache-control": "no-store" } });
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof RaporHatasi) return hata(e.message, 422);
    console.error("[is-raporu] Excel üretilemedi", e);
    return hata("Rapor Excel'i hazırlanamadı. Lütfen tekrar deneyin; sürmezse destekle iletişime geçin.", 500);
  }
}
