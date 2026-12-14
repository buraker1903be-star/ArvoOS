import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { yaziTipiOku } from "./ttf";
import type { PdfYaziTipleri } from "./pdf";

/*
  PDF yazı tipleri (DejaVu Serif, Bitstream Vera lisansı: LICENSE-DejaVu.txt).
  Türkçe karakterlerin hepsi var (ğ ş ı İ). Dosyalar dağıtıma
  next.config.ts → outputFileTracingIncludes ile giriyor; süreç başına bir
  kez okunur.
*/
let yukleniyor: Promise<PdfYaziTipleri> | null = null;

export function pdfYaziTipleri(): Promise<PdfYaziTipleri> {
  yukleniyor ??= (async () => {
    const dizin = join(process.cwd(), "lib/teslim-paketi/yazi-tipi");
    const [duz, kalin] = await Promise.all([readFile(join(dizin, "DejaVuSerif.ttf")), readFile(join(dizin, "DejaVuSerif-Bold.ttf"))]);
    return { duz: yaziTipiOku(duz, "DejaVuSerif"), kalin: yaziTipiOku(kalin, "DejaVuSerif-Bold") };
  })().catch((hata) => {
    /* Okuma düştüyse bir sonraki istek yeniden denesin; hatalı söz önbellekte kalmasın. */
    yukleniyor = null;
    throw hata;
  });
  return yukleniyor;
}
