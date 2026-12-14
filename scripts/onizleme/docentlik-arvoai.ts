/*
  ÖNİZLEME · ArvoAI (14.12.2026). next.config resolveAlias ile
  lib/docentlik/arvoai.ts yerine geçer. Önizleme sunucusunda model API
  anahtarı yok ve canlıya istek atılmıyor: yanıt
  tests/fixtures/docentlik-arvoai-kaydi.json kaydından gelir. Kayıt
  YALNIZCA yüklenen belgelerin sha256'sı kayıttakilerle eşleşirse
  kullanılır; başka bir PDF yüklenirse açık bir hata verilir (sahte bir
  "çıkarıldı" sonucu üretilmez). Sayfa/bent/alıntı denetimi önizlemede de
  gerçek: çağıran, yüklenen PDF'in kendi metniyle denetler.
*/
import { readFileSync } from "node:fs";
import { join } from "node:path";

export type ArvoaiBelgesi = { url: string; ad: string; sha256: string; sayfalar: string[] };
export type ArvoaiSonucu = { kurallar: unknown; saglayici: string; model: string | null };

type Kayit = { belgeler: { url: string; sha256: string }[]; kurallar: unknown };

export function arvoaiDurumu(): { acik: boolean; saglayici: string; neden: string | null } {
  return { acik: true, saglayici: "ArvoAI · önizleme kaydı", neden: null };
}

export function jsonNesnesi(metin: string): unknown {
  return JSON.parse(metin);
}

export async function kriterTaslagiCikar(girdi: { temelAlan: string; belgeler: ArvoaiBelgesi[] }): Promise<ArvoaiSonucu> {
  const kayit = JSON.parse(readFileSync(join(/* turbopackIgnore: true */ process.cwd(), "tests/fixtures/docentlik-arvoai-kaydi.json"), "utf8")) as Kayit;
  const yuklenen = new Set(girdi.belgeler.map((b) => b.sha256));
  if (!kayit.belgeler.some((b) => yuklenen.has(b.sha256))) {
    throw new Error("Önizlemede ArvoAI çağrılmaz; yalnızca kayıtlı ÜAK belgesi (Tablo 10 · Sağlık Bilimleri) okunabilir.");
  }
  if (girdi.temelAlan !== "Sağlık Bilimleri") throw new Error("Önizleme kaydı yalnızca Sağlık Bilimleri temel alanı için.");
  return { kurallar: structuredClone(kayit.kurallar), saglayici: "ArvoAI · önizleme kaydı", model: null };
}

/* Ek soru taslağı önizlemede ÇAĞRILMAZ: kayıtlı bir yanıt yok ve sahte bir "ArvoAI yazdı" üretilmez. */
export async function ekSorulariTaslakla(): Promise<{ sorular: string[]; saglayici: string }> {
  throw new Error("Önizlemede ArvoAI çağrılmaz; ek sorular rapor motorunun hazır sorularıdır. Düzenleyip gönderebilirsiniz.");
}
