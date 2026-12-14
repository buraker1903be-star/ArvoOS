import { teslimSurumIcerigi } from "@/lib/arvolab-ara-surum";
import { dosyaAdi, teslimPaketiUret } from "@/lib/teslim-paketi/paket";
import { pdfYaziTipleri } from "@/lib/teslim-paketi/yazi-tipi-yukle";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { arvolabIsKapisi, kimlikGecerli } from "../../arvolab-is-kapisi";

/*
  TESLİM PAKETİ İNDİRME (14.12.2026; iş detayı → ArvoLab ile yaz ▾ →
  Teslim Paketi → "ZIP'i indir").

  ?surum=<ArvoLab sürüm kimliği>. Paket istek anında, SEÇİLEN sürümden
  üretilir (lib/teslim-paketi/paket.ts); hiçbir şey kaydetmez, müşteriye
  göndermez, işin durumunu değiştirmez. Kapı ara paylaşım işlemleriyle
  aynı (arvolab-is-kapisi.ts) ve burada YENİDEN soruluyor: rota kendi
  başına çağrılabilen bir adres. Sürümün bu işin çalışmasına ait olduğunu
  ArvoLab doğruluyor (arvoos_surum_icerigi).

  Hata düz metin: tarayıcı dosya bekliyor, yönlendirilen HTML'i "bozuk
  dosya" diye kaydederdi (prim-excel rotası gibi).
*/
export const dynamic = "force-dynamic";

export async function GET(istek: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const surumId = new URL(istek.url).searchParams.get("surum");
  if (!kimlikGecerli(surumId)) return hata("Paketlenecek sürüm seçilmedi.", 400);

  let kapi: Awaited<ReturnType<typeof arvolabIsKapisi>>;
  try {
    kapi = await arvolabIsKapisi(id);
  } catch (e) {
    return hata(e instanceof Error ? e.message : "Bu işin teslim paketine erişiminiz yok.", 403);
  }

  const surum = await teslimSurumIcerigi(kapi.organizationId, kapi.isId, surumId);
  if (!surum.ok) return hata(surum.hata, 404);

  let paket: ReturnType<typeof teslimPaketiUret>;
  try {
    paket = teslimPaketiUret(surum.veri, await pdfYaziTipleri(), { baslik: kapi.baslik });
  } catch (e) {
    console.error("[teslim-paketi] üretilemedi", { isId: kapi.isId, surumId, e });
    return hata("Teslim paketi hazırlanamadı. Lütfen tekrar deneyin; sürmezse destekle iletişime geçin.", 500);
  }

  const saat = istanbulDateTime(surum.veri.created_at, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(/[.:]/g, "-").replace(/\s+/g, " ");
  const ad = `Teslim paketi - ${dosyaAdi(kapi.baslik)} - ${saat}.zip`;
  const ascii = ad.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").replace(/[^\w.\- ]/g, "_");
  return new Response(new Uint8Array(paket.zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(ad)}`,
      "Cache-Control": "no-store",
      /* Kabul ve destek için: hangi sürümün paketlendiği yanıtta da yazsın. */
      "X-Teslim-Surumu": surum.veri.id,
    },
  });
}

const hata = (mesaj: string, durum: number) =>
  new Response(mesaj, { status: durum, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
