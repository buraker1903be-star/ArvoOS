import { docentlikBaglami } from "@/lib/docentlik/erisim";
import { raporVerisi } from "@/lib/docentlik/rapor-verisi";
import { raporAkisi } from "@/lib/docentlik/rapor-belgesi";
import { pdfUret } from "@/lib/teslim-paketi/pdf";
import { pdfYaziTipleri } from "@/lib/teslim-paketi/yazi-tipi-yukle";
import { pdfGorseli, type PdfGorseli } from "@/lib/pdf/gorsel";
import { kurumLogosuIndir } from "@/lib/posta-esitleme";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { kimlikMi } from "@/lib/kimlik";
import { simdi } from "../../../../os/genel-bakis";

/*
  ANTETLİ ÜAK DEĞERLENDİRME RAPORU · PDF (14.12.2026). Rapor ekranıyla
  AYNI veri (raporVerisi) ve AYNI metin (raporAkisi): ekrandaki sayı ile
  PDF'teki sayı aynı kayıttan gelir. A4; her sayfada antet (logo ya da
  harf monogramı + unvan) ve alt bilgi (rapor no · tarih · Sayfa X / Y).

  Logo: data:image/png|jpeg gömülüyse oradan, https ise imza logosunun
  indiricisiyle (genel adres, 300 KB, 5 sn, tek yönlendirme). PNG/JPEG
  dışı (SVG dahil) ya da inmeyen logo monograma düşer; rapor yine çıkar.
  Hiçbir şey kaydetmez. Hata düz metin (tarayıcı dosya bekliyor).
*/
export const dynamic = "force-dynamic";

export async function GET(_istek: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!kimlikMi(id)) return hata("Form bulunamadı.", 404);
  const { supabase, membership } = await docentlikBaglami("crm.docentlik.kullan");
  let veri: Awaited<ReturnType<typeof raporVerisi>>;
  try {
    veri = await raporVerisi(supabase, membership.organization_id, id);
  } catch (e) {
    console.error("[docentlik-rapor] okunamadı", { id, e });
    return hata(e instanceof Error ? e.message : "Rapor okunamadı.", 500);
  }
  if (!veri) return hata("Rapor yalnızca teslim edilmiş formda üretilir.", 404);
  const { form: f, kurum, rapor } = veri;

  const logo = await logoOku(kurum.logo);
  const tarih = istanbulDateTime(new Date(simdi()).toISOString(), { dateStyle: "long" });
  const raporNo = f.rapor_no ?? "—";
  const unvan = kurum.unvan || kurum.ad;
  let pdf: Buffer;
  try {
    const akis = raporAkisi({
      aday: f.aday_ad, temelAlan: f.temel_alan, donem: f.donem, deneme: f.deneme, setSurumu: veri.setSurumu, rapor,
      karsilastirma: veri.karsilastirma, uzmanPuan: f.uzman_puan === null ? null : Number(f.uzman_puan), uzmanAd: f.uzman_ad, kabulAd: f.kabul_ad,
    }, { raporNo, tarih, teslimTarihi: istanbulDateTime(f.teslim_at!, { dateStyle: "long", timeStyle: "short" }) });
    pdf = pdfUret(akis, { sayfa: "A4", ust: 3.2, alt: 2.2, sol: 2, sag: 2, sayfaNumarasi: false, baslikNumarasi: false }, await pdfYaziTipleri(),
      { baslik: `Doçentlik Ön Değerlendirme Raporu · ${f.aday_ad} · ${raporNo}`, yazar: unvan, uretici: "ArvoOS Doçentlik Raporu" },
      { logo, harf: kurum.ad.slice(0, 1), unvan, altUnvan: kurum.unvan && kurum.unvan !== kurum.ad ? kurum.ad : undefined, altSol: `Rapor no ${raporNo} · ${tarih}` });
  } catch (e) {
    console.error("[docentlik-rapor] PDF üretilemedi", { id, e });
    return hata("Rapor PDF'i hazırlanamadı. Lütfen tekrar deneyin; sürmezse destekle iletişime geçin.", 500);
  }

  const ad = `Docentlik raporu - ${raporNo} - ${f.aday_ad}.pdf`;
  const ascii = ad.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").replace(/[^\w.\- ]/g, "_");
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(ad)}`,
      "Cache-Control": "no-store",
      "X-Rapor-No": raporNo,
    },
  });
}

async function logoOku(adres: string | null): Promise<PdfGorseli | null> {
  if (!adres) return null;
  const gomulu = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(adres);
  if (gomulu) return pdfGorseli(Buffer.from(gomulu[2], "base64"));
  const inen = await kurumLogosuIndir(adres);
  return inen ? pdfGorseli(inen.veri) : null;
}

const hata = (mesaj: string, durum: number) =>
  new Response(mesaj, { status: durum, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
