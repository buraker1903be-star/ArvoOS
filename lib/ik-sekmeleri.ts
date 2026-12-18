/*
  İK SEKMELERİ (10.12.2026). İK menüsü dört bölüme indi: Genel Bakış,
  Personel, Hedefler, Ücret ve Hakediş. Eskiden Departmanlar, Maaşlar ve
  Hakedişler ayrı menü öğeleriydi; artık Personel ve Ücret ve Hakediş
  sayfalarının sekmeleri. Saf: hangi sekmenin kime görüneceği burada,
  testi tests/unit/ik-sekmeleri.test.ts.

  Her sekme KENDİ yetkisini kullanır — maaşı görmeyen biri hakedişi ya da
  primi görebilir. Prim Hesaplama herkese açık ama yetkisi olmayan
  (teknik/operasyon personeli) yalnızca KENDİ onaylı prim satırlarını
  görür; bu ayrım sayfada ve RLS'te (hr_prim_satirlari) ayrıca var.
*/

export type PersonelSekmesi = "liste" | "departmanlar";
export type UcretSekmesi = "maaslar" | "hakedisler" | "prim-kurallari" | "prim-hesaplama";

export const PERSONEL_SEKME_ADI: Record<PersonelSekmesi, string> = { liste: "Personel Listesi", departmanlar: "Departmanlar" };
export const UCRET_SEKME_ADI: Record<UcretSekmesi, string> = {
  maaslar: "Maaşlar", hakedisler: "Hakedişler", "prim-kurallari": "Prim Kuralları", "prim-hesaplama": "Prim Hesaplama",
};

export function ucretSekmeleri(yetkiler: ReadonlySet<string>): UcretSekmesi[] {
  const s: UcretSekmesi[] = [];
  if (yetkiler.has("hr.maas.yonet")) s.push("maaslar");
  if (yetkiler.has("hr.hakedis.yonet")) s.push("hakedisler");
  if (yetkiler.has("hr.prim.kural.yonet") || yetkiler.has("hr.prim.gor")) s.push("prim-kurallari");
  s.push("prim-hesaplama");
  return s;
}

/** Prim dökümünün tamamını (herkesin satırını) görür mü; görmüyorsa yalnızca kendi onaylı satırları. */
export const primTumunuGorur = (yetkiler: ReadonlySet<string>) => yetkiler.has("hr.prim.gor") || yetkiler.has("hr.prim.onayla");

/*
  Prim matrahını (hesaplama esası: sözleşme/tahsilat/iş tutarı) görür mü
  (10.12.2026, İK mockup'ı: "maaş, sözleşme bedeli ve prim matrahı yalnız
  ilgili finansal erişim yetkisine sahip rollere"). Dökümü görmek
  (hr.prim.gor, şef dahil) matrahı görmek demek değil: primi onaylayan
  ya da hakediş/maaş yöneten finansal roldür. Eskiden dökümü gören herkes
  esas sütununu, satır açıklamasındaki "₺… × %…" çarpımını ve CSV'deki
  esası görüyordu.
*/
export const primMatrahiGorur = (yetkiler: ReadonlySet<string>) =>
  yetkiler.has("hr.prim.onayla") || yetkiler.has("hr.hakedis.yonet") || yetkiler.has("hr.maas.yonet");

/**
 * İstenen sekmeyi çözer. Hiç istenmediyse görünen ilk sekme; istenip
 * yetkisi yoksa `null` (sayfa notFound verir — eskiden /panel/hr/maaslar
 * yetkisiz kullanıcıya 404 veriyordu, yönlendirme bunu korur; başka bir
 * sekmeyi sessizce açmak "maaş yok" gibi okunurdu).
 */
export function ucretSekmesiCoz(istenen: string | undefined, gorunen: UcretSekmesi[]): UcretSekmesi | null {
  if (!istenen) return gorunen[0];
  return (gorunen as string[]).includes(istenen) ? (istenen as UcretSekmesi) : null;
}

/**
 * Eski adreslerin yeni sekme adresi. Sorgudaki dönem/durum korunur ki
 * kayıtlı bağlantılar ve yer imleri aynı görünümü açsın.
 */
export function eskiIkAdresi(yol: "departmanlar" | "maaslar" | "hakedisler", sorgu: Record<string, string | string[] | undefined>): string {
  const p = new URLSearchParams();
  const tek = (k: string) => { const v = sorgu[k]; return Array.isArray(v) ? v[0] : v; };
  if (yol === "departmanlar") { p.set("sekme", "departmanlar"); return `/panel/hr?${p}`; }
  p.set("sekme", yol);
  if (yol === "maaslar" && tek("ay")) p.set("ay", tek("ay")!);
  if (yol === "hakedisler" && tek("durum")) p.set("durum", tek("durum")!);
  return `/panel/hr/ucret?${p}`;
}
