import { calisiyorMu } from "@/lib/gizlilik-eksik";

/*
  İK TAKİBİ: PANEL ERİŞİMİ VE GİZLİLİK SÖZLEŞMESİ EKSİKLERİ (13.12.2026).

  İK Genel Bakış'taki "Dikkat gerektiren kayıtlar" tablosu, üstteki iki
  özet kartı ve Personel listesinin ?eksik= süzgeci aynı ölçütten sayar.
  Eskiden Genel Bakış iki ayrı liste çiziyordu: iki eksiği olan personel
  iki kez görünüyor, "Panel erişimi" listesinin Personel'de karşılığı olan
  bir süzgeç yoktu ("Tümünü gör" süzgeçsiz listeyi açıyordu).

  Panel erişimi eksik: çalışmaya devam eden (aktif/izinli) ve panele
  AÇIK bir üyeliği olmayan personel — hiç kullanıcısı olmayan (davet
  edilmemiş, daveti yolda ya da ulaşmamış) ve erişimi kapatılmış olan.
  Gizlilik eksik: lib/gizlilik-eksik'teki ölçüt (imzalı sözleşmesi yok).
*/

export type EksikSuzgeci = "tumu" | "erisim" | "gizlilik";
export const EKSIK_SUZGECLERI: readonly EksikSuzgeci[] = ["tumu", "erisim", "gizlilik"];

export type ErisimKisisi = { user_id: string | null; employment_status: string };

/** Üyeliği açık olmayan çalışan personel. `uyelikAcik`: user_id → is_active. */
export function erisimEksikMi(kisi: ErisimKisisi, uyelikAcik: ReadonlyMap<string, boolean>): boolean {
  if (!calisiyorMu(kisi.employment_status)) return false;
  return !kisi.user_id || uyelikAcik.get(kisi.user_id) !== true;
}

export type TakipSatiri<T> = { kisi: T; erisim: boolean; gizlilik: boolean };

/**
 * Bir kişi TEK satır; iki durum ayrı alanlarda. Görme yetkisi olmayan ölçüt
 * null verilir ve o eksik hiç sayılmaz (sütunu da çizilmez).
 * Sıra: iki eksiği olan önce, sonra `oncelik` (küçük önce: ulaşmayan davet
 * gibi), sonra ad.
 */
export function takipSatirlari<T extends { id: string; full_name: string }>(
  kisiler: readonly T[],
  olcut: { erisim: ((k: T) => boolean) | null; gizlilik: ((k: T) => boolean) | null; oncelik?: (k: T) => number },
): TakipSatiri<T>[] {
  return kisiler
    .map((kisi) => ({ kisi, erisim: Boolean(olcut.erisim?.(kisi)), gizlilik: Boolean(olcut.gizlilik?.(kisi)) }))
    .filter((s) => s.erisim || s.gizlilik)
    .sort((a, b) =>
      Number(b.erisim && b.gizlilik) - Number(a.erisim && a.gizlilik)
      || (olcut.oncelik ? olcut.oncelik(a.kisi) - olcut.oncelik(b.kisi) : 0)
      || a.kisi.full_name.localeCompare(b.kisi.full_name, "tr"));
}

/** Sekme sayaçları: Tümü benzersiz kişi, ötekiler o eksiğin sayısı. */
export function takipSayilari<T>(satirlar: readonly TakipSatiri<T>[]): Record<EksikSuzgeci, number> {
  return {
    tumu: satirlar.length,
    erisim: satirlar.filter((s) => s.erisim).length,
    gizlilik: satirlar.filter((s) => s.gizlilik).length,
  };
}

export function takipSuz<T>(satirlar: readonly TakipSatiri<T>[], suzgec: EksikSuzgeci): TakipSatiri<T>[] {
  return suzgec === "tumu" ? [...satirlar] : satirlar.filter((s) => s[suzgec]);
}

/** Personel listesinde aynı süzgeç. Kart, sekme ve "Tümünü gör" buradan. */
export const eksikAdresi = (suzgec: EksikSuzgeci) => `/panel/hr?eksik=${suzgec}`;

/**
 * Adresteki süzgeç; görme yetkisine göre daraltılır. Eski `?gizlilik=eksik`
 * bağlantıları (12.12.2026) "gizlilik" olarak okunur. Yetkisi olmayan
 * süzgeç yok sayılır: o kişiye eksik durumu bu yoldan da sızmasın.
 */
export function eksikSuzgeciCoz(q: { eksik?: string; gizlilik?: string }, yetki: { erisim: boolean; gizlilik: boolean }): EksikSuzgeci | "" {
  const istenen = EKSIK_SUZGECLERI.includes(q.eksik as EksikSuzgeci) ? (q.eksik as EksikSuzgeci) : q.gizlilik === "eksik" ? "gizlilik" : "";
  if (istenen === "erisim") return yetki.erisim ? "erisim" : "";
  if (istenen === "gizlilik") return yetki.gizlilik ? "gizlilik" : "";
  if (istenen === "tumu") return yetki.erisim && yetki.gizlilik ? "tumu" : yetki.erisim ? "erisim" : yetki.gizlilik ? "gizlilik" : "";
  return "";
}
