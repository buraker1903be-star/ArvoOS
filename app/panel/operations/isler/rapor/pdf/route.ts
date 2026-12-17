import { unstable_rethrow } from "next/navigation";
import { RaporHatasi, girdiyiTemizle, raporModeliKur, raporPdf } from "../veri";

/*
  İŞ RAPORU PDF'İ (17.12.2026). POST: gövde çekmecenin rapor girdisi
  (süzgeç, dönem, iş kimlikleri, not, önizlemenin oluşturma anı). Kapsam,
  kurum ve işe erişim raporModeliKur'da yeniden denetlenir; tutar yalnızca
  finance.gor ile. GET değil: not ve iş listesi adrese (tarayıcı geçmişi,
  vekil günlükleri) yazılmasın. Hiçbir şey kaydetmez; hata düz metin.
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
    const { model, logo } = await raporModeliKur(girdiyiTemizle(ham));
    const pdf = await raporPdf(model, logo);
    const ascii = pdf.ad.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").replace(/İ/g, "I").replace(/[^\w.\- ]/g, "_");
    return new Response(new Uint8Array(pdf.veri), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(pdf.ad)}`,
        "cache-control": "no-store",
        "x-rapor-sha256": pdf.sha256,
      },
    });
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof RaporHatasi) return hata(e.message, 422);
    console.error("[is-raporu] PDF üretilemedi", e);
    return hata("Rapor PDF'i hazırlanamadı. Lütfen tekrar deneyin; sürmezse destekle iletişime geçin.", 500);
  }
}
