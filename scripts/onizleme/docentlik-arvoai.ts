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
export type ArvoaiKimligi = { temel_alan: string | null; tablo_no: number | null; donem: string | null; donem_alinti: string | null };
type SayfaOkumasi = { url: string; sayfa: number; icerik: string[]; ozet: string; belirsiz?: { alinti: string; neden: string; madde?: string }[] };
export type ArvoaiSonucu = { kurallar: unknown; kimlik: ArvoaiKimligi | null; saglayici: string; model: string | null; sayfalar: SayfaOkumasi[] };

/* `sayfalar` (15.12.2026): kayıttaki sayfa raporu; yüklenen belgenin adresiyle döner. */
type Kayit = { belgeler: { url: string; sha256: string }[]; kimlik?: ArvoaiKimligi; kurallar: unknown; sayfalar?: Omit<SayfaOkumasi, "url">[] };

/*
  15.12.2026: kayıtlar birden çok (Sağlık Tablo 10, Eğitim Tablo 1 ve
  onun TEST KOPYASI); yüklenen PDF'in sha256'sına göre seçilir. Eskiden
  tek kayıt vardı ve temel alan "Sağlık Bilimleri"ne sabitti.
*/
const KAYITLAR = ["docentlik-arvoai-kaydi.json", "docentlik-arvoai-egitim.json", "docentlik-arvoai-egitim-test-kopya.json"];

export function arvoaiDurumu(): { acik: boolean; saglayici: string; neden: string | null } {
  return { acik: true, saglayici: "ArvoAI · önizleme kaydı", neden: null };
}

export function jsonNesnesi(metin: string): unknown {
  return JSON.parse(metin);
}

export function kimlikOku(v: unknown): ArvoaiKimligi | null {
  return (v as ArvoaiKimligi | null) ?? null;
}

export async function kriterTaslagiCikar(girdi: { temelAlan: string | null; belgeler: ArvoaiBelgesi[] }): Promise<ArvoaiSonucu> {
  const yuklenen = new Set(girdi.belgeler.map((b) => b.sha256));
  const kayit = KAYITLAR.map((ad) => JSON.parse(readFileSync(join(/* turbopackIgnore: true */ process.cwd(), "tests/fixtures", ad), "utf8")) as Kayit)
    .find((k) => k.belgeler.some((b) => yuklenen.has(b.sha256)));
  if (!kayit) throw new Error("Önizlemede ArvoAI çağrılmaz; yalnızca kayıtlı ÜAK belgeleri (Sağlık Tablo 10, Eğitim Tablo 1 ve test kopyası) okunabilir.");
  /*
    "Belirsiz" işaretinin akışı önizlemede görünsün diye (14.12.2026) Sağlık
    kaydındaki h-indeksi kuralına bir örnek işaret eklenir; metni önizleme
    örneği olduğunu söyler, ArvoAI'nın gerçek bir okuması gibi sunulmaz.
  */
  const kurallar = structuredClone(kayit.kurallar) as { faaliyetler?: { alan: string; kaynak?: { belirsiz?: string } }[] };
  const h5 = kayit.kimlik ? undefined : kurallar.faaliyetler?.find((f) => f.alan === "h5");
  if (h5?.kaynak) h5.kaynak.belirsiz = "Önizleme örneği: tablodaki puan sütunu bu satırda iki satıra bölünmüş; uzman sayfayla karşılaştırmalı.";
  const url = girdi.belgeler.find((b) => kayit.belgeler.some((x) => x.sha256 === b.sha256))?.url ?? "";
  const sayfalar = (kayit.sayfalar ?? []).map((x) => ({ ...x, url }));
  return { kurallar, kimlik: kayit.kimlik ?? null, saglayici: "ArvoAI · önizleme kaydı (elle hazırlanmış örnek kurallar)", model: null, sayfalar };
}

/* Ek soru taslağı önizlemede ÇAĞRILMAZ: kayıtlı bir yanıt yok ve sahte bir "ArvoAI yazdı" üretilmez. */
export async function ekSorulariTaslakla(): Promise<{ sorular: string[]; saglayici: string }> {
  throw new Error("Önizlemede ArvoAI çağrılmaz; ek sorular rapor motorunun hazır sorularıdır. Düzenleyip gönderebilirsiniz.");
}
